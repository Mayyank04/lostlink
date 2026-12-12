import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { checkDistributedRateLimit, getClientIp } from '@/lib/auth/rateLimit';
import { CollegeStatus, ItemStatus, MembershipStatus } from '@prisma/client';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const rate = await checkDistributedRateLimit(`college-search:${ip}`, 60, 60 * 1000, {
      failClosed: false,
    });
    if (!rate.allowed) {
      return NextResponse.json({ error: 'Too many requests. Please slow down.' }, { status: 429 });
    }

    const { searchParams } = new URL(req.url);
    const q = (searchParams.get('q')?.trim() || '').slice(0, 100);
    const country = (searchParams.get('country')?.trim() || '').slice(0, 80);
    const state = (searchParams.get('state')?.trim() || '').slice(0, 80);
    const city = (searchParams.get('city')?.trim() || '').slice(0, 80);
    const id = searchParams.get('id')?.trim() || '';
    const slug = searchParams.get('slug')?.trim() || '';
    const sort = searchParams.get('sort')?.trim() || 'name_asc';
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(searchParams.get('limit') || '12', 10) || 12));
    const skip = (page - 1) * limit;

    const where: Record<string, any> = {
      status: CollegeStatus.ACTIVE,
      isArchived: false,
    };

    if (id) where.id = id;
    if (slug) where.slug = { equals: slug, mode: 'insensitive' };

    if (country && country !== 'ALL') {
      where.country = { equals: country, mode: 'insensitive' };
    }
    if (state && state !== 'ALL') {
      where.state = { equals: state, mode: 'insensitive' };
    }
    if (city && city !== 'ALL') {
      where.city = { equals: city, mode: 'insensitive' };
    }

    if (q) {
      where.OR = [
        { name: { contains: q, mode: 'insensitive' } },
        { shortName: { contains: q, mode: 'insensitive' } },
        { slug: { contains: q, mode: 'insensitive' } },
        { city: { contains: q, mode: 'insensitive' } },
        { state: { contains: q, mode: 'insensitive' } },
      ];
    }

    let orderBy: Record<string, any> = { name: 'asc' };
    if (sort === 'name_desc') {
      orderBy = { name: 'desc' };
    } else if (sort === 'newest') {
      orderBy = { createdAt: 'desc' };
    } else if (sort === 'popular') {
      orderBy = { memberships: { _count: 'desc' } };
    }

    const [total, colleges] = await Promise.all([
      prisma.college.count({ where }),
      prisma.college.findMany({
        where,
        skip,
        take: limit,
        orderBy,
        select: {
          id: true,
          name: true,
          shortName: true,
          slug: true,
          logoUrl: true,
          city: true,
          state: true,
          country: true,
          primaryColor: true,
          institutionType: true,
          website: true,
          emailDomains: true,
          domainVerificationStatus: true,
          status: true,
          createdAt: true,
          campuses: {
            where: { status: 'ACTIVE' },
            select: {
              id: true,
              name: true,
              code: true,
              addressLabel: true,
              lostFoundDeskRoom: true,
            },
          },
          _count: {
            select: {
              items: { where: { status: ItemStatus.OPEN, isArchived: false } },
              memberships: { where: { status: MembershipStatus.VERIFIED } },
            },
          },
        },
      }),
    ]);

    const formatted = colleges.map((c) => ({
      id: c.id,
      name: c.name,
      shortName: c.shortName || null,
      slug: c.slug,
      logoUrl: c.logoUrl,
      city: c.city,
      state: c.state,
      country: c.country,
      primaryColor: c.primaryColor || '#0F766E',
      institutionType: c.institutionType || 'University',
      website: c.website,
      domain: c.emailDomains[0] || '',
      emailDomains: c.emailDomains,
      domainVerificationStatus: c.domainVerificationStatus,
      isVerified: c.domainVerificationStatus === 'VERIFIED',
      campuses: c.campuses,
      stats: {
        activeItems: c._count.items,
        activeMembers: c._count.memberships,
      },
    }));

    const totalPages = Math.ceil(total / limit) || 1;

    return NextResponse.json({
      success: true,
      colleges: formatted,
      pagination: {
        total,
        page,
        limit,
        totalPages,
        hasNextPage: page < totalPages,
        hasPrevPage: page > 1,
      },
      filters: {
        q,
        slug: slug || null,
        country: country || null,
        state: state || null,
        city: city || null,
        sort,
      },
    });
  } catch (error) {
    console.error('Error in /api/colleges/search:', error);
    return NextResponse.json(
      { error: 'Failed to search colleges directory' },
      { status: 500 }
    );
  }
}
