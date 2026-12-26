'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { MatchConfidenceTier, MatchResult } from '@/types/match';
import { MatchingService } from '@/lib/services/api';
import { useCampusSync } from '@/hooks/useCampusSync';
import { MatchComparison } from '@/components/matching/MatchComparison';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/Button';
import { PageContainer, PageHeader } from '@/components/ui/PageShell';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/Tabs';
import { InlineNotice } from '@/components/feedback/InlineNotice';
import { MatchResultSkeleton } from '@/components/common/LoadingSkeleton';
import { RefreshCw, SlidersHorizontal } from 'lucide-react';

export default function MatchesPage() {
  const router = useRouter();
  const { user, activeCollege } = useAuth();
  const { info, success, error } = useToast();

  const [matches, setMatches] = useState<MatchResult[]>([]);
  const [viewTab, setViewTab] = useState<'active' | 'dismissed'>('active');
  const [filterConfidence, setFilterConfidence] = useState<'all' | MatchConfidenceTier>('all');
  const [isLoading, setIsLoading] = useState(true);
  const [isRecalculating, setIsRecalculating] = useState(false);
  const [busyByMatchId, setBusyByMatchId] = useState<Record<string, 'dismiss' | 'restore'>>({});

  const fetchMatches = useCallback(
    async (options?: { silent?: boolean }) => {
      if (!options?.silent) {
        setIsLoading(true);
      }
      try {
        const results = await MatchingService.getAllMatches(activeCollege?.id, {
          includeDismissed: true,
        });
        setMatches(results);
      } catch {
        if (!options?.silent) {
          error('Unable to load matches', 'Please refresh and try again.');
        }
      } finally {
        if (!options?.silent) {
          setIsLoading(false);
        }
      }
    },
    [activeCollege?.id, error]
  );

  useEffect(() => {
    void fetchMatches();
  }, [fetchMatches]);

  useCampusSync({
    tags: ['matches', 'items', 'claims'],
    pollIntervalMs: 30000,
    pauseWhen: isRecalculating,
    onSync: () => fetchMatches({ silent: true }),
  });

  const handleRecalculate = async () => {
    setIsRecalculating(true);
    try {
      const res = await MatchingService.recalculateMatches({
        collegeId: activeCollege?.id || undefined,
      });
      if (res.success) {
        success(
          'Matches refreshed',
          res.count
            ? `Evaluated active reports and found ${res.count} candidate match${res.count === 1 ? '' : 'es'}.`
            : 'All active reports are up to date with current campus listings.'
        );
      } else {
        error('Refresh failed', res.error || 'Could not re-run matching right now.');
      }
      await fetchMatches();
    } finally {
      setIsRecalculating(false);
    }
  };

  const handleDismiss = async (matchId: string) => {
    setBusyByMatchId((prev) => ({ ...prev, [matchId]: 'dismiss' }));
    try {
      const res = await MatchingService.dismissMatch(matchId);
      if (res.success) {
        setMatches((prev) =>
          prev.map((m) =>
            m.id === matchId ? { ...m, status: 'DISMISSED', isDismissed: true } : m
          )
        );
        info('Match hidden', 'Moved to Dismissed. You can restore it anytime.');
      } else {
        error('Could not dismiss match', res.error || 'Please try again.');
      }
    } finally {
      setBusyByMatchId((prev) => {
        const next = { ...prev };
        delete next[matchId];
        return next;
      });
    }
  };

  const handleRestore = async (matchId: string) => {
    setBusyByMatchId((prev) => ({ ...prev, [matchId]: 'restore' }));
    try {
      const res = await MatchingService.restoreMatch(matchId);
      if (res.success) {
        setMatches((prev) =>
          prev.map((m) =>
            m.id === matchId ? { ...m, status: 'ACTIVE', isDismissed: false } : m
          )
        );
        success('Match restored', 'Returned to your active potential matches.');
      } else {
        error('Could not restore match', res.error || 'Please try again.');
      }
    } finally {
      setBusyByMatchId((prev) => {
        const next = { ...prev };
        delete next[matchId];
        return next;
      });
    }
  };

  const activeList = matches.filter((m) => !m.isDismissed);
  const dismissedList = matches.filter((m) => m.isDismissed);

  const visibleMatches = (viewTab === 'active' ? activeList : dismissedList).filter(
    (m) => filterConfidence === 'all' || m.confidenceTier === filterConfidence
  );

  return (
    <PageContainer size="default" className="py-8 sm:py-10 space-y-6">
      <PageHeader
        title="Potential matches"
        subtitle={`Side-by-side pairings between lost and found reports across ${activeCollege?.name || 'IILM University, Greater Noida'}.`}
        actions={
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={handleRecalculate}
            isLoading={isRecalculating}
            disabled={isLoading || isRecalculating}
          >
            <RefreshCw className="w-4 h-4" aria-hidden="true" />
            Refresh matches
          </Button>
        }
      />

      <InlineNotice tone="info" title="Deterministic 7-factor matching">
        Reports are paired automatically across category (20 pts), item name (20 pts), description (15 pts), campus location (15 pts), timeline (10 pts), brand (10 pts), and color (10 pts). Matches indicate public similarity only — private ownership proof is verified separately before handover.
      </InlineNotice>

      {/* Filter Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <Tabs
          value={viewTab}
          onValueChange={(val) => setViewTab(val as 'active' | 'dismissed')}
          variant="segmented"
          className="space-y-0"
        >
          <TabsList label="Match visibility filter">
            <TabsTrigger value="active" count={activeList.length}>
              Active matches
            </TabsTrigger>
            <TabsTrigger value="dismissed" count={dismissedList.length}>
              Dismissed
            </TabsTrigger>
          </TabsList>
        </Tabs>

        <div className="flex items-center gap-2">
          <SlidersHorizontal className="w-4 h-4 text-[var(--ll-ink-subtle)]" aria-hidden="true" />
          <label htmlFor="match-confidence-filter" className="sr-only">
            Filter matches by confidence level
          </label>
          <select
            id="match-confidence-filter"
            value={filterConfidence}
            onChange={(e) => setFilterConfidence(e.target.value as 'all' | MatchConfidenceTier)}
            className="h-10 px-3.5 rounded-xl border border-[var(--ll-border-strong)] bg-[var(--ll-surface)] text-[13px] font-medium text-[var(--ll-ink)] focus:outline-none focus:ring-2 focus:ring-[var(--ll-ring)]"
          >
            <option value="all">All match levels</option>
            <option value="strong">Strong matches (80%+)</option>
            <option value="possible">Possible matches (60–79%)</option>
            <option value="low">Low overlap (&lt;60%)</option>
          </select>
        </div>
      </div>

      {/* Matches List */}
      {isLoading ? (
        <div className="space-y-4">
          {Array.from({ length: 3 }).map((_, i) => (
            <MatchResultSkeleton key={i} />
          ))}
        </div>
      ) : visibleMatches.length > 0 ? (
        <div className="space-y-5">
          {visibleMatches.map((match) => (
            <MatchComparison
              key={match.id}
              match={match}
              currentUserId={user?.id}
              onDismiss={viewTab === 'active' ? handleDismiss : undefined}
              onRestore={viewTab === 'dismissed' ? handleRestore : undefined}
              busyAction={busyByMatchId[match.id] || null}
            />
          ))}
        </div>
      ) : (
        <EmptyState
          title={
            viewTab === 'dismissed'
              ? 'No dismissed matches'
              : filterConfidence !== 'all'
              ? 'No matches in this tier'
              : 'No potential matches yet'
          }
          description={
            viewTab === 'dismissed'
              ? 'Matches you hide with "Not my item" appear here so you can restore them if needed.'
              : filterConfidence !== 'all'
              ? 'Try switching the confidence filter back to "All match levels".'
              : 'New lost and found reports are compared automatically as they arrive. Submit a report or browse the campus directory.'
          }
          actionLabel={viewTab === 'dismissed' ? 'View active matches' : 'Report lost item'}
          onAction={() =>
            viewTab === 'dismissed' ? setViewTab('active') : router.push('/report/lost')
          }
          secondaryActionLabel="Browse directory"
          onSecondaryAction={() => router.push('/discover')}
        />
      )}
    </PageContainer>
  );
}
