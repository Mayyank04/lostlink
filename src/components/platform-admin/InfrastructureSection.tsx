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

export function InfrastructureSection() {
  const { error } = useToast();
  const [opsData, setOpsData] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(true);

  const loadOperations = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await fetch('/api/platform-admin/operations', { cache: 'no-store' });
      const data = await res.json();
      if (data.success) {
        setOpsData(data);
      } else {
        error('Error', data.error || 'Could not load operational status.');
      }
    } catch {
      error('Network Error', 'Unable to query runtime telemetry.');
    } finally {
      setIsLoading(false);
    }
  }, [error]);

  useEffect(() => {
    void loadOperations();
  }, [loadOperations]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Server className="w-5 h-5 text-brandTeal-700" />
            Runtime, Database, Storage &amp; Email Health
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Live status from PostgreSQL, configured object storage, transactional email provider, and serverless runtime.
          </p>
        </div>
        <Button type="button" size="sm" variant="outline" onClick={() => void loadOperations()} className="text-xs">
          <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
          Refresh Status
        </Button>
      </div>

      {isLoading && !opsData ? (
        <div className="p-8 text-center text-xs text-slate-500">Checking live service status...</div>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500">Database Latency</span>
                <Database className="w-4 h-4 text-emerald-600" />
              </div>
              <p className="text-2xl font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                {opsData?.database?.latencyMs ?? '—'} ms
              </p>
              <p className="text-xs text-slate-500 truncate" title={opsData?.database?.engine}>
                {opsData?.database?.engine || 'PostgreSQL'}
              </p>
            </div>

            <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500">Deployment Runtime</span>
                <Cpu className="w-4 h-4 text-brandTeal-700" />
              </div>
              <p className="text-lg font-bold text-slate-900 dark:text-white capitalize">
                {(opsData?.deployment?.mode || 'node-server').replace(/-/g, ' ')}
              </p>
              <p className="text-xs text-slate-500">
                Node {opsData?.process?.nodeVersion} · Region: {opsData?.deployment?.region || 'local'}
              </p>
            </div>

            <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500">Object Storage</span>
                <HardDrive className="w-4 h-4 text-brandTeal-700" />
              </div>
              <div className="flex items-center gap-2">
                <p className="text-lg font-bold text-slate-900 dark:text-white uppercase">
                  {opsData?.storage?.provider || 'unconfigured'}
                </p>
                {opsData?.storage?.configured ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-amber-600" />
                )}
              </div>
              <p className="text-xs text-slate-500">
                {opsData?.storage?.configured ? 'Configured' : 'Missing credentials'} ·{' '}
                {opsData?.storage?.trackedFiles ?? 0} tracked files
              </p>
            </div>

            <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500">Email Delivery</span>
                <Mail className="w-4 h-4 text-brandTeal-700" />
              </div>
              <div className="flex items-center gap-2">
                <p className="text-lg font-bold text-slate-900 dark:text-white uppercase">
                  {opsData?.email?.provider || 'unconfigured'}
                </p>
                {opsData?.email?.configured ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-amber-600" />
                )}
              </div>
              <p className="text-xs text-slate-500 truncate" title={opsData?.email?.fromAddress}>
                {opsData?.email?.configured ? 'Provider configured' : 'Credentials required'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  Serverless Matching Queue
                </h3>
                <Activity className="w-4 h-4 text-brandTeal-700" />
              </div>
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50">
                  <span className="text-[11px] text-slate-500 font-medium">Queued</span>
                  <p className="text-lg font-bold text-amber-700 dark:text-amber-400 tabular-nums">
                    {opsData?.queue?.pendingJobs ?? 0}
                  </p>
                </div>
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50">
                  <span className="text-[11px] text-slate-500 font-medium">Failed</span>
                  <p className="text-lg font-bold text-rose-700 dark:text-rose-400 tabular-nums">
                    {opsData?.queue?.failedJobs ?? 0}
                  </p>
                </div>
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50">
                  <span className="text-[11px] text-slate-500 font-medium">Completed</span>
                  <p className="text-lg font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                    {opsData?.queue?.completedJobs ?? 0}
                  </p>
                </div>
              </div>
              <p className="text-xs text-slate-500">
                Primary matching runs inline during report submission with bounded queries; queued retries are processed via daily cron or manual trigger.
              </p>
            </div>

            <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  Execution Architecture
                </h3>
                <Server className="w-4 h-4 text-slate-500" />
              </div>
              <dl className="space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <dt className="text-slate-500">Environment</dt>
                  <dd className="font-mono font-semibold text-slate-900 dark:text-white">
                    {opsData?.environment}
                  </dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="text-slate-500">Process RSS Memory</dt>
                  <dd className="font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
                    {opsData?.process?.memory?.rssMb ?? 0} MB
                  </dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="text-slate-500">Public / Private Buckets</dt>
                  <dd className="font-mono text-slate-700 dark:text-slate-300 truncate max-w-[200px]">
                    {opsData?.storage?.publicBucket} / {opsData?.storage?.privateBucket}
                  </dd>
                </div>
              </dl>
              <p className="text-xs text-slate-500 leading-relaxed pt-1 border-t border-slate-100 dark:border-slate-800">
                {opsData?.kubernetes?.note}
              </p>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
