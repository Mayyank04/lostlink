import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import { requireAuth, errorResponse } from '@/lib/auth/tenant';
import { destroySession, revokeAllUserSessions, SESSION_COOKIE_NAME } from '@/lib/auth/session';
import { SUDO_COOKIE_NAME } from '@/lib/auth/reauth';
import { verifyPassword } from '@/lib/auth/password';
import { deleteStoredObject } from '@/lib/storage/objectStorage';
import { checkDistributedRateLimit, getClientIp } from '@/lib/auth/rateLimit';
import { ClaimStatus, ItemReportType, ItemStatus } from '@prisma/client';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const updateProfileSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(120).optional(),
  phone: z.string().trim().max(24).optional().nullable(),
  department: z.string().trim().max(120).optional().nullable(),
  course: z.string().trim().max(120).optional().nullable(),
  batch: z.string().trim().max(32).optional().nullable(),
  admissionYear: z.coerce.number().int().min(2000).max(2040).optional().nullable(),
  currentYear: z.coerce.number().int().min(1).max(8).optional().nullable(),
  section: z.string().trim().max(32).optional().nullable(),
  studentIdNumber: z.string().trim().max(64).optional().nullable(),
});

const deleteAccountSchema = z.object({
  confirm: z.literal('DELETE', {
    message: 'Type DELETE to confirm permanent account deletion.',
  }),
  currentPassword: z.string().max(128).optional(),
  confirmEmail: z.string().trim().max(254).optional(),
});

/**
 * GET /api/users/me - Fetch current user's profile and password capability metadata
 */
export async function GET(req: Request) {
  try {
    const user = await requireAuth(req);
    const dbFlags = await prisma.user.findUnique({
      where: { id: user.id },
      select: { passwordHash: true, mustChangePassword: true },
    });

    return NextResponse.json({
      user: {
        ...user,
        hasPassword: Boolean(dbFlags?.passwordHash),
        mustChangePassword: Boolean(dbFlags?.mustChangePassword),
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}

/**
 * PATCH /api/users/me - Update authenticated user's profile & StudentProfile fields
 */
export async function PATCH(req: Request) {
  try {
    const user = await requireAuth(req);
    const ip = getClientIp(req);
    const rate = await checkDistributedRateLimit(`profile-update:${user.id}:${ip}`, 15, 5 * 60 * 1000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: 'Too many profile updates. Please wait a moment.' },
        { status: rate.unavailable ? 503 : 429 }
      );
    }

    const body = await req.json().catch(() => null);
    const parsed = updateProfileSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid profile update' },
        { status: 400 }
      );
    }

    const {
      name,
      phone,
      department,
      course,
      batch,
      admissionYear,
      currentYear,
      section,
      studentIdNumber,
    } = parsed.data;

    const hasAcademicInput =
      department !== undefined ||
      course !== undefined ||
      batch !== undefined ||
      admissionYear !== undefined ||
      currentYear !== undefined ||
      section !== undefined ||
      studentIdNumber !== undefined;

    const nowYear = new Date().getFullYear();

    const updated = await prisma.$transaction(async (tx) => {
      const updatedUser = await tx.user.update({
        where: { id: user.id },
        data: {
          ...(name !== undefined ? { name } : {}),
          ...(phone !== undefined ? { phone } : {}),
          ...(department !== undefined ? { department } : {}),
        },
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
          department: true,
          gradYear: true,
          role: true,
        },
      });

      if (user.studentProfile && (hasAcademicInput || phone !== undefined)) {
        await tx.studentProfile.update({
          where: { userId: user.id },
          data: {
            ...(department ? { department } : {}),
            ...(course ? { course } : {}),
            ...(batch ? { batch } : {}),
            ...(admissionYear ? { admissionYear } : {}),
            ...(currentYear ? { currentYear } : {}),
            ...(section !== undefined ? { section: section || null } : {}),
            ...(studentIdNumber !== undefined ? { studentIdNumber: studentIdNumber || null } : {}),
            ...(phone !== undefined ? { phoneNumber: phone } : {}),
          },
        });
      } else if (!user.studentProfile && hasAcademicInput) {
        const resolvedAdmission = admissionYear || nowYear;
        await tx.studentProfile.create({
          data: {
            userId: user.id,
            course: course?.trim() || 'Undergraduate Program',
            department: department?.trim() || 'General',
            batch: batch?.trim() || `${resolvedAdmission}-${resolvedAdmission + 4}`,
            admissionYear: resolvedAdmission,
            currentYear: currentYear || 1,
            section: section || null,
            studentIdNumber: studentIdNumber || null,
            phoneNumber: phone || null,
            isOnboardingDone: Boolean(course?.trim() && department?.trim()),
            completedAt: course?.trim() && department?.trim() ? new Date() : null,
          },
        });
      }

      const freshProfile = await tx.studentProfile.findUnique({
        where: { userId: user.id },
      });

      await tx.auditLog.create({
        data: {
          actorId: user.id,
          action: 'PROFILE_UPDATED',
          resourceType: 'USER',
          resourceId: user.id,
          ipAddress: ip,
        },
      });

      return { ...updatedUser, studentProfile: freshProfile };
    });

    return NextResponse.json({
      success: true,
      message: 'Profile updated successfully.',
      user: updated,
    });
  } catch (error) {
    return errorResponse(error);
  }
}

/**
 * DELETE /api/users/me - Re-authenticated, privacy-compliant self-service account deletion (M-12)
 * Verifies current password (or email confirmation for passwordless accounts), deletes uploaded
 * StoredFile objects, revokes all active sessions, and removes the account.
 */
export async function DELETE(req: Request) {
  try {
    const user = await requireAuth(req);
    const ip = getClientIp(req);

    const rate = await checkDistributedRateLimit(`account-delete:${user.id}:${ip}`, 5, 15 * 60 * 1000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: 'Too many deletion attempts. Please wait before trying again.' },
        { status: rate.unavailable ? 503 : 429 }
      );
    }

    const body = await req.json().catch(() => null);
    const parsed = deleteAccountSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Explicit deletion confirmation is required.' },
        { status: 400 }
      );
    }

    const dbUser = await prisma.user.findUnique({
      where: { id: user.id },
      select: { id: true, email: true, passwordHash: true, role: true },
    });

    if (!dbUser) {
      return NextResponse.json({ error: 'Account not found.' }, { status: 404 });
    }

    // Re-authentication check (closes M-12)
    if (dbUser.passwordHash) {
      const providedPassword = parsed.data.currentPassword || '';
      if (!providedPassword) {
        return NextResponse.json(
          { error: 'Enter your current password to confirm account deletion.' },
          { status: 403 }
        );
      }
      const validPassword = await verifyPassword(dbUser.passwordHash, providedPassword);
      if (!validPassword) {
        return NextResponse.json(
          { error: 'Current password is incorrect.' },
          { status: 403 }
        );
      }
    } else {
      const providedEmail = (parsed.data.confirmEmail || '').trim().toLowerCase();
      if (providedEmail !== dbUser.email.toLowerCase()) {
        return NextResponse.json(
          { error: 'Enter your registered email address to confirm account deletion.' },
          { status: 403 }
        );
      }
    }

    if (dbUser.role === 'PLATFORM_ADMIN') {
      const adminCount = await prisma.user.count({
        where: { role: 'PLATFORM_ADMIN', status: 'ACTIVE' },
      });
      if (adminCount <= 1) {
        return NextResponse.json(
          { error: 'Cannot delete the sole active platform administrator account.' },
          { status: 400 }
        );
      }
    }

    // Custody & active handover safeguard (S10-05): Prevent deleting an account while an approved
    // physical handover or disputed custody claim is actively in progress.
    const [activeFoundHandovers, activeClaimantHandovers] = await Promise.all([
      prisma.item.count({
        where: {
          reporterId: user.id,
          type: ItemReportType.FOUND,
          isArchived: false,
          status: { notIn: [ItemStatus.RETURNED, ItemStatus.CLOSED, ItemStatus.RESOLVED] },
          claims: {
            some: {
              status: {
                in: [ClaimStatus.APPROVED, ClaimStatus.HANDOVER_PENDING, ClaimStatus.DISPUTED],
              },
            },
          },
        },
      }),
      prisma.claim.count({
        where: {
          claimantId: user.id,
          status: { in: [ClaimStatus.HANDOVER_PENDING, ClaimStatus.DISPUTED] },
        },
      }),
    ]);

    if (activeFoundHandovers > 0 || activeClaimantHandovers > 0) {
      return NextResponse.json(
        {
          error:
            'Cannot delete account while an approved item handover or disputed custody claim is in progress. Complete or cancel active handovers first.',
          code: 'ACTIVE_HANDOVER_IN_PROGRESS',
        },
        { status: 409 }
      );
    }

    // Collect user-uploaded StoredFile objects for storage cleanup (closes M-12 orphan leak)
    const userStoredFiles = await prisma.storedFile.findMany({
      where: { uploaderId: user.id, status: { not: 'DELETED' } },
      select: { id: true, objectKey: true, visibility: true },
    });

    for (const file of userStoredFiles) {
      await deleteStoredObject(file.objectKey, file.visibility === 'PRIVATE_EVIDENCE').catch(() => {});
    }

    await prisma.$transaction(async (tx) => {
      await tx.auditLog.create({
        data: {
          actorId: null,
          action: 'USER_ACCOUNT_DELETED_BY_SELF',
          resourceType: 'USER',
          resourceId: user.id,
          ipAddress: ip,
          metadata: JSON.stringify({
            role: user.role,
            deletedFilesCount: userStoredFiles.length,
            timestamp: new Date().toISOString(),
          }),
        },
      });

      await tx.storedFile.deleteMany({ where: { uploaderId: user.id } });
      await tx.session.deleteMany({ where: { userId: user.id } });
      await tx.verificationToken.deleteMany({ where: { identifier: user.email } });
      await tx.passwordResetToken.deleteMany({ where: { email: user.email } });
      await tx.user.delete({ where: { id: user.id } });
    });

    await revokeAllUserSessions(user.id).catch(() => {});
    await destroySession(req).catch(() => {});

    const response = NextResponse.json({
      success: true,
      message: 'Your account and associated personal data have been permanently deleted.',
    });

    const expiredCookieOptions = {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax' as const,
      path: '/',
      expires: new Date(0),
      maxAge: 0,
    };
    response.cookies.set(SESSION_COOKIE_NAME, '', expiredCookieOptions);
    response.cookies.set(SUDO_COOKIE_NAME, '', expiredCookieOptions);

    return response;
  } catch (error) {
    return errorResponse(error);
  }
}
