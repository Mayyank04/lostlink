import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { requireAuth, requirePlatformAdmin, errorResponse } from '@/lib/auth/tenant';
import { enforceRateLimit, getClientIp } from '@/lib/auth/rateLimit';
import { hashInvitationToken } from '@/lib/auth/invitation';
import { PUBLIC_EMAIL_PROVIDERS } from '@/lib/college/resolve-college';
import { getAppBaseUrl } from '@/lib/config/env';
import {
  sendAdminInvitationEmail,
  sendCollegeApplicationStatusEmail,
} from '@/lib/email/provider';
import { logger } from '@/lib/logger';
import { CollegeStatus, DomainStatus, UserRole } from '@prisma/client';
import { z } from 'zod';
import crypto from 'crypto';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const reviewSchema = z
  .object({
    action: z.enum(['APPROVE', 'REJECT']).optional(),
    status: z.enum(['APPROVED', 'REJECTED']).optional(),
    reviewNotes: z.string().max(1000).optional().nullable(),
  })
  .refine((data) => Boolean(data.action || data.status), {
    message: 'Either action ("APPROVE" | "REJECT") or status ("APPROVED" | "REJECTED") is required.',
  });

export async function PATCH(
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
    const { id } = await params;

    const body = await req.json();
    const validated = reviewSchema.parse(body);
    const normalizedAction: 'APPROVE' | 'REJECT' =
      validated.action || (validated.status === 'APPROVED' ? 'APPROVE' : 'REJECT');

    const application = await prisma.collegeApplication.findUnique({
      where: { id },
    });
    if (!application) {
      return NextResponse.json({ error: 'College application not found' }, { status: 404 });
    }

    if (application.status !== 'PENDING') {
      return NextResponse.json(
        { error: `This application has already been ${application.status.toLowerCase()}.` },
        { status: 409 }
      );
    }

    const baseUrl = getAppBaseUrl(req);

    if (normalizedAction === 'REJECT') {
      const updated = await prisma.$transaction(async (tx) => {
        const app = await tx.collegeApplication.update({
          where: { id },
          data: {
            status: 'REJECTED',
            reviewNotes: validated.reviewNotes || null,
            reviewedBy: user.email,
            reviewedAt: new Date(),
          },
        });

        await tx.auditLog.create({
          data: {
            actorId: user.id,
            action: 'REJECT_COLLEGE_APPLICATION',
            resourceType: 'COLLEGE_APPLICATION',
            resourceId: application.id,
            metadata: JSON.stringify({
              slug: application.slug,
              reviewer: user.email,
              reviewNotes: validated.reviewNotes || null,
            }),
          },
        });

        return app;
      });

      let emailDispatched = false;
      try {
        await sendCollegeApplicationStatusEmail({
          to: application.applicantEmail,
          collegeName: application.collegeName,
          status: 'REJECTED',
          reviewNotes: validated.reviewNotes || undefined,
          actionUrl: `${baseUrl}/colleges`,
        });
        emailDispatched = true;
      } catch (emailErr) {
        logger.warn('[PlatformAdmin] Failed to dispatch college rejection email', {
          applicationId: application.id,
          error: emailErr instanceof Error ? emailErr.message : String(emailErr),
        });
      }

      return NextResponse.json({
        success: true,
        message: 'College application rejected.',
        application: updated,
        emailDispatched,
      });
    }

    // Validate domains and slug before provisioning
    const cleanDomains = Array.from(
      new Set(
        application.emailDomains
          .map((d) => d.trim().toLowerCase().replace(/^@/, ''))
          .filter((d) => d.length >= 3 && !PUBLIC_EMAIL_PROVIDERS.has(d))
      )
    );

    if (cleanDomains.length === 0) {
      return NextResponse.json(
        { error: 'Application does not contain any valid institutional email domain.' },
        { status: 400 }
      );
    }

    const [existingSlug, conflictingDomains] = await Promise.all([
      prisma.college.findUnique({ where: { slug: application.slug } }),
      prisma.collegeEmailDomain.findMany({
        where: { domain: { in: cleanDomains } },
        select: { domain: true, college: { select: { name: true } } },
      }),
    ]);

    if (existingSlug) {
      return NextResponse.json(
        { error: `Cannot approve: slug "${application.slug}" is already in use.` },
        { status: 409 }
      );
    }

    if (conflictingDomains.length > 0) {
      return NextResponse.json(
        {
          error: `Cannot approve: domain "${conflictingDomains[0].domain}" is already registered to ${conflictingDomains[0].college.name}.`,
        },
        { status: 409 }
      );
    }

    // Action is APPROVE -> Provision College, Domains, Campus, Location, Invitation
    const result = await prisma.$transaction(async (tx) => {
      const college = await tx.college.create({
        data: {
          name: application.collegeName,
          slug: application.slug,
          institutionType: application.institutionType,
          website: application.website,
          emailDomains: cleanDomains,
          country: application.country,
          state: application.state,
          city: application.city,
          address: application.address,
          contactEmail: application.contactEmail,
          contactPhone: application.contactPhone,
          status: CollegeStatus.ACTIVE,
          domainVerificationStatus: 'VERIFIED',
          reviewNotes: validated.reviewNotes || `Approved from application by ${application.applicantName}`,
        },
      });

      for (let i = 0; i < cleanDomains.length; i++) {
        await tx.collegeEmailDomain.create({
          data: {
            collegeId: college.id,
            domain: cleanDomains[i],
            verificationStatus: DomainStatus.VERIFIED,
            verifiedAt: new Date(),
            verificationSource: `Approved college application by ${user.email}`,
            isPrimary: i === 0,
          },
        });
      }

      const campus = await tx.campus.create({
        data: {
          collegeId: college.id,
          name: application.initialCampus,
          code: 'MAIN',
          addressLabel: `${application.collegeName} - ${application.initialCampus}`,
          lostFoundDeskRoom: 'Central Lost & Found Desk',
          operatingHours: 'Mon - Fri: 8:00 AM - 5:00 PM',
          contactEmail: application.contactEmail || `contact@${cleanDomains[0]}`,
          status: 'ACTIVE',
        },
      });

      await tx.campusLocation.create({
        data: {
          campusId: campus.id,
          name: 'Main Security / Information Desk',
          building: 'Administration Building',
          locationType: 'desk',
          hasDesk: true,
          active: true,
        },
      });

      const rawToken = `inv_${crypto.randomBytes(24).toString('hex')}`;
      const invitation = await tx.collegeAdminInvitation.create({
        data: {
          collegeId: college.id,
          email: application.applicantEmail.toLowerCase(),
          token: hashInvitationToken(rawToken),
          role: UserRole.COLLEGE_ADMIN,
          invitedBy: user.email,
          status: 'PENDING',
          expiresAt: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
        },
      });

      const updatedApp = await tx.collegeApplication.update({
        where: { id },
        data: {
          status: 'APPROVED',
          reviewNotes: validated.reviewNotes || null,
          reviewedBy: user.email,
          reviewedAt: new Date(),
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: user.id,
          collegeId: college.id,
          action: 'APPROVE_COLLEGE_APPLICATION',
          resourceType: 'COLLEGE_APPLICATION',
          resourceId: application.id,
          metadata: JSON.stringify({
            collegeId: college.id,
            slug: college.slug,
            applicantEmail: application.applicantEmail,
            verifiedDomains: cleanDomains,
          }),
        },
      });

      return { college, campus, invitation, rawToken, application: updatedApp };
    });

    let emailDispatched = false;
    try {
      const inviteUrl = `${baseUrl}/auth/accept-invite?token=${encodeURIComponent(result.rawToken)}`;
      await sendAdminInvitationEmail({
        to: result.invitation.email,
        collegeName: result.college.name,
        role: result.invitation.role,
        inviteUrl,
        invitedBy: user.email,
        expiresInDays: 14,
      });
      emailDispatched = true;
    } catch (emailErr) {
      logger.warn('[PlatformAdmin] College approved but admin invitation email failed', {
        collegeId: result.college.id,
        error: emailErr instanceof Error ? emailErr.message : String(emailErr),
      });
    }

    return NextResponse.json({
      success: true,
      message: `College "${result.college.name}" approved and provisioned successfully.`,
      college: result.college,
      campus: result.campus,
      application: result.application,
      invitation: {
        id: result.invitation.id,
        email: result.invitation.email,
        role: result.invitation.role,
        status: result.invitation.status,
        expiresAt: result.invitation.expiresAt,
      },
      emailDispatched,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
