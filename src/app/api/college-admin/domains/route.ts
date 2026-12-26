import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import {
  requireAuth,
  resolveAuthorizedAdminCollegeId,
  resolveAuthorizedStrictCollegeId,
  errorResponse,
  AuthError,
} from '@/lib/auth/tenant';
import { PUBLIC_EMAIL_PROVIDERS } from '@/lib/college/resolve-college';
import { enforceRateLimit, getClientIp } from '@/lib/auth/rateLimit';
import { DomainStatus } from '@prisma/client';
import { z } from 'zod';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const DOMAIN_REGEX = /^[a-z0-9]+(-[a-z0-9]+)*(\.[a-z0-9]+(-[a-z0-9]+)*)+$/i;

const requestDomainSchema = z.object({
  collegeId: z.string().optional(),
  domain: z
    .string()
    .trim()
    .toLowerCase()
    .transform((d) => d.replace(/^@/, ''))
    .refine((d) => !d.includes('@') && DOMAIN_REGEX.test(d), {
      message: 'Enter a valid domain name only (e.g. "iilm.edu" or "students.iilm.edu").',
    })
    .refine((d) => !PUBLIC_EMAIL_PROVIDERS.has(d), {
      message: 'Consumer email providers cannot be registered as institutional domains.',
    }),
  verificationSource: z
    .string()
    .trim()
    .min(5, 'Include an IT confirmation note or reference.')
    .max(300),
});

export async function GET(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    const { searchParams } = new URL(req.url);

    let collegeId = resolveAuthorizedAdminCollegeId(user, searchParams.get('collegeId'));
    if (!collegeId) {
      const first = await prisma.college.findFirst({
        where: { isArchived: false },
        orderBy: { createdAt: 'asc' },
        select: { id: true },
      });
      if (!first) throw new AuthError('No institution found.', 404);
      collegeId = first.id;
    }

    const college = await prisma.college.findUnique({
      where: { id: collegeId },
      select: {
        id: true,
        name: true,
        slug: true,
        domainVerificationStatus: true,
        pendingDomains: true,
        domains: {
          orderBy: [{ isPrimary: 'desc' }, { domain: 'asc' }],
        },
      },
    });

    if (!college) {
      return NextResponse.json({ error: 'Institution not found' }, { status: 404 });
    }

    return NextResponse.json({
      success: true,
      collegeId: college.id,
      collegeName: college.name,
      domainVerificationStatus: college.domainVerificationStatus,
      approvedDomainsCount: college.domains.filter(
        (d) => d.verificationStatus === DomainStatus.VERIFIED
      ).length,
      domains: college.domains,
    });
  } catch (error) {
    return errorResponse(error);
  }
}

/**
 * POST /api/college-admin/domains
 * Allows a strict COLLEGE_ADMIN to submit a candidate institutional domain for Platform Admin
 * verification. Never self-approves a domain as VERIFIED.
 */
export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    const rateLimited = await enforceRateLimit(
      `admin-mutate:${user.id}:${getClientIp(req)}`,
      60,
      5 * 60 * 1000
    );
    if (rateLimited) return rateLimited;

    const body = await req.json().catch(() => null);
    const parsed = requestDomainSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid domain request.' },
        { status: 400 }
      );
    }

    const collegeId = resolveAuthorizedStrictCollegeId(user, parsed.data.collegeId);
    if (!collegeId) {
      throw new AuthError('collegeId is required.', 400);
    }

    const { domain, verificationSource } = parsed.data;

    const existingOwner = await prisma.collegeEmailDomain.findUnique({
      where: { domain },
      include: { college: { select: { name: true } } },
    });
    if (existingOwner && existingOwner.collegeId !== collegeId) {
      return NextResponse.json(
        { error: `Domain "${domain}" is already registered to another institution.` },
        { status: 409 }
      );
    }
    if (existingOwner && existingOwner.collegeId === collegeId) {
      return NextResponse.json(
        {
          error: `Domain "${domain}" is already listed with status ${existingOwner.verificationStatus}.`,
        },
        { status: 409 }
      );
    }

    const created = await prisma.$transaction(async (tx) => {
      const col = await tx.college.findUnique({
        where: { id: collegeId },
        select: { pendingDomains: true },
      });

      const nextPending = Array.from(new Set([...(col?.pendingDomains || []), domain]));
      await tx.college.update({
        where: { id: collegeId },
        data: { pendingDomains: nextPending },
      });

      const dom = await tx.collegeEmailDomain.create({
        data: {
          collegeId,
          domain,
          verificationStatus: DomainStatus.PENDING_VERIFICATION,
          verificationSource: `Submitted by ${user.email}: ${verificationSource}`,
          isPrimary: false,
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: user.id,
          collegeId,
          action: 'REQUEST_COLLEGE_DOMAIN',
          resourceType: 'CollegeEmailDomain',
          resourceId: dom.id,
          metadata: JSON.stringify({ domain, verificationSource }),
        },
      });

      return dom;
    });

    return NextResponse.json(
      {
        success: true,
        message: `Domain "${domain}" submitted for Platform Administrator verification.`,
        domain: created,
      },
      { status: 201 }
    );
  } catch (error) {
    return errorResponse(error);
  }
}
