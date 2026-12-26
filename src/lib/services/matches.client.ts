import {
  AttributeScore,
  MatchResult,
  MatchScoreBreakdown,
  normalizeMatchConfidenceTier,
} from '@/types/match';
import { mapDbItemToReport } from './items.client';
import { dedupedFetch, invalidateSyncTags } from '@/lib/sync/clientSync';

function normalizeAttribute(
  raw: unknown,
  fallbackName: string,
  fallbackMaxScore: number,
  fallbackExplanation: string
): AttributeScore {
  if (raw && typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    const score = Number(obj.score);
    const maxScore = Number(obj.maxScore);
    return {
      name: typeof obj.name === 'string' && obj.name.trim() ? obj.name : fallbackName,
      score: Number.isFinite(score) ? score : 0,
      maxScore: Number.isFinite(maxScore) && maxScore > 0 ? maxScore : fallbackMaxScore,
      matched: Boolean(obj.matched),
      explanation:
        typeof obj.explanation === 'string' && obj.explanation.trim()
          ? obj.explanation
          : fallbackExplanation,
    };
  }
  return {
    name: fallbackName,
    score: 0,
    maxScore: fallbackMaxScore,
    matched: false,
    explanation: fallbackExplanation,
  };
}

export function normalizeMatchBreakdown(raw: unknown): MatchScoreBreakdown {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const chronologyRaw = src.chronology ?? src.timePlausibility;

  return {
    category: normalizeAttribute(src.category, 'Item Category', 20, 'Category detail unavailable.'),
    nameSimilarity: normalizeAttribute(
      src.nameSimilarity,
      'Item Name & Keywords',
      20,
      'Title keyword comparison unavailable.'
    ),
    description: normalizeAttribute(
      src.description,
      'Description Overlap',
      15,
      'Public description comparison unavailable.'
    ),
    color: normalizeAttribute(src.color, 'Color Profile', 10, 'Color details unavailable.'),
    brand: normalizeAttribute(src.brand, 'Brand & Manufacturer', 10, 'Brand details unavailable.'),
    location: normalizeAttribute(
      src.location,
      'Campus Facility Proximity',
      15,
      'Campus location comparison unavailable.'
    ),
    chronology: normalizeAttribute(
      chronologyRaw,
      'Timeline Plausibility',
      10,
      'Timeline comparison unavailable.'
    ),
  };
}

function mapServerMatch(m: any): MatchResult {
  const score = Number.isFinite(Number(m.score)) ? Number(m.score) : 0;
  return {
    id: m.id,
    lostReportId: m.lostItem.id,
    foundReportId: m.foundItem.id,
    lostReport: mapDbItemToReport({ ...m.lostItem, type: m.lostItem.type || 'LOST' }),
    foundReport: mapDbItemToReport({ ...m.foundItem, type: m.foundItem.type || 'FOUND' }),
    totalScore: score,
    confidenceTier: normalizeMatchConfidenceTier(m.confidence, score),
    breakdown: normalizeMatchBreakdown(m.breakdown),
    matchingAttributes: Array.isArray(m.matchingAttrs) ? m.matchingAttrs : [],
    differingAttributes: Array.isArray(m.differingAttrs) ? m.differingAttrs : [],
    safeExplanation: typeof m.safeExplanation === 'string' ? m.safeExplanation : null,
    status: typeof m.status === 'string' ? m.status : 'ACTIVE',
    isDismissed: m.status === 'DISMISSED',
    hasClaimInitiated: Boolean(m.hasClaimInitiated),
    existingClaimId: typeof m.existingClaimId === 'string' ? m.existingClaimId : null,
    createdAt: m.createdAt || new Date().toISOString(),
  };
}

/**
 * Matching Service: Server-authoritative deterministic 7-factor matching API client
 */
export const MatchingService = {
  async findMatchesForReport(reportId: string): Promise<MatchResult[]> {
    const all = await this.getAllMatches();
    return all.filter((m) => m.lostReportId === reportId || m.foundReportId === reportId);
  },

  async getAllMatches(
    collegeId?: string,
    options?: { includeDismissed?: boolean; status?: 'ACTIVE' | 'DISMISSED' | 'ALL'; limit?: number }
  ): Promise<MatchResult[]> {
    try {
      const params = new URLSearchParams();
      if (collegeId && collegeId !== 'all') params.set('collegeId', collegeId);
      if (options?.includeDismissed) params.set('includeDismissed', 'true');
      if (options?.status) params.set('status', options.status);
      if (options?.limit) params.set('limit', String(options.limit));

      const query = params.toString() ? `?${params.toString()}` : '';
      return await dedupedFetch(
        `matches:list:${query}`,
        async () => {
          const res = await fetch(`/api/matches${query}`, { cache: 'no-store' });
          if (!res.ok) return [];
          const data = await res.json();
          if (!Array.isArray(data.matches)) return [];
          return data.matches.map(mapServerMatch);
        },
        { ttlMs: 3000, tags: ['matches'] }
      );
    } catch {
      return [];
    }
  },

  async dismissMatch(matchId: string): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await fetch(`/api/matches/${encodeURIComponent(matchId)}/dismiss`, {
        method: 'POST',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return { success: false, error: data.error || 'Unable to dismiss match.' };
      }
      invalidateSyncTags(['matches']);
      return { success: true };
    } catch {
      return { success: false, error: 'Network error while dismissing match.' };
    }
  },

  async restoreMatch(matchId: string): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await fetch(`/api/matches/${encodeURIComponent(matchId)}/restore`, {
        method: 'POST',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return { success: false, error: data.error || 'Unable to restore match.' };
      }
      invalidateSyncTags(['matches']);
      return { success: true };
    } catch {
      return { success: false, error: 'Network error while restoring match.' };
    }
  },

  async recalculateMatches(
    params?: string | { itemId?: string; collegeId?: string }
  ): Promise<{ success: boolean; count?: number; processed?: number; error?: string }> {
    try {
      const payload =
        typeof params === 'string'
          ? { itemId: params }
          : params
          ? { itemId: params.itemId, collegeId: params.collegeId }
          : {};

      const res = await fetch('/api/matches/recalculate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return { success: false, error: data.error || 'Recalculation failed.' };
      }
      invalidateSyncTags(['matches']);
      return {
        success: true,
        count: data.matchesCreated ?? data.matchesFound ?? data.count ?? 0,
        processed: data.processed ?? 0,
      };
    } catch {
      return { success: false, error: 'Network error recalculating matches.' };
    }
  },
};
