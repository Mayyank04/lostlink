'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { Users, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { SearchInput } from '@/components/ui/SearchInput';
import { DataTable, type DataTableColumn } from '@/components/ui/DataTable';
import { Pagination } from '@/components/common/Pagination';
import { AdminReauthModal } from '@/components/admin/AdminReauthModal';
import { useToast } from '@/context/ToastContext';
import { useAuth } from '@/context/AuthContext';

interface UserRow {
  id: string;
  name: string;
  email: string;
  role: string;
  status: string;
  createdAt: string;
  memberships?: Array<{
    id: string;
    role?: string | null;
    status: string;
    college?: { id: string; name: string } | null;
  }>;
  _count?: {
    reportedItems?: number;
    claimsSubmitted?: number;
  };
}

export function StudentsSection({ mfaEnabled = false }: { mfaEnabled?: boolean }) {
  const { user: currentUser } = useAuth();
  const { success, error } = useToast();
  const [users, setUsers] = useState<UserRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalItems, setTotalItems] = useState(0);

  // Status Modal
  const [statusModalOpen, setStatusModalOpen] = useState(false);
  const [selectedUser, setSelectedUser] = useState<UserRow | null>(null);
  const [newStatus, setNewStatus] = useState<'ACTIVE' | 'SUSPENDED'>('ACTIVE');
  const [reason, setReason] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [reauthState, setReauthState] = useState<{
    open: boolean;
    description: string;
    retry: () => Promise<void>;
  }>({ open: false, description: '', retry: async () => {} });

  const loadUsers = useCallback(async () => {
    setIsLoading(true);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (roleFilter) params.set('role', roleFilter);
      if (statusFilter) params.set('status', statusFilter);
      params.set('page', page.toString());
      params.set('limit', '15');

      const res = await fetch(`/api/platform-admin/users?${params.toString()}`, {
        cache: 'no-store',
      });
      const data = await res.json();
      if (res.ok && (data.success || Array.isArray(data.users))) {
        setUsers(data.users || []);
        setTotalPages(data.pagination?.totalPages || 1);
        setTotalItems(data.pagination?.total || (data.users || []).length);
      } else {
        error('Error loading users', data.error || 'Request failed');
      }
    } catch (err: unknown) {
      error('Network error', err instanceof Error ? err.message : 'Request failed');
    } finally {
      setIsLoading(false);
    }
  }, [search, roleFilter, statusFilter, page, error]);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  const executeStatusChange = async () => {
    if (!selectedUser) return;
    setIsSubmitting(true);
    try {
      const res = await fetch(`/api/platform-admin/users/${selectedUser.id}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: newStatus,
          reason: reason.trim() || undefined,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (res.status === 403 && data.code === 'REAUTH_REQUIRED') {
        setReauthState({
          open: true,
          description: `update account status for ${selectedUser.email}`,
          retry: executeStatusChange,
        });
        return;
      }

      if (res.ok && data.success) {
        success('Account updated', data.message);
        setStatusModalOpen(false);
        setReason('');
        await loadUsers();
      } else {
        error('Update failed', data.error || 'Could not update account status.');
      }
    } catch (err: unknown) {
      error('Network error', err instanceof Error ? err.message : 'Request failed');
    } finally {
      setIsSubmitting(false);
    }
  };

  const columns: DataTableColumn<UserRow>[] = [
    {
      key: 'name',
      header: 'Student / user',
      sortable: true,
      sortValue: (row) => row.name,
      render: (u) => (
        <div>
          <p className="font-semibold text-[var(--ll-ink)] flex items-center gap-1.5">
            <span>{u.name}</span>
            {currentUser?.id === u.id && (
              <span className="px-1.5 py-0.5 rounded-md text-[11px] font-semibold bg-[#163D30]/10 text-[#163D30] dark:bg-[#DAF69A]/15 dark:text-[#DAF69A]">
                You
              </span>
            )}
          </p>
          <p className="text-[12px] font-mono text-[var(--ll-ink-muted)]">{u.email}</p>
        </div>
      ),
    },
    {
      key: 'affiliations',
      header: 'Institutional membership',
      render: (u) => (
        <div className="flex flex-wrap gap-1">
          {u.memberships && u.memberships.length > 0 ? (
            u.memberships.map((m) => (
              <span
                key={m.id}
                className="px-2 py-0.5 rounded-md text-[12px] bg-[var(--ll-surface-subtle)] border border-[var(--ll-border)] text-[var(--ll-ink)]"
              >
                {m.college?.name}
                {m.role && m.role !== 'STUDENT' ? ` (${m.role})` : ''}
              </span>
            ))
          ) : (
            <span className="text-[12.5px] text-[var(--ll-ink-subtle)]">No campus affiliation</span>
          )}
        </div>
      ),
    },
    {
      key: 'role',
      header: 'Role',
      render: (u) => (
        <span className="font-mono text-[12px] font-semibold text-[var(--ll-ink)]">
          {u.role}
        </span>
      ),
    },
    {
      key: 'reportedItems',
      header: 'Reports',
      sortable: true,
      sortValue: (row) => row._count?.reportedItems ?? 0,
      render: (u) => (
        <span className="font-semibold tabular-nums text-[var(--ll-ink)]">
          {u._count?.reportedItems ?? 0}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      sortable: true,
      sortValue: (row) => row.status,
      render: (u) => (
        <span
          className={`px-2 py-0.5 rounded-md text-[12px] font-semibold ${
            u.status === 'ACTIVE'
              ? 'bg-[var(--ll-success-bg)] text-[var(--ll-success)]'
              : u.status === 'SUSPENDED'
              ? 'bg-[var(--ll-danger-bg)] text-[var(--ll-danger)]'
              : 'bg-[var(--ll-warning-bg)] text-[var(--ll-warning)]'
          }`}
        >
          {u.status}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Action',
      align: 'right',
      render: (u) =>
        currentUser?.id !== u.id ? (
          <Button
            type="button"
            size="sm"
            variant={u.status === 'ACTIVE' ? 'outline' : 'primary'}
            onClick={() => {
              setSelectedUser(u);
              setNewStatus(u.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE');
              setStatusModalOpen(true);
            }}
            className={
              u.status === 'ACTIVE'
                ? 'text-[var(--ll-danger)] border-[var(--ll-danger)]/35 hover:bg-[var(--ll-danger-bg)]'
                : undefined
            }
          >
            {u.status === 'ACTIVE' ? 'Suspend' : 'Reinstate'}
          </Button>
        ) : (
          <span className="text-[12px] text-[var(--ll-ink-subtle)]">—</span>
        ),
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-[22px] font-extrabold text-[var(--ll-ink)] tracking-[-0.02em] flex items-center gap-2">
            <Users className="w-5 h-5 text-[#163D30] dark:text-[#DAF69A]" aria-hidden="true" />
            Users &amp; student directory
          </h1>
          <p className="text-[13.5px] text-[var(--ll-ink-muted)] mt-0.5">
            Inspect verified memberships, report counts, and account governance across all institutions.
          </p>
        </div>
        <Button type="button" size="sm" variant="outline" onClick={() => void loadUsers()}>
          <RefreshCw className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />
          Refresh
        </Button>
      </div>

      {/* Filters (A-8 fixed: strictly valid UserStatus enum values ACTIVE | SUSPENDED | PENDING) */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
        <div className="md:col-span-6">
          <SearchInput
            value={search}
            onChange={(val) => {
              setSearch(val);
              setPage(1);
            }}
            placeholder="Search users by name or email..."
          />
        </div>
        <select
          aria-label="Filter users by role"
          value={roleFilter}
          onChange={(e) => {
            setRoleFilter(e.target.value);
            setPage(1);
          }}
          className="md:col-span-3 h-11 px-3 rounded-xl border border-[var(--ll-border)] bg-[var(--ll-surface)] text-[13.5px] text-[var(--ll-ink)]"
        >
          <option value="">All roles</option>
          <option value="STUDENT">Student</option>
          <option value="CAMPUS_SECURITY">Campus Security</option>
          <option value="COLLEGE_MODERATOR">College Moderator</option>
          <option value="COLLEGE_ADMIN">College Admin</option>
          <option value="PLATFORM_ADMIN">Platform Admin</option>
        </select>
        <select
          aria-label="Filter users by status"
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
          className="md:col-span-3 h-11 px-3 rounded-xl border border-[var(--ll-border)] bg-[var(--ll-surface)] text-[13.5px] text-[var(--ll-ink)]"
        >
          <option value="">All statuses</option>
          <option value="ACTIVE">Active</option>
          <option value="PENDING">Pending verification</option>
          <option value="SUSPENDED">Suspended</option>
        </select>
      </div>

      <DataTable
        columns={columns}
        data={users}
        keyExtractor={(row) => row.id}
        caption="Federated user directory"
        isLoading={isLoading}
        emptyTitle="No users match your query"
        emptyDescription="Try clearing the search query or role filter."
      />

      <Pagination
        currentPage={page}
        totalPages={totalPages}
        totalItems={totalItems}
        itemsPerPage={15}
        onPageChange={setPage}
      />

      <Modal
        isOpen={statusModalOpen}
        onClose={() => setStatusModalOpen(false)}
        title={`${newStatus === 'SUSPENDED' ? 'Suspend' : 'Reinstate'} account`}
        description={selectedUser ? `${selectedUser.name} (${selectedUser.email})` : undefined}
        maxWidth="md"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void executeStatusChange();
          }}
          className="space-y-4"
        >
          <div>
            <label
              htmlFor="user-status-select"
              className="block text-[13px] font-medium text-[var(--ll-ink)] mb-1.5"
            >
              Account status
            </label>
            <select
              id="user-status-select"
              value={newStatus}
              onChange={(e) => setNewStatus(e.target.value as 'ACTIVE' | 'SUSPENDED')}
              className="w-full h-11 px-3 rounded-xl border border-[var(--ll-border)] bg-[var(--ll-surface)] text-[14px] text-[var(--ll-ink)]"
            >
              <option value="ACTIVE">ACTIVE (Restore platform access)</option>
              <option value="SUSPENDED">SUSPENDED (Revoke sessions immediately)</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="user-status-reason"
              className="block text-[13px] font-medium text-[var(--ll-ink)] mb-1.5"
            >
              Administrative note
            </label>
            <textarea
              id="user-status-reason"
              rows={3}
              placeholder="Document reason for audit ledger..."
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="w-full p-3 text-[13.5px] rounded-xl border border-[var(--ll-border)] bg-[var(--ll-surface)] text-[var(--ll-ink)]"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-[var(--ll-border)]">
            <Button size="sm" variant="outline" type="button" onClick={() => setStatusModalOpen(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              variant={newStatus === 'SUSPENDED' ? 'destructive' : 'primary'}
              type="submit"
              isLoading={isSubmitting}
            >
              Confirm status change
            </Button>
          </div>
        </form>
      </Modal>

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
