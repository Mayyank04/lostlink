import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import { hashPassword } from '@/lib/auth/password';
import { createSession, getSessionCookieOptions, SESSION_COOKIE_NAME } from '@/lib/auth/session';
import { checkDistributedRateLimit, getClientIp } from '@/lib/auth/rateLimit';
import { MembershipStatus, UserStatus } from '@prisma/client';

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

    const invitation = await prisma.collegeAdminInvitation.findUnique({
      where: { token },
      include: {
        college: { select: { id: true, name: true, slug: true, city: true, state: true, status: true } },
      },
    });

    if (!invitation || invitation.status !== 'PENDING' || invitation.expiresAt < new Date()) {
      return NextResponse.json(
        { error: 'This invitation link is invalid, expired, or has already been used.' },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      invitation: {
        email: invitation.email,
        role: invitation.role,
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

    const invitation = await prisma.collegeAdminInvitation.findUnique({
      where: { token },
      include: { college: true },
    });

    if (!invitation || invitation.status !== 'PENDING' || invitation.expiresAt < new Date()) {
      return NextResponse.json(
        { error: 'This invitation link is invalid, expired, or has already been accepted.' },
        { status: 400 }
      );
    }

    const passwordHash = await hashPassword(password);

    const adminUser = await prisma.$transaction(async (tx) => {
      // Atomic claim prevents concurrent acceptance replay
      const claimed = await tx.collegeAdminInvitation.updateMany({
        where: {
          id: invitation.id,
          status: 'PENDING',
          expiresAt: { gt: new Date() },
        },
        data: {
          status: 'ACCEPTED',
          acceptedAt: new Date(),
        },
      });

      if (claimed.count === 0) {
        return null;
      }

      const existingUser = await tx.user.findUnique({
        where: { email: invitation.email },
      });

      const userRecord = existingUser
        ? await tx.user.update({
            where: { id: existingUser.id },
            data: {
              name,
              passwordHash,
              role: invitation.role,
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
              role: invitation.role,
              status: UserStatus.ACTIVE,
              emailVerified: new Date(),
              isOnboarded: true,
              lastLoginAt: new Date(),
            },
          });

      await tx.collegeMembership.upsert({
        where: {
          userId_collegeId: {
            userId: userRecord.id,
            collegeId: invitation.collegeId,
          },
        },
        update: {
          status: MembershipStatus.VERIFIED,
          verifiedAt: new Date(),
          verifiedBy: invitation.invitedBy,
          verificationMethod: 'ADMIN_INVITATION',
        },
        create: {
          userId: userRecord.id,
          collegeId: invitation.collegeId,
          status: MembershipStatus.VERIFIED,
          verifiedAt: new Date(),
          verifiedBy: invitation.invitedBy,
          verificationMethod: 'ADMIN_INVITATION',
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: userRecord.id,
          collegeId: invitation.collegeId,
          action: 'ADMIN_INVITATION_ACCEPTED',
          resourceType: 'COLLEGE_INVITATION',
          resourceId: invitation.id,
          ipAddress: ip,
          metadata: JSON.stringify({
            role: invitation.role,
            collegeSlug: invitation.college.slug,
          }),
        },
      });

      return userRecord;
    });

    if (!adminUser) {
      return NextResponse.json(
        { error: 'This invitation has already been accepted or expired.' },
        { status: 400 }
      );
    }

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
