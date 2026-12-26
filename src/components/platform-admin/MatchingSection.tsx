'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { GitCompare, Activity, Key, RefreshCw, Cpu } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/context/ToastContext';

interface MatchingTelemetry {
  totalMatches?: number;
  highConfidenceMatches?: number;
  queueCounts?: { QUEUED?: number; FAILED?: number; COMPLETED?: number };
  workersSummary?: { active?: number; total?: number };
}

export function MatchingSection() {
  const { success, error } = useToast();
  const [matchingData, setMatchingData] = useState<MatchingTelemetry | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isProcessing, setIsProcessing] = useState(false);

  const loadMatchingData = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await fetch('/api/platform-admin/matching', { cache: 'no-store' });
      const data = await res.json();
      if (data.success || data.workers) {
        setMatchingData(data);
      } else {
        error('Error loading matching status', data.error || 'Request failed');
      }
    } catch {
      error('Network error', 'Unable to query matching operations.');
    } finally {
      setIsLoading(false);
    }
  }, [error]);

  useEffect(() => {
    void loadMatchingData();
  }, [loadMatchingData]);

  const handleRunQueue = async () => {
    setIsProcessing(true);
    try {
      const res = await fetch('/api/platform-admin/matching', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ limit: 20, retryFailed: true }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        success('Matching queue processed', data.message);
        await loadMatchingData();
      } else {
        error('Processing failed', data.error || 'Could not drain matching queue.');
      }
    } catch {
      error('Network error', 'Unable to trigger matching queue.');
    } finally {
      setIsProcessing(false);
    }
  };

  const workersActive = matchingData?.workersSummary?.active ?? 0;
  const workersTotal = matchingData?.workersSummary?.total ?? 0;
  const queuedCount = matchingData?.queueCounts?.QUEUED ?? 0;
  const failedCount = matchingData?.queueCounts?.FAILED ?? 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-[22px] font-extrabold text-[var(--ll-ink)] tracking-[-0.02em] flex items-center gap-2">
            <GitCompare className="w-5 h-5 text-[#163D30] dark:text-[#DAF69A]" aria-hidden="true" />
            Deterministic matching &amp; queue
          </h1>
          <p className="text-[13.5px] text-[var(--ll-ink-muted)] mt-0.5">
            Bounded rule-based matching executes inline on report submission; queued fallback retries can be drained on demand.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Button type="button" size="sm" variant="outline" onClick={() => void loadMatchingData()}>
            <RefreshCw className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />
            Refresh
          </Button>
          <Button
            type="button"
            size="sm"
            variant="primary"
            onClick={() => void handleRunQueue()}
            isLoading={isProcessing}
            disabled={isProcessing}
          >
            <Cpu className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />
            Drain queued jobs
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-5 rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[13px] font-medium text-[var(--ll-ink-muted)]">Recorded matches</span>
            <GitCompare className="w-4 h-4 text-[#163D30] dark:text-[#DAF69A]" aria-hidden="true" />
          </div>
          <p className="font-display text-[28px] font-extrabold text-[var(--ll-ink)] tabular-nums">
            {isLoading && !matchingData ? '—' : matchingData?.totalMatches ?? 0}
          </p>
          <p className="text-[12.5px] text-[var(--ll-ink-muted)]">
            {matchingData?.highConfidenceMatches ?? 0} high-confidence pairs
          </p>
        </div>

        <div className="p-5 rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[13px] font-medium text-[var(--ll-ink-muted)]">Queue backlog</span>
            <Activity className="w-4 h-4 text-[var(--ll-warning)]" aria-hidden="true" />
          </div>
          <p className="font-display text-[28px] font-extrabold text-[var(--ll-ink)] tabular-nums">
            {queuedCount}
          </p>
          <p className="text-[12.5px] text-[var(--ll-ink-muted)]">
            {failedCount} failed jobs eligible for retry
          </p>
        </div>

        <div className="p-5 rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[13px] font-medium text-[var(--ll-ink-muted)]">Optional hybrid workers</span>
            <Key className="w-4 h-4 text-[var(--ll-ink-muted)]" aria-hidden="true" />
          </div>
          <p className="font-display text-[28px] font-extrabold text-[var(--ll-ink)] tabular-nums">
            {workersActive} / {workersTotal}
          </p>
          <p className="text-[12.5px] text-[var(--ll-ink-muted)]">
            Optional — serverless cron handles retries automatically
          </p>
        </div>
      </div>
    </div>
  );
}
