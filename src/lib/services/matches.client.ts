import { MatchResult } from '@/types/match';
import { calculateMatchScore } from '@/lib/matching/engine';
import { ReportService, mapDbItemToReport } from './items.client';

const IS_DEMO_ALLOWED =
  process.env.NODE_ENV !== 'production' && process.env.NEXT_PUBLIC_DEMO_MODE === 'true';

/**
 * Matching Service: Deterministic multi-factor matching engine
 */
export const MatchingService = {
  async findMatchesForReport(reportId: string): Promise<MatchResult[]> {
    const all = await this.getAllMatches();
    const serverMatches = all.filter(
      (m) => m.lostReportId === reportId || m.foundReportId === reportId
    );
    if (serverMatches.length > 0 || !IS_DEMO_ALLOWED) {
      return serverMatches;
    }

    const targetReport = await ReportService.getReportById(reportId);
    if (!targetReport) return [];

    const allReports = await ReportService.getReports({});
    const oppositeType = targetReport.type === 'lost' ? 'found' : 'lost';
    const candidates = allReports.filter(
      (r) => r.type === oppositeType && r.status !== 'closed' && r.status !== 'returned'
    );

    const matches: MatchResult[] = [];
    for (const cand of candidates) {
      const match = calculateMatchScore(targetReport, cand);
      if (match && match.totalScore >= 35) {
        matches.push(match);
      }
    }

    return matches.sort((a, b) => b.totalScore - a.totalScore);
  },

  async getAllMatches(collegeId?: string): Promise<MatchResult[]> {
    try {
      const params =
        collegeId && collegeId !== 'all' ? `?collegeId=${encodeURIComponent(collegeId)}` : '';
      const res = await fetch(`/api/matches${params}`, { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.matches)) {
          return data.matches.map((m: any) => ({
            id: m.id,
            lostReportId: m.lostItem.id,
            foundReportId: m.foundItem.id,
            lostReport: mapDbItemToReport(m.lostItem),
            foundReport: mapDbItemToReport(m.foundItem),
            totalScore: m.score,
            confidenceTier: m.confidence,
            breakdown: m.breakdown,
            matchingAttributes: m.matchingAttrs || [],
            differingAttributes: m.differingAttrs || [],
            isDismissed: m.status === 'DISMISSED',
            hasClaimInitiated: false,
            createdAt: m.createdAt,
          }));
        }
      }
      if (!IS_DEMO_ALLOWED) return [];
    } catch {
      if (!IS_DEMO_ALLOWED) return [];
    }

    const allReports = await ReportService.getReports({});
    const lostReports = allReports.filter((r) => r.type === 'lost' && r.status !== 'closed');
    const foundReports = allReports.filter((r) => r.type === 'found' && r.status !== 'closed');

    const results: MatchResult[] = [];
    for (const lost of lostReports) {
      if (collegeId && collegeId !== 'all' && lost.collegeId !== collegeId) continue;
      for (const found of foundReports) {
        if (collegeId && collegeId !== 'all' && found.collegeId !== collegeId) continue;
        const match = calculateMatchScore(lost, found);
        if (match && match.totalScore >= 40) {
          results.push(match);
        }
      }
    }

    return results.sort((a, b) => b.totalScore - a.totalScore);
  },

  async dismissMatch(matchId: string): Promise<boolean> {
    const res = await fetch(`/api/matches/${encodeURIComponent(matchId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'DISMISSED' }),
    });
    return res.ok;
  },

  async recalculateMatches(itemId: string): Promise<{ success: boolean; count?: number; error?: string }> {
    const res = await fetch('/api/matches/recalculate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ itemId }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { success: false, error: data.error || 'Recalculation failed' };
    }
    return { success: true, count: data.matchesFound ?? data.count ?? 0 };
  },
};
