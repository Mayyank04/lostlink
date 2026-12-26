import { prisma } from '@/lib/db';
import { CustodyStatus, Item, ItemReportType, ItemStatus, Prisma } from '@prisma/client';

const VALID_TYPES = new Set<string>(Object.values(ItemReportType));
const VALID_STATUSES = new Set<string>(Object.values(ItemStatus));
const VALID_CUSTODY = new Set<string>(Object.values(CustodyStatus));

export type ItemSortOption = 'newest' | 'oldest' | 'date_occurred' | 'relevance';

export interface ItemFilters {
  type?: ItemReportType | string;
  collegeId?: string;
  collegeIds?: string[];
  campusId?: string;
  locationId?: string;
  category?: string;
  color?: string;
  custodyStatus?: string;
  depositedWithOffice?: boolean;
  dateFrom?: string;
  dateTo?: string;
  status?: ItemStatus | 'ALL' | 'RECENTLY_RESOLVED' | string;
  search?: string;
  sort?: ItemSortOption;
  skip?: number;
  limit?: number;
  cursor?: string;
}

const DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const ITEM_LIST_INCLUDE = {
  college: { select: { id: true, name: true, slug: true } },
  campus: { select: { id: true, name: true, code: true } },
  location: { select: { id: true, name: true, building: true, floorLabel: true } },
  reporter: { select: { id: true, name: true } },
  // STRICT PRIVACY: Only return PUBLIC images in browse/search queries
  images: {
    where: { visibility: 'PUBLIC' },
    select: { id: true, url: true, objectKey: true, visibility: true },
  },
  _count: { select: { claims: true, lostMatches: true, foundMatches: true } },
} satisfies Prisma.ItemInclude;

function scoreSearchRelevance(
  item: {
    name: string;
    reportNumber: string;
    brand: string | null;
    color: string;
    secondaryColor: string | null;
    category: string;
    locationBuilding: string;
    locationSpecifics: string | null;
    description: string;
    createdAt: Date;
  },
  rawSearch: string
): number {
  const q = rawSearch.trim().toLowerCase();
  const terms = q.split(/\s+/).filter((t) => t.length >= 2);
  let score = 0;

  const title = item.name.toLowerCase();
  const ref = item.reportNumber.toLowerCase();
  const brand = (item.brand || '').toLowerCase();
  const color = item.color.toLowerCase();
  const secColor = (item.secondaryColor || '').toLowerCase();
  const location = item.locationBuilding.toLowerCase();
  const specifics = (item.locationSpecifics || '').toLowerCase();
  const desc = item.description.toLowerCase();

  if (ref === q || title === q) score += 20;
  else if (title.startsWith(q)) score += 12;
  else if (title.includes(q)) score += 8;

  if (ref.includes(q)) score += 10;
  if (brand && brand.includes(q)) score += 5;
  if (color.includes(q) || secColor.includes(q)) score += 4;
  if (location.includes(q) || specifics.includes(q)) score += 4;
  if (desc.includes(q)) score += 2;

  for (const term of terms) {
    if (title.includes(term)) score += 3;
    if (brand.includes(term)) score += 2;
    if (location.includes(term) || specifics.includes(term)) score += 2;
    if (color.includes(term) || secColor.includes(term)) score += 1;
    if (desc.includes(term)) score += 1;
  }

  return score;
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

    if (filters.locationId && filters.locationId !== 'all') {
      where.locationId = filters.locationId;
    }

    if (filters.category && filters.category !== 'All' && filters.category !== 'all') {
      where.category = filters.category;
    }

    if (filters.color && filters.color.trim().length > 0 && filters.color !== 'all') {
      const c = filters.color.trim().slice(0, 40);
      where.AND = [
        ...(Array.isArray(where.AND) ? where.AND : where.AND ? [where.AND] : []),
        {
          OR: [
            { color: { contains: c, mode: 'insensitive' } },
            { secondaryColor: { contains: c, mode: 'insensitive' } },
          ],
        },
      ];
    }

    if (filters.custodyStatus && VALID_CUSTODY.has(filters.custodyStatus)) {
      where.custodyStatus = filters.custodyStatus as CustodyStatus;
    }

    if (filters.depositedWithOffice === true) {
      where.depositedWithOffice = true;
    }

    if (filters.dateFrom || filters.dateTo) {
      const occurredFilter: Prisma.DateTimeFilter = {};
      if (filters.dateFrom) {
        const fromStr = DATE_ONLY_REGEX.test(filters.dateFrom.trim())
          ? `${filters.dateFrom.trim()}T00:00:00.000Z`
          : filters.dateFrom;
        const from = new Date(fromStr);
        if (!Number.isNaN(from.getTime())) occurredFilter.gte = from;
      }
      if (filters.dateTo) {
        const toStr = DATE_ONLY_REGEX.test(filters.dateTo.trim())
          ? `${filters.dateTo.trim()}T23:59:59.999Z`
          : filters.dateTo;
        const to = new Date(toStr);
        if (!Number.isNaN(to.getTime())) occurredFilter.lte = to;
      }
      if (occurredFilter.gte || occurredFilter.lte) {
        where.occurredAt = occurredFilter;
      }
    }

    if (filters.status === 'RECENTLY_RESOLVED') {
      where.status = { in: [ItemStatus.RETURNED, ItemStatus.RESOLVED] };
    } else if (filters.status && filters.status !== 'ALL' && VALID_STATUSES.has(filters.status)) {
      where.status = filters.status as ItemStatus;
    } else if (!filters.status) {
      where.status = { not: ItemStatus.CLOSED };
    }

    if (filters.search && filters.search.trim().length > 0) {
      const s = filters.search.trim().slice(0, 120);
      const terms = s.split(/\s+/).filter((t) => t.length >= 2).slice(0, 5);
      where.OR = [
        { name: { contains: s, mode: 'insensitive' } },
        { description: { contains: s, mode: 'insensitive' } },
        { brand: { contains: s, mode: 'insensitive' } },
        { color: { contains: s, mode: 'insensitive' } },
        { secondaryColor: { contains: s, mode: 'insensitive' } },
        { locationBuilding: { contains: s, mode: 'insensitive' } },
        { locationSpecifics: { contains: s, mode: 'insensitive' } },
        { reportNumber: { contains: s, mode: 'insensitive' } },
        ...(terms.length > 1
          ? [
              {
                AND: terms.map((term) => ({
                  OR: [
                    { name: { contains: term, mode: 'insensitive' as const } },
                    { description: { contains: term, mode: 'insensitive' as const } },
                    { brand: { contains: term, mode: 'insensitive' as const } },
                    { color: { contains: term, mode: 'insensitive' as const } },
                    { locationBuilding: { contains: term, mode: 'insensitive' as const } },
                    { locationSpecifics: { contains: term, mode: 'insensitive' as const } },
                  ],
                })),
              },
            ]
          : []),
      ];
    }

    return where;
  },

  buildOrderBy(sort?: ItemSortOption): Prisma.ItemOrderByWithRelationInput[] {
    if (sort === 'oldest') {
      return [{ createdAt: 'asc' }, { id: 'asc' }];
    }
    if (sort === 'date_occurred') {
      return [{ occurredAt: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }];
    }
    return [{ createdAt: 'desc' }, { id: 'desc' }];
  },

  async findMany(filters: ItemFilters) {
    const where = this.buildWhereClause(filters);
    const take = Math.min(50, Math.max(1, filters.limit || 20));
    const skip = filters.cursor ? 1 : Math.max(0, filters.skip || 0);

    // Server-side relevance ranking across matching items when a search query is present
    if (filters.sort === 'relevance' && filters.search && filters.search.trim().length > 0 && !filters.cursor) {
      const candidates = await prisma.item.findMany({
        where,
        include: ITEM_LIST_INCLUDE,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: Math.min(250, Math.max(100, skip + take)),
      });

      const q = filters.search.trim();
      candidates.sort((a, b) => {
        const diff = scoreSearchRelevance(b, q) - scoreSearchRelevance(a, q);
        if (diff !== 0) return diff;
        return b.createdAt.getTime() - a.createdAt.getTime();
      });

      return candidates.slice(skip, skip + take);
    }

    return prisma.item.findMany({
      where,
      include: ITEM_LIST_INCLUDE,
      orderBy: this.buildOrderBy(filters.sort),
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
        location: { select: { id: true, name: true, building: true, floorLabel: true } },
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
