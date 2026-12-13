import { ItemReport, ReportFilterOptions, ItemCategory, ItemStatus } from '@/types/report';
import { getStoredReports, saveReport, deleteReport } from '@/lib/storage/localStore';

const IS_DEMO_ALLOWED =
  process.env.NODE_ENV !== 'production' && process.env.NEXT_PUBLIC_DEMO_MODE === 'true';

/**
 * Maps database item response to frontend ItemReport
 */
export function mapDbItemToReport(item: any): ItemReport {
  const rawImages: string[] = Array.isArray(item.images)
    ? item.images
        .map((img: any) => (typeof img === 'string' ? img : img?.url))
        .filter((u: unknown): u is string => typeof u === 'string' && u.length > 0)
    : [];

  if (rawImages.length === 0 && typeof item.primaryImage === 'string' && item.primaryImage) {
    rawImages.push(item.primaryImage);
  }

  return {
    id: item.id,
    referenceNumber: item.reportNumber || `LL-${String(item.id || '').slice(0, 8)}`,
    type: (item.type?.toLowerCase() || 'lost') as 'lost' | 'found',
    title: item.title || item.name || 'Untitled Item',
    category: (item.category?.toLowerCase().replace(/[^a-z0-9]/g, '_') || 'other') as ItemCategory,
    brand: item.brand || undefined,
    color: item.color || 'Unspecified',
    secondaryColor: undefined,
    publicDescription: item.description || item.locationDescription || '',
    collegeId: item.collegeId || '',
    campusId: item.campusId || '',
    locationBuilding: item.locationDescription || item.locationBuilding || 'Campus',
    locationRoomOrSpecifics: item.locationSpecifics || undefined,
    dateOccurred: item.dateIncident
      ? String(item.dateIncident).split('T')[0]
      : item.occurredAt
      ? String(item.occurredAt).split('T')[0]
      : '',
    timeOccurred: item.timeIncident || undefined,
    images: rawImages,
    custodyStatus: item.custodyStatus || undefined,
    finderDepositedWithOffice: Boolean(item.depositedWithOffice),
    officeLocationNotes: item.officeLocationNotes || undefined,
    finderQuestions: Array.isArray(item.finderQuestions) ? item.finderQuestions : undefined,
    privateEvidence:
      Array.isArray(item.privateEvidence) && item.privateEvidence.length > 0
        ? {
            uniqueIdentifiers: item.privateEvidence[0]?.description || undefined,
            serialNumberSnippet: undefined,
            privateNotes: undefined,
            proofOfPurchaseUrl: item.privateEvidence[0]?.fileUrl || undefined,
          }
        : undefined,
    reporterId: item.reporterId || '',
    reporterName: item.reporterName || item.reporter?.name || 'Verified Member',
    reporterEmail: item.reporterEmail || item.reporter?.email || '',
    status: (item.status === 'CLAIM_PENDING'
      ? 'pending_claim'
      : item.status === 'OPEN'
      ? 'active'
      : item.status?.toLowerCase() || 'active') as ItemStatus,
    moderationStatus: item.isArchived ? 'removed' : 'approved',
    viewsCount: item.viewsCount || 0,
    createdAt: item.createdAt || new Date().toISOString(),
    updatedAt: item.updatedAt || new Date().toISOString(),
  };
}

/**
 * Report Service: Connects to PostgreSQL backend /api/items
 */
export const ReportService = {
  async getReportsPage(options: ReportFilterOptions = {}): Promise<{
    items: ItemReport[];
    nextCursor: string | null;
    total: number;
  }> {
    try {
      const params = new URLSearchParams();
      if (options.type && options.type !== 'all') params.append('type', options.type.toUpperCase());
      if (options.collegeId && options.collegeId !== 'all') params.append('collegeId', options.collegeId);
      if (options.campusId && options.campusId !== 'all') params.append('campusId', options.campusId);
      if (options.category && options.category !== 'all') params.append('category', options.category);
      if (options.status && options.status !== 'all') {
        const mappedStatus =
          options.status === 'recently_resolved'
            ? 'RECENTLY_RESOLVED'
            : options.status === 'pending_claim'
            ? 'CLAIM_PENDING'
            : options.status === 'active'
            ? 'OPEN'
            : options.status.toUpperCase();
        params.append('status', mappedStatus);
      }
      if (options.searchQuery && options.searchQuery.trim().length > 0) {
        params.append('search', options.searchQuery.trim());
      }
      if (options.color && options.color.trim().length > 0) {
        params.append('color', options.color.trim());
      }
      if (options.dateFrom) params.append('dateFrom', options.dateFrom);
      if (options.dateTo) params.append('dateTo', options.dateTo);
      if (options.sortBy === 'relevance') params.append('sort', 'relevance');
      if (options.cursor) params.append('cursor', options.cursor);
      if (options.limit) params.append('limit', String(options.limit));

      const res = await fetch(`/api/items?${params.toString()}`, { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.items)) {
          let mapped: ItemReport[] = data.items.map(mapDbItemToReport);
          if (options.depositedAtOfficeOnly) {
            mapped = mapped.filter((item) => item.finderDepositedWithOffice);
          }
          if (options.sortBy === 'oldest') {
            mapped.sort((a, b) => a.dateOccurred.localeCompare(b.dateOccurred));
          } else if (options.sortBy === 'date_occurred') {
            mapped.sort((a, b) => b.dateOccurred.localeCompare(a.dateOccurred));
          }
          return {
            items: mapped,
            nextCursor: typeof data.nextCursor === 'string' ? data.nextCursor : null,
            total: typeof data.total === 'number' ? data.total : mapped.length,
          };
        }
      }
    } catch (e) {
      if (!IS_DEMO_ALLOWED) {
        console.warn('Unable to load items from API:', e);
        return { items: [], nextCursor: null, total: 0 };
      }
    }
    return { items: [], nextCursor: null, total: 0 };
  },

  async getReports(options: ReportFilterOptions = {}): Promise<ItemReport[]> {
    const page = await this.getReportsPage(options);
    if (page.items.length > 0 || !IS_DEMO_ALLOWED) {
      return page.items;
    }

    const all = getStoredReports();
    return all
      .filter((item) => {
        if (item.moderationStatus === 'removed') return false;
        if (options.type && options.type !== 'all' && item.type !== options.type) return false;
        if (options.collegeId && options.collegeId !== 'all' && item.collegeId !== options.collegeId) return false;
        if (options.campusId && options.campusId !== 'all' && item.campusId !== options.campusId) return false;
        if (options.category && options.category !== 'all' && item.category !== options.category) return false;
        if (options.status && options.status !== 'all' && item.status !== options.status) return false;
        if (options.color && !item.color.toLowerCase().includes(options.color.toLowerCase())) return false;
        if (options.searchQuery && options.searchQuery.trim().length > 0) {
          const q = options.searchQuery.toLowerCase();
          if (
            !item.title.toLowerCase().includes(q) &&
            !item.publicDescription.toLowerCase().includes(q) &&
            !item.locationBuilding.toLowerCase().includes(q) &&
            !(item.brand && item.brand.toLowerCase().includes(q)) &&
            !item.referenceNumber.toLowerCase().includes(q)
          ) {
            return false;
          }
        }
        if (options.dateFrom && item.dateOccurred < options.dateFrom) return false;
        if (options.dateTo && item.dateOccurred > options.dateTo) return false;
        if (options.depositedAtOfficeOnly && !item.finderDepositedWithOffice) return false;
        return true;
      })
      .sort((a, b) => {
        if (options.sortBy === 'oldest') {
          return new Date(a.dateOccurred).getTime() - new Date(b.dateOccurred).getTime();
        }
        if (options.sortBy === 'date_occurred') {
          return new Date(b.dateOccurred).getTime() - new Date(a.dateOccurred).getTime();
        }
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });
  },

  async getMyReports(): Promise<ItemReport[]> {
    try {
      const res = await fetch('/api/users/me/items', { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.items)) {
          return data.items.map(mapDbItemToReport);
        }
      }
    } catch {
      // ignore
    }
    return [];
  },

  async getReportById(id: string): Promise<ItemReport | null> {
    try {
      const res = await fetch(`/api/items/${encodeURIComponent(id)}`, { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        if (data.item) {
          return mapDbItemToReport(data.item);
        }
      }
      if (!IS_DEMO_ALLOWED) {
        return null;
      }
    } catch {
      if (!IS_DEMO_ALLOWED) return null;
    }

    return getStoredReports().find((r) => r.id === id) || null;
  },

  async createReport(report: ItemReport): Promise<ItemReport> {
    try {
      const res = await fetch('/api/items', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: report.type.toUpperCase(),
          title: report.title,
          category: report.category,
          brand: report.brand || null,
          color: report.color,
          description: report.publicDescription,
          dateIncident: report.dateOccurred,
          timeIncident: report.timeOccurred || null,
          collegeId: report.collegeId,
          campusId: report.campusId || null,
          locationDescription: report.locationBuilding,
          locationSpecifics: report.locationRoomOrSpecifics || null,
          isPublic: true,
          depositedWithOffice: report.finderDepositedWithOffice || false,
          custodyStatus: report.custodyStatus || undefined,
          finderQuestions: report.finderQuestions || undefined,
          idempotencyKey: report.idempotencyKey || undefined,
          officeLocationNotes: report.officeLocationNotes || null,
          images: report.images
            .filter((url) => url && !url.startsWith('blob:'))
            .map((url, idx) => ({ url, isPrimary: idx === 0 })),
          privateEvidence: report.privateEvidence
            ? [
                {
                  evidenceType: 'PROPRIETARY_PROOF',
                  description: [
                    report.privateEvidence.uniqueIdentifiers,
                    report.privateEvidence.serialNumberSnippet,
                    report.privateEvidence.privateNotes,
                  ]
                    .filter(Boolean)
                    .join(' | '),
                  fileUrl: report.privateEvidence.proofOfPurchaseUrl || null,
                },
              ].filter((e) => e.description || e.fileUrl)
            : [],
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to submit item report to server');
      }

      if (data.item) {
        return mapDbItemToReport(data.item);
      }
      return report;
    } catch (e: unknown) {
      if (!IS_DEMO_ALLOWED) {
        throw e;
      }
      saveReport(report);
      return report;
    }
  },

  async updateReport(id: string, updates: Partial<ItemReport>): Promise<ItemReport | null> {
    const payload: Record<string, unknown> = {};
    if (updates.title) payload.title = updates.title;
    if (updates.publicDescription) payload.description = updates.publicDescription;
    if (updates.status) {
      payload.status =
        updates.status === 'pending_claim'
          ? 'CLAIM_PENDING'
          : updates.status === 'active'
          ? 'OPEN'
          : updates.status.toUpperCase();
    }

    try {
      const res = await fetch(`/api/items/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (!IS_DEMO_ALLOWED) {
          throw new Error(data.error || 'Failed to update item report');
        }
      } else if (data.item) {
        return mapDbItemToReport(data.item);
      }
    } catch (e: unknown) {
      if (!IS_DEMO_ALLOWED) throw e;
    }

    if (!IS_DEMO_ALLOWED) {
      return this.getReportById(id);
    }

    const existing = await this.getReportById(id);
    if (!existing) return null;
    const updated = { ...existing, ...updates, updatedAt: new Date().toISOString() };
    saveReport(updated);
    return updated;
  },

  async deleteReport(id: string): Promise<boolean> {
    try {
      const res = await fetch(`/api/items/${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        if (!IS_DEMO_ALLOWED) {
          throw new Error(data.error || 'Failed to archive report');
        }
      } else {
        return true;
      }
    } catch (e: unknown) {
      if (!IS_DEMO_ALLOWED) throw e;
    }
    if (IS_DEMO_ALLOWED) {
      deleteReport(id);
    }
    return true;
  },

  async incrementViews(_id: string): Promise<void> {
    // View metrics are tracked server-side; no client localStorage mutation.
  },
};
