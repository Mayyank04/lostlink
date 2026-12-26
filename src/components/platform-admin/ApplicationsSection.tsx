'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { FileCheck, CheckCircle2, XCircle, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { DataTable, type DataTableColumn } from '@/components/ui/DataTable';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { useToast } from '@/context/ToastContext';

interface ApplicationRow {
  id: string;
  collegeName?: string;
  institutionName?: string;
  city?: string | null;
  state?: string | null;
  applicantName: string;
  applicantEmail: string;
  emailDomains?: string[];
  emailDomain?: string | null;
  initialCampus?: string | null;
  status: string;
  createdAt: string;
}

export function ApplicationsSection() {
  const { success, error } = useToast();
  const [applications, setApplications] = useState<ApplicationRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('PENDING');
  const [pendingDecision, setPendingDecision] = useState<{
    app: ApplicationRow;
    decision: 'APPROVED' | 'REJECTED';
  } | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const loadApplications = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await fetch(`/api/platform-admin/applications?status=${statusFilter}`, {
        cache: 'no-store',
      });
      const data = await res.json();
      if (data.success || Array.isArray(data.applications)) {
        setApplications(data.applications || []);
      } else {
        error('Error loading applications', data.error);
      }
    } catch (err: unknown) {
      error('Network error', err instanceof Error ? err.message : 'Request failed');
    } finally {
      setIsLoading(false);
    }
  }, [statusFilter, error]);

  useEffect(() => {
    void loadApplications();
  }, [loadApplications]);

  const executeDecision = async () => {
    if (!pendingDecision) return;
    setIsSubmitting(true);
    try {
      const { app, decision } = pendingDecision;
      const res = await fetch(`/api/platform-admin/applications/${app.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: decision === 'APPROVED' ? 'APPROVE' : 'REJECT',
          status: decision,
          reviewNotes:
            decision === 'APPROVED'
              ? 'Approved by platform administrator'
              : 'Application declined after review',
        }),
      });

      const data = await res.json();
      if (res.ok && (data.success || data.message)) {
        success(
          decision === 'APPROVED' ? 'Application approved' : 'Application declined',
          data.message || 'Onboarding request updated.'
        );
        setPendingDecision(null);
        await loadApplications();
      } else {
        error('Decision failed', data.error || 'Could not process application.');
      }
    } catch (err: unknown) {
      error('Network error', err instanceof Error ? err.message : 'Request failed');
    } finally {
      setIsSubmitting(false);
    }
  };

  const columns: DataTableColumn<ApplicationRow>[] = [
    {
      key: 'institution',
      header: 'Institution',
      sortable: true,
      sortValue: (row) => row.collegeName || row.institutionName || '',
      render: (app) => (
        <div>
          <p className="font-semibold text-[var(--ll-ink)]">
            {app.collegeName || app.institutionName}
          </p>
          <p className="text-[12px] text-[var(--ll-ink-muted)]">
            {[app.city, app.state].filter(Boolean).join(', ') || 'Location unspecified'}
          </p>
        </div>
      ),
    },
    {
      key: 'applicant',
      header: 'Applicant',
      render: (app) => (
        <div>
          <p className="font-medium text-[var(--ll-ink)]">{app.applicantName}</p>
          <p className="text-[12px] font-mono text-[var(--ll-ink-muted)]">{app.applicantEmail}</p>
        </div>
      ),
    },
    {
      key: 'domains',
      header: 'Email domains',
      render: (app) => (
        <span className="font-mono text-[12.5px] font-semibold text-[#163D30] dark:text-[#DAF69A]">
          {Array.isArray(app.emailDomains) && app.emailDomains.length > 0
            ? app.emailDomains.map((d) => `@${d}`).join(', ')
            : app.emailDomain
            ? `@${app.emailDomain}`
            : '—'}
        </span>
      ),
    },
    {
      key: 'campus',
      header: 'Initial campus',
      render: (app) => (
        <span className="text-[13px] text-[var(--ll-ink-muted)]">
          {app.initialCampus || 'Main Campus'}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (app) => (
        <span
          className={`px-2 py-0.5 rounded-md text-[12px] font-semibold ${
            app.status === 'PENDING'
              ? 'bg-[var(--ll-warning-bg)] text-[var(--ll-warning)]'
              : app.status === 'APPROVED'
              ? 'bg-[var(--ll-success-bg)] text-[var(--ll-success)]'
              : 'bg-[var(--ll-danger-bg)] text-[var(--ll-danger)]'
          }`}
        >
          {app.status}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Decision',
      align: 'right',
      render: (app) =>
        app.status === 'PENDING' ? (
          <div className="flex items-center justify-end gap-1.5">
            <Button
              type="button"
              size="sm"
              variant="primary"
              onClick={() => setPendingDecision({ app, decision: 'APPROVED' })}
            >
              <CheckCircle2 className="w-3.5 h-3.5 mr-1" aria-hidden="true" />
              Approve
            </Button>
            <Button
              type="button"
              size="sm"
              variant="destructive"
              onClick={() => setPendingDecision({ app, decision: 'REJECTED' })}
            >
              <XCircle className="w-3.5 h-3.5 mr-1" aria-hidden="true" />
              Decline
            </Button>
          </div>
        ) : (
          <span className="text-[12.5px] text-[var(--ll-ink-subtle)]">
            {new Date(app.createdAt).toLocaleDateString()}
          </span>
        ),
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-[22px] font-extrabold text-[var(--ll-ink)] tracking-[-0.02em] flex items-center gap-2">
            <FileCheck className="w-5 h-5 text-[#163D30] dark:text-[#DAF69A]" aria-hidden="true" />
            Institutional onboarding applications
          </h1>
          <p className="text-[13.5px] text-[var(--ll-ink-muted)] mt-0.5">
            Approving provisions the university tenant, initial campus, and administrator invitation.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <select
            aria-label="Filter applications by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-10 px-3 rounded-xl border border-[var(--ll-border)] bg-[var(--ll-surface)] text-[13.5px] text-[var(--ll-ink)]"
          >
            <option value="PENDING">Pending review</option>
            <option value="APPROVED">Approved</option>
            <option value="REJECTED">Declined</option>
          </select>
          <Button type="button" size="sm" variant="outline" onClick={() => void loadApplications()}>
            <RefreshCw className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />
            Refresh
          </Button>
        </div>
      </div>

      <DataTable
        columns={columns}
        data={applications}
        keyExtractor={(row) => row.id}
        caption="Institutional onboarding applications"
        isLoading={isLoading}
        emptyTitle={`No ${statusFilter.toLowerCase()} applications`}
        emptyDescription="University onboarding requests appear here when multi-university onboarding is enabled."
      />

      <ConfirmDialog
        isOpen={Boolean(pendingDecision)}
        onClose={() => setPendingDecision(null)}
        onConfirm={() => void executeDecision()}
        isLoading={isSubmitting}
        title={
          pendingDecision?.decision === 'APPROVED'
            ? `Approve ${pendingDecision.app.collegeName || pendingDecision.app.institutionName}?`
            : `Decline ${pendingDecision?.app.collegeName || pendingDecision?.app.institutionName}?`
        }
        message={
          pendingDecision?.decision === 'APPROVED'
            ? 'This creates the tenant record, initial campus, and issues an administrator invite for the applicant.'
            : 'This marks the institutional onboarding request as declined and logs the decision.'
        }
        confirmLabel={pendingDecision?.decision === 'APPROVED' ? 'Approve & provision' : 'Decline application'}
        variant={pendingDecision?.decision === 'APPROVED' ? 'primary' : 'destructive'}
      />
    </div>
  );
}
