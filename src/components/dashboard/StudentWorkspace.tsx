'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { ItemReport } from '@/types/report';
import { MatchResult } from '@/types/match';
import { ClaimRequest } from '@/types/claim';
import { ReportService, MatchingService, ClaimService } from '@/lib/services/api';
import { useCampusSync } from '@/hooks/useCampusSync';
import { PageContainer } from '@/components/ui/PageShell';
import { SearchInput } from '@/components/ui/SearchInput';
import { Button, buttonVariants } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { ItemCard, CategoryVisualFallback } from '@/components/items/ItemCard';
import { StatusBadge } from '@/components/common/StatusBadge';
import { EmptyState } from '@/components/common/EmptyState';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { ItemCardSkeleton } from '@/components/common/LoadingSkeleton';
import { InlineNotice } from '@/components/feedback/InlineNotice';
import { cn, formatDate } from '@/lib/utils';
import {
  ArrowRight,
  Clock,
  GraduationCap,
  MapPin,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  CheckCircle2,
  XCircle,
} from 'lucide-react';

export interface WorkspaceCollegeOverride {
  id: string;
  name: string;
  shortName?: string | null;
  slug?: string;
  city?: string;
  state?: string;
}

interface StudentWorkspaceProps {
  collegeOverride?: WorkspaceCollegeOverride | null;
}

const QUICK_CATEGORIES = [
  { id: 'electronics', label: 'Electronics' },
  { id: 'earphones', label: 'Earphones' },
  { id: 'student_id', label: 'ID Cards' },
  { id: 'wallets', label: 'Wallets' },
  { id: 'keys', label: 'Keys' },
  { id: 'bags', label: 'Bags' },
];

function matchConfidenceLabel(tier: MatchResult['confidenceTier']): {
  label: string;
  variant: 'success' | 'warning' | 'info';
} {
  if (tier === 'strong') return { label: 'Strong match', variant: 'success' };
  if (tier === 'possible') return { label: 'Possible match', variant: 'info' };
  return { label: 'Worth checking', variant: 'warning' };
}

export const StudentWorkspace: React.FC<StudentWorkspaceProps> = ({ collegeOverride }) => {
  const router = useRouter();
  const { user, activeCollege, activeCampus, serverAuthenticated, isDemoMode, isLoadingSession } =
    useAuth();
  const { success, error } = useToast();

  const [quickSearch, setQuickSearch] = useState('');
  const [myReports, setMyReports] = useState<ItemReport[]>([]);
  const [recentCampusItems, setRecentCampusItems] = useState<ItemReport[]>([]);
  const [suggestedMatches, setSuggestedMatches] = useState<MatchResult[]>([]);
  const [activeClaims, setActiveClaims] = useState<ClaimRequest[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [closingReportId, setClosingReportId] = useState<string | null>(null);
  const [isClosing, setIsClosing] = useState(false);
  const [platformNotice, setPlatformNotice] = useState<{
    maintenanceMode: boolean;
    announcement: string;
  }>({ maintenanceMode: false, announcement: '' });

  useEffect(() => {
    let active = true;
    fetch('/api/config/public', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return;
        setPlatformNotice({
          maintenanceMode: Boolean(data.maintenanceMode),
          announcement: typeof data.platformAnnouncement === 'string' ? data.platformAnnouncement.trim() : '',
        });
      })
      .catch(() => {
        // Non-blocking notice check
      });
    return () => {
      active = false;
    };
  }, []);

  const resolvedCollegeId = collegeOverride?.id || activeCollege?.id || undefined;
  const resolvedCollegeName =
    collegeOverride?.name || activeCollege?.name || 'IILM University, Greater Noida';
  const resolvedCampusLabel =
    activeCampus?.name ||
    (collegeOverride?.city && collegeOverride?.state
      ? `${collegeOverride.city}, ${collegeOverride.state}`
      : 'Greater Noida Campus');

  useEffect(() => {
    if (!isLoadingSession && !user && !serverAuthenticated && !isDemoMode) {
      router.replace('/login');
    }
  }, [isLoadingSession, user, serverAuthenticated, isDemoMode, router]);

  const isMembershipPendingOrBlocked = Boolean(
    user &&
      !isDemoMode &&
      user.role === 'student' &&
      user.membershipStatus &&
      user.membershipStatus !== 'VERIFIED'
  );

  const loadWorkspaceData = useCallback(async (options?: { silent?: boolean }) => {
    if (!user) return;
    if (isMembershipPendingOrBlocked) {
      setIsLoading(false);
      return;
    }

    if (!options?.silent) {
      setIsLoading(true);
    }
    try {
      const [userReports, recentFeed, allMatches, claims] = await Promise.all([
        ReportService.getMyReports(),
        ReportService.getReportsPage({
          collegeId: resolvedCollegeId,
          sortBy: 'newest',
          limit: 6,
        }),
        MatchingService.getAllMatches(resolvedCollegeId),
        ClaimService.getClaims(),
      ]);

      setMyReports(userReports);
      setRecentCampusItems(recentFeed.items);

      const myItemIds = new Set(userReports.map((r) => r.id));
      const relevantMatches = allMatches.filter(
        (m) => myItemIds.has(m.lostReportId) || myItemIds.has(m.foundReportId)
      );
      setSuggestedMatches(relevantMatches.slice(0, 4));

      setActiveClaims(
        claims
          .filter(
            (c) =>
              c.status !== 'completed' && c.status !== 'rejected' && c.status !== 'cancelled'
          )
          .slice(0, 6)
      );
    } catch {
      // Keep previously loaded workspace state
    } finally {
      if (!options?.silent) {
        setIsLoading(false);
      }
    }
  }, [user, resolvedCollegeId, isMembershipPendingOrBlocked]);

  useEffect(() => {
    void loadWorkspaceData();
  }, [loadWorkspaceData]);

  useCampusSync({
    tags: ['items', 'matches', 'claims', 'membership'],
    enabled: Boolean(user && !isMembershipPendingOrBlocked),
    pollIntervalMs: 30000,
    pauseWhen: Boolean(closingReportId),
    onSync: () => loadWorkspaceData({ silent: true }),
  });

  const handleQuickSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = quickSearch.trim();
    router.push(q ? `/discover?q=${encodeURIComponent(q)}` : '/discover');
  };

  const confirmCloseReport = async () => {
    if (!closingReportId) return;
    setIsClosing(true);
    try {
      await ReportService.updateReport(closingReportId, { status: 'closed' });
      success('Report closed', 'Your listing has been marked resolved.');
      setClosingReportId(null);
      await loadWorkspaceData();
    } catch (err: unknown) {
      error('Unable to close report', err instanceof Error ? err.message : 'Please try again.');
    } finally {
      setIsClosing(false);
    }
  };

  const academicSummary = [
    user?.studentProfile?.course,
    user?.studentProfile?.department || user?.department,
    user?.studentProfile?.batch ? `Batch ${user.studentProfile.batch}` : null,
    user?.studentProfile?.currentYear ? `Year ${user.studentProfile.currentYear}` : null,
    user?.studentProfile?.studentIdNumber || user?.studentIdNumber
      ? `ID ${user?.studentProfile?.studentIdNumber || user?.studentIdNumber}`
      : null,
  ].filter(Boolean);

  if (isMembershipPendingOrBlocked && user) {
    return (
      <PageContainer size="narrow" className="py-14">
        <div className="rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] p-7 sm:p-9 space-y-5">
          <div className="w-12 h-12 rounded-2xl bg-[var(--ll-warning-bg)] text-[var(--ll-warning)] flex items-center justify-center">
            <Clock className="w-6 h-6" aria-hidden="true" />
          </div>
          <div className="space-y-2">
            <h1 className="font-display text-[26px] font-extrabold text-[var(--ll-ink)] tracking-[-0.02em]">
              {user.membershipStatus === 'PENDING'
                ? 'Your campus membership is under review'
                : 'Campus membership unavailable'}
            </h1>
            <p className="text-[15px] text-[var(--ll-ink-muted)] leading-relaxed">
              {user.membershipStatus === 'PENDING'
                ? 'Campus listings, ownership claims, and messaging open as soon as a university administrator verifies your enrollment.'
                : 'Your campus membership is currently declined or suspended. Contact campus support for help.'}
            </p>
          </div>
          <div className="flex flex-wrap gap-3 pt-1">
            <Link
              href="/onboarding/student"
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-5 py-2.5 rounded-xl bg-[#163D30] hover:bg-[#102F25] text-white dark:bg-[#DAF69A] dark:hover:bg-[#E7FCA8] dark:text-[#102F25] text-[14px] font-semibold transition-colors"
            >
              View membership status
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Link>
            <Link
              href="/contact"
              className="inline-flex items-center justify-center min-h-[44px] px-5 py-2.5 rounded-xl border border-[var(--ll-border-strong)] bg-[var(--ll-surface)] hover:bg-[var(--ll-surface-subtle)] text-[var(--ll-ink)] text-[14px] font-semibold transition-colors"
            >
              Contact support
            </Link>
          </div>
        </div>
      </PageContainer>
    );
  }

  const firstName = user?.name?.split(' ')[0] || 'there';
  const activeReportsCount = myReports.filter(
    (r) => r.status !== 'closed' && r.status !== 'returned'
  ).length;

  return (
    <PageContainer size="wide" className="py-6 sm:py-8 space-y-8">
      {/* Platform Maintenance or Campus Announcement Notice */}
      {platformNotice.maintenanceMode && (
        <InlineNotice tone="warning" title="Scheduled platform maintenance in progress">
          New reports, claims, and messages are temporarily paused while campus administrators complete maintenance. You can still browse existing listings.
        </InlineNotice>
      )}
      {!platformNotice.maintenanceMode && platformNotice.announcement && (
        <InlineNotice tone="info" title="Campus notice">
          {platformNotice.announcement}
        </InlineNotice>
      )}

      {/* Subtle Academic Profile Completion Prompt */}
      {user && !user.isOnboarded && !user.studentProfile?.isOnboardingDone && (
        <div className="rounded-2xl border border-[var(--ll-warning-border)] bg-[var(--ll-warning-bg)] px-5 py-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-start sm:items-center gap-3">
            <GraduationCap className="w-5 h-5 text-[var(--ll-warning)] shrink-0 mt-0.5 sm:mt-0" aria-hidden="true" />
            <div>
              <p className="text-[14px] font-semibold text-[var(--ll-ink)]">
                Add your course and enrollment ID
              </p>
              <p className="text-[13px] text-[var(--ll-ink-muted)]">
                Helps campus desk staff verify your belongings faster during handovers.
              </p>
            </div>
          </div>
          <Link
            href="/onboarding/student"
            className={cn(buttonVariants({ variant: 'primary', size: 'sm' }), 'shrink-0')}
          >
            Complete profile <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </Link>
        </div>
      )}

      {/* Action-First Campus Marketplace Header */}
      <section className="rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] p-6 sm:p-8 space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-[13px] text-[var(--ll-ink-muted)]">
              <span className="inline-flex items-center gap-1.5 font-semibold text-[#163D30] dark:text-[#DAF69A]">
                <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                {resolvedCollegeName}
              </span>
              <span aria-hidden="true">·</span>
              <span>{resolvedCampusLabel}</span>
            </div>

            <h1 className="font-display text-[26px] sm:text-[32px] font-extrabold text-[var(--ll-ink)] tracking-[-0.025em] leading-tight">
              Hi {firstName}, what are you looking for today?
            </h1>

            {academicSummary.length > 0 && (
              <p className="text-[13px] text-[var(--ll-ink-muted)] flex flex-wrap items-center gap-x-2 gap-y-0.5">
                {academicSummary.map((item, idx) => (
                  <React.Fragment key={idx}>
                    {idx > 0 && <span aria-hidden="true">·</span>}
                    <span>{item}</span>
                  </React.Fragment>
                ))}
              </p>
            )}
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shrink-0">
            <Link
              href="/report/lost"
              className={cn(
                buttonVariants({ variant: 'primary', size: 'md' }),
                'flex-1 sm:flex-none'
              )}
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              I lost something
            </Link>
            <Link
              href="/report/found"
              className={cn(
                buttonVariants({ variant: 'accent', size: 'md' }),
                'flex-1 sm:flex-none dark:bg-[#212D26] dark:text-[#DAF69A] dark:border dark:border-[#DAF69A]/35 dark:hover:bg-[#2A3830]'
              )}
            >
              <ShieldCheck className="w-4 h-4" aria-hidden="true" />
              I found something
            </Link>
          </div>
        </div>

        {/* Integrated Campus Search & Quick Category Shortcuts */}
        <div className="pt-5 border-t border-[var(--ll-border)] space-y-3">
          <form onSubmit={handleQuickSearchSubmit} className="flex flex-col sm:flex-row gap-2.5">
            <div className="flex-1">
              <SearchInput
                value={quickSearch}
                onChange={(val) => setQuickSearch(val)}
                onClear={() => setQuickSearch('')}
                placeholder="Search campus items by name, brand, color, or building..."
                aria-label="Search campus lost and found items"
              />
            </div>
            <Button type="submit" variant="secondary" size="md" className="shrink-0">
              <Search className="w-4 h-4" aria-hidden="true" />
              Search directory
            </Button>
          </form>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {QUICK_CATEGORIES.map((cat) => (
                <Link
                  key={cat.id}
                  href={`/discover?category=${cat.id}`}
                  className="px-3 py-1.5 rounded-full text-[12.5px] font-medium border border-[var(--ll-border)] bg-[var(--ll-bg)] text-[var(--ll-ink-muted)] hover:text-[var(--ll-ink)] hover:border-[var(--ll-border-strong)] transition-colors"
                >
                  {cat.label}
                </Link>
              ))}
            </div>

            {!isLoading && (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12.5px] text-[var(--ll-ink-muted)] tabular-nums">
                <span>
                  <strong className="text-[var(--ll-ink)]">{activeReportsCount}</strong> active{' '}
                  {activeReportsCount === 1 ? 'report' : 'reports'}
                </span>
                <span>
                  <strong className="text-[var(--ll-ink)]">{suggestedMatches.length}</strong>{' '}
                  {suggestedMatches.length === 1 ? 'match' : 'matches'}
                </span>
                <span>
                  <strong className="text-[var(--ll-ink)]">{activeClaims.length}</strong> active{' '}
                  {activeClaims.length === 1 ? 'claim' : 'claims'}
                </span>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Potential Matches (Both Lost and Found Reports) */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-[20px] font-bold text-[var(--ll-ink)] tracking-[-0.015em]">
              Potential matches for your reports
            </h2>
            <p className="text-[13.5px] text-[var(--ll-ink-muted)]">
              Campus items that align closely with what you reported lost or found.
            </p>
          </div>
          <Link
            href="/matches"
            className="inline-flex items-center gap-1 text-[13.5px] font-semibold text-[#163D30] dark:text-[#DAF69A] hover:underline"
          >
            View all matches <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </Link>
        </div>

        {isLoading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="h-28 rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] animate-pulse" />
            <div className="h-28 rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] animate-pulse" />
          </div>
        ) : suggestedMatches.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {suggestedMatches.map((match) => {
              const userOwnsLost = myReports.some((r) => r.id === match.lostReportId);
              const counterpart = userOwnsLost ? match.foundReport : match.lostReport;
              const mine = userOwnsLost ? match.lostReport : match.foundReport;
              const tierInfo = matchConfidenceLabel(match.confidenceTier);

              return (
                <div
                  key={match.id}
                  className="rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] p-4 flex items-center gap-4 hover:border-[var(--ll-border-strong)] transition-colors"
                >
                  <div className="w-20 h-20 rounded-xl overflow-hidden shrink-0 bg-[var(--ll-surface-subtle)] border border-[var(--ll-border)]">
                    {counterpart.images?.[0] ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={counterpart.images[0]}
                        alt={counterpart.title}
                        loading="lazy"
                        decoding="async"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <CategoryVisualFallback category={counterpart.category} compact />
                    )}
                  </div>

                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant={tierInfo.variant}>{tierInfo.label}</Badge>
                      <span className="text-[12px] text-[var(--ll-ink-muted)] truncate">
                        Matches your {mine.type} report
                      </span>
                    </div>
                    <h3 className="font-display text-[15.5px] font-bold text-[var(--ll-ink)] truncate">
                      {counterpart.title}
                    </h3>
                    <p className="text-[12.5px] text-[var(--ll-ink-muted)] flex items-center gap-1.5 truncate">
                      <MapPin className="w-3.5 h-3.5 shrink-0 text-[var(--ll-ink-subtle)]" aria-hidden="true" />
                      <span className="truncate">{counterpart.locationBuilding}</span>
                      <span aria-hidden="true">·</span>
                      <span className="shrink-0 tabular-nums">{formatDate(counterpart.dateOccurred)}</span>
                    </p>
                  </div>

                  <Link
                    href={`/items/${counterpart.id}`}
                    className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'shrink-0')}
                  >
                    Inspect
                  </Link>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] px-6 py-7 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-[var(--ll-surface-subtle)] text-[#163D30] dark:text-[#DAF69A] flex items-center justify-center shrink-0">
                <Sparkles className="w-5 h-5" aria-hidden="true" />
              </div>
              <div>
                <p className="text-[14.5px] font-semibold text-[var(--ll-ink)]">
                  No candidate matches yet
                </p>
                <p className="text-[13px] text-[var(--ll-ink-muted)] mt-0.5">
                  When a campus report aligns with your lost or found item, it will surface here and send an in-app notification.
                </p>
              </div>
            </div>
            <Link
              href="/discover"
              className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'shrink-0')}
            >
              Browse campus items
            </Link>
          </div>
        )}
      </section>

      {/* Recent Campus Marketplace Feed */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-[20px] font-bold text-[var(--ll-ink)] tracking-[-0.015em]">
              Recently reported on campus
            </h2>
            <p className="text-[13.5px] text-[var(--ll-ink-muted)]">
              Fresh lost and found belongings posted by verified members of your campus.
            </p>
          </div>
          <Link
            href="/discover"
            className="inline-flex items-center gap-1 text-[13.5px] font-semibold text-[#163D30] dark:text-[#DAF69A] hover:underline"
          >
            Explore directory <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </Link>
        </div>

        {isLoading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {Array.from({ length: 3 }).map((_, idx) => (
              <ItemCardSkeleton key={idx} layout="grid" />
            ))}
          </div>
        ) : recentCampusItems.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {recentCampusItems.map((item) => (
              <ItemCard key={item.id} item={item} layout="grid" />
            ))}
          </div>
        ) : (
          <EmptyState
            title="Campus directory is ready for its first listing"
            description="No active lost or found reports have been filed on your campus yet. Post an item to help kick off recovery."
            actionLabel="Report lost item"
            onAction={() => router.push('/report/lost')}
            secondaryActionLabel="Report found item"
            onSecondaryAction={() => router.push('/report/found')}
          />
        )}
      </section>

      {/* Split Workspace: My Reports + Active Claims */}
      <section id="my-reports" className="grid grid-cols-1 lg:grid-cols-12 gap-8 scroll-mt-24">
        {/* My Reports */}
        <div className="lg:col-span-7 space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="font-display text-[20px] font-bold text-[var(--ll-ink)] tracking-[-0.015em]">
                My reports
              </h2>
              <p className="text-[13.5px] text-[var(--ll-ink-muted)]">
                Edit details, update custody, or close items you have recovered.
              </p>
            </div>
            <Link
              href="/report/lost"
              className="inline-flex items-center gap-1 text-[13px] font-semibold text-[#163D30] dark:text-[#DAF69A] hover:underline"
            >
              New report <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </Link>
          </div>

          {isLoading ? (
            <div className="space-y-3">
              <div className="h-24 rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] animate-pulse" />
              <div className="h-24 rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] animate-pulse" />
            </div>
          ) : myReports.length > 0 ? (
            <div className="rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] divide-y divide-[var(--ll-border)] overflow-hidden">
              {myReports.map((report) => {
                const canClose =
                  report.status !== 'closed' &&
                  report.status !== 'returned' &&
                  report.status !== 'pending_claim';

                return (
                  <div
                    key={report.id}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-[var(--ll-bg)]/45 transition-colors"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <Link
                        href={`/items/${report.id}`}
                        className="w-14 h-14 rounded-xl overflow-hidden shrink-0 bg-[var(--ll-surface-subtle)] border border-[var(--ll-border)] block"
                      >
                        {report.images[0] ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={report.images[0]}
                            alt={report.title}
                            loading="lazy"
                            decoding="async"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <CategoryVisualFallback category={report.category} compact />
                        )}
                      </Link>

                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <StatusBadge status={report.status} type={report.type} />
                          <span className="font-mono text-[12px] text-[var(--ll-ink-subtle)] tabular-nums">
                            {report.referenceNumber}
                          </span>
                        </div>
                        <Link
                          href={`/items/${report.id}`}
                          className="font-display text-[15px] font-bold text-[var(--ll-ink)] hover:text-[#163D30] dark:hover:text-[#DAF69A] block truncate"
                        >
                          {report.title}
                        </Link>
                        <p className="text-[12.5px] text-[var(--ll-ink-muted)] truncate">
                          {report.locationBuilding} · {formatDate(report.dateOccurred)}
                          {typeof report.claimsCount === 'number' && report.claimsCount > 0
                            ? ` · ${report.claimsCount} ${report.claimsCount === 1 ? 'claim' : 'claims'}`
                            : ''}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <Link
                        href={`/items/${report.id}`}
                        className={buttonVariants({ variant: 'ghost', size: 'sm' })}
                      >
                        View
                      </Link>
                      {report.status !== 'returned' && report.status !== 'closed' && (
                        <Link
                          href={`/items/${report.id}?edit=1`}
                          className={buttonVariants({ variant: 'outline', size: 'sm' })}
                        >
                          <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                          Edit
                        </Link>
                      )}
                      {canClose && (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => setClosingReportId(report.id)}
                          className="text-[var(--ll-ink-muted)] hover:text-[var(--ll-danger)]"
                        >
                          <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                          Close
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <EmptyState
              title="You have not filed any reports yet"
              description="Submit a lost report so LostLink can watch for matches, or log a found item to help reunite it."
              actionLabel="Report lost item"
              onAction={() => router.push('/report/lost')}
              secondaryActionLabel="Report found item"
              onSecondaryAction={() => router.push('/report/found')}
            />
          )}
        </div>

        {/* Active Claims (Outgoing & Incoming) */}
        <div className="lg:col-span-5 space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="font-display text-[20px] font-bold text-[var(--ll-ink)] tracking-[-0.015em]">
                Active claims &amp; handovers
              </h2>
              <p className="text-[13.5px] text-[var(--ll-ink-muted)]">
                Ownership reviews you submitted or received on your found items.
              </p>
            </div>
            <Link
              href="/claims"
              className="inline-flex items-center gap-1 text-[13px] font-semibold text-[#163D30] dark:text-[#DAF69A] hover:underline"
            >
              All claims <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </Link>
          </div>

          {isLoading ? (
            <div className="h-36 rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] animate-pulse" />
          ) : activeClaims.length > 0 ? (
            <div className="rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] divide-y divide-[var(--ll-border)] overflow-hidden">
              {activeClaims.map((claim) => {
                const isIncoming = user?.id && claim.finderId === user.id;
                return (
                  <div key={claim.id} className="p-4 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[12px] text-[var(--ll-ink-subtle)] tabular-nums">
                        {claim.referenceNumber}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {isIncoming && <Badge variant="warning">Needs review</Badge>}
                        <Badge variant="info" className="capitalize">
                          {claim.status.replace(/_/g, ' ')}
                        </Badge>
                      </div>
                    </div>

                    <p className="font-display text-[15px] font-bold text-[var(--ll-ink)] truncate">
                      {claim.report?.title || 'Campus listing'}
                    </p>

                    <div className="flex items-center justify-between gap-2 text-[12.5px] text-[var(--ll-ink-muted)]">
                      <span className="tabular-nums">Updated {formatDate(claim.updatedAt)}</span>
                      <Link
                        href={`/claims/${claim.id}`}
                        className="inline-flex items-center gap-1 font-semibold text-[#163D30] dark:text-[#DAF69A] hover:underline"
                      >
                        {isIncoming ? 'Review claim' : 'Track claim'}
                        <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] p-6 text-center space-y-2">
              <p className="text-[14px] font-semibold text-[var(--ll-ink)]">
                No active claims right now
              </p>
              <p className="text-[13px] text-[var(--ll-ink-muted)] leading-relaxed">
                When you claim a found item or someone claims an item you found, verification progress appears here.
              </p>
            </div>
          )}
        </div>
      </section>

      <ConfirmDialog
        isOpen={Boolean(closingReportId)}
        onClose={() => setClosingReportId(null)}
        onConfirm={() => void confirmCloseReport()}
        title="Close this report?"
        message="Closing marks this listing resolved and stops new match notifications for it."
        confirmLabel="Close report"
        variant="destructive"
        isLoading={isClosing}
      />
    </PageContainer>
  );
};
