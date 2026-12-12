import { prisma } from '@/lib/db';
import { ConflictError } from '@/lib/errors';
import { College, CollegeStatus, DomainStatus, Prisma } from '@prisma/client';

export interface CollegeFilters {
  search?: string;
  state?: string;
  status?: CollegeStatus;
  skip?: number;
  limit?: number;
}

export const collegeRepository = {
  buildWhereClause(filters: CollegeFilters): Prisma.CollegeWhereInput {
    const where: Prisma.CollegeWhereInput = {
      isArchived: false,
    };
    if (filters.status) where.status = filters.status;
    if (filters.state) where.state = filters.state;
    if (filters.search && filters.search.trim().length > 0) {
      const s = filters.search.trim().slice(0, 100);
      where.OR = [
        { name: { contains: s, mode: 'insensitive' } },
        { shortName: { contains: s, mode: 'insensitive' } },
        { city: { contains: s, mode: 'insensitive' } },
        { emailDomains: { has: s.toLowerCase() } },
        { domains: { some: { domain: { contains: s, mode: 'insensitive' } } } },
      ];
    }
    return where;
  },

  async findMany(filters: CollegeFilters) {
    const where = this.buildWhereClause(filters);
    const skip = Math.max(0, filters.skip || 0);
    const take = Math.min(50, Math.max(1, filters.limit || 20));

    return prisma.college.findMany({
      where,
      select: {
        id: true,
        name: true,
        shortName: true,
        slug: true,
        emailDomains: true,
        logoUrl: true,
        city: true,
        state: true,
        country: true,
        primaryColor: true,
        status: true,
        domainVerificationStatus: true,
        institutionType: true,
        website: true,
        campuses: {
          where: { status: 'ACTIVE' },
          select: {
            id: true,
            name: true,
            code: true,
            addressLabel: true,
            lostFoundDeskRoom: true,
            operatingHours: true,
          },
        },
        domains: {
          where: { verificationStatus: DomainStatus.VERIFIED },
          select: { id: true, domain: true, verificationStatus: true, isPrimary: true },
        },
        _count: {
          select: {
            items: true,
            memberships: true,
          },
        },
      },
      orderBy: { name: 'asc' },
      skip,
      take,
    });
  },

  async count(filters: CollegeFilters): Promise<number> {
    const where = this.buildWhereClause(filters);
    return prisma.college.count({ where });
  },

  async findById(id: string) {
    return prisma.college.findFirst({
      where: { id, isArchived: false },
      include: {
        campuses: {
          where: { status: 'ACTIVE' },
          include: {
            locations: { where: { active: true } },
          },
        },
        domains: true,
        _count: {
          select: { items: true, memberships: true },
        },
      },
    });
  },

  async findBySlug(slug: string) {
    return prisma.college.findFirst({
      where: { slug, isArchived: false },
      include: {
        campuses: { where: { status: 'ACTIVE' } },
        domains: true,
      },
    });
  },

  async findByDomain(domain: string) {
    const normalized = domain.toLowerCase().trim();
    const domainRecord = await prisma.collegeEmailDomain.findFirst({
      where: {
        domain: { equals: normalized, mode: 'insensitive' },
        verificationStatus: DomainStatus.VERIFIED,
      },
      include: {
        college: {
          include: {
            campuses: { where: { status: 'ACTIVE' } },
            domains: true,
          },
        },
      },
    });

    if (
      domainRecord &&
      domainRecord.college.status === CollegeStatus.ACTIVE &&
      !domainRecord.college.isArchived
    ) {
      return domainRecord.college;
    }

    return prisma.college.findFirst({
      where: {
        emailDomains: { has: normalized },
        status: CollegeStatus.ACTIVE,
        domainVerificationStatus: 'VERIFIED',
        isArchived: false,
      },
      include: {
        campuses: { where: { status: 'ACTIVE' } },
        domains: true,
      },
    });
  },

  async addDomain(
    collegeId: string,
    domain: string,
    verificationStatus: DomainStatus = DomainStatus.PENDING_VERIFICATION,
    verificationSource?: string,
    isPrimary = false
  ) {
    const normalized = domain.toLowerCase().trim();
    const existing = await prisma.collegeEmailDomain.findUnique({
      where: { domain: normalized },
    });

    // CRITICAL SECURITY CHECK: Never allow one college to hijack another institution's domain
    if (existing && existing.collegeId !== collegeId) {
      throw new ConflictError(`Domain "${normalized}" is already registered to another institution.`);
    }

    if (existing) {
      return prisma.collegeEmailDomain.update({
        where: { id: existing.id },
        data: {
          verificationStatus,
          verifiedAt: verificationStatus === DomainStatus.VERIFIED ? new Date() : existing.verifiedAt,
          verificationSource,
          isPrimary,
        },
      });
    }

    return prisma.collegeEmailDomain.create({
      data: {
        collegeId,
        domain: normalized,
        verificationStatus,
        verifiedAt: verificationStatus === DomainStatus.VERIFIED ? new Date() : null,
        verificationSource,
        isPrimary,
      },
    });
  },

  async updateDomainStatus(domainId: string, verificationStatus: DomainStatus) {
    return prisma.collegeEmailDomain.update({
      where: { id: domainId },
      data: {
        verificationStatus,
        verifiedAt: verificationStatus === DomainStatus.VERIFIED ? new Date() : null,
      },
    });
  },

  async create(data: Prisma.CollegeCreateInput): Promise<College> {
    return prisma.college.create({ data });
  },

  async update(id: string, data: Prisma.CollegeUpdateInput): Promise<College> {
    return prisma.college.update({ where: { id }, data });
  },
};
