import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { generateSlug } from '@/lib/utils/slug';
import { isPublicEmailProvider } from '@/lib/college/resolve-college';
import { checkDistributedRateLimit, getClientIp } from '@/lib/auth/rateLimit';
import { validateSafeUrl } from '@/lib/security/ssrf';
import { isMultiUniversityEnabled } from '@/lib/config/institution';
import { verifyTurnstileToken } from '@/lib/security/turnstile';
import { z } from 'zod';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const DOMAIN_REGEX = /^[a-z0-9]+(-[a-z0-9]+)*(\.[a-z0-9]+(-[a-z0-9]+)*)+$/i;

const requestCollegeSchema = z.object({
  collegeName: z.string().trim().min(3, 'College name must be at least 3 characters').max(160),
  shortName: z.string().trim().max(40).optional().nullable(),
  country: z.string().trim().min(2, 'Country is required').max(80),
  state: z.string().trim().min(1, 'State or region is required').max(80),
  city: z.string().trim().min(2, 'City is required').max(80),
  website: z.string().trim().max(255).optional().or(z.literal('')),
  domain: z.string().trim().toLowerCase().max(120).optional().or(z.literal('')),
  contactEmail: z.string().trim().email('Invalid contact email format').max(160).optional().or(z.literal('')),
  applicantName: z.string().trim().min(2, 'Your name is required').max(120),
  applicantEmail: z.string().trim().email('A valid email address is required').max(160).toLowerCase(),
  applicantRole: z.string().trim().max(80).optional(),
  notes: z.string().trim().max(1000).optional().nullable(),
});

export async function POST(req: NextRequest) {
  try {
    if (!isMultiUniversityEnabled()) {
      return NextResponse.json(
        {
          error:
            'Public multi-university onboarding is paused during the initial IILM University launch. Contact support@lostlink.cv for institutional inquiries.',
          code: 'MULTI_UNIVERSITY_DISABLED',
        },
        { status: 403 }
      );
    }

    const ip = getClientIp(req);
    const rate = await checkDistributedRateLimit(`college-request:${ip}`, 5, 15 * 60 * 1000);
    if (!rate.allowed) {
      return NextResponse.json(
        {
          error: rate.unavailable
            ? 'Application service temporarily unavailable. Please try again shortly.'
            : 'Too many institution requests. Please wait 15 minutes before submitting another.',
        },
        { status: rate.unavailable ? 503 : 429 }
      );
    }

    const body = await req.json().catch(() => null);
    const turnstile = await verifyTurnstileToken(body?.turnstileToken, ip);
    if (!turnstile.verified) {
      return NextResponse.json(
        { error: turnstile.error || 'Human verification check failed.' },
        { status: 400 }
      );
    }

    const parsed = requestCollegeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Validation failed' },
        { status: 400 }
      );
    }

    const validated = parsed.data;

    // Validate website scheme against XSS/SSRF
    let safeWebsite: string | null = null;
    if (validated.website) {
      const urlCheck = validateSafeUrl(validated.website, { allowedProtocols: ['https:', 'http:'] });
      if (!urlCheck.safe) {
        return NextResponse.json(
          { error: 'Please provide a valid public http(s) institutional website URL.' },
          { status: 400 }
        );
      }
      safeWebsite = urlCheck.normalizedUrl || null;
    }

    const slug = generateSlug(validated.shortName || validated.collegeName);
    if (!slug || slug.length < 2) {
      return NextResponse.json(
        { error: 'Could not generate a valid identifier for this institution name.' },
        { status: 400 }
      );
    }

    const existingCollege = await prisma.college.findUnique({
      where: { slug },
      select: { name: true, city: true, state: true, isArchived: true },
    });
    if (existingCollege && !existingCollege.isArchived) {
      return NextResponse.json(
        {
          error: `This institution is already listed as "${existingCollege.name}" in ${existingCollege.city}, ${existingCollege.state}.`,
        },
        { status: 409 }
      );
    }

    const existingApp = await prisma.collegeApplication.findUnique({
      where: { slug },
    });

    if (existingApp && existingApp.status === 'PENDING') {
      return NextResponse.json(
        {
          message: `An onboarding application for "${validated.collegeName}" is already under review by platform administrators.`,
          alreadyPending: true,
        },
        { status: 200 }
      );
    }

    const emailDomains: string[] = [];
    if (validated.domain) {
      const cleanDomain = validated.domain.replace(/^@/, '').toLowerCase();
      if (!DOMAIN_REGEX.test(cleanDomain) || isPublicEmailProvider(cleanDomain)) {
        return NextResponse.json(
          { error: 'Please provide a valid official institutional domain (not a consumer email provider).' },
          { status: 400 }
        );
      }
      const takenDomain = await prisma.collegeEmailDomain.findFirst({
        where: { domain: { equals: cleanDomain, mode: 'insensitive' } },
        select: { id: true },
      });
      if (takenDomain) {
        return NextResponse.json(
          { error: `The domain "${cleanDomain}" is already registered with an existing institution.` },
          { status: 409 }
        );
      }
      emailDomains.push(cleanDomain);
    } else if (validated.applicantEmail.includes('@')) {
      const extracted = validated.applicantEmail.split('@')[1].toLowerCase();
      if (DOMAIN_REGEX.test(extracted) && !isPublicEmailProvider(extracted)) {
        emailDomains.push(extracted);
      }
    }

    // Re-open rejected application cleanly instead of crashing on unique slug
    const application = existingApp
      ? await prisma.collegeApplication.update({
          where: { id: existingApp.id },
          data: {
            collegeName: validated.collegeName,
            website: safeWebsite,
            emailDomains,
            country: validated.country,
            state: validated.state,
            city: validated.city,
            contactEmail: validated.contactEmail || null,
            applicantName: validated.applicantName,
            applicantEmail: validated.applicantEmail,
            applicantRole: validated.applicantRole || 'Institution Representative',
            notes: validated.notes || null,
            status: 'PENDING',
            reviewNotes: null,
            reviewedBy: null,
            reviewedAt: null,
          },
        })
      : await prisma.collegeApplication.create({
          data: {
            collegeName: validated.collegeName,
            slug,
            institutionType: 'University',
            website: safeWebsite,
            emailDomains,
            country: validated.country,
            state: validated.state,
            city: validated.city,
            contactEmail: validated.contactEmail || null,
            initialCampus: 'Main Campus',
            applicantName: validated.applicantName,
            applicantEmail: validated.applicantEmail,
            applicantRole: validated.applicantRole || 'Institution Representative',
            notes: validated.notes || null,
            status: 'PENDING',
          },
        });

    await prisma.auditLog
      .create({
        data: {
          action: 'SUBMIT_COLLEGE_REQUEST',
          resourceType: 'COLLEGE_APPLICATION',
          resourceId: application.id,
          ipAddress: ip,
          metadata: JSON.stringify({
            collegeName: application.collegeName,
            slug: application.slug,
            city: application.city,
            state: application.state,
            country: application.country,
          }),
        },
      })
      .catch(() => {});

    return NextResponse.json(
      {
        success: true,
        message: `Your request to onboard "${validated.collegeName}" has been submitted for verification.`,
        application: {
          id: application.id,
          collegeName: application.collegeName,
          slug: application.slug,
          status: application.status,
        },
      },
      { status: 201 }
    );
  } catch (error) {
    console.error('Error submitting college request:', error);
    return NextResponse.json(
      { error: 'An unexpected error occurred while submitting your college request.' },
      { status: 500 }
    );
  }
}
