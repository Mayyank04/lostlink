import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { requireAuth, requirePlatformAdmin, errorResponse } from '@/lib/auth/tenant';
import { enforceRateLimit, getClientIp } from '@/lib/auth/rateLimit';
import { getAppBaseUrl } from '@/lib/config/env';
import { sendAdminInvitationEmail } from '@/lib/email/provider';
import { hashInvitationToken } from '@/lib/auth/invitation';
import { syncUserHighestStaffRole } from '@/lib/auth/session';
import { requireRecentAdminReauth } from '@/lib/auth/reauth';
import { logger } from '@/lib/logger';
import { UserRole, UserStatus, MembershipStatus, CollegeStatus } from '@prisma/client';
import { z } from 'zod';
import crypto from 'crypto';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const inviteSchema = z.object({
  email: z.string().email('Valid institutional email required'),
  role: z
    .enum([UserRole.COLLEGE_ADMIN, UserRole.COLLEGE_MODERATOR, UserRole.CAMPUS_SECURITY])
    .default(UserRole.COLLEGE_ADMIN),
});

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth(req);
    requirePlatformAdmin(user);
    const rateLimited = await enforceRateLimit(
      `admin-mutate:${user.id}:${getClientIp(req)}`,
      60,
      5 * 60 * 1000
    );
    if (rateLimited) return rateLimited;
    requireRecentAdminReauth(req, user);
    const { id } = await params;

    const body = await req.json();
    const validated = inviteSchema.parse(body);
    const targetEmail = validated.email.trim().toLowerCase();

    const college = await prisma.college.findUnique({ where: { id } });
    if (!college || college.isArchived || college.status !== CollegeStatus.ACTIVE) {
      return NextResponse.json(
        { error: 'Active institution not found for administrator invitation.' },
        { status: 404 }
      );
    }

    const existingPrecheck = await prisma.user.findUnique({
      where: { email: targetEmail },
      select: { id: true, status: true },
    });
    if (existingPrecheck && existingPrecheck.status !== UserStatus.ACTIVE) {
      return NextResponse.json(
        { error: 'Cannot assign administrative privileges to a suspended or inactive account.' },
        { status: 400 }
      );
    }

    const result = await prisma.$transaction(async (tx) => {
      const existingUser = await tx.user.findUnique({
        where: { email: targetEmail },
      });

      if (existingUser) {
        await tx.collegeMembership.upsert({
          where: {
            userId_collegeId: { userId: existingUser.id, collegeId: college.id },
          },
          update: {
            role: validated.role,
            status: MembershipStatus.VERIFIED,
            verifiedBy: user.email,
            verifiedAt: new Date(),
          },
          create: {
            userId: existingUser.id,
            collegeId: college.id,
            role: validated.role,
            status: MembershipStatus.VERIFIED,
            verifiedBy: user.email,
            verifiedAt: new Date(),
            verificationMethod: 'PLATFORM_ADMIN_ASSIGNMENT',
          },
        });

        await syncUserHighestStaffRole(tx, existingUser.id);

        const updatedUser = await tx.user.findUniqueOrThrow({
          where: { id: existingUser.id },
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
            status: true,
          },
        });

        await tx.session.deleteMany({
          where: { userId: existingUser.id },
        });

        await tx.auditLog.create({
          data: {
            actorId: user.id,
            collegeId: college.id,
            action: 'ASSIGN_COLLEGE_ADMIN',
            resourceType: 'USER',
            resourceId: existingUser.id,
            metadata: JSON.stringify({
              targetEmail,
              assignedRole: updatedUser.role,
              collegeSlug: college.slug,
              assignedBy: user.email,
            }),
          },
        });

        return {
          kind: 'ASSIGNED' as const,
          user: updatedUser,
        };
      }

      // Revoke older pending invitations for same email + college
      await tx.collegeAdminInvitation.updateMany({
        where: {
          collegeId: college.id,
          email: targetEmail,
          status: 'PENDING',
        },
        data: { status: 'REVOKED' },
      });

      const rawToken = `inv_${crypto.randomBytes(24).toString('hex')}`;
      const tokenHash = hashInvitationToken(rawToken);
      const expiresAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);

      const invitation = await tx.collegeAdminInvitation.create({
        data: {
          collegeId: college.id,
          email: targetEmail,
          token: tokenHash,
          role: validated.role,
          invitedBy: user.email,
          status: 'PENDING',
          expiresAt,
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: user.id,
          collegeId: college.id,
          action: 'INVITE_COLLEGE_ADMIN',
          resourceType: 'COLLEGE_INVITATION',
          resourceId: invitation.id,
          metadata: JSON.stringify({
            targetEmail,
            invitedRole: validated.role,
            collegeSlug: college.slug,
            expiresAt: expiresAt.toISOString(),
          }),
        },
      });

      return {
        kind: 'INVITED' as const,
        invitation,
        rawToken,
      };
    });

    if (result.kind === 'ASSIGNED') {
      return NextResponse.json({
        success: true,
        status: 'ASSIGNED',
        message: `User ${result.user.name} (${result.user.email}) assigned as ${result.user.role} for ${college.name}.`,
        user: result.user,
      });
    }

    let emailDispatched = false;
    try {
      const baseUrl = getAppBaseUrl(req);
      const inviteUrl = `${baseUrl}/auth/accept-invite?token=${encodeURIComponent(result.rawToken)}`;
      await sendAdminInvitationEmail({
        to: targetEmail,
        collegeName: college.name,
        role: validated.role,
        inviteUrl,
        invitedBy: user.email,
        expiresInDays: 14,
      });
      emailDispatched = true;
    } catch (emailErr) {
      logger.warn('[PlatformAdmin] Invitation created but email dispatch failed', {
        collegeId: college.id,
        error: emailErr instanceof Error ? emailErr.message : String(emailErr),
      });
    }

    return NextResponse.json({
      success: true,
      status: 'INVITED',
      emailDispatched,
      message: emailDispatched
        ? `Administrator invitation emailed to ${targetEmail} (valid for 14 days).`
        : `Invitation created for ${targetEmail}, but email delivery is unavailable right now.`,
      invitation: {
        id: result.invitation.id,
        email: result.invitation.email,
        role: result.invitation.role,
        status: result.invitation.status,
        expiresAt: result.invitation.expiresAt,
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
