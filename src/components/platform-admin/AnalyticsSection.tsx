'use client';

import React from 'react';
import { BarChart3 } from 'lucide-react';
import { DataTable, type DataTableColumn } from '@/components/ui/DataTable';

interface CollegeBreakdownRow {
  id: string;
  name: string;
  slug: string;
  status: string;
  campuses: number;
  members: number;
  reports: number;
  returned: number;
  recoveryRate: number;
}

interface CategoryBreakdownRow {
  category: string;
  count: number;
}

interface OverviewShape {
  stats?: {
    totalColleges?: number;
    registeredStudents?: number;
    lostReports?: number;
    foundReports?: number;
    returnedItems?: number;
    recoveryRate?: number;
    activeMatches?: number;
    pendingClaims?: number;
  };
  collegesBreakdown?: CollegeBreakdownRow[];
  categoryBreakdown?: CategoryBreakdownRow[];
}

export function AnalyticsSection({
  overviewData,
}: {
  overviewData: Record<string, unknown> | null;
}) {
  const data = (overviewData || {}) as OverviewShape;
  const stats = {
    totalColleges: data.stats?.totalColleges ?? 0,
    registeredStudents: data.stats?.registeredStudents ?? 0,
    lostReports: data.stats?.lostReports ?? 0,
    foundReports: data.stats?.foundReports ?? 0,
    returnedItems: data.stats?.returnedItems ?? 0,
    recoveryRate: data.stats?.recoveryRate ?? 0,
    activeMatches: data.stats?.activeMatches ?? 0,
    pendingClaims: data.stats?.pendingClaims ?? 0,
  };

  const totalReports = stats.lostReports + stats.foundReports;
  const collegesBreakdown = data.collegesBreakdown || [];
  const categoryBreakdown = data.categoryBreakdown || [];
  const maxCategoryCount = Math.max(1, ...categoryBreakdown.map((c) => c.count));

  const collegeColumns: DataTableColumn<CollegeBreakdownRow>[] = [
    {
      key: 'name',
      header: 'Institution',
      sortable: true,
      sortValue: (row) => row.name,
      render: (c) => (
        <div>
          <p className="font-semibold text-[var(--ll-ink)]">{c.name}</p>
          <p className="text-[12px] font-mono text-[var(--ll-ink-muted)]">{c.slug}</p>
        </div>
      ),
    },
    {
      key: 'members',
      header: 'Members',
      sortable: true,
      sortValue: (row) => row.members,
      render: (c) => <span className="font-semibold tabular-nums">{c.members}</span>,
    },
    {
      key: 'reports',
      header: 'Reports',
      sortable: true,
      sortValue: (row) => row.reports,
      render: (c) => <span className="font-semibold tabular-nums">{c.reports}</span>,
    },
    {
      key: 'returned',
      header: 'Returned',
      sortable: true,
      sortValue: (row) => row.returned,
      render: (c) => (
        <span className="font-semibold tabular-nums text-[var(--ll-success)]">{c.returned}</span>
      ),
    },
    {
      key: 'recoveryRate',
      header: 'Recovery rate',
      sortable: true,
      align: 'right',
      sortValue: (row) => row.recoveryRate,
      render: (c) => (
        <span className="font-mono text-[13px] font-semibold text-[#163D30] dark:text-[#DAF69A]">
          {c.recoveryRate}%
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-[22px] font-extrabold text-[var(--ll-ink)] tracking-[-0.02em] flex items-center gap-2">
          <BarChart3 className="w-5 h-5 text-[#163D30] dark:text-[#DAF69A]" aria-hidden="true" />
          Cross-institutional recovery analytics
        </h1>
        <p className="text-[13.5px] text-[var(--ll-ink-muted)] mt-0.5">
          Measured directly from live PostgreSQL item, claim, and confirmed handover records.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="p-5 rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] space-y-1.5">
          <span className="text-[13px] font-medium text-[var(--ll-ink-muted)]">Total active reports</span>
          <p className="font-display text-[30px] font-extrabold text-[var(--ll-ink)] tabular-nums">
            {totalReports}
          </p>
          <p className="text-[12.5px] text-[var(--ll-ink-muted)]">
            {stats.lostReports} lost · {stats.foundReports} found
          </p>
        </div>

        <div className="p-5 rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] space-y-1.5">
          <span className="text-[13px] font-medium text-[var(--ll-ink-muted)]">Confirmed returns</span>
          <p className="font-display text-[30px] font-extrabold text-[var(--ll-success)] tabular-nums">
            {stats.returnedItems}
          </p>
          <p className="text-[12.5px] text-[var(--ll-ink-muted)]">
            Completed via single-use 6-digit handover verification
          </p>
        </div>

        <div className="p-5 rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] space-y-1.5">
          <span className="text-[13px] font-medium text-[var(--ll-ink-muted)]">Platform recovery rate</span>
          <p className="font-display text-[30px] font-extrabold text-[#163D30] dark:text-[#DAF69A] tabular-nums">
            {stats.recoveryRate}%
          </p>
          <p className="text-[12.5px] text-[var(--ll-ink-muted)]">
            {stats.activeMatches} recorded matches · {stats.pendingClaims} active claims
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 space-y-2.5">
          <h2 className="font-display text-[15px] font-bold text-[var(--ll-ink)]">
            Per-institution recovery breakdown
          </h2>
          <DataTable
            columns={collegeColumns}
            data={collegesBreakdown}
            keyExtractor={(row) => row.id}
            caption="Per-institution recovery breakdown"
            emptyTitle="No institutions to compare yet"
            emptyDescription="Per-institution recovery metrics populate once reports are recorded."
          />
        </div>

        <div className="lg:col-span-5 rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] p-5 space-y-4">
          <h2 className="font-display text-[15px] font-bold text-[var(--ll-ink)]">
            Top reported categories
          </h2>
          {categoryBreakdown.length === 0 ? (
            <p className="text-[13px] text-[var(--ll-ink-muted)] py-6 text-center">
              No category reports recorded yet.
            </p>
          ) : (
            <div className="space-y-3">
              {categoryBreakdown.map((row) => {
                const widthPct = Math.max(8, Math.round((row.count / maxCategoryCount) * 100));
                return (
                  <div key={row.category} className="space-y-1">
                    <div className="flex items-center justify-between text-[13px]">
                      <span className="font-medium text-[var(--ll-ink)] capitalize">
                        {row.category.replace(/_/g, ' ')}
                      </span>
                      <span className="font-mono font-semibold text-[var(--ll-ink-muted)] tabular-nums">
                        {row.count}
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-[var(--ll-surface-subtle)] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#163D30] dark:bg-[#DAF69A]"
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
