import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import { hashPassword } from '@/lib/auth/password';
import {
  createSession,
  destroyRequestSessionRecord,
  getSessionCookieOptions,
  SESSION_COOKIE_NAME,
  syncUserHighestStaffRole,
} from '@/lib/auth/session';
import { checkDistributedRateLimit, getClientIp } from '@/lib/auth/rateLimit';
import { hashInvitationToken } from '@/lib/auth/invitation';
import { CollegeStatus, MembershipStatus, UserRole, UserStatus } from '@prisma/client';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const acceptInviteSchema = z.object({
  token: z.string().trim().min(16, 'Invitation token is required').max(256),
  name: z.string().trim().min(2, 'Full name is required').max(120),
  password: z
    .string()
    .min(10, 'Administrator password must be at least 10 characters')
    .max(128, 'Password too long'),
});

export async function GET(req: Request) {
  try {
    const ip = getClientIp(req);
    const rate = await checkDistributedRateLimit(`accept-invite-get:${ip}`, 20, 5 * 60 * 1000, {
      failClosed: false,
    });
    if (!rate.allowed) {
      return NextResponse.json({ error: 'Too many requests.' }, { status: 429 });
    }

    const { searchParams } = new URL(req.url);
    const token = searchParams.get('token')?.trim();
    if (!token) {
      return NextResponse.json({ error: 'Invitation token is required' }, { status: 400 });
    }

    const tokenHash = hashInvitationToken(token);
    const invitation = await prisma.collegeAdminInvitation.findFirst({
      where: {
        OR: [{ token: tokenHash }, { token }],
      },
      include: {
        college: {
          select: {
            id: true,
            name: true,
            slug: true,
            city: true,
            state: true,
            status: true,
            isArchived: true,
          },
        },
      },
    });

    if (
      !invitation ||
      invitation.status !== 'PENDING' ||
      invitation.expiresAt < new Date() ||
      invitation.college.status !== CollegeStatus.ACTIVE ||
      invitation.college.isArchived
    ) {
      return NextResponse.json(
        { error: 'This invitation link is invalid, expired, or the institution is inactive.' },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      invitation: {
        email: invitation.email,
        role: invitation.role,
        collegeName: invitation.college.name,
        collegeSlug: invitation.college.slug,
        expiresAt: invitation.expiresAt.toISOString(),
        college: {
          id: invitation.college.id,
          name: invitation.college.name,
          slug: invitation.college.slug,
          city: invitation.college.city,
          state: invitation.college.state,
        },
      },
    });
  } catch (error) {
    console.error('Inspect admin invitation error:', error);
    return NextResponse.json({ error: 'Failed to validate invitation' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const ip = getClientIp(req);
    const rate = await checkDistributedRateLimit(`accept-invite-post:${ip}`, 8, 15 * 60 * 1000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: 'Too many attempts. Please try again later.' },
        { status: rate.unavailable ? 503 : 429 }
      );
    }

    const body = await req.json().catch(() => null);
    const parsed = acceptInviteSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid invitation input' },
        { status: 400 }
      );
    }

    const { token, name, password } = parsed.data;

    const tokenHash = hashInvitationToken(token);
    const invitation = await prisma.collegeAdminInvitation.findFirst({
      where: {
        OR: [{ token: tokenHash }, { token }],
      },
      include: { college: true },
    });

    if (
      !invitation ||
      invitation.status !== 'PENDING' ||
      invitation.expiresAt < new Date() ||
      invitation.college.status !== CollegeStatus.ACTIVE ||
      invitation.college.isArchived
    ) {
      return NextResponse.json(
        { error: 'This invitation link is invalid, expired, or the institution is inactive.' },
        { status: 400 }
      );
    }

    const passwordHash = await hashPassword(password);

    const txResult = await prisma.$transaction(async (tx) => {
      const existingUser = await tx.user.findUnique({
        where: { email: invitation.email },
      });

      // Security fix (M-7): Never reactivate a suspended user via an invitation link
      if (existingUser && existingUser.status === UserStatus.SUSPENDED) {
        return { kind: 'SUSPENDED' as const };
      }

      // Atomic claim prevents concurrent acceptance replay & scrubs any legacy unhashed token
      const claimed = await tx.collegeAdminInvitation.updateMany({
        where: {
          id: invitation.id,
          status: 'PENDING',
          expiresAt: { gt: new Date() },
        },
        data: {
          status: 'ACCEPTED',
          acceptedAt: new Date(),
          token: tokenHash,
        },
      });

      if (claimed.count === 0) {
        return { kind: 'ALREADY_CLAIMED' as const };
      }

      // Never demote an existing PLATFORM_ADMIN when accepting a college invitation
      const resolvedRole =
        existingUser?.role === UserRole.PLATFORM_ADMIN
          ? UserRole.PLATFORM_ADMIN
          : invitation.role;

      const userRecord = existingUser
        ? await tx.user.update({
            where: { id: existingUser.id },
            data: {
              name,
              passwordHash,
              role: resolvedRole,
              status: UserStatus.ACTIVE,
              emailVerified: existingUser.emailVerified || new Date(),
              isOnboarded: true,
              lastLoginAt: new Date(),
            },
          })
        : await tx.user.create({
            data: {
              name,
              email: invitation.email,
              passwordHash,
              role: resolvedRole,
              status: UserStatus.ACTIVE,
              emailVerified: new Date(),
              isOnboarded: true,
              lastLoginAt: new Date(),
            },
          });

      // Revoke all prior sessions when elevating role & setting password
      await tx.session.deleteMany({
        where: { userId: userRecord.id },
      });

      await tx.collegeMembership.upsert({
        where: {
          userId_collegeId: {
            userId: userRecord.id,
            collegeId: invitation.collegeId,
          },
        },
        update: {
          role: invitation.role,
          status: MembershipStatus.VERIFIED,
          verifiedAt: new Date(),
          verifiedBy: invitation.invitedBy,
          verificationMethod: 'ADMIN_INVITATION',
        },
        create: {
          userId: userRecord.id,
          collegeId: invitation.collegeId,
          role: invitation.role,
          status: MembershipStatus.VERIFIED,
          verifiedAt: new Date(),
          verifiedBy: invitation.invitedBy,
          verificationMethod: 'ADMIN_INVITATION',
        },
      });

      await syncUserHighestStaffRole(tx, userRecord.id);

      await tx.auditLog.create({
        data: {
          actorId: userRecord.id,
          collegeId: invitation.collegeId,
          action: 'ADMIN_INVITATION_ACCEPTED',
          resourceType: 'COLLEGE_INVITATION',
          resourceId: invitation.id,
          ipAddress: ip,
          metadata: JSON.stringify({
            role: resolvedRole,
            collegeSlug: invitation.college.slug,
          }),
        },
      });

      return { kind: 'OK' as const, user: userRecord };
    });

    if (txResult.kind === 'SUSPENDED') {
      return NextResponse.json(
        { error: 'Suspended accounts cannot accept administrator invitations.' },
        { status: 403 }
      );
    }

    if (txResult.kind !== 'OK') {
      return NextResponse.json(
        { error: 'This invitation has already been accepted or expired.' },
        { status: 400 }
      );
    }

    const adminUser = txResult.user;
    await destroyRequestSessionRecord(req);
    const session = await createSession(adminUser.id, req);
    const response = NextResponse.json({
      success: true,
      message: `Administrator account activated for ${invitation.college.name}.`,
      redirectTo: '/college-admin',
      user: {
        id: adminUser.id,
        name: adminUser.name,
        email: adminUser.email,
        role: adminUser.role,
      },
    });

    response.cookies.set(
      SESSION_COOKIE_NAME,
      session.token,
      getSessionCookieOptions(session.expiresAt)
    );

    return response;
  } catch (error) {
    console.error('Accept admin invitation error:', error);
    return NextResponse.json({ error: 'Failed to accept administrator invitation' }, { status: 500 });
  }
}
