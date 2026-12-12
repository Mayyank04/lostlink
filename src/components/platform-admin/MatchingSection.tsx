'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { GitCompare, Activity, Key, RefreshCw, Cpu } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/context/ToastContext';

export function MatchingSection() {
  const { success, error } = useToast();
  const [matchingData, setMatchingData] = useState<any>(null);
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
        error('Error', data.error || 'Could not load matching operations.');
      }
    } catch {
      error('Network Error', 'Unable to query matching status.');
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
      if (data.success) {
        success('Matching Queue Processed', data.message);
        void loadMatchingData();
      } else {
        error('Processing Failed', data.error);
      }
    } catch {
      error('Network Error', 'Unable to run matching queue.');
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
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <GitCompare className="w-5 h-5 text-brandTeal-700" />
            Deterministic Matching Engine &amp; Queue
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Bounded inline matching runs automatically on report submission; queued fallback jobs can be drained on demand below.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Button type="button" size="sm" variant="outline" onClick={() => void loadMatchingData()} className="text-xs whitespace-nowrap">
            <RefreshCw className="w-3.5 h-3.5 mr-1" />
            Refresh
          </Button>
          <Button
            type="button"
            size="sm"
            variant="primary"
            onClick={() => void handleRunQueue()}
            isLoading={isProcessing}
            disabled={isProcessing}
            className="text-xs whitespace-nowrap"
          >
            <Cpu className="w-3.5 h-3.5 mr-1" />
            Process Queued Jobs
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Recorded Matches</span>
            <GitCompare className="w-4 h-4 text-brandTeal-700" />
          </div>
          <p className="text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
            {isLoading && !matchingData ? '—' : matchingData?.totalMatches ?? 0}
          </p>
          <p className="text-xs text-slate-500">
            {matchingData?.highConfidenceMatches ?? 0} high-confidence pairs
          </p>
        </div>

        <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Queue Backlog</span>
            <Activity className="w-4 h-4 text-amber-600" />
          </div>
          <p className="text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
            {queuedCount} queued
          </p>
          <p className="text-xs text-slate-500">{failedCount} failed jobs eligible for retry</p>
        </div>

        <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Optional Hybrid Workers</span>
            <Key className="w-4 h-4 text-slate-500" />
          </div>
          <p className="text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
            {workersActive} / {workersTotal}
          </p>
          <p className="text-xs text-slate-500">Not required on Vercel Serverless</p>
        </div>
      </div>
    </div>
  );
}
