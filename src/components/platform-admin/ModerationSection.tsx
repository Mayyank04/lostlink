'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  Shield,
  Flag,
  MessageSquareWarning,
  RefreshCw,
  EyeOff,
  Eye,
  CheckCircle2,
  XCircle,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { DataTable, type DataTableColumn } from '@/components/ui/DataTable';
import { useToast } from '@/context/ToastContext';

interface FlaggedItemRow {
  id: string;
  itemId: string;
  category: string;
  reason?: string | null;
  status: string;
  collegeName?: string | null;
  flaggedBy?: { name: string; email: string } | null;
  item?: {
    id: string;
    reportNumber: string;
    name: string;
    isArchived: boolean;
  } | null;
  createdAt: string;
}

interface ReportedMessageRow {
  id: string;
  reason: string;
  status: string;
  createdAt: string;
  reporter?: { name: string; email: string } | null;
  message?: {
    id: string;
    content: string;
    sender?: { name: string; email: string } | null;
  } | null;
}

export function ModerationSection() {
  const { success, error } = useToast();
  const [flaggedItems, setFlaggedItems] = useState<FlaggedItemRow[]>([]);
  const [reportedMessages, setReportedMessages] = useState<ReportedMessageRow[]>([]);
  const [statusFilter, setStatusFilter] = useState('PENDING');
  const [isLoading, setIsLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadModeration = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await fetch(
        `/api/college-admin/moderation?collegeId=all&status=${encodeURIComponent(statusFilter)}`,
        { cache: 'no-store' }
      );
      const data = await res.json();
      if (res.ok && data.success) {
        setFlaggedItems(data.flaggedItems || []);
        setReportedMessages(data.reportedMessages || []);
      } else {
        error('Error loading moderation queue', data.error || 'Request failed');
      }
    } catch (err: unknown) {
      error('Network error', err instanceof Error ? err.message : 'Request failed');
    } finally {
      setIsLoading(false);
    }
  }, [statusFilter, error]);

  useEffect(() => {
    void loadModeration();
  }, [loadModeration]);

  const performAction = async (
    action:
      | 'HIDE_ITEM'
      | 'RESTORE_ITEM'
      | 'DISMISS_ITEM_FLAG'
      | 'RESOLVE_MESSAGE_REPORT'
      | 'DISMISS_MESSAGE_REPORT',
    targetId: string
  ) => {
    setBusyId(targetId);
    try {
      const res = await fetch('/api/college-admin/moderation', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, targetId }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        success('Moderation recorded', data.message);
        await loadModeration();
      } else {
        error('Action failed', data.error || 'Could not apply moderation action.');
      }
    } catch (err: unknown) {
      error('Network error', err instanceof Error ? err.message : 'Request failed');
    } finally {
      setBusyId(null);
    }
  };

  const flagColumns: DataTableColumn<FlaggedItemRow>[] = [
    {
      key: 'item',
      header: 'Flagged listing',
      render: (f) => (
        <div>
          <p className="font-semibold text-[var(--ll-ink)]">
            {f.item?.name || 'Removed item'}{' '}
            {f.item?.reportNumber && (
              <span className="font-mono text-[12px] text-[#163D30] dark:text-[#DAF69A]">
                ({f.item.reportNumber})
              </span>
            )}
          </p>
          <p className="text-[12px] text-[var(--ll-ink-muted)]">
            {f.collegeName || 'Institution'} · Flagged by {f.flaggedBy?.name || 'Student'}
          </p>
        </div>
      ),
    },
    {
      key: 'reason',
      header: 'Reason',
      render: (f) => (
        <div className="max-w-xs">
          <span className="px-2 py-0.5 rounded-md text-[12px] font-semibold bg-[var(--ll-warning-bg)] text-[var(--ll-warning)]">
            {f.category}
          </span>
          {f.reason && (
            <p className="text-[12.5px] text-[var(--ll-ink-muted)] mt-1 line-clamp-2">{f.reason}</p>
          )}
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (f) => (
        <span
          className={`px-2 py-0.5 rounded-md text-[12px] font-semibold ${
            f.status === 'PENDING'
              ? 'bg-[var(--ll-warning-bg)] text-[var(--ll-warning)]'
              : f.status === 'RESOLVED'
              ? 'bg-[var(--ll-success-bg)] text-[var(--ll-success)]'
              : 'bg-[var(--ll-surface-subtle)] text-[var(--ll-ink-muted)]'
          }`}
        >
          {f.status}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Action',
      align: 'right',
      render: (f) => (
        <div className="flex items-center justify-end gap-1.5">
          {f.item?.isArchived ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busyId === f.itemId}
              onClick={() => void performAction('RESTORE_ITEM', f.itemId)}
            >
              <Eye className="w-3.5 h-3.5 mr-1" aria-hidden="true" />
              Restore
            </Button>
          ) : (
            <Button
              type="button"
              size="sm"
              variant="destructive"
              disabled={busyId === f.itemId}
              onClick={() => void performAction('HIDE_ITEM', f.itemId)}
            >
              <EyeOff className="w-3.5 h-3.5 mr-1" aria-hidden="true" />
              Hide
            </Button>
          )}
          {f.status === 'PENDING' && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busyId === f.itemId}
              onClick={() => void performAction('DISMISS_ITEM_FLAG', f.itemId)}
            >
              Dismiss
            </Button>
          )}
        </div>
      ),
    },
  ];

  const messageColumns: DataTableColumn<ReportedMessageRow>[] = [
    {
      key: 'reason',
      header: 'Report reason',
      render: (r) => (
        <span className="font-semibold text-[var(--ll-danger)] text-[13px]">{r.reason}</span>
      ),
    },
    {
      key: 'sender',
      header: 'Sender & reporter',
      render: (r) => (
        <div className="text-[12.5px]">
          <p className="font-semibold text-[var(--ll-ink)]">
            Sender: {r.message?.sender?.name || 'Unknown'}
          </p>
          <p className="text-[var(--ll-ink-muted)]">
            Flagged by: {r.reporter?.name || 'Student'}
          </p>
        </div>
      ),
    },
    {
      key: 'snippet',
      header: 'Message snippet',
      render: (r) => (
        <p className="font-mono text-[12px] text-[var(--ll-ink-muted)] max-w-xs truncate">
          {r.message?.content || '—'}
        </p>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (r) => (
        <span
          className={`px-2 py-0.5 rounded-md text-[12px] font-semibold ${
            r.status === 'PENDING'
              ? 'bg-[var(--ll-warning-bg)] text-[var(--ll-warning)]'
              : r.status === 'RESOLVED'
              ? 'bg-[var(--ll-success-bg)] text-[var(--ll-success)]'
              : 'bg-[var(--ll-surface-subtle)] text-[var(--ll-ink-muted)]'
          }`}
        >
          {r.status}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Decision',
      align: 'right',
      render: (r) =>
        r.status === 'PENDING' ? (
          <div className="flex items-center justify-end gap-1.5">
            <Button
              type="button"
              size="sm"
              variant="primary"
              disabled={busyId === r.id}
              onClick={() => void performAction('RESOLVE_MESSAGE_REPORT', r.id)}
            >
              <CheckCircle2 className="w-3.5 h-3.5 mr-1" aria-hidden="true" />
              Resolve
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busyId === r.id}
              onClick={() => void performAction('DISMISS_MESSAGE_REPORT', r.id)}
            >
              <XCircle className="w-3.5 h-3.5 mr-1" aria-hidden="true" />
              Dismiss
            </Button>
          </div>
        ) : (
          <span className="text-[12px] text-[var(--ll-ink-subtle)]">
            {new Date(r.createdAt).toLocaleDateString()}
          </span>
        ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-[22px] font-extrabold text-[var(--ll-ink)] tracking-[-0.02em] flex items-center gap-2">
            <Shield className="w-5 h-5 text-[#163D30] dark:text-[#DAF69A]" aria-hidden="true" />
            Platform safety &amp; moderation
          </h1>
          <p className="text-[13.5px] text-[var(--ll-ink-muted)] mt-0.5">
            Review student-flagged item listings and reported chat messages across all institutions.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <select
            aria-label="Filter moderation queue by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-10 px-3 rounded-xl border border-[var(--ll-border)] bg-[var(--ll-surface)] text-[13.5px] text-[var(--ll-ink)]"
          >
            <option value="PENDING">Pending review</option>
            <option value="RESOLVED">Resolved</option>
            <option value="DISMISSED">Dismissed</option>
            <option value="ALL">All entries</option>
          </select>
          <Button type="button" size="sm" variant="outline" onClick={() => void loadModeration()}>
            <RefreshCw className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />
            Refresh
          </Button>
        </div>
      </div>

      <div className="space-y-2.5">
        <h2 className="font-display text-[15px] font-bold text-[var(--ll-ink)] flex items-center gap-2">
          <Flag className="w-4 h-4 text-[var(--ll-warning)]" aria-hidden="true" />
          Flagged item listings ({flaggedItems.length})
        </h2>
        <DataTable
          columns={flagColumns}
          data={flaggedItems}
          keyExtractor={(row) => row.id}
          caption="Flagged item listings"
          isLoading={isLoading}
          emptyTitle="No flagged listings in this view"
          emptyDescription="Student listing flags appear here for review."
        />
      </div>

      <div className="space-y-2.5">
        <h2 className="font-display text-[15px] font-bold text-[var(--ll-ink)] flex items-center gap-2">
          <MessageSquareWarning className="w-4 h-4 text-[var(--ll-danger)]" aria-hidden="true" />
          Reported chat messages ({reportedMessages.length})
        </h2>
        <DataTable
          columns={messageColumns}
          data={reportedMessages}
          keyExtractor={(row) => row.id}
          caption="Reported recovery messages"
          isLoading={isLoading}
          emptyTitle="No reported chat messages"
          emptyDescription="Platform communications currently have no open abuse reports."
        />
      </div>
    </div>
  );
}
