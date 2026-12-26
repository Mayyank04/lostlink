import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { requireAuth, requirePlatformAdmin, errorResponse } from '@/lib/auth/tenant';
import { enforceRateLimit, getClientIp } from '@/lib/auth/rateLimit';
import { PUBLIC_EMAIL_PROVIDERS } from '@/lib/college/resolve-college';
import { safeOptionalHttpUrlSchema, safeOptionalLogoUrlSchema } from '@/lib/validation/url';
import { CollegeStatus, DomainStatus, UserRole } from '@prisma/client';
import { z } from 'zod';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const domainRegex = /^[a-z0-9]+(-[a-z0-9]+)*(\.[a-z0-9]+(-[a-z0-9]+)*)+$/i;

const updateCollegeSchema = z.object({
  name: z.string().trim().min(3).optional(),
  shortName: z.string().trim().optional().nullable(),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .min(2)
    .regex(/^[a-z0-9-]+$/)
    .optional(),
  institutionType: z.string().optional(),
  website: safeOptionalHttpUrlSchema,
  emailDomains: z.array(z.string().trim().min(3)).min(1).optional(),
  city: z.string().trim().min(2).optional(),
  state: z.string().trim().min(2).optional(),
  country: z.string().trim().optional(),
  address: z.string().optional().nullable(),
  logoUrl: safeOptionalLogoUrlSchema,
  primaryColor: z.string().regex(/^#([A-Fa-f0-9]{6}|[A-Fa-f0-9]{3})$/).optional(),
  contactEmail: z.string().email().optional().or(z.literal('')),
  contactPhone: z.string().optional().nullable(),
  reviewNotes: z.string().optional().nullable(),
  status: z.nativeEnum(CollegeStatus).optional(),
});

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth(req);
    requirePlatformAdmin(user);
    const { id } = await params;

    const college = await prisma.college.findUnique({
      where: { id },
      include: {
        domains: true,
        campuses: {
          include: {
            locations: true,
            _count: { select: { items: true } },
          },
        },
        memberships: {
          where: {
            OR: [
              { role: { in: [UserRole.COLLEGE_ADMIN, UserRole.COLLEGE_MODERATOR, UserRole.CAMPUS_SECURITY] } },
              { user: { role: { in: [UserRole.COLLEGE_ADMIN, UserRole.COLLEGE_MODERATOR] } } },
            ],
          },
          include: {
            user: { select: { id: true, name: true, email: true, role: true, status: true, phone: true } },
          },
        },
        adminInvitations: {
          where: { status: 'PENDING' },
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            email: true,
            role: true,
            status: true,
            invitedBy: true,
            expiresAt: true,
            createdAt: true,
          },
        },
        _count: {
          select: {
            memberships: true,
            items: true,
            matchingJobs: true,
            campusWorkerKeys: true,
          },
        },
      },
    });

    if (!college) {
      return NextResponse.json({ error: 'College not found' }, { status: 404 });
    }

    return NextResponse.json({ success: true, college });
  } catch (error) {
    return errorResponse(error);
  }
}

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
    const validated = updateCollegeSchema.parse(body);

    const existing = await prisma.college.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: 'College not found' }, { status: 404 });
    }

    if (validated.slug && validated.slug !== existing.slug) {
      const slugConflict = await prisma.college.findUnique({
        where: { slug: validated.slug },
      });
      if (slugConflict) {
        return NextResponse.json({ error: `Slug "${validated.slug}" is already in use.` }, { status: 409 });
      }
    }

    let domainStatusOverride: string | undefined;
    let normalizedNewDomains: string[] | undefined;

    if (validated.emailDomains) {
      normalizedNewDomains = Array.from(
        new Set(validated.emailDomains.map((d) => d.trim().toLowerCase().replace(/^@/, '')))
      );

      for (const dom of normalizedNewDomains) {
        if (!domainRegex.test(dom) || PUBLIC_EMAIL_PROVIDERS.has(dom)) {
          return NextResponse.json(
            { error: `Invalid or consumer domain "${dom}". Only verified institutional domains are allowed.` },
            { status: 400 }
          );
        }
      }

      const conflictingDomains = await prisma.collegeEmailDomain.findMany({
        where: {
          domain: { in: normalizedNewDomains },
          collegeId: { not: id },
        },
        include: { college: { select: { name: true } } },
      });

      if (conflictingDomains.length > 0) {
        return NextResponse.json(
          {
            error: `Domain "${conflictingDomains[0].domain}" is already registered to ${conflictingDomains[0].college.name}.`,
          },
          { status: 409 }
        );
      }

      if (
        JSON.stringify([...normalizedNewDomains].sort()) !==
        JSON.stringify([...existing.emailDomains].sort())
      ) {
        domainStatusOverride = 'UNDER_REVIEW';
      }
    }

    const updated = await prisma.$transaction(async (tx) => {
      const col = await tx.college.update({
        where: { id },
        data: {
          name: validated.name?.trim(),
          shortName: validated.shortName !== undefined ? validated.shortName?.trim() || null : undefined,
          slug: validated.slug?.trim().toLowerCase(),
          institutionType: validated.institutionType,
          website: validated.website !== undefined ? validated.website || null : undefined,
          emailDomains: normalizedNewDomains,
          domainVerificationStatus: domainStatusOverride,
          city: validated.city?.trim(),
          state: validated.state?.trim(),
          country: validated.country?.trim(),
          address: validated.address !== undefined ? validated.address : undefined,
          logoUrl: validated.logoUrl !== undefined ? validated.logoUrl : undefined,
          primaryColor: validated.primaryColor,
          contactEmail: validated.contactEmail !== undefined ? validated.contactEmail || null : undefined,
          contactPhone: validated.contactPhone !== undefined ? validated.contactPhone : undefined,
          reviewNotes: validated.reviewNotes !== undefined ? validated.reviewNotes : undefined,
          status: validated.status,
        },
      });

      if (normalizedNewDomains) {
        await tx.collegeEmailDomain.deleteMany({
          where: {
            collegeId: id,
            domain: { notIn: normalizedNewDomains },
          },
        });

        for (let i = 0; i < normalizedNewDomains.length; i++) {
          const dom = normalizedNewDomains[i];
          await tx.collegeEmailDomain.upsert({
            where: { domain: dom },
            update: {
              isPrimary: i === 0,
              ...(domainStatusOverride
                ? { verificationStatus: DomainStatus.PENDING_VERIFICATION, verifiedAt: null }
                : {}),
            },
            create: {
              collegeId: id,
              domain: dom,
              verificationStatus: DomainStatus.PENDING_VERIFICATION,
              verificationSource: `Added by ${user.email}`,
              isPrimary: i === 0,
            },
          });
        }
      }

      await tx.auditLog.create({
        data: {
          actorId: user.id,
          collegeId: col.id,
          action: domainStatusOverride ? 'COLLEGE_DOMAINS_MODIFIED_UNDER_REVIEW' : 'UPDATE_COLLEGE',
          resourceType: 'COLLEGE',
          resourceId: col.id,
          metadata: JSON.stringify({
            changes: validated,
            domainStatusChanged: domainStatusOverride || null,
            updatedBy: user.email,
            timestamp: new Date().toISOString(),
          }),
        },
      });

      return col;
    });

    return NextResponse.json({
      success: true,
      message: 'College updated successfully',
      college: updated,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
