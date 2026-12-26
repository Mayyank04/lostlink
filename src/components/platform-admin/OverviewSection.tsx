'use client';

import React from 'react';
import {
  Building2,
  Users,
  FileText,
  ShieldCheck,
  GitCompare,
  CheckCircle2,
  Server,
  ArrowUpRight,
  ScrollText,
  Scale,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { DashboardStatsSkeleton } from '@/components/common/LoadingSkeleton';
import type { PlatformAdminSection } from '@/components/platform-admin/AdminSidebar';

interface OverviewStats {
  totalColleges: number;
  activeColleges: number;
  pendingColleges: number;
  pendingApplications?: number;
  registeredStudents: number;
  verifiedStudents: number;
  lostReports: number;
  foundReports: number;
  activeMatches: number;
  pendingClaims: number;
  disputedClaims?: number;
  returnedItems: number;
  suspendedAccounts: number;
  totalWorkers: number;
  activeWorkers: number;
  pendingMessageReports?: number;
  recoveryRate: number;
}

interface AuditEntry {
  id: string;
  action: string;
  timestamp: string;
  actor?: { name?: string | null; email?: string | null } | null;
  college?: { name?: string | null } | null;
}

interface OverviewPayload {
  stats?: OverviewStats;
  summary?: OverviewStats;
  recentAuditLogs?: AuditEntry[];
  queue?: { QUEUED?: number; FAILED?: number; COMPLETED?: number };
}

interface OverviewSectionProps {
  overviewData: Record<string, unknown> | null;
  isLoading: boolean;
  onRefresh: () => void;
  onNavigateSection: (section: PlatformAdminSection) => void;
}

export function OverviewSection({
  overviewData,
  isLoading,
  onRefresh,
  onNavigateSection,
}: OverviewSectionProps) {
  const payload = overviewData as OverviewPayload | null;

  if (isLoading && !payload) {
    return (
      <div className="space-y-6">
        <div className="h-24 rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] animate-pulse" />
        <DashboardStatsSkeleton />
      </div>
    );
  }

  const stats: OverviewStats = payload?.stats ||
    payload?.summary || {
      totalColleges: 0,
      activeColleges: 0,
      pendingColleges: 0,
      pendingApplications: 0,
      registeredStudents: 0,
      verifiedStudents: 0,
      lostReports: 0,
      foundReports: 0,
      activeMatches: 0,
      pendingClaims: 0,
      disputedClaims: 0,
      returnedItems: 0,
      suspendedAccounts: 0,
      totalWorkers: 0,
      activeWorkers: 0,
      pendingMessageReports: 0,
      recoveryRate: 0,
    };

  const recentLogs = payload?.recentAuditLogs || [];
  const queueQueued = payload?.queue?.QUEUED ?? 0;
  const queueFailed = payload?.queue?.FAILED ?? 0;

  const cards: Array<{
    title: string;
    value: string | number;
    sub: string;
    icon: React.ComponentType<{ className?: string }>;
    target: PlatformAdminSection;
    tone: string;
  }> = [
    {
      title: 'Institutions',
      value: stats.totalColleges,
      sub: `${stats.activeColleges} active · ${stats.pendingApplications ?? stats.pendingColleges} pending`,
      icon: Building2,
      target: 'colleges',
      tone: 'bg-[#163D30]/10 text-[#163D30] dark:bg-[#DAF69A]/15 dark:text-[#DAF69A]',
    },
    {
      title: 'Students & memberships',
      value: stats.registeredStudents.toLocaleString(),
      sub: `${stats.verifiedStudents} verified campus memberships`,
      icon: Users,
      target: 'students',
      tone: 'bg-[var(--ll-info-bg)] text-[var(--ll-info)]',
    },
    {
      title: 'Active reports',
      value: (stats.lostReports + stats.foundReports).toLocaleString(),
      sub: `${stats.lostReports} lost · ${stats.foundReports} found`,
      icon: FileText,
      target: 'reports',
      tone: 'bg-[var(--ll-warning-bg)] text-[var(--ll-warning)]',
    },
    {
      title: 'Claims & disputes',
      value: stats.pendingClaims + (stats.disputedClaims ?? 0),
      sub: `${stats.pendingClaims} awaiting review · ${stats.disputedClaims ?? 0} disputed`,
      icon: Scale,
      target: 'claims',
      tone: 'bg-[var(--ll-danger-bg)] text-[var(--ll-danger)]',
    },
    {
      title: 'Recorded matches',
      value: stats.activeMatches,
      sub: `${queueQueued} queued · ${queueFailed} failed jobs`,
      icon: GitCompare,
      target: 'matching',
      tone: 'bg-[var(--ll-surface-subtle)] text-[var(--ll-ink)]',
    },
    {
      title: 'Recovery rate',
      value: `${stats.recoveryRate}%`,
      sub: `${stats.returnedItems} confirmed item handovers`,
      icon: CheckCircle2,
      target: 'analytics',
      tone: 'bg-[var(--ll-success-bg)] text-[var(--ll-success)]',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <div className="rounded-2xl border border-[var(--ll-border)] bg-[#163D30] text-white p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-[22px] font-extrabold tracking-[-0.02em]">
            Platform operations overview
          </h1>
          <p className="text-[13.5px] text-white/80">
            Live PostgreSQL telemetry across institutions, student memberships, claims, and moderation.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={onRefresh}
            className="border-white/25 bg-white/10 text-white hover:bg-white/20"
          >
            Refresh telemetry
          </Button>
          <Button
            type="button"
            size="sm"
            variant="accent"
            onClick={() => onNavigateSection('add-college')}
          >
            Add institution
          </Button>
        </div>
      </div>

      {/* 6 Primary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <button
              type="button"
              key={card.title}
              onClick={() => onNavigateSection(card.target)}
              className="text-left p-5 rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] hover:border-[#163D30] dark:hover:border-[#DAF69A] transition-colors group"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[13px] font-semibold text-[var(--ll-ink-muted)]">
                  {card.title}
                </span>
                <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${card.tone}`}>
                  <Icon className="w-4 h-4" aria-hidden="true" />
                </div>
              </div>
              <p className="font-display text-[28px] font-extrabold text-[var(--ll-ink)] mt-2 tabular-nums leading-none">
                {card.value}
              </p>
              <div className="flex items-center justify-between gap-2 mt-2.5 text-[12.5px] text-[var(--ll-ink-muted)]">
                <span className="truncate">{card.sub}</span>
                <ArrowUpRight
                  className="w-4 h-4 shrink-0 opacity-50 group-hover:opacity-100 transition-opacity"
                  aria-hidden="true"
                />
              </div>
            </button>
          );
        })}
      </div>

      {/* Activity & System Posture */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] p-5 space-y-3.5">
          <div className="flex items-center justify-between pb-3 border-b border-[var(--ll-border)]">
            <h2 className="font-display text-[15px] font-bold text-[var(--ll-ink)] flex items-center gap-2">
              <ScrollText className="w-4 h-4 text-[#163D30] dark:text-[#DAF69A]" aria-hidden="true" />
              Recent audit events
            </h2>
            <button
              type="button"
              onClick={() => onNavigateSection('audit')}
              className="text-[13px] font-semibold text-[#163D30] dark:text-[#DAF69A] hover:underline"
            >
              View ledger
            </button>
          </div>

          <div className="space-y-2">
            {recentLogs.length > 0 ? (
              recentLogs.slice(0, 6).map((log) => (
                <div
                  key={log.id}
                  className="p-3 rounded-xl bg-[var(--ll-surface-subtle)]/70 border border-[var(--ll-border)] flex items-center justify-between gap-3 text-[13px]"
                >
                  <div className="min-w-0">
                    <p className="font-mono text-[12px] font-semibold text-[var(--ll-ink)] truncate">
                      {log.action}
                    </p>
                    <p className="text-[12px] text-[var(--ll-ink-muted)] truncate mt-0.5">
                      {log.actor?.name || 'System'}
                      {log.actor?.email ? ` (${log.actor.email})` : ''}
                      {log.college?.name ? ` · ${log.college.name}` : ''}
                    </p>
                  </div>
                  <span className="text-[12px] font-mono text-[var(--ll-ink-subtle)] shrink-0 tabular-nums">
                    {new Date(log.timestamp).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
              ))
            ) : (
              <p className="text-[13px] text-[var(--ll-ink-muted)] py-6 text-center">
                No audit events logged yet.
              </p>
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] p-5 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-[var(--ll-border)]">
            <h2 className="font-display text-[15px] font-bold text-[var(--ll-ink)] flex items-center gap-2">
              <Server className="w-4 h-4 text-[#163D30] dark:text-[#DAF69A]" aria-hidden="true" />
              Operational posture
            </h2>
            <button
              type="button"
              onClick={() => onNavigateSection('infrastructure')}
              className="text-[13px] font-semibold text-[#163D30] dark:text-[#DAF69A] hover:underline"
            >
              Health checks
            </button>
          </div>

          <div className="space-y-3 text-[13px]">
            <div className="flex items-center justify-between p-3.5 rounded-xl bg-[var(--ll-success-bg)] border border-[var(--ll-success-border)] text-[var(--ll-success)]">
              <div className="flex items-center gap-2 font-semibold">
                <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>PostgreSQL database pool</span>
              </div>
              <span className="font-mono text-[12px] font-semibold">Connected</span>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => onNavigateSection('moderation')}
                className="text-left p-3.5 rounded-xl bg-[var(--ll-surface-subtle)]/70 border border-[var(--ll-border)] hover:border-[#163D30] dark:hover:border-[#DAF69A] transition-colors"
              >
                <span className="text-[12px] text-[var(--ll-ink-muted)]">Open message reports</span>
                <p className="font-display text-[22px] font-bold text-[var(--ll-ink)] mt-1 tabular-nums">
                  {stats.pendingMessageReports ?? 0}
                </p>
              </button>

              <button
                type="button"
                onClick={() => onNavigateSection('students')}
                className="text-left p-3.5 rounded-xl bg-[var(--ll-surface-subtle)]/70 border border-[var(--ll-border)] hover:border-[#163D30] dark:hover:border-[#DAF69A] transition-colors"
              >
                <span className="text-[12px] text-[var(--ll-ink-muted)]">Suspended accounts</span>
                <p className="font-display text-[22px] font-bold text-[var(--ll-ink)] mt-1 tabular-nums">
                  {stats.suspendedAccounts}
                </p>
              </button>
            </div>

            <div className="p-3.5 rounded-xl bg-[var(--ll-surface-subtle)] border border-[var(--ll-border)] text-[12.5px] text-[var(--ll-ink-muted)] leading-relaxed">
              <strong className="text-[var(--ll-ink)]">Governance scope:</strong> High-risk actions (institution suspension, archival, domain approval, role promotion, and maintenance mode) enforce step-up password + MFA verification.
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
