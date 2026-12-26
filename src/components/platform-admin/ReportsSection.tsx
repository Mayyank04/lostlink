'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { FileText, Eye, EyeOff, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { SearchInput } from '@/components/ui/SearchInput';
import { DataTable, type DataTableColumn } from '@/components/ui/DataTable';
import { Pagination } from '@/components/common/Pagination';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { useToast } from '@/context/ToastContext';

interface ReportRow {
  id: string;
  reportNumber: string;
  name: string;
  category: string;
  color?: string | null;
  type: 'LOST' | 'FOUND';
  status: string;
  isArchived: boolean;
  college?: { name: string } | null;
  campus?: { name: string } | null;
  reporter?: { name: string; email: string } | null;
}

export function ReportsSection() {
  const { success, error } = useToast();
  const [reports, setReports] = useState<ReportRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalItems, setTotalItems] = useState(0);
  const [pendingToggle, setPendingToggle] = useState<ReportRow | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const loadReports = useCallback(async () => {
    setIsLoading(true);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (typeFilter) params.set('type', typeFilter);
      if (statusFilter) params.set('status', statusFilter);
      params.set('page', page.toString());
      params.set('limit', '15');

      const res = await fetch(`/api/platform-admin/reports?${params.toString()}`, {
        cache: 'no-store',
      });
      const data = await res.json();
      if (res.ok && (data.success || Array.isArray(data.reports) || Array.isArray(data.items))) {
        const list = data.reports || data.items || [];
        setReports(list);
        setTotalPages(data.pagination?.totalPages || 1);
        setTotalItems(data.pagination?.total || list.length);
      } else {
        error('Error loading reports', data.error || 'Request failed');
      }
    } catch (err: unknown) {
      error('Network error', err instanceof Error ? err.message : 'Request failed');
    } finally {
      setIsLoading(false);
    }
  }, [search, typeFilter, statusFilter, page, error]);

  useEffect(() => {
    void loadReports();
  }, [loadReports]);

  const confirmToggleVisibility = async () => {
    if (!pendingToggle) return;
    setIsSubmitting(true);
    try {
      const nextArchived = !pendingToggle.isArchived;
      const res = await fetch('/api/platform-admin/reports', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reportId: pendingToggle.id,
          isArchived: nextArchived,
        }),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        success(
          nextArchived ? 'Report hidden' : 'Report restored',
          nextArchived
            ? `${pendingToggle.reportNumber} hidden from campus discovery.`
            : `${pendingToggle.reportNumber} restored to active discovery.`
        );
        setPendingToggle(null);
        await loadReports();
      } else {
        error('Moderation failed', data.error || 'Could not update report visibility.');
      }
    } catch (err: unknown) {
      error('Network error', err instanceof Error ? err.message : 'Request failed');
    } finally {
      setIsSubmitting(false);
    }
  };

  const columns: DataTableColumn<ReportRow>[] = [
    {
      key: 'reportNumber',
      header: 'Report #',
      render: (r) => (
        <span className="font-mono text-[12.5px] font-semibold text-[#163D30] dark:text-[#DAF69A]">
          {r.reportNumber}
        </span>
      ),
    },
    {
      key: 'name',
      header: 'Item',
      sortable: true,
      sortValue: (row) => row.name,
      render: (r) => (
        <div>
          <p className="font-semibold text-[var(--ll-ink)]">{r.name}</p>
          <p className="text-[12px] text-[var(--ll-ink-muted)]">
            {r.category}
            {r.color ? ` · ${r.color}` : ''}
          </p>
        </div>
      ),
    },
    {
      key: 'type',
      header: 'Type',
      render: (r) => (
        <span
          className={`px-2 py-0.5 rounded-md text-[12px] font-semibold ${
            r.type === 'LOST'
              ? 'bg-[var(--ll-warning-bg)] text-[var(--ll-warning)]'
              : 'bg-[var(--ll-info-bg)] text-[var(--ll-info)]'
          }`}
        >
          {r.type}
        </span>
      ),
    },
    {
      key: 'college',
      header: 'Institution',
      render: (r) => (
        <div>
          <p className="font-medium text-[var(--ll-ink)]">{r.college?.name || '—'}</p>
          <p className="text-[12px] text-[var(--ll-ink-muted)]">{r.campus?.name || 'Main'}</p>
        </div>
      ),
    },
    {
      key: 'reporter',
      header: 'Reporter',
      render: (r) => (
        <div>
          <p className="font-medium text-[var(--ll-ink)]">{r.reporter?.name || '—'}</p>
          <p className="text-[12px] font-mono text-[var(--ll-ink-muted)]">{r.reporter?.email}</p>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (r) => (
        <span
          className={`px-2 py-0.5 rounded-md text-[12px] font-semibold ${
            r.isArchived
              ? 'bg-[var(--ll-danger-bg)] text-[var(--ll-danger)]'
              : r.status === 'RETURNED'
              ? 'bg-[var(--ll-success-bg)] text-[var(--ll-success)]'
              : 'bg-[var(--ll-surface-subtle)] text-[var(--ll-ink)]'
          }`}
        >
          {r.isArchived ? 'HIDDEN' : r.status}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Moderation',
      align: 'right',
      render: (r) => (
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => setPendingToggle(r)}
          className={
            r.isArchived
              ? 'text-[var(--ll-success)] border-[var(--ll-success)]/35 hover:bg-[var(--ll-success-bg)]'
              : 'text-[var(--ll-danger)] border-[var(--ll-danger)]/35 hover:bg-[var(--ll-danger-bg)]'
          }
        >
          {r.isArchived ? (
            <>
              <Eye className="w-3.5 h-3.5 mr-1" aria-hidden="true" />
              Restore
            </>
          ) : (
            <>
              <EyeOff className="w-3.5 h-3.5 mr-1" aria-hidden="true" />
              Hide
            </>
          )}
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-[22px] font-extrabold text-[var(--ll-ink)] tracking-[-0.02em] flex items-center gap-2">
            <FileText className="w-5 h-5 text-[#163D30] dark:text-[#DAF69A]" aria-hidden="true" />
            Cross-campus item reports
          </h1>
          <p className="text-[13.5px] text-[var(--ll-ink-muted)] mt-0.5">
            Inspect lost and found inventory across institutions and moderate listing visibility.
          </p>
        </div>
        <Button type="button" size="sm" variant="outline" onClick={() => void loadReports()}>
          <RefreshCw className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />
          Refresh
        </Button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
        <div className="md:col-span-6">
          <SearchInput
            value={search}
            onChange={(val) => {
              setSearch(val);
              setPage(1);
            }}
            placeholder="Search report #, item name, category..."
          />
        </div>
        <select
          aria-label="Filter reports by type"
          value={typeFilter}
          onChange={(e) => {
            setTypeFilter(e.target.value);
            setPage(1);
          }}
          className="md:col-span-3 h-11 px-3 rounded-xl border border-[var(--ll-border)] bg-[var(--ll-surface)] text-[13.5px] text-[var(--ll-ink)]"
        >
          <option value="">All report types</option>
          <option value="LOST">Lost belongings</option>
          <option value="FOUND">Found belongings</option>
        </select>
        <select
          aria-label="Filter reports by status"
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
          className="md:col-span-3 h-11 px-3 rounded-xl border border-[var(--ll-border)] bg-[var(--ll-surface)] text-[13.5px] text-[var(--ll-ink)]"
        >
          <option value="">All statuses</option>
          <option value="ACTIVE">Active</option>
          <option value="MATCHED">Matched</option>
          <option value="CLAIM_PENDING">Claim pending</option>
          <option value="HANDOVER_SCHEDULED">Handover scheduled</option>
          <option value="RETURNED">Returned</option>
          <option value="CLOSED">Closed</option>
        </select>
      </div>

      <DataTable
        columns={columns}
        data={reports}
        keyExtractor={(row) => row.id}
        caption="Cross-campus item reports"
        isLoading={isLoading}
        emptyTitle="No reports found"
        emptyDescription="Try adjusting your report filters or search keywords."
      />

      <Pagination
        currentPage={page}
        totalPages={totalPages}
        totalItems={totalItems}
        itemsPerPage={15}
        onPageChange={setPage}
      />

      <ConfirmDialog
        isOpen={Boolean(pendingToggle)}
        onClose={() => setPendingToggle(null)}
        onConfirm={() => void confirmToggleVisibility()}
        isLoading={isSubmitting}
        title={
          pendingToggle?.isArchived
            ? `Restore ${pendingToggle.reportNumber}?`
            : `Hide ${pendingToggle?.reportNumber}?`
        }
        message={
          pendingToggle?.isArchived
            ? 'Restoring returns this listing to campus discovery for verified students.'
            : 'Hiding removes this listing from student discovery while retaining its database and audit history.'
        }
        confirmLabel={pendingToggle?.isArchived ? 'Restore listing' : 'Hide listing'}
        variant={pendingToggle?.isArchived ? 'primary' : 'destructive'}
      />
    </div>
  );
}
