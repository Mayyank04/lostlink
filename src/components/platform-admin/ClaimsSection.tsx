'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  ShieldAlert,
  CheckCircle2,
  XCircle,
  RefreshCw,
  MessageSquarePlus,
  Scale,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Drawer } from '@/components/ui/Drawer';
import { DataTable, type DataTableColumn } from '@/components/ui/DataTable';
import { Pagination } from '@/components/common/Pagination';
import { InlineNotice } from '@/components/feedback/InlineNotice';
import { useToast } from '@/context/ToastContext';

interface ClaimRow {
  id: string;
  referenceNumber: string;
  status: string;
  additionalProofNotes?: string | null;
  rejectionReason?: string | null;
  handoverLocation?: string | null;
  createdAt: string;
  item?: {
    id: string;
    reportNumber: string;
    name: string;
    college?: { id: string; name: string } | null;
  } | null;
  claimant?: {
    id: string;
    name: string;
    email: string;
  } | null;
}

export function ClaimsSection() {
  const { success, error } = useToast();
  const [claims, setClaims] = useState<ClaimRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalItems, setTotalItems] = useState(0);

  const [selectedClaim, setSelectedClaim] = useState<ClaimRow | null>(null);
  const [decisionNote, setDecisionNote] = useState('');
  const [isActing, setIsActing] = useState(false);

  const loadClaims = useCallback(async () => {
    setIsLoading(true);
    try {
      const params = new URLSearchParams();
      if (statusFilter) params.set('status', statusFilter);
      params.set('page', page.toString());
      params.set('limit', '20');

      const res = await fetch(`/api/platform-admin/claims?${params.toString()}`, {
        cache: 'no-store',
      });
      const data = await res.json();
      if (res.ok && (data.success || Array.isArray(data.claims))) {
        setClaims(data.claims || []);
        setTotalPages(data.pagination?.totalPages || 1);
        setTotalItems(data.pagination?.total || (data.claims || []).length);
      } else {
        error('Error loading claims', data.error || 'Request failed');
      }
    } catch (err: unknown) {
      error('Network error', err instanceof Error ? err.message : 'Request failed');
    } finally {
      setIsLoading(false);
    }
  }, [statusFilter, page, error]);

  useEffect(() => {
    void loadClaims();
  }, [loadClaims]);

  const handleClaimAction = async (
    action: 'APPROVE' | 'REJECT' | 'REQUEST_EVIDENCE' | 'ESCALATE'
  ) => {
    if (!selectedClaim) return;
    setIsActing(true);
    try {
      const res = await fetch('/api/platform-admin/claims', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: selectedClaim.id,
          action,
          reason: decisionNote.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        success('Claim updated', data.message);
        setSelectedClaim(null);
        setDecisionNote('');
        await loadClaims();
      } else {
        error('Action failed', data.error || 'Could not update claim state.');
      }
    } catch (err: unknown) {
      error('Network error', err instanceof Error ? err.message : 'Request failed');
    } finally {
      setIsActing(false);
    }
  };

  const columns: DataTableColumn<ClaimRow>[] = [
    {
      key: 'referenceNumber',
      header: 'Reference',
      render: (c) => (
        <span className="font-mono text-[12.5px] font-semibold text-[#163D30] dark:text-[#DAF69A]">
          {c.referenceNumber}
        </span>
      ),
    },
    {
      key: 'item',
      header: 'Claimed item',
      render: (c) => (
        <div>
          <p className="font-semibold text-[var(--ll-ink)]">{c.item?.name || '—'}</p>
          <p className="text-[12px] font-mono text-[var(--ll-ink-muted)]">
            {c.item?.reportNumber}
          </p>
        </div>
      ),
    },
    {
      key: 'institution',
      header: 'Institution',
      render: (c) => <span className="text-[13px]">{c.item?.college?.name || '—'}</span>,
    },
    {
      key: 'claimant',
      header: 'Claimant',
      render: (c) => (
        <div>
          <p className="font-medium text-[var(--ll-ink)]">{c.claimant?.name || '—'}</p>
          <p className="text-[12px] font-mono text-[var(--ll-ink-muted)]">
            {c.claimant?.email}
          </p>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      sortable: true,
      sortValue: (row) => row.status,
      render: (c) => (
        <span
          className={`px-2 py-0.5 rounded-md text-[12px] font-semibold ${
            c.status === 'RETURNED'
              ? 'bg-[var(--ll-success-bg)] text-[var(--ll-success)]'
              : c.status === 'DISPUTED' || c.status === 'REJECTED'
              ? 'bg-[var(--ll-danger-bg)] text-[var(--ll-danger)]'
              : c.status === 'APPROVED' || c.status === 'HANDOVER_PENDING'
              ? 'bg-[var(--ll-info-bg)] text-[var(--ll-info)]'
              : 'bg-[var(--ll-warning-bg)] text-[var(--ll-warning)]'
          }`}
        >
          {c.status}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Review',
      align: 'right',
      render: (c) => (
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => {
            setSelectedClaim(c);
            setDecisionNote('');
          }}
        >
          Inspect &amp; act
        </Button>
      ),
    },
  ];

  const canActOnSelected = Boolean(
    selectedClaim && ['PENDING', 'UNDER_REVIEW', 'DISPUTED'].includes(selectedClaim.status)
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-[22px] font-extrabold text-[var(--ll-ink)] tracking-[-0.02em] flex items-center gap-2">
            <ShieldAlert className="w-5 h-5 text-[#163D30] dark:text-[#DAF69A]" aria-hidden="true" />
            Claims &amp; dispute oversight
          </h1>
          <p className="text-[13.5px] text-[var(--ll-ink-muted)] mt-0.5">
            Review escalated ownership disputes, request additional proof, or adjudicate claims across campuses.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <select
            aria-label="Filter claims by status"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="h-10 px-3 rounded-xl border border-[var(--ll-border)] bg-[var(--ll-surface)] text-[13.5px] text-[var(--ll-ink)]"
          >
            <option value="">All claims</option>
            <option value="PENDING">Pending</option>
            <option value="UNDER_REVIEW">Under review</option>
            <option value="DISPUTED">Disputed</option>
            <option value="APPROVED">Approved</option>
            <option value="HANDOVER_PENDING">Handover pending</option>
            <option value="RETURNED">Returned</option>
            <option value="REJECTED">Rejected</option>
          </select>
          <Button type="button" size="sm" variant="outline" onClick={() => void loadClaims()}>
            <RefreshCw className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />
            Refresh
          </Button>
        </div>
      </div>

      <DataTable
        columns={columns}
        data={claims}
        keyExtractor={(row) => row.id}
        caption="Cross-institution ownership claims"
        isLoading={isLoading}
        emptyTitle="No ownership claims match this filter"
        emptyDescription="Submitted claims and escalated disputes will appear here."
      />

      <Pagination
        currentPage={page}
        totalPages={totalPages}
        totalItems={totalItems}
        itemsPerPage={20}
        onPageChange={setPage}
      />

      <Drawer
        isOpen={Boolean(selectedClaim)}
        onClose={() => setSelectedClaim(null)}
        title={selectedClaim ? `Claim ${selectedClaim.referenceNumber}` : 'Claim inspection'}
        description={
          selectedClaim
            ? `${selectedClaim.item?.name || ''} · ${selectedClaim.item?.college?.name || ''}`
            : undefined
        }
        size="lg"
      >
        {selectedClaim && (
          <div className="space-y-4 text-[13.5px]">
            <div className="p-4 rounded-xl bg-[var(--ll-surface-subtle)] border border-[var(--ll-border)] space-y-1.5">
              <p className="font-semibold text-[var(--ll-ink)]">Claimant &amp; status</p>
              <p className="text-[var(--ll-ink-muted)]">
                Claimant: <strong className="text-[var(--ll-ink)]">{selectedClaim.claimant?.name}</strong> (
                <span className="font-mono">{selectedClaim.claimant?.email}</span>)
              </p>
              <p className="text-[var(--ll-ink-muted)]">
                Current state: <strong className="text-[var(--ll-ink)]">{selectedClaim.status}</strong>
              </p>
              {selectedClaim.handoverLocation && (
                <p className="text-[var(--ll-ink-muted)]">
                  Pickup desk: <strong className="text-[var(--ll-ink)]">{selectedClaim.handoverLocation}</strong>
                </p>
              )}
            </div>

            <div className="p-4 rounded-xl bg-[var(--ll-surface)] border border-[var(--ll-border)] space-y-1.5">
              <p className="font-semibold text-[var(--ll-ink)]">Submitted ownership notes</p>
              <p className="text-[var(--ll-ink-muted)] whitespace-pre-wrap leading-relaxed">
                {selectedClaim.additionalProofNotes || 'No private ownership notes attached.'}
              </p>
            </div>

            {selectedClaim.status === 'DISPUTED' && (
              <InlineNotice tone="warning" title="Disputed claim">
                Approving resolves the dispute and authorizes pickup verification; rejecting returns the item to active discovery.
              </InlineNotice>
            )}

            {canActOnSelected && (
              <div className="space-y-3 pt-2 border-t border-[var(--ll-border)]">
                <div>
                  <label
                    htmlFor="platform-claim-note"
                    className="block text-[13px] font-medium text-[var(--ll-ink)] mb-1.5"
                  >
                    Administrative decision note / evidence request
                  </label>
                  <textarea
                    id="platform-claim-note"
                    rows={3}
                    placeholder="Record rationale or specify additional proof needed from claimant..."
                    value={decisionNote}
                    onChange={(e) => setDecisionNote(e.target.value)}
                    className="w-full p-3 text-[13.5px] rounded-xl border border-[var(--ll-border)] bg-[var(--ll-surface)] text-[var(--ll-ink)]"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="primary"
                    isLoading={isActing}
                    onClick={() => void handleClaimAction('APPROVE')}
                  >
                    <CheckCircle2 className="w-4 h-4 mr-1" aria-hidden="true" />
                    Approve claim
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={isActing}
                    onClick={() => void handleClaimAction('REQUEST_EVIDENCE')}
                  >
                    <MessageSquarePlus className="w-4 h-4 mr-1" aria-hidden="true" />
                    Request evidence
                  </Button>
                  {selectedClaim.status !== 'DISPUTED' && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={isActing}
                      onClick={() => void handleClaimAction('ESCALATE')}
                    >
                      <Scale className="w-4 h-4 mr-1" aria-hidden="true" />
                      Mark disputed
                    </Button>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    variant="destructive"
                    disabled={isActing}
                    onClick={() => void handleClaimAction('REJECT')}
                  >
                    <XCircle className="w-4 h-4 mr-1" aria-hidden="true" />
                    Reject
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
      </Drawer>
    </div>
  );
}
