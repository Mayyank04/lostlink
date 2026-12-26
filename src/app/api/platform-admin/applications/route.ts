import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { requireAuth, requirePlatformAdmin, errorResponse } from '@/lib/auth/tenant';
import { enforceRateLimit, getClientIp } from '@/lib/auth/rateLimit';
import { PUBLIC_EMAIL_PROVIDERS } from '@/lib/college/resolve-college';
import { safeOptionalHttpUrlSchema } from '@/lib/validation/url';
import { z } from 'zod';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const domainRegex = /^[a-z0-9]+(-[a-z0-9]+)*(\.[a-z0-9]+(-[a-z0-9]+)*)+$/i;

const applicationSchema = z.object({
  collegeName: z.string().trim().min(3),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .min(2)
    .regex(/^[a-z0-9-]+$/),
  institutionType: z.string().default('University'),
  website: safeOptionalHttpUrlSchema,
  emailDomains: z.array(z.string().trim().min(3)).min(1),
  country: z.string().default('United States'),
  state: z.string().trim().min(2),
  city: z.string().trim().min(2),
  address: z.string().optional().nullable(),
  contactEmail: z.string().email().optional().or(z.literal('')),
  contactPhone: z.string().optional().nullable(),
  initialCampus: z.string().default('Main Campus'),
  applicantName: z.string().trim().min(2),
  applicantEmail: z.string().email(),
  applicantRole: z.string().trim().min(2),
  notes: z.string().optional().nullable(),
});

export async function GET(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    requirePlatformAdmin(user);

    const { searchParams } = new URL(req.url);
    const status = searchParams.get('status');

    const where: Record<string, unknown> = {};
    if (status && status !== 'ALL') {
      if (!['PENDING', 'APPROVED', 'REJECTED'].includes(status)) {
        return NextResponse.json(
          { error: `Invalid application status filter: ${status}` },
          { status: 400 }
        );
      }
      where.status = status;
    }

    const applications = await prisma.collegeApplication.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 100,
    });

    return NextResponse.json({ success: true, applications });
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
    const validated = applicationSchema.parse(body);

    const slug = validated.slug.trim().toLowerCase();
    const emailDomains = Array.from(
      new Set(validated.emailDomains.map((d) => d.trim().toLowerCase().replace(/^@/, '')))
    );

    for (const dom of emailDomains) {
      if (!domainRegex.test(dom) || PUBLIC_EMAIL_PROVIDERS.has(dom)) {
        return NextResponse.json(
          { error: `Invalid or consumer email domain "${dom}". Only institutional domains are permitted.` },
          { status: 400 }
        );
      }
    }

    const existingCollege = await prisma.college.findUnique({ where: { slug } });
    if (existingCollege) {
      return NextResponse.json(
        { error: `An institution with slug "${slug}" already exists.` },
        { status: 409 }
      );
    }

    const application = await prisma.collegeApplication.create({
      data: {
        collegeName: validated.collegeName.trim(),
        slug,
        institutionType: validated.institutionType,
        website: validated.website || null,
        emailDomains,
        country: validated.country.trim(),
        state: validated.state.trim(),
        city: validated.city.trim(),
        address: validated.address || null,
        contactEmail: validated.contactEmail || null,
        contactPhone: validated.contactPhone || null,
        initialCampus: validated.initialCampus.trim(),
        applicantName: validated.applicantName.trim(),
        applicantEmail: validated.applicantEmail.trim().toLowerCase(),
        applicantRole: validated.applicantRole.trim(),
        notes: validated.notes || null,
        status: 'PENDING',
      },
    });

    await prisma.auditLog.create({
      data: {
        actorId: user.id,
        action: 'CREATE_COLLEGE_APPLICATION',
        resourceType: 'COLLEGE_APPLICATION',
        resourceId: application.id,
        metadata: JSON.stringify({ slug, emailDomains }),
      },
    });

    return NextResponse.json(
      {
        success: true,
        message: 'College application recorded successfully.',
        application,
      },
      { status: 201 }
    );
  } catch (error) {
    return errorResponse(error);
  }
}
