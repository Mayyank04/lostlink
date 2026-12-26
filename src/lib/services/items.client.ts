import { ItemReport, ReportFilterOptions, ItemCategory, ItemStatus } from '@/types/report';
import { getStoredReports, saveReport, deleteReport } from '@/lib/storage/localStore';
import { dedupedFetch, invalidateSyncTags } from '@/lib/sync/clientSync';

const IS_DEMO_ALLOWED =
  process.env.NODE_ENV !== 'production' && process.env.NEXT_PUBLIC_DEMO_MODE === 'true';

function parseStructuredPrivateEvidence(raw: unknown): ItemReport['privateEvidence'] {
  if (!Array.isArray(raw) || raw.length === 0) return undefined;

  let uniqueIdentifiers: string | undefined;
  let serialNumberSnippet: string | undefined;
  let privateNotes: string | undefined;
  let proofOfPurchaseUrl: string | undefined;

  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const ev = entry as { evidenceType?: string; description?: string | null; fileUrl?: string | null };
    const evType = (ev.evidenceType || '').toUpperCase();
    if (evType === 'UNIQUE_IDENTIFIERS' && ev.description) {
      uniqueIdentifiers = ev.description;
    } else if (evType === 'SERIAL_SNIPPET' && ev.description) {
      serialNumberSnippet = ev.description;
    } else if (evType === 'PRIVATE_NOTES' && ev.description) {
      privateNotes = ev.description;
    } else if (evType === 'PROOF_PHOTO' && ev.fileUrl) {
      proofOfPurchaseUrl = ev.fileUrl;
    } else {
      // Legacy combined PROPRIETARY_PROOF record
      if (ev.description && !uniqueIdentifiers) {
        uniqueIdentifiers = ev.description;
      }
      if (ev.fileUrl && !proofOfPurchaseUrl) {
        proofOfPurchaseUrl = ev.fileUrl;
      }
    }
  }

  if (!uniqueIdentifiers && !serialNumberSnippet && !privateNotes && !proofOfPurchaseUrl) {
    return undefined;
  }

  return {
    uniqueIdentifiers,
    serialNumberSnippet,
    privateNotes,
    proofOfPurchaseUrl,
  };
}

function serializePrivateEvidence(pe?: ItemReport['privateEvidence']) {
  if (!pe) return [];
  const entries: Array<{ evidenceType: string; description?: string | null; fileUrl?: string | null }> = [];
  if (pe.uniqueIdentifiers?.trim()) {
    entries.push({
      evidenceType: 'UNIQUE_IDENTIFIERS',
      description: pe.uniqueIdentifiers.trim(),
      fileUrl: null,
    });
  }
  if (pe.serialNumberSnippet?.trim()) {
    entries.push({
      evidenceType: 'SERIAL_SNIPPET',
      description: pe.serialNumberSnippet.trim(),
      fileUrl: null,
    });
  }
  if (pe.privateNotes?.trim()) {
    entries.push({
      evidenceType: 'PRIVATE_NOTES',
      description: pe.privateNotes.trim(),
      fileUrl: null,
    });
  }
  if (pe.proofOfPurchaseUrl?.trim()) {
    entries.push({
      evidenceType: 'PROOF_PHOTO',
      description: null,
      fileUrl: pe.proofOfPurchaseUrl.trim(),
    });
  }
  return entries;
}

function mapDbStatusToClient(status?: string | null): ItemStatus {
  switch ((status || '').toUpperCase()) {
    case 'CLAIM_PENDING':
      return 'pending_claim';
    case 'POTENTIAL_MATCH':
      return 'matched';
    case 'RETURNED':
      return 'returned';
    case 'CLOSED':
    case 'RESOLVED':
      return 'closed';
    case 'OPEN':
    default:
      return 'active';
  }
}

function mapClientStatusToDb(status: string): string {
  switch (status) {
    case 'recently_resolved':
      return 'RECENTLY_RESOLVED';
    case 'pending_claim':
      return 'CLAIM_PENDING';
    case 'matched':
      return 'POTENTIAL_MATCH';
    case 'active':
      return 'OPEN';
    case 'returned':
      return 'RETURNED';
    case 'closed':
      return 'CLOSED';
    default:
      return status.toUpperCase();
  }
}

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

  const imageKeys: Record<string, string> = {};
  if (Array.isArray(item.imageDetails)) {
    for (const det of item.imageDetails) {
      if (det?.url && det?.objectKey) {
        imageKeys[det.url] = det.objectKey;
      }
    }
  }

  return {
    id: item.id,
    referenceNumber: item.reportNumber || `LL-${String(item.id || '').slice(0, 8)}`,
    type: (item.type?.toLowerCase() || 'lost') as 'lost' | 'found',
    title: item.title || item.name || 'Untitled Item',
    category: (item.category?.toLowerCase().replace(/[^a-z0-9]/g, '_') || 'other') as ItemCategory,
    brand: item.brand || undefined,
    color: item.color || 'Unspecified',
    secondaryColor: item.secondaryColor || undefined,
    publicDescription: item.description || item.locationDescription || '',
    collegeId: item.collegeId || '',
    campusId: item.campusId || '',
    locationId: item.locationId || undefined,
    locationName: item.locationName || item.location?.name || undefined,
    locationBuilding: item.locationDescription || item.locationBuilding || 'Campus',
    locationRoomOrSpecifics: item.locationSpecifics || undefined,
    dateOccurred: item.dateIncident
      ? String(item.dateIncident).split('T')[0]
      : item.occurredAt
      ? String(item.occurredAt).split('T')[0]
      : '',
    timeOccurred: item.timeIncident || undefined,
    images: rawImages,
    imageKeys: Object.keys(imageKeys).length > 0 ? imageKeys : undefined,
    custodyStatus: item.custodyStatus || undefined,
    finderDepositedWithOffice: Boolean(item.depositedWithOffice),
    officeLocationNotes: item.officeLocationNotes || undefined,
    finderQuestions: Array.isArray(item.finderQuestions) ? item.finderQuestions : undefined,
    privateEvidence: parseStructuredPrivateEvidence(item.privateEvidence),
    reporterId: item.reporterId || '',
    reporterName: item.reporterName || item.reporter?.name || 'Verified Member',
    reporterEmail: item.reporterEmail || item.reporter?.email || '',
    status: mapDbStatusToClient(item.status),
    moderationStatus: item.isArchived ? 'removed' : 'approved',
    claimsCount: typeof item.claimsCount === 'number' ? item.claimsCount : undefined,
    matchesCount: typeof item.matchesCount === 'number' ? item.matchesCount : undefined,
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
    page: number;
    limit: number;
    totalPages: number;
  }> {
    const requestedPage = options.page && options.page >= 1 ? options.page : 1;
    const requestedLimit = options.limit || 18;
    try {
      const params = new URLSearchParams();
      if (options.type && options.type !== 'all') params.append('type', options.type.toUpperCase());
      if (options.collegeId && options.collegeId !== 'all') params.append('collegeId', options.collegeId);
      if (options.campusId && options.campusId !== 'all') params.append('campusId', options.campusId);
      if (options.locationId && options.locationId !== 'all') params.append('locationId', options.locationId);
      if (options.category && options.category !== 'all') params.append('category', options.category);
      if (options.status && options.status !== 'all') {
        params.append('status', mapClientStatusToDb(options.status));
      }
      if (options.searchQuery && options.searchQuery.trim().length > 0) {
        params.append('search', options.searchQuery.trim());
      }
      if (options.color && options.color.trim().length > 0) {
        params.append('color', options.color.trim());
      }
      if (options.dateFrom) params.append('dateFrom', options.dateFrom);
      if (options.dateTo) params.append('dateTo', options.dateTo);
      if (options.depositedAtOfficeOnly) params.append('depositedWithOffice', 'true');
      if (options.sortBy) params.append('sort', options.sortBy);
      if (options.cursor) {
        params.append('cursor', options.cursor);
      } else if (options.page) {
        params.append('page', String(requestedPage));
      }
      params.append('limit', String(requestedLimit));

      const queryString = params.toString();
      return await dedupedFetch(
        `items:page:${queryString}`,
        async () => {
          const res = await fetch(`/api/items?${queryString}`, { cache: 'no-store' });
          if (res.ok) {
            const data = await res.json();
            if (Array.isArray(data.items)) {
              const mapped: ItemReport[] = data.items.map(mapDbItemToReport);
              const total =
                typeof data.pagination?.total === 'number'
                  ? data.pagination.total
                  : typeof data.total === 'number'
                  ? data.total
                  : mapped.length;
              const limit =
                typeof data.pagination?.limit === 'number' ? data.pagination.limit : requestedLimit;
              const page =
                typeof data.pagination?.page === 'number' ? data.pagination.page : requestedPage;
              const totalPages =
                typeof data.pagination?.totalPages === 'number'
                  ? data.pagination.totalPages
                  : Math.max(1, Math.ceil(total / limit));

              return {
                items: mapped,
                nextCursor: typeof data.nextCursor === 'string' ? data.nextCursor : null,
                total,
                page,
                limit,
                totalPages,
              };
            }
          }
          return {
            items: [],
            nextCursor: null,
            total: 0,
            page: requestedPage,
            limit: requestedLimit,
            totalPages: 1,
          };
        },
        { ttlMs: 3000, tags: ['items'] }
      );
    } catch (e) {
      if (!IS_DEMO_ALLOWED) {
        console.warn('Unable to load items from API:', e);
        return {
          items: [],
          nextCursor: null,
          total: 0,
          page: requestedPage,
          limit: requestedLimit,
          totalPages: 1,
        };
      }
    }
    return {
      items: [],
      nextCursor: null,
      total: 0,
      page: requestedPage,
      limit: requestedLimit,
      totalPages: 1,
    };
  },

  async getReports(options: ReportFilterOptions = {}): Promise<ItemReport[]> {
    const page = await this.getReportsPage(options);
    if (page.items.length > 0 || !IS_DEMO_ALLOWED) {
      return page.items;
    }

    const all = getStoredReports();
    return all.filter((item) => item.moderationStatus !== 'removed');
  },

  async getMyReports(): Promise<ItemReport[]> {
    try {
      return await dedupedFetch(
        'items:mine',
        async () => {
          const res = await fetch('/api/users/me/items', { cache: 'no-store' });
          if (res.ok) {
            const data = await res.json();
            if (Array.isArray(data.items)) {
              return data.items.map(mapDbItemToReport);
            }
          }
          return [];
        },
        { ttlMs: 3000, tags: ['items'] }
      );
    } catch {
      return [];
    }
  },

  async getReportById(id: string): Promise<ItemReport | null> {
    try {
      const serverItem = await dedupedFetch(
        `items:detail:${id}`,
        async () => {
          const res = await fetch(`/api/items/${encodeURIComponent(id)}`, { cache: 'no-store' });
          if (res.ok) {
            const data = await res.json();
            if (data.item) {
              return mapDbItemToReport(data.item);
            }
          }
          return null;
        },
        { ttlMs: 2500, tags: ['items'] }
      );
      if (serverItem || !IS_DEMO_ALLOWED) {
        return serverItem;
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
          secondaryColor: report.secondaryColor || null,
          description: report.publicDescription,
          dateIncident: report.dateOccurred,
          timeIncident: report.timeOccurred || null,
          collegeId: report.collegeId,
          campusId: report.campusId || null,
          locationId: report.locationId || null,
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
            .map((url, idx) => ({
              url,
              ...(report.imageKeys?.[url] ? { objectKey: report.imageKeys[url] } : {}),
              isPrimary: idx === 0,
            })),
          privateEvidence: serializePrivateEvidence(report.privateEvidence),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to submit item report to server');
      }

      invalidateSyncTags(['items', 'matches']);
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
    if (updates.title !== undefined) payload.title = updates.title;
    if (updates.category !== undefined) payload.category = updates.category;
    if (updates.brand !== undefined) payload.brand = updates.brand || null;
    if (updates.color !== undefined) payload.color = updates.color;
    if (updates.secondaryColor !== undefined) payload.secondaryColor = updates.secondaryColor || null;
    if (updates.publicDescription !== undefined) payload.description = updates.publicDescription;
    if (updates.dateOccurred !== undefined) payload.dateIncident = updates.dateOccurred;
    if (updates.timeOccurred !== undefined) payload.timeIncident = updates.timeOccurred || null;
    if (updates.campusId !== undefined) payload.campusId = updates.campusId || null;
    if (updates.locationId !== undefined) payload.locationId = updates.locationId || null;
    if (updates.locationBuilding !== undefined) payload.locationDescription = updates.locationBuilding;
    if (updates.locationRoomOrSpecifics !== undefined) {
      payload.locationSpecifics = updates.locationRoomOrSpecifics || null;
    }
    if (updates.custodyStatus !== undefined) payload.custodyStatus = updates.custodyStatus;
    if (updates.finderDepositedWithOffice !== undefined) {
      payload.depositedWithOffice = updates.finderDepositedWithOffice;
    }
    if (updates.officeLocationNotes !== undefined) {
      payload.officeLocationNotes = updates.officeLocationNotes || null;
    }
    if (updates.finderQuestions !== undefined) {
      payload.finderQuestions = updates.finderQuestions || [];
    }
    if (updates.images !== undefined) {
      payload.images = updates.images
        .filter((url) => url && !url.startsWith('blob:'))
        .map((url, idx) => ({
          url,
          ...(updates.imageKeys?.[url] ? { objectKey: updates.imageKeys[url] } : {}),
          isPrimary: idx === 0,
        }));
    }
    if (updates.privateEvidence !== undefined) {
      payload.privateEvidence = serializePrivateEvidence(updates.privateEvidence);
    }
    if (updates.status !== undefined) {
      payload.status = mapClientStatusToDb(updates.status);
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
      } else {
        invalidateSyncTags(['items', 'matches']);
        if (data.item) {
          return mapDbItemToReport(data.item);
        }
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
        invalidateSyncTags(['items', 'matches']);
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

  async flagReport(
    id: string,
    payload: {
      reason: string;
      category?: 'INACCURATE' | 'DUPLICATE' | 'SUSPICIOUS' | 'SENSITIVE_DATA' | 'OTHER';
    }
  ): Promise<{ flagId: string; alreadyFlagged?: boolean; message: string }> {
    const res = await fetch(`/api/items/${encodeURIComponent(id)}/flag`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || 'Unable to flag this report right now.');
    }
    return {
      flagId: data.flagId,
      alreadyFlagged: Boolean(data.alreadyFlagged),
      message: data.message || 'Listing flagged for campus review.',
    };
  },

  async incrementViews(_id: string): Promise<void> {
    // View metrics are tracked server-side; no client localStorage mutation.
  },
};
