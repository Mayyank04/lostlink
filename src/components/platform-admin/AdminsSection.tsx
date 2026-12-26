'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  UserCheck,
  UserPlus,
  RefreshCw,
  ShieldCheck,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { SearchInput } from '@/components/ui/SearchInput';
import { DataTable, type DataTableColumn } from '@/components/ui/DataTable';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { AdminReauthModal } from '@/components/admin/AdminReauthModal';
import { useToast } from '@/context/ToastContext';

interface StaffRow {
  id: string;
  name: string;
  email: string;
  role: string;
  status: string;
  mfaEnabled: boolean;
  lastLoginAt?: string | null;
  createdAt: string;
  memberships: Array<{
    id: string;
    collegeId: string;
    role?: string | null;
    status: string;
    college: { id: string; name: string; slug: string };
  }>;
}

interface InvitationRow {
  id: string;
  collegeId: string;
  email: string;
  role: string;
  status: string;
  expiresAt: string;
  createdAt: string;
  college: { id: string; name: string; slug: string };
}

interface CollegeOption {
  id: string;
  name: string;
}

export function AdminsSection({ mfaEnabled = false }: { mfaEnabled?: boolean }) {
  const { success, error } = useToast();
  const [staff, setStaff] = useState<StaffRow[]>([]);
  const [invitations, setInvitations] = useState<InvitationRow[]>([]);
  const [colleges, setColleges] = useState<CollegeOption[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [inviteModalOpen, setInviteModalOpen] = useState(false);

  // Invite form
  const [selectedCollegeId, setSelectedCollegeId] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteName, setInviteName] = useState('');
  const [inviteRole, setInviteRole] = useState<
    'COLLEGE_ADMIN' | 'COLLEGE_MODERATOR' | 'CAMPUS_SECURITY'
  >('COLLEGE_ADMIN');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [pendingRevoke, setPendingRevoke] = useState<InvitationRow | null>(null);
  const [reauthState, setReauthState] = useState<{
    open: boolean;
    description: string;
    retry: () => Promise<void>;
  }>({ open: false, description: '', retry: async () => {} });

  const loadData = useCallback(async () => {
    setIsLoading(true);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());

      const [invRes, colRes] = await Promise.all([
        fetch(`/api/platform-admin/invitations?${params.toString()}`, { cache: 'no-store' }),
        fetch('/api/platform-admin/colleges?limit=100', { cache: 'no-store' }),
      ]);

      const invData = await invRes.json();
      if (invRes.ok && invData.success) {
        setStaff(invData.staff || []);
        setInvitations(invData.invitations || []);
      } else {
        error('Error loading staff', invData.error || 'Could not load staff directory.');
      }

      if (colRes.ok) {
        const colData = await colRes.json();
        const list: CollegeOption[] = (colData.colleges || []).map(
          (c: { id: string; name: string }) => ({ id: c.id, name: c.name })
        );
        setColleges(list);
        setSelectedCollegeId((prev) => prev || list[0]?.id || '');
      }
    } catch (err: unknown) {
      error('Network error', err instanceof Error ? err.message : 'Request failed');
    } finally {
      setIsLoading(false);
    }
  }, [search, error]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const executeInvite = async () => {
    if (!selectedCollegeId || !inviteEmail.trim()) return;
    setIsSubmitting(true);
    try {
      const res = await fetch(
        `/api/platform-admin/colleges/${selectedCollegeId}/invite-admin`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: inviteEmail.trim(),
            name: inviteName.trim() || 'University Officer',
            role: inviteRole,
          }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (res.status === 403 && data.code === 'REAUTH_REQUIRED') {
        setReauthState({
          open: true,
          description: `assign ${inviteRole} privileges`,
          retry: executeInvite,
        });
        return;
      }
      if (res.ok && data.success) {
        success('Staff provisioning processed', data.message);
        setInviteModalOpen(false);
        setInviteEmail('');
        setInviteName('');
        setInviteRole('COLLEGE_ADMIN');
        await loadData();
      } else {
        error('Provisioning failed', data.error || 'Could not issue staff invitation.');
      }
    } catch (err: unknown) {
      error('Network error', err instanceof Error ? err.message : 'Request failed');
    } finally {
      setIsSubmitting(false);
    }
  };

  const executeRevoke = async (inv: InvitationRow) => {
    setIsSubmitting(true);
    try {
      const res = await fetch(
        `/api/platform-admin/invitations?id=${encodeURIComponent(inv.id)}`,
        { method: 'DELETE' }
      );
      const data = await res.json().catch(() => ({}));
      if (res.status === 403 && data.code === 'REAUTH_REQUIRED') {
        setPendingRevoke(null);
        setReauthState({
          open: true,
          description: `revoke pending invitation for ${inv.email}`,
          retry: () => executeRevoke(inv),
        });
        return;
      }
      if (res.ok && data.success) {
        success('Invitation revoked', data.message);
        setPendingRevoke(null);
        await loadData();
      } else {
        error('Revocation failed', data.error || 'Could not revoke invitation.');
      }
    } catch (err: unknown) {
      error('Network error', err instanceof Error ? err.message : 'Request failed');
    } finally {
      setIsSubmitting(false);
    }
  };

  const staffColumns: DataTableColumn<StaffRow>[] = [
    {
      key: 'name',
      header: 'Officer / administrator',
      sortable: true,
      sortValue: (row) => row.name,
      render: (adm) => (
        <div>
          <p className="font-semibold text-[var(--ll-ink)]">{adm.name}</p>
          <p className="text-[12px] font-mono text-[var(--ll-ink-muted)]">{adm.email}</p>
        </div>
      ),
    },
    {
      key: 'memberships',
      header: 'Institutional scope & role',
      render: (adm) => (
        <div className="flex flex-wrap gap-1.5">
          {adm.role === 'PLATFORM_ADMIN' && (
            <span className="px-2 py-0.5 rounded-md text-[12px] font-semibold bg-[#163D30]/10 text-[#163D30] dark:bg-[#DAF69A]/15 dark:text-[#DAF69A]">
              Global · PLATFORM_ADMIN
            </span>
          )}
          {adm.memberships.map((m) => (
            <span
              key={m.id}
              className="px-2 py-0.5 rounded-md text-[12px] bg-[var(--ll-surface-subtle)] border border-[var(--ll-border)] text-[var(--ll-ink)]"
            >
              {m.college.name}: <strong className="font-mono">{m.role || adm.role}</strong>
            </span>
          ))}
          {adm.role !== 'PLATFORM_ADMIN' && adm.memberships.length === 0 && (
            <span className="text-[12.5px] text-[var(--ll-ink-subtle)]">No campus assigned</span>
          )}
        </div>
      ),
    },
    {
      key: 'mfa',
      header: 'MFA',
      render: (adm) =>
        adm.mfaEnabled ? (
          <span className="inline-flex items-center gap-1 text-[12.5px] font-medium text-[var(--ll-success)]">
            <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
            Enrolled
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 text-[12.5px] font-medium text-[var(--ll-warning)]">
            <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
            Not set
          </span>
        ),
    },
    {
      key: 'status',
      header: 'Account',
      render: (adm) => (
        <span
          className={`px-2 py-0.5 rounded-md text-[12px] font-semibold ${
            adm.status === 'ACTIVE'
              ? 'bg-[var(--ll-success-bg)] text-[var(--ll-success)]'
              : 'bg-[var(--ll-danger-bg)] text-[var(--ll-danger)]'
          }`}
        >
          {adm.status}
        </span>
      ),
    },
  ];

  const inviteColumns: DataTableColumn<InvitationRow>[] = [
    {
      key: 'email',
      header: 'Invited email',
      render: (inv) => (
        <span className="font-mono text-[13px] font-medium text-[var(--ll-ink)]">
          {inv.email}
        </span>
      ),
    },
    {
      key: 'college',
      header: 'Institution',
      render: (inv) => <span className="text-[13px]">{inv.college.name}</span>,
    },
    {
      key: 'role',
      header: 'Assigned role',
      render: (inv) => (
        <span className="px-2 py-0.5 rounded-md font-mono text-[12px] font-semibold bg-[var(--ll-surface-subtle)] border border-[var(--ll-border)]">
          {inv.role}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status & expiry',
      render: (inv) => (
        <div className="flex items-center gap-2">
          <span
            className={`px-2 py-0.5 rounded-md text-[12px] font-semibold ${
              inv.status === 'PENDING'
                ? 'bg-[var(--ll-warning-bg)] text-[var(--ll-warning)]'
                : inv.status === 'ACCEPTED'
                ? 'bg-[var(--ll-success-bg)] text-[var(--ll-success)]'
                : 'bg-[var(--ll-surface-subtle)] text-[var(--ll-ink-muted)]'
            }`}
          >
            {inv.status}
          </span>
          <span className="text-[12px] text-[var(--ll-ink-muted)]">
            Exp {new Date(inv.expiresAt).toLocaleDateString()}
          </span>
        </div>
      ),
    },
    {
      key: 'actions',
      header: 'Action',
      align: 'right',
      render: (inv) =>
        inv.status === 'PENDING' ? (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => setPendingRevoke(inv)}
            className="text-[var(--ll-danger)] hover:bg-[var(--ll-danger-bg)]"
          >
            <Trash2 className="w-3.5 h-3.5 mr-1" aria-hidden="true" />
            Revoke
          </Button>
        ) : (
          <span className="text-[12px] text-[var(--ll-ink-subtle)]">—</span>
        ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-[22px] font-extrabold text-[var(--ll-ink)] tracking-[-0.02em] flex items-center gap-2">
            <UserCheck className="w-5 h-5 text-[#163D30] dark:text-[#DAF69A]" aria-hidden="true" />
            Staff &amp; administrator invitations
          </h1>
          <p className="text-[13.5px] text-[var(--ll-ink-muted)] mt-0.5">
            Provision institutional administrators, campus moderators, and security desk staff with scoped membership roles.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Button type="button" size="sm" variant="outline" onClick={() => void loadData()}>
            <RefreshCw className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />
            Refresh
          </Button>
          <Button
            type="button"
            size="sm"
            variant="primary"
            onClick={() => setInviteModalOpen(true)}
            disabled={colleges.length === 0}
          >
            <UserPlus className="w-4 h-4 mr-1.5" aria-hidden="true" />
            Invite / assign staff
          </Button>
        </div>
      </div>

      <div className="max-w-md">
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder="Search staff or invitations by name or email..."
        />
      </div>

      <div className="space-y-2.5">
        <h2 className="font-display text-[15px] font-bold text-[var(--ll-ink)]">
          Authorized staff directory ({staff.length})
        </h2>
        <DataTable
          columns={staffColumns}
          data={staff}
          keyExtractor={(row) => row.id}
          caption="Authorized platform and institutional staff"
          isLoading={isLoading}
          emptyTitle="No staff accounts found"
          emptyDescription="Invite or assign institutional administrators to manage university operations."
        />
      </div>

      <div className="space-y-2.5">
        <h2 className="font-display text-[15px] font-bold text-[var(--ll-ink)]">
          Administrator invitations ({invitations.length})
        </h2>
        <DataTable
          columns={inviteColumns}
          data={invitations}
          keyExtractor={(row) => row.id}
          caption="Pending and historical administrator invitations"
          isLoading={isLoading}
          emptyTitle="No pending invitations"
          emptyDescription="Issued single-use administrator onboarding invites appear here."
        />
      </div>

      <Modal
        isOpen={inviteModalOpen}
        onClose={() => setInviteModalOpen(false)}
        title="Invite or assign institutional staff"
        description="Existing accounts receive immediate membership-scoped access; new emails receive a 14-day single-use invitation link."
        maxWidth="md"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void executeInvite();
          }}
          className="space-y-4"
        >
          <div>
            <label
              htmlFor="staff-invite-college"
              className="block text-[13px] font-medium text-[var(--ll-ink)] mb-1.5"
            >
              Institution *
            </label>
            <select
              id="staff-invite-college"
              value={selectedCollegeId}
              onChange={(e) => setSelectedCollegeId(e.target.value)}
              className="w-full h-11 px-3 rounded-xl border border-[var(--ll-border)] bg-[var(--ll-surface)] text-[14px] text-[var(--ll-ink)]"
              required
            >
              {colleges.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <Input
            label="Email address *"
            type="email"
            placeholder="officer@institution.edu"
            value={inviteEmail}
            onChange={(e) => setInviteEmail(e.target.value)}
            required
          />

          <Input
            label="Full name"
            placeholder="Campus Officer Name"
            value={inviteName}
            onChange={(e) => setInviteName(e.target.value)}
          />

          <div>
            <label
              htmlFor="staff-invite-role"
              className="block text-[13px] font-medium text-[var(--ll-ink)] mb-1.5"
            >
              Membership role *
            </label>
            <select
              id="staff-invite-role"
              value={inviteRole}
              onChange={(e) =>
                setInviteRole(
                  e.target.value as 'COLLEGE_ADMIN' | 'COLLEGE_MODERATOR' | 'CAMPUS_SECURITY'
                )
              }
              className="w-full h-11 px-3 rounded-xl border border-[var(--ll-border)] bg-[var(--ll-surface)] text-[14px] text-[var(--ll-ink)]"
            >
              <option value="COLLEGE_ADMIN">University Administrator (COLLEGE_ADMIN)</option>
              <option value="COLLEGE_MODERATOR">Campus Moderator (COLLEGE_MODERATOR)</option>
              <option value="CAMPUS_SECURITY">Campus Security Desk (CAMPUS_SECURITY)</option>
            </select>
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-[var(--ll-border)]">
            <Button type="button" size="sm" variant="outline" onClick={() => setInviteModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" size="sm" variant="primary" isLoading={isSubmitting}>
              Assign / send invite
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        isOpen={Boolean(pendingRevoke)}
        onClose={() => setPendingRevoke(null)}
        onConfirm={() => {
          if (pendingRevoke) void executeRevoke(pendingRevoke);
        }}
        isLoading={isSubmitting}
        title="Revoke administrator invitation?"
        message={`Revoking immediately invalidates the single-use onboarding link sent to ${pendingRevoke?.email}.`}
        confirmLabel="Revoke invitation"
        variant="destructive"
      />

      <AdminReauthModal
        isOpen={reauthState.open}
        onClose={() => setReauthState((prev) => ({ ...prev, open: false }))}
        onVerified={reauthState.retry}
        mfaEnabled={mfaEnabled}
        actionDescription={reauthState.description}
      />
    </div>
  );
}
