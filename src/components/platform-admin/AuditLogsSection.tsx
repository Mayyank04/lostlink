'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { ScrollText, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Drawer } from '@/components/ui/Drawer';
import { DataTable, type DataTableColumn } from '@/components/ui/DataTable';
import { Pagination } from '@/components/common/Pagination';
import { useToast } from '@/context/ToastContext';

interface AuditRow {
  id: string;
  action: string;
  resourceType?: string | null;
  resource?: string | null;
  resourceId?: string | null;
  metadata?: string | null;
  details?: Record<string, unknown> | null;
  timestamp: string;
  actor?: { name?: string | null; email?: string | null } | null;
  college?: { name?: string | null } | null;
}

export function AuditLogsSection() {
  const { error } = useToast();
  const [logs, setLogs] = useState<AuditRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [actionFilter, setActionFilter] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalItems, setTotalItems] = useState(0);
  const [selectedLog, setSelectedLog] = useState<AuditRow | null>(null);

  const loadLogs = useCallback(async () => {
    setIsLoading(true);
    try {
      const params = new URLSearchParams();
      if (actionFilter) params.set('action', actionFilter);
      params.set('page', page.toString());
      params.set('limit', '25');

      const res = await fetch(`/api/platform-admin/audit-logs?${params.toString()}`, {
        cache: 'no-store',
      });
      const data = await res.json();
      if (res.ok && (data.success || Array.isArray(data.logs) || Array.isArray(data.auditLogs))) {
        const rows = data.auditLogs || data.logs || [];
        setLogs(rows);
        setTotalPages(data.pagination?.totalPages || 1);
        setTotalItems(data.pagination?.total || rows.length);
      } else {
        error('Error loading audit ledger', data.error || 'Request failed');
      }
    } catch (err: unknown) {
      error('Network error', err instanceof Error ? err.message : 'Request failed');
    } finally {
      setIsLoading(false);
    }
  }, [actionFilter, page, error]);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs]);

  const formatMetadata = (log: AuditRow) => {
    if (log.metadata) {
      try {
        return JSON.stringify(JSON.parse(log.metadata), null, 2);
      } catch {
        return log.metadata;
      }
    }
    if (log.details) {
      return JSON.stringify(log.details, null, 2);
    }
    return '{}';
  };

  const columns: DataTableColumn<AuditRow>[] = [
    {
      key: 'timestamp',
      header: 'Timestamp',
      render: (log) => (
        <span className="font-mono text-[12px] text-[var(--ll-ink-muted)] whitespace-nowrap">
          {new Date(log.timestamp).toLocaleString()}
        </span>
      ),
    },
    {
      key: 'action',
      header: 'Action',
      render: (log) => (
        <span className="px-2 py-0.5 rounded-md font-mono text-[12px] font-semibold bg-[var(--ll-surface-subtle)] border border-[var(--ll-border)] text-[var(--ll-ink)]">
          {log.action}
        </span>
      ),
    },
    {
      key: 'actor',
      header: 'Actor',
      render: (log) => (
        <div>
          <p className="font-medium text-[var(--ll-ink)]">{log.actor?.name || 'System'}</p>
          <p className="text-[12px] font-mono text-[var(--ll-ink-muted)]">
            {log.actor?.email || 'automated'}
          </p>
        </div>
      ),
    },
    {
      key: 'resource',
      header: 'Target',
      render: (log) => (
        <span className="text-[13px] text-[var(--ll-ink-muted)]">
          {log.resourceType || log.resource || 'Platform'}
          {log.resourceId ? ` (${log.resourceId.slice(0, 8)}…)` : ''}
        </span>
      ),
    },
    {
      key: 'college',
      header: 'Scope',
      render: (log) => <span className="text-[13px]">{log.college?.name || 'Global'}</span>,
    },
    {
      key: 'inspect',
      header: 'Payload',
      align: 'right',
      render: (log) => (
        <Button type="button" size="sm" variant="outline" onClick={() => setSelectedLog(log)}>
          Inspect
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-[22px] font-extrabold text-[var(--ll-ink)] tracking-[-0.02em] flex items-center gap-2">
            <ScrollText className="w-5 h-5 text-[#163D30] dark:text-[#DAF69A]" aria-hidden="true" />
            Immutable audit ledger
          </h1>
          <p className="text-[13.5px] text-[var(--ll-ink-muted)] mt-0.5">
            Chronological record of institutional provisioning, role updates, claims, moderation, and reauthentication events.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <select
            aria-label="Filter audit logs by action"
            value={actionFilter}
            onChange={(e) => {
              setActionFilter(e.target.value);
              setPage(1);
            }}
            className="h-10 px-3 rounded-xl border border-[var(--ll-border)] bg-[var(--ll-surface)] text-[13.5px] text-[var(--ll-ink)]"
          >
            <option value="">All actions</option>
            <option value="ADMIN_REAUTHENTICATED">ADMIN_REAUTHENTICATED</option>
            <option value="COLLEGE_CREATED">COLLEGE_CREATED</option>
            <option value="SUSPEND_COLLEGE">SUSPEND_COLLEGE</option>
            <option value="USER_STATUS_CHANGED">USER_STATUS_CHANGED</option>
            <option value="DOMAIN_VERIFICATION">DOMAIN_VERIFICATION</option>
            <option value="PLATFORM_SETTINGS_UPDATED">PLATFORM_SETTINGS_UPDATED</option>
            <option value="REVOKE_ADMIN_INVITATION">REVOKE_ADMIN_INVITATION</option>
          </select>
          <Button type="button" size="sm" variant="outline" onClick={() => void loadLogs()}>
            <RefreshCw className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />
            Refresh
          </Button>
        </div>
      </div>

      <DataTable
        columns={columns}
        data={logs}
        keyExtractor={(row) => row.id}
        caption="Platform security audit logs"
        isLoading={isLoading}
        emptyTitle="No audit events found"
        emptyDescription="Administrative operations appear here as they are performed."
      />

      <Pagination
        currentPage={page}
        totalPages={totalPages}
        totalItems={totalItems}
        itemsPerPage={25}
        onPageChange={setPage}
      />

      <Drawer
        isOpen={Boolean(selectedLog)}
        onClose={() => setSelectedLog(null)}
        title="Audit record details"
        description={selectedLog ? `${selectedLog.action} · ${selectedLog.id}` : undefined}
        size="md"
      >
        {selectedLog && (
          <div className="space-y-4 text-[13.5px]">
            <div className="p-4 rounded-xl bg-[var(--ll-surface-subtle)] border border-[var(--ll-border)] space-y-1.5">
              <p>
                <strong>Action:</strong>{' '}
                <span className="font-mono">{selectedLog.action}</span>
              </p>
              <p>
                <strong>Actor:</strong> {selectedLog.actor?.name || 'System'} (
                {selectedLog.actor?.email || 'automated'})
              </p>
              <p>
                <strong>Resource:</strong> {selectedLog.resourceType || selectedLog.resource || 'Platform'}
                {selectedLog.resourceId ? ` · ${selectedLog.resourceId}` : ''}
              </p>
              <p>
                <strong>Timestamp:</strong>{' '}
                <span className="font-mono">{new Date(selectedLog.timestamp).toISOString()}</span>
              </p>
            </div>

            <div className="space-y-1.5">
              <p className="text-[13px] font-semibold text-[var(--ll-ink)]">Metadata payload</p>
              <pre className="p-4 rounded-xl bg-[#111713] text-[#EEF3EC] font-mono text-[12px] overflow-x-auto max-h-80">
                {formatMetadata(selectedLog)}
              </pre>
            </div>
          </div>
        )}
      </Drawer>
    </div>
  );
}
