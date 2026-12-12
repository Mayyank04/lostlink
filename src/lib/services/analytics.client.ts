import { CollegeAdminAnalytics, PlatformAdminAnalytics } from '@/types/analytics';
import { getStoredReports, getStoredClaims } from '@/lib/storage/localStore';

const IS_DEMO_ALLOWED =
  process.env.NODE_ENV !== 'production' && process.env.NEXT_PUBLIC_DEMO_MODE === 'true';

/**
 * Analytics Service for College Admin and Platform Admin
 * Backed by authoritative PostgreSQL aggregate database queries
 */
export const AnalyticsService = {
  async getCollegeAnalytics(collegeId: string): Promise<CollegeAdminAnalytics> {
    try {
      const res = await fetch(`/api/admin/stats?collegeId=${encodeURIComponent(collegeId)}`, {
        cache: 'no-store',
      });
      if (res.ok) {
        const data = await res.json();
        if (data.analytics) {
          const a = data.analytics;
          return {
            collegeId,
            totalLostReports: a.totalLostReports || 0,
            totalFoundReports: a.totalFoundReports || 0,
            activeMatchesCount: a.activeMatchesCount || 0,
            pendingClaimsCount: a.pendingClaimsCount || 0,
            successfulReturnsCount: a.successfulReturnsCount || 0,
            averageResolutionDays: a.averageResolutionDays || 0,
            recoveryRatePercent: a.recoveryRatePercent || 0,
            categoryStats: a.categoryStats || [],
            monthlyTrends: a.monthlyTrends || [],
            campusStats: a.campusStats || [],
          };
        }
      }
      if (!IS_DEMO_ALLOWED) {
        return {
          collegeId,
          totalLostReports: 0,
          totalFoundReports: 0,
          activeMatchesCount: 0,
          pendingClaimsCount: 0,
          successfulReturnsCount: 0,
          averageResolutionDays: 0,
          recoveryRatePercent: 0,
          categoryStats: [],
          monthlyTrends: [],
          campusStats: [],
        };
      }
    } catch {
      if (!IS_DEMO_ALLOWED) {
        return {
          collegeId,
          totalLostReports: 0,
          totalFoundReports: 0,
          activeMatchesCount: 0,
          pendingClaimsCount: 0,
          successfulReturnsCount: 0,
          averageResolutionDays: 0,
          recoveryRatePercent: 0,
          categoryStats: [],
          monthlyTrends: [],
          campusStats: [],
        };
      }
    }

    const reports = getStoredReports().filter(
      (r) => collegeId === 'all' || r.collegeId === collegeId
    );
    const claims = getStoredClaims().filter(
      (c) => collegeId === 'all' || c.collegeId === collegeId
    );

    const lostCount = reports.filter((r) => r.type === 'lost').length;
    const foundCount = reports.filter((r) => r.type === 'found').length;
    const returnedCount = reports.filter((r) => r.status === 'returned').length;
    const pendingClaims = claims.filter(
      (c) => c.status === 'pending' || c.status === 'under_review'
    ).length;
    const recoveryRate = foundCount > 0 ? Math.round((returnedCount / foundCount) * 100) : 0;

    return {
      collegeId,
      totalLostReports: lostCount,
      totalFoundReports: foundCount,
      activeMatchesCount: 0,
      pendingClaimsCount: pendingClaims,
      successfulReturnsCount: returnedCount,
      averageResolutionDays: 0,
      recoveryRatePercent: recoveryRate,
      categoryStats: [],
      monthlyTrends: [],
      campusStats: [],
    };
  },

  async getPlatformAnalytics(): Promise<PlatformAdminAnalytics> {
    try {
      const res = await fetch('/api/platform-admin/overview', { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        if (data.summary) {
          const s = data.summary;
          const totalReports = (s.lostReports || 0) + (s.foundReports || 0);
          const recoveryRate =
            totalReports > 0 ? Math.round(((s.returnedItems || 0) / totalReports) * 100) : 0;

          return {
            totalCollegesCount: s.totalColleges || 0,
            totalStudentsCount: s.registeredStudents || 0,
            totalPlatformReports: totalReports,
            totalPlatformReturns: s.returnedItems || 0,
            averagePlatformRecoveryRate: recoveryRate,
            systemHealth: {
              status: 'healthy',
              uptimePercent: 100,
              apiLatencyMs: 0,
              databasePoolStatus: 'Connected',
              k8sPodsHealthy: s.activeWorkers || 0,
              k8sPodsTotal: s.totalWorkers || 0,
            },
            collegeComparison: [],
          };
        }
      }
    } catch {
      // ignore
    }

    return {
      totalCollegesCount: 0,
      totalStudentsCount: 0,
      totalPlatformReports: 0,
      totalPlatformReturns: 0,
      averagePlatformRecoveryRate: 0,
      systemHealth: {
        status: 'degraded',
        uptimePercent: 0,
        apiLatencyMs: 0,
        databasePoolStatus: 'Unavailable',
        k8sPodsHealthy: 0,
        k8sPodsTotal: 0,
      },
      collegeComparison: [],
    };
  },
};
