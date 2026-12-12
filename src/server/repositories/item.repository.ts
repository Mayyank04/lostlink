import { prisma } from '@/lib/db';
import { Item, ItemReportType, ItemStatus, Prisma } from '@prisma/client';

const VALID_TYPES = new Set<string>(Object.values(ItemReportType));
const VALID_STATUSES = new Set<string>(Object.values(ItemStatus));

export interface ItemFilters {
  type?: ItemReportType | string;
  collegeId?: string;
  collegeIds?: string[];
  campusId?: string;
  category?: string;
  status?: ItemStatus | 'ALL' | string;
  search?: string;
  skip?: number;
  limit?: number;
  cursor?: string;
}

export const itemRepository = {
  buildWhereClause(filters: ItemFilters): Prisma.ItemWhereInput {
    const where: Prisma.ItemWhereInput = {
      isArchived: false,
    };

    if (filters.type && VALID_TYPES.has(filters.type)) {
      where.type = filters.type as ItemReportType;
    }

    if (filters.collegeIds && filters.collegeIds.length > 0) {
      where.collegeId = { in: filters.collegeIds };
    } else if (filters.collegeId && filters.collegeId !== 'all') {
      where.collegeId = filters.collegeId;
    }

    if (filters.campusId && filters.campusId !== 'all') {
      where.campusId = filters.campusId;
    }

    if (filters.category && filters.category !== 'All' && filters.category !== 'all') {
      where.category = filters.category;
    }

    if (filters.status && filters.status !== 'ALL' && VALID_STATUSES.has(filters.status)) {
      where.status = filters.status as ItemStatus;
    } else if (!filters.status) {
      where.status = { not: ItemStatus.CLOSED };
    }

    if (filters.search && filters.search.trim().length > 0) {
      const s = filters.search.trim().slice(0, 120);
      where.OR = [
        { name: { contains: s, mode: 'insensitive' } },
        { description: { contains: s, mode: 'insensitive' } },
        { brand: { contains: s, mode: 'insensitive' } },
        { color: { contains: s, mode: 'insensitive' } },
        { locationBuilding: { contains: s, mode: 'insensitive' } },
      ];
    }

    return where;
  },

  async findMany(filters: ItemFilters) {
    const where = this.buildWhereClause(filters);
    const take = Math.min(50, Math.max(1, filters.limit || 20));
    const skip = filters.cursor ? 1 : Math.max(0, filters.skip || 0);

    return prisma.item.findMany({
      where,
      include: {
        college: { select: { id: true, name: true, slug: true } },
        campus: { select: { id: true, name: true, code: true } },
        reporter: { select: { id: true, name: true } },
        // STRICT PRIVACY: Only return PUBLIC images in browse/search queries
        images: {
          where: { visibility: 'PUBLIC' },
          select: { id: true, url: true, objectKey: true, visibility: true },
        },
        _count: { select: { claims: true, lostMatches: true, foundMatches: true } },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      ...(filters.cursor ? { cursor: { id: filters.cursor } } : {}),
      skip,
      take,
    });
  },

  async count(filters: ItemFilters): Promise<number> {
    const where = this.buildWhereClause(filters);
    return prisma.item.count({ where });
  },

  async findById(id: string) {
    return prisma.item.findUnique({
      where: { id },
      include: {
        college: { select: { id: true, name: true, slug: true, status: true, isArchived: true } },
        campus: { select: { id: true, name: true, code: true, lostFoundDeskRoom: true } },
        reporter: { select: { id: true, name: true, email: true } },
        images: {
          where: { visibility: 'PUBLIC' },
          select: { id: true, url: true, objectKey: true, visibility: true },
        },
        claims: {
          select: {
            id: true,
            referenceNumber: true,
            claimantId: true,
            status: true,
            createdAt: true,
            claimant: { select: { id: true, name: true } },
          },
        },
      },
    });
  },

  async create(data: Prisma.ItemCreateInput): Promise<Item> {
    return prisma.item.create({ data });
  },

  async update(id: string, data: Prisma.ItemUpdateInput): Promise<Item> {
    return prisma.item.update({ where: { id }, data });
  },

  async archive(id: string): Promise<Item> {
    return prisma.item.update({
      where: { id },
      data: { isArchived: true, status: ItemStatus.CLOSED },
    });
  },
};
