'use client';

import React from 'react';
import { Lock, ShieldCheck, KeyRound, Layers } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { DataTable, type DataTableColumn } from '@/components/ui/DataTable';

interface RbacRow {
  role: string;
  scope: string;
  manageTenants: string;
  manageStaff: string;
  evidenceVisibility: string;
  handover: string;
}

const RBAC_MATRIX: RbacRow[] = [
  {
    role: 'PLATFORM_ADMIN',
    scope: 'All institutions (global)',
    manageTenants: 'Yes (Sudo reauth)',
    manageStaff: 'All staff + invites',
    evidenceVisibility: 'Audit & dispute review',
    handover: 'Yes',
  },
  {
    role: 'COLLEGE_ADMIN',
    scope: 'Assigned membership only',
    manageTenants: 'Own campus & locations',
    manageStaff: 'Own campus roles (Sudo)',
    evidenceVisibility: 'Own campus only',
    handover: 'Yes',
  },
  {
    role: 'COLLEGE_MODERATOR',
    scope: 'Assigned membership only',
    manageTenants: 'Read-only settings',
    manageStaff: 'Students only (no staff)',
    evidenceVisibility: 'Own campus only',
    handover: 'Yes',
  },
  {
    role: 'CAMPUS_SECURITY',
    scope: 'Assigned membership only',
    manageTenants: 'No',
    manageStaff: 'No',
    evidenceVisibility: 'Redacted (custody only)',
    handover: 'Verify pickup code & log custody',
  },
  {
    role: 'STUDENT',
    scope: 'Verified campus membership',
    manageTenants: 'No',
    manageStaff: 'Self only',
    evidenceVisibility: 'Own claim only',
    handover: 'Display 6-digit pickup code',
  },
];

interface SecuritySectionProps {
  sudoVerified?: boolean;
  onOpenReauth?: () => void;
}

export function SecuritySection({
  sudoVerified = false,
  onOpenReauth,
}: SecuritySectionProps) {
  const columns: DataTableColumn<RbacRow>[] = [
    {
      key: 'role',
      header: 'Role',
      render: (r) => (
        <span className="font-mono text-[12.5px] font-semibold text-[#163D30] dark:text-[#DAF69A]">
          {r.role}
        </span>
      ),
    },
    { key: 'scope', header: 'Tenant boundary', render: (r) => <span>{r.scope}</span> },
    { key: 'manageTenants', header: 'Campus & domains', render: (r) => <span>{r.manageTenants}</span> },
    { key: 'manageStaff', header: 'User & role control', render: (r) => <span>{r.manageStaff}</span> },
    { key: 'evidenceVisibility', header: 'Private proof', render: (r) => <span>{r.evidenceVisibility}</span> },
    { key: 'handover', header: 'Handover custody', render: (r) => <span>{r.handover}</span> },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-[22px] font-extrabold text-[var(--ll-ink)] tracking-[-0.02em] flex items-center gap-2">
            <Lock className="w-5 h-5 text-[#163D30] dark:text-[#DAF69A]" aria-hidden="true" />
            Security posture &amp; membership-scoped RBAC
          </h1>
          <p className="text-[13.5px] text-[var(--ll-ink-muted)] mt-0.5">
            Active cryptographic controls, per-institution membership authorization, and step-up verification status.
          </p>
        </div>

        {onOpenReauth && (
          <Button
            type="button"
            size="sm"
            variant={sudoVerified ? 'outline' : 'primary'}
            onClick={onOpenReauth}
          >
            <KeyRound className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />
            {sudoVerified ? 'Sudo session active (15m)' : 'Verify step-up identity'}
          </Button>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-[13px]">
        <div className="p-5 rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] space-y-2">
          <div className="flex items-center gap-2 font-semibold text-[var(--ll-ink)]">
            <KeyRound className="w-4 h-4 text-[#163D30] dark:text-[#DAF69A]" aria-hidden="true" />
            Argon2id + TOTP MFA + Sudo
          </div>
          <p className="text-[var(--ll-ink-muted)] leading-relaxed">
            Staff accounts require password authentication plus TOTP MFA in production, with a 15-minute signed step-up cookie for high-risk mutations.
          </p>
        </div>

        <div className="p-5 rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] space-y-2">
          <div className="flex items-center gap-2 font-semibold text-[var(--ll-ink)]">
            <Layers className="w-4 h-4 text-[#163D30] dark:text-[#DAF69A]" aria-hidden="true" />
            Per-membership tenant isolation
          </div>
          <p className="text-[var(--ll-ink-muted)] leading-relaxed">
            Authorization resolves roles strictly per <code className="font-mono">CollegeMembership</code>, preventing cross-institution privilege leakage.
          </p>
        </div>

        <div className="p-5 rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] space-y-2">
          <div className="flex items-center gap-2 font-semibold text-[var(--ll-ink)]">
            <ShieldCheck className="w-4 h-4 text-[#163D30] dark:text-[#DAF69A]" aria-hidden="true" />
            Student auth isolation
          </div>
          <p className="text-[var(--ll-ink-muted)] leading-relaxed">
            Passwordless student OTP and Google OAuth reject accounts holding any staff role at the global or campus membership level.
          </p>
        </div>
      </div>

      <div className="space-y-2.5">
        <h2 className="font-display text-[15px] font-bold text-[var(--ll-ink)]">
          Role-based access control matrix
        </h2>
        <DataTable
          columns={columns}
          data={RBAC_MATRIX}
          keyExtractor={(row) => row.role}
          caption="LostLink 5-role access control matrix"
        />
      </div>
    </div>
  );
}
