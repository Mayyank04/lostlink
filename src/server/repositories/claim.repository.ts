import { prisma } from '@/lib/db';
import { Claim, ClaimStatus, Prisma } from '@prisma/client';

export interface ClaimFilters {
  collegeId?: string;
  collegeIds?: string[];
  claimantId?: string;
  itemId?: string;
  status?: ClaimStatus;
  skip?: number;
  limit?: number;
}

export const claimRepository = {
  buildWhereClause(filters: ClaimFilters): Prisma.ClaimWhereInput {
    const where: Prisma.ClaimWhereInput = {};
    if (filters.claimantId) where.claimantId = filters.claimantId;
    if (filters.itemId) where.itemId = filters.itemId;
    if (filters.status) where.status = filters.status;
    if (filters.collegeIds && filters.collegeIds.length > 0) {
      where.item = { collegeId: { in: filters.collegeIds } };
    } else if (filters.collegeId) {
      where.item = { collegeId: filters.collegeId };
    }
    return where;
  },

  async findMany(filters: ClaimFilters) {
    const where = this.buildWhereClause(filters);
    const skip = Math.max(0, filters.skip || 0);
    const take = Math.min(100, Math.max(1, filters.limit || 20));

    return prisma.claim.findMany({
      where,
      include: {
        item: {
          include: {
            college: { select: { id: true, name: true, slug: true } },
            campus: { select: { id: true, name: true, code: true } },
            images: {
              where: { visibility: 'PUBLIC' },
              select: { id: true, url: true },
              take: 1,
            },
          },
        },
        claimant: { select: { id: true, name: true } },
        handoverChallenge: {
          select: {
            id: true,
            status: true,
            expiresAt: true,
            handoverLocation: true,
            confirmedAt: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      skip,
      take,
    });
  },

  async count(filters: ClaimFilters): Promise<number> {
    const where = this.buildWhereClause(filters);
    return prisma.claim.count({ where });
  },

  async findById(id: string) {
    return prisma.claim.findUnique({
      where: { id },
      include: {
        item: {
          include: {
            college: { select: { id: true, name: true, slug: true, status: true } },
            campus: { select: { id: true, name: true, code: true, lostFoundDeskRoom: true } },
            reporter: { select: { id: true, name: true } },
            images: {
              where: { visibility: 'PUBLIC' },
              select: { id: true, url: true },
            },
          },
        },
        claimant: { select: { id: true, name: true } },
        statusHistory: {
          orderBy: { createdAt: 'desc' },
        },
        handoverChallenge: {
          select: {
            id: true,
            status: true,
            expiresAt: true,
            verificationMethod: true,
            handoverLocation: true,
            confirmedAt: true,
          },
        },
      },
    });
  },

  async create(data: Prisma.ClaimCreateInput): Promise<Claim> {
    return prisma.claim.create({ data });
  },

  async update(id: string, data: Prisma.ClaimUpdateInput): Promise<Claim> {
    return prisma.claim.update({ where: { id }, data });
  },
};
