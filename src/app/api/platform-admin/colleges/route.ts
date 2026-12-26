import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { prisma } from '@/lib/db';
import { requireAuth, requirePlatformAdmin, errorResponse } from '@/lib/auth/tenant';
import { enforceRateLimit, getClientIp } from '@/lib/auth/rateLimit';
import { PUBLIC_EMAIL_PROVIDERS } from '@/lib/college/resolve-college';
import { getAppBaseUrl } from '@/lib/config/env';
import { sendAdminInvitationEmail } from '@/lib/email/provider';
import { hashInvitationToken } from '@/lib/auth/invitation';
import { syncUserHighestStaffRole } from '@/lib/auth/session';
import { safeOptionalHttpUrlSchema, safeOptionalLogoUrlSchema } from '@/lib/validation/url';
import { logger } from '@/lib/logger';
import { CollegeStatus, UserRole, MembershipStatus, DomainStatus } from '@prisma/client';
import { z } from 'zod';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const domainRegex = /^[a-z0-9]+(-[a-z0-9]+)*(\.[a-z0-9]+(-[a-z0-9]+)*)+$/i;

const createCollegeSchema = z.object({
  name: z.string().trim().min(3, 'College name must be at least 3 characters'),
  shortName: z.string().trim().optional().nullable(),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .min(2, 'Slug must be at least 2 characters')
    .regex(
      /^[a-z0-9]+(-[a-z0-9]+)*$/,
      'Slug must only contain lowercase alphanumeric characters and single hyphens'
    ),
  institutionType: z.string().default('University'),
  website: safeOptionalHttpUrlSchema,
  emailDomains: z
    .array(
      z
        .string()
        .trim()
        .toLowerCase()
        .refine((val) => !val.includes('@'), {
          message: 'Approved email domains must be domain names only (e.g. "iilm.edu"), not full email addresses',
        })
        .refine((val) => domainRegex.test(val), {
          message: 'Must be a valid domain format without protocol or @ (e.g. "iilm.edu" or "students.iilm.edu")',
        })
        .refine((val) => !PUBLIC_EMAIL_PROVIDERS.has(val), {
          message: 'Public consumer email domains (such as gmail.com) cannot be registered as institutional domains',
        })
    )
    .min(1, 'At least one institutional email domain is required'),
  city: z.string().trim().min(2, 'City is required'),
  state: z.string().trim().min(2, 'State/Province is required'),
  country: z.string().default('United States'),
  address: z.string().optional().nullable(),
  logoUrl: safeOptionalLogoUrlSchema,
  primaryColor: z
    .string()
    .regex(/^#([A-Fa-f0-9]{6}|[A-Fa-f0-9]{3})$/, 'Must be a valid hex color')
    .default('#0F766E'),
  contactEmail: z.string().email('Valid contact email required').optional().or(z.literal('')),
  contactPhone: z.string().optional().nullable(),
  initialCampus: z
    .union([
      z.string(),
      z.object({
        name: z.string().optional(),
        code: z.string().optional(),
        addressLabel: z.string().optional(),
        initialLocationName: z.string().optional(),
      }),
    ])
    .optional()
    .default('Main Campus'),
  status: z.nativeEnum(CollegeStatus).default(CollegeStatus.PENDING),
  domainVerificationStatus: z.enum(['PENDING', 'UNDER_REVIEW', 'VERIFIED', 'REJECTED']).default('PENDING'),
  adminEmail: z.string().email('Invalid administrator email format').optional().or(z.literal('')),
  collegeAdmin: z
    .object({
      email: z.string().email('Invalid administrator email format'),
      name: z.string().optional(),
    })
    .optional(),
  reviewNotes: z.string().optional().nullable(),
});

export async function GET(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    requirePlatformAdmin(user);

    const { searchParams } = new URL(req.url);
    const search = searchParams.get('search') || '';
    const status = searchParams.get('status');
    const country = searchParams.get('country');
    const state = searchParams.get('state');
    const city = searchParams.get('city');
    const institutionType = searchParams.get('institutionType');
    const domainVerificationStatus = searchParams.get('domainVerificationStatus');
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(searchParams.get('limit') || '20', 10) || 20));
    const skip = (page - 1) * limit;

    const where: Record<string, unknown> = { isArchived: false };
    if (status && status !== 'ALL') {
      if (!Object.values(CollegeStatus).includes(status as CollegeStatus)) {
        return NextResponse.json({ error: `Invalid college status filter: ${status}` }, { status: 400 });
      }
      where.status = status as CollegeStatus;
    }
    if (domainVerificationStatus && domainVerificationStatus !== 'ALL') {
      where.domainVerificationStatus = { equals: domainVerificationStatus, mode: 'insensitive' };
    }
    if (country && country !== 'ALL') {
      where.country = { equals: country, mode: 'insensitive' };
    }
    if (state && state !== 'ALL') {
      where.state = { equals: state, mode: 'insensitive' };
    }
    if (city && city !== 'ALL') {
      where.city = { equals: city, mode: 'insensitive' };
    }
    if (institutionType && institutionType !== 'ALL') {
      where.institutionType = { equals: institutionType, mode: 'insensitive' };
    }
    if (search) {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { shortName: { contains: search, mode: 'insensitive' } },
        { slug: { contains: search, mode: 'insensitive' } },
        { city: { contains: search, mode: 'insensitive' } },
        { state: { contains: search, mode: 'insensitive' } },
      ];
    }

    const [total, colleges] = await Promise.all([
      prisma.college.count({ where }),
      prisma.college.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          domains: true,
          _count: {
            select: {
              campuses: true,
              memberships: true,
              items: true,
            },
          },
          campuses: {
            take: 3,
            select: { id: true, name: true, code: true },
          },
          memberships: {
            where: {
              OR: [
                { role: { in: [UserRole.COLLEGE_ADMIN, UserRole.COLLEGE_MODERATOR, UserRole.CAMPUS_SECURITY] } },
                { user: { role: { in: [UserRole.COLLEGE_ADMIN, UserRole.COLLEGE_MODERATOR] } } },
              ],
            },
            take: 8,
            include: {
              user: {
                select: { id: true, name: true, email: true, role: true, status: true },
              },
            },
          },
        },
      }),
    ]);

    return NextResponse.json({
      success: true,
      colleges,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    requirePlatformAdmin(user);
    const rateLimited = await enforceRateLimit(
      `admin-mutate:${user.id}:${getClientIp(req)}`,
      60,
      5 * 60 * 1000
    );
    if (rateLimited) return rateLimited;

    const body = await req.json();
    const validated = createCollegeSchema.parse(body);

    const slug = validated.slug.trim().toLowerCase();
    const emailDomains = Array.from(
      new Set(validated.emailDomains.map((d) => d.trim().toLowerCase().replace(/^@/, '')))
    );

    const [existingSlug, existingDomains] = await Promise.all([
      prisma.college.findUnique({ where: { slug } }),
      prisma.collegeEmailDomain.findMany({
        where: { domain: { in: emailDomains } },
        include: { college: { select: { name: true } } },
      }),
    ]);

    if (existingSlug) {
      return NextResponse.json(
        { error: `A college with slug "${slug}" already exists. Please choose a unique identifier.` },
        { status: 409 }
      );
    }

    if (existingDomains.length > 0) {
      return NextResponse.json(
        {
          error: `Domain "${existingDomains[0].domain}" is already registered to ${existingDomains[0].college.name}.`,
        },
        { status: 409 }
      );
    }

    const result = await prisma.$transaction(async (tx) => {
      const college = await tx.college.create({
        data: {
          name: validated.name.trim(),
          shortName: validated.shortName?.trim() || null,
          slug,
          institutionType: validated.institutionType,
          website: validated.website || null,
          emailDomains,
          city: validated.city.trim(),
          state: validated.state.trim(),
          country: validated.country.trim(),
          address: validated.address || null,
          logoUrl: validated.logoUrl || null,
          primaryColor: validated.primaryColor,
          contactEmail: validated.contactEmail || null,
          contactPhone: validated.contactPhone || null,
          status: validated.status,
          domainVerificationStatus: validated.domainVerificationStatus,
          reviewNotes: validated.reviewNotes || null,
        },
      });

      const domainStatus =
        validated.domainVerificationStatus === 'VERIFIED'
          ? DomainStatus.VERIFIED
          : validated.domainVerificationStatus === 'REJECTED'
          ? DomainStatus.REJECTED
          : DomainStatus.PENDING_VERIFICATION;

      for (let i = 0; i < emailDomains.length; i++) {
        await tx.collegeEmailDomain.create({
          data: {
            collegeId: college.id,
            domain: emailDomains[i],
            verificationStatus: domainStatus,
            verifiedAt: domainStatus === DomainStatus.VERIFIED ? new Date() : null,
            verificationSource: 'Provisioned by Platform Administrator',
            isPrimary: i === 0,
          },
        });
      }

      const initialCampusObj = typeof validated.initialCampus === 'object' ? validated.initialCampus : null;
      const campusName =
        initialCampusObj?.name ||
        (typeof validated.initialCampus === 'string' ? validated.initialCampus : 'Main Campus');
      const campusCode = initialCampusObj?.code || 'MAIN';
      const addressLabel = initialCampusObj?.addressLabel || `${validated.name} - ${campusName}`;
      const locationName =
        initialCampusObj?.initialLocationName || 'Main Security Office & Lost/Found Desk';

      const campus = await tx.campus.create({
        data: {
          collegeId: college.id,
          name: campusName.trim(),
          code: campusCode.trim().toUpperCase(),
          addressLabel: addressLabel.trim(),
          lostFoundDeskRoom: 'Central Security / Information Desk',
          operatingHours: 'Mon - Fri: 8:00 AM - 5:00 PM',
          contactEmail: validated.contactEmail || `lostfound@${emailDomains[0]}`,
          status: 'ACTIVE',
        },
      });

      await tx.campusLocation.create({
        data: {
          campusId: campus.id,
          name: locationName.trim(),
          building: 'Administration Hall',
          floorLabel: 'Ground Floor',
          locationType: 'desk',
          hasDesk: true,
          active: true,
        },
      });

      let assignedAdmin: { id: string; email: string; name: string } | null = null;
      let createdInvitation: { email: string; token: string; role: UserRole } | null = null;
      const targetAdminEmail = validated.adminEmail || validated.collegeAdmin?.email;

      if (targetAdminEmail) {
        const adminEmail = targetAdminEmail.trim().toLowerCase();
        let targetUser = await tx.user.findUnique({ where: { email: adminEmail } });

        if (targetUser) {
          await tx.collegeMembership.upsert({
            where: { userId_collegeId: { userId: targetUser.id, collegeId: college.id } },
            update: {
              role: UserRole.COLLEGE_ADMIN,
              status: MembershipStatus.VERIFIED,
              verifiedBy: user.email,
              verifiedAt: new Date(),
            },
            create: {
              userId: targetUser.id,
              collegeId: college.id,
              role: UserRole.COLLEGE_ADMIN,
              status: MembershipStatus.VERIFIED,
              verifiedBy: user.email,
              verifiedAt: new Date(),
              verificationMethod: 'SUPER_ADMIN_ASSIGNMENT',
            },
          });

          await syncUserHighestStaffRole(tx, targetUser.id);
          await tx.session.deleteMany({ where: { userId: targetUser.id } });

          assignedAdmin = { id: targetUser.id, email: targetUser.email, name: targetUser.name };
        } else {
          const rawToken = `inv_${crypto.randomBytes(24).toString('hex')}`;
          await tx.collegeAdminInvitation.create({
            data: {
              collegeId: college.id,
              email: adminEmail,
              token: hashInvitationToken(rawToken),
              role: UserRole.COLLEGE_ADMIN,
              invitedBy: user.email,
              status: 'PENDING',
              expiresAt: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
            },
          });
          createdInvitation = { email: adminEmail, token: rawToken, role: UserRole.COLLEGE_ADMIN };
        }
      }

      await tx.auditLog.create({
        data: {
          actorId: user.id,
          collegeId: college.id,
          action: 'CREATE_COLLEGE',
          resourceType: 'COLLEGE',
          resourceId: college.id,
          metadata: JSON.stringify({
            collegeName: college.name,
            slug: college.slug,
            emailDomains: college.emailDomains,
            initialCampus: campus.name,
            assignedAdmin,
            invitedAdminEmail: createdInvitation?.email || null,
            timestamp: new Date().toISOString(),
          }),
        },
      });

      return { college, campus, assignedAdmin, createdInvitation };
    });

    let emailDispatched = false;
    if (result.createdInvitation) {
      try {
        const baseUrl = getAppBaseUrl(req);
        const inviteUrl = `${baseUrl}/auth/accept-invite?token=${encodeURIComponent(result.createdInvitation.token)}`;
        await sendAdminInvitationEmail({
          to: result.createdInvitation.email,
          collegeName: result.college.name,
          role: result.createdInvitation.role,
          inviteUrl,
          invitedBy: user.email,
          expiresInDays: 14,
        });
        emailDispatched = true;
      } catch (emailErr) {
        logger.warn('[PlatformAdmin] College created but invitation email dispatch failed', {
          collegeId: result.college.id,
          error: emailErr instanceof Error ? emailErr.message : String(emailErr),
        });
      }
    }

    return NextResponse.json(
      {
        success: true,
        message: `College "${result.college.name}" created successfully`,
        college: result.college,
        campus: result.campus,
        assignedAdmin: result.assignedAdmin,
        emailDispatched,
      },
      { status: 201 }
    );
  } catch (error: unknown) {
    if (error && typeof error === 'object' && 'code' in error && (error as { code?: string }).code === 'P2002') {
      return NextResponse.json(
        { error: 'An institution with this slug or domain already exists. Please choose unique values.' },
        { status: 409 }
      );
    }
    return errorResponse(error);
  }
}
