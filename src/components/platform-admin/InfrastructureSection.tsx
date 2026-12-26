'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  Server,
  Cpu,
  Database,
  Activity,
  HardDrive,
  RefreshCw,
  Mail,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/context/ToastContext';

interface OpsPayload {
  environment?: string;
  database?: { latencyMs?: number; engine?: string };
  deployment?: { mode?: string; region?: string };
  process?: { nodeVersion?: string; memory?: { rssMb?: number } };
  storage?: {
    provider?: string;
    configured?: boolean;
    trackedFiles?: number;
    publicBucket?: string;
    privateBucket?: string;
  };
  email?: { provider?: string; configured?: boolean; fromAddress?: string };
  queue?: { pendingJobs?: number; failedJobs?: number; completedJobs?: number };
  kubernetes?: { note?: string };
}

export function InfrastructureSection() {
  const { error } = useToast();
  const [opsData, setOpsData] = useState<OpsPayload | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const loadOperations = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await fetch('/api/platform-admin/operations', { cache: 'no-store' });
      const data = await res.json();
      if (res.ok && data.success) {
        setOpsData(data);
      } else {
        error('Error loading health status', data.error || 'Could not load operational status.');
      }
    } catch {
      error('Network error', 'Unable to query runtime telemetry.');
    } finally {
      setIsLoading(false);
    }
  }, [error]);

  useEffect(() => {
    void loadOperations();
  }, [loadOperations]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-[22px] font-extrabold text-[var(--ll-ink)] tracking-[-0.02em] flex items-center gap-2">
            <Server className="w-5 h-5 text-[#163D30] dark:text-[#DAF69A]" aria-hidden="true" />
            Platform health &amp; dependencies
          </h1>
          <p className="text-[13.5px] text-[var(--ll-ink-muted)] mt-0.5">
            Live status across PostgreSQL connectivity, object storage, transactional email, and serverless runtime.
          </p>
        </div>
        <Button type="button" size="sm" variant="outline" onClick={() => void loadOperations()}>
          <RefreshCw className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />
          Refresh health
        </Button>
      </div>

      {isLoading && !opsData ? (
        <div className="p-8 text-center text-[13.5px] text-[var(--ll-ink-muted)] rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)]">
          Checking live dependency health...
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-5 rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[13px] font-medium text-[var(--ll-ink-muted)]">Database latency</span>
                <Database className="w-4 h-4 text-[var(--ll-success)]" aria-hidden="true" />
              </div>
              <p className="font-display text-[26px] font-extrabold text-[var(--ll-success)] tabular-nums">
                {opsData?.database?.latencyMs ?? '—'} ms
              </p>
              <p className="text-[12.5px] text-[var(--ll-ink-muted)] truncate">
                {opsData?.database?.engine || 'PostgreSQL'}
              </p>
            </div>

            <div className="p-5 rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[13px] font-medium text-[var(--ll-ink-muted)]">Deployment runtime</span>
                <Cpu className="w-4 h-4 text-[#163D30] dark:text-[#DAF69A]" aria-hidden="true" />
              </div>
              <p className="font-display text-[20px] font-bold text-[var(--ll-ink)] capitalize">
                {(opsData?.deployment?.mode || 'node-server').replace(/-/g, ' ')}
              </p>
              <p className="text-[12.5px] text-[var(--ll-ink-muted)]">
                Node {opsData?.process?.nodeVersion} · {opsData?.deployment?.region || 'local'}
              </p>
            </div>

            <div className="p-5 rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[13px] font-medium text-[var(--ll-ink-muted)]">Object storage</span>
                <HardDrive className="w-4 h-4 text-[#163D30] dark:text-[#DAF69A]" aria-hidden="true" />
              </div>
              <div className="flex items-center gap-2">
                <p className="font-display text-[20px] font-bold text-[var(--ll-ink)] uppercase">
                  {opsData?.storage?.provider || 'unconfigured'}
                </p>
                {opsData?.storage?.configured ? (
                  <CheckCircle2 className="w-4 h-4 text-[var(--ll-success)]" aria-hidden="true" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-[var(--ll-warning)]" aria-hidden="true" />
                )}
              </div>
              <p className="text-[12.5px] text-[var(--ll-ink-muted)]">
                {opsData?.storage?.configured ? 'Configured' : 'Credentials required'} ·{' '}
                {opsData?.storage?.trackedFiles ?? 0} tracked files
              </p>
            </div>

            <div className="p-5 rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[13px] font-medium text-[var(--ll-ink-muted)]">Email delivery</span>
                <Mail className="w-4 h-4 text-[#163D30] dark:text-[#DAF69A]" aria-hidden="true" />
              </div>
              <div className="flex items-center gap-2">
                <p className="font-display text-[20px] font-bold text-[var(--ll-ink)] uppercase">
                  {opsData?.email?.provider || 'unconfigured'}
                </p>
                {opsData?.email?.configured ? (
                  <CheckCircle2 className="w-4 h-4 text-[var(--ll-success)]" aria-hidden="true" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-[var(--ll-warning)]" aria-hidden="true" />
                )}
              </div>
              <p className="text-[12.5px] text-[var(--ll-ink-muted)] truncate">
                {opsData?.email?.configured ? 'Provider configured' : 'Missing credentials'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-5 rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-[15px] font-bold text-[var(--ll-ink)]">
                  Serverless matching queue
                </h2>
                <Activity className="w-4 h-4 text-[#163D30] dark:text-[#DAF69A]" aria-hidden="true" />
              </div>
              <div className="grid grid-cols-3 gap-2.5 text-center">
                <div className="p-3 rounded-xl bg-[var(--ll-surface-subtle)]">
                  <span className="text-[12px] text-[var(--ll-ink-muted)]">Queued</span>
                  <p className="font-display text-[20px] font-bold text-[var(--ll-warning)] tabular-nums mt-0.5">
                    {opsData?.queue?.pendingJobs ?? 0}
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-[var(--ll-surface-subtle)]">
                  <span className="text-[12px] text-[var(--ll-ink-muted)]">Failed</span>
                  <p className="font-display text-[20px] font-bold text-[var(--ll-danger)] tabular-nums mt-0.5">
                    {opsData?.queue?.failedJobs ?? 0}
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-[var(--ll-surface-subtle)]">
                  <span className="text-[12px] text-[var(--ll-ink-muted)]">Completed</span>
                  <p className="font-display text-[20px] font-bold text-[var(--ll-success)] tabular-nums mt-0.5">
                    {opsData?.queue?.completedJobs ?? 0}
                  </p>
                </div>
              </div>
              <p className="text-[12.5px] text-[var(--ll-ink-muted)] leading-relaxed">
                Primary matching executes inline during report creation; daily maintenance cron retries any queued jobs.
              </p>
            </div>

            <div className="p-5 rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-[15px] font-bold text-[var(--ll-ink)]">
                  Runtime details
                </h2>
                <Server className="w-4 h-4 text-[var(--ll-ink-muted)]" aria-hidden="true" />
              </div>
              <dl className="space-y-2 text-[13px]">
                <div className="flex items-center justify-between">
                  <dt className="text-[var(--ll-ink-muted)]">Environment</dt>
                  <dd className="font-mono font-semibold text-[var(--ll-ink)]">
                    {opsData?.environment}
                  </dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="text-[var(--ll-ink-muted)]">Process RSS memory</dt>
                  <dd className="font-mono font-semibold text-[var(--ll-ink)] tabular-nums">
                    {opsData?.process?.memory?.rssMb ?? 0} MB
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-[var(--ll-ink-muted)]">Storage buckets</dt>
                  <dd className="font-mono text-[12px] text-[var(--ll-ink)] truncate max-w-[220px]">
                    {opsData?.storage?.publicBucket} / {opsData?.storage?.privateBucket}
                  </dd>
                </div>
              </dl>
              {opsData?.kubernetes?.note && (
                <p className="text-[12.5px] text-[var(--ll-ink-muted)] pt-2 border-t border-[var(--ll-border)] leading-relaxed">
                  {opsData.kubernetes.note}
                </p>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
