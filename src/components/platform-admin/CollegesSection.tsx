'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  Building2,
  Plus,
  RefreshCw,
  UserPlus,
  Edit2,
  Eye,
  Globe,
  Archive,
  ExternalLink,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Drawer } from '@/components/ui/Drawer';
import { SearchInput } from '@/components/ui/SearchInput';
import { DataTable, type DataTableColumn } from '@/components/ui/DataTable';
import { Pagination } from '@/components/common/Pagination';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { AdminReauthModal } from '@/components/admin/AdminReauthModal';
import { useToast } from '@/context/ToastContext';
import { generateSlug } from '@/lib/utils/slug';
import { toSafeExternalHref } from '@/lib/validation/url';

export { generateSlug };

interface CollegeRow {
  id: string;
  name: string;
  shortName?: string | null;
  slug: string;
  city?: string | null;
  state?: string | null;
  country?: string | null;
  institutionType?: string | null;
  website?: string | null;
  contactEmail?: string | null;
  emailDomains?: string[];
  status: string;
  domainVerificationStatus?: string | null;
  _count?: {
    campuses?: number;
    memberships?: number;
    items?: number;
  };
  campuses?: Array<{ id: string; name: string }>;
}

interface CollegesSectionProps {
  initialAddOpen?: boolean;
  mfaEnabled?: boolean;
}

export function CollegesSection({
  initialAddOpen = false,
  mfaEnabled = false,
}: CollegesSectionProps) {
  const { success, error } = useToast();
  const [colleges, setColleges] = useState<CollegeRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [countryFilter, setCountryFilter] = useState('');
  const [availableCountries, setAvailableCountries] = useState<string[]>([
    'India',
    'United States',
  ]);
  const [typeFilter, setTypeFilter] = useState('');
  const [domainVerificationFilter, setDomainVerificationFilter] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalItems, setTotalItems] = useState(0);

  // Modals / Drawers
  const [addModalOpen, setAddModalOpen] = useState(initialAddOpen);
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [viewDrawerOpen, setViewDrawerOpen] = useState(false);
  const [inviteModalOpen, setInviteModalOpen] = useState(false);
  const [domainModalOpen, setDomainModalOpen] = useState(false);
  const [selectedCollege, setSelectedCollege] = useState<CollegeRow | null>(null);
  const [selectedDomainCollege, setSelectedDomainCollege] = useState<CollegeRow | null>(null);
  const [newDomainInput, setNewDomainInput] = useState('');
  const [verificationReason, setVerificationReason] = useState('');
  const [isDomainSubmitting, setIsDomainSubmitting] = useState(false);

  // Confirm Dialog & Reauth State
  const [pendingConfirm, setPendingConfirm] = useState<{
    college: CollegeRow;
    action: 'suspend' | 'archive';
  } | null>(null);
  const [reauthState, setReauthState] = useState<{
    open: boolean;
    description: string;
    retry: () => Promise<void>;
  }>({ open: false, description: '', retry: async () => {} });

  // Add College Form State
  const [name, setName] = useState('');
  const [shortName, setShortName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugManuallyEdited, setSlugManuallyEdited] = useState(false);
  const [emailDomains, setEmailDomains] = useState('');
  const [domainError, setDomainError] = useState<string | null>(null);
  const [city, setCity] = useState('');
  const [state, setState] = useState('');
  const [institutionType, setInstitutionType] = useState('University');
  const [website, setWebsite] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [campusName, setCampusName] = useState('Main Campus');
  const [campusCode, setCampusCode] = useState('MAIN');
  const [locationName, setLocationName] = useState('Main Desk / Security');
  const [adminEmail, setAdminEmail] = useState('');
  const [adminName, setAdminName] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Edit College State
  const [editName, setEditName] = useState('');
  const [editShortName, setEditShortName] = useState('');
  const [editWebsite, setEditWebsite] = useState('');
  const [editContactEmail, setEditContactEmail] = useState('');
  const [editCity, setEditCity] = useState('');
  const [editState, setEditState] = useState('');
  const [editDomains, setEditDomains] = useState('');

  // Invite Admin State
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteName, setInviteName] = useState('');
  const [inviteRole, setInviteRole] = useState<
    'COLLEGE_ADMIN' | 'COLLEGE_MODERATOR' | 'CAMPUS_SECURITY'
  >('COLLEGE_ADMIN');

  useEffect(() => {
    if (initialAddOpen) {
      setAddModalOpen(true);
    }
  }, [initialAddOpen]);

  const loadColleges = useCallback(async () => {
    setIsLoading(true);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (statusFilter) params.set('status', statusFilter);
      if (countryFilter) params.set('country', countryFilter);
      if (typeFilter) params.set('institutionType', typeFilter);
      if (domainVerificationFilter) {
        params.set('domainVerificationStatus', domainVerificationFilter);
      }
      params.set('page', page.toString());
      params.set('limit', '10');

      const res = await fetch(`/api/platform-admin/colleges?${params.toString()}`, {
        cache: 'no-store',
      });
      const data = await res.json();
      if (data.success || Array.isArray(data.colleges)) {
        setColleges(data.colleges || []);
        setTotalPages(data.pagination?.totalPages || 1);
        setTotalItems(data.pagination?.total || (data.colleges || []).length);
      } else {
        error('Failed to load institutions', data.error);
      }
    } catch (err: unknown) {
      error('Error loading institutions', err instanceof Error ? err.message : 'Network error');
    } finally {
      setIsLoading(false);
    }
  }, [search, statusFilter, countryFilter, typeFilter, domainVerificationFilter, page, error]);

  useEffect(() => {
    fetch('/api/colleges/locations')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.countries && data.countries.length > 0) {
          setAvailableCountries(data.countries);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    void loadColleges();
  }, [loadColleges]);

  const openDomainModal = (col: CollegeRow) => {
    setSelectedDomainCollege(col);
    setNewDomainInput('');
    setVerificationReason('Official institutional accreditation registry check');
    setDomainModalOpen(true);
  };

  const executeDomainAction = async (
    col: CollegeRow,
    action: string,
    domainParam?: string
  ) => {
    setIsDomainSubmitting(true);
    try {
      const res = await fetch(
        `/api/platform-admin/colleges/${col.id}/domain-verification`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action,
            reason: verificationReason || 'Platform administrator action',
            domain: domainParam || newDomainInput || undefined,
          }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (res.status === 403 && data.code === 'REAUTH_REQUIRED') {
        setReauthState({
          open: true,
          description: `${action === 'REVOKE' ? 'revoke' : 'approve'} domain verification for ${col.name}`,
          retry: () => executeDomainAction(col, action, domainParam),
        });
        return;
      }
      if (res.ok && data.success) {
        success('Domain updated', data.message || 'Domain verification updated.');
        if (data.college) {
          setSelectedDomainCollege(data.college);
        }
        setNewDomainInput('');
        await loadColleges();
      } else {
        error('Domain action failed', data.error || 'Could not update domain verification.');
      }
    } catch (err: unknown) {
      error('Network error', err instanceof Error ? err.message : 'Request failed');
    } finally {
      setIsDomainSubmitting(false);
    }
  };

  const resetAddForm = () => {
    setName('');
    setShortName('');
    setSlug('');
    setSlugManuallyEdited(false);
    setEmailDomains('');
    setDomainError(null);
    setCity('');
    setState('');
    setWebsite('');
    setContactEmail('');
    setCampusName('Main Campus');
    setCampusCode('MAIN');
    setLocationName('Main Desk / Security');
    setAdminEmail('');
    setAdminName('');
  };

  const handleAddCollege = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    if (!name.trim()) {
      error('Validation error', 'Institution name is required.');
      return;
    }

    const cleanSlug = generateSlug(slug || shortName || name);
    if (!cleanSlug || cleanSlug.length < 2) {
      error('Validation error', 'Tenant slug must be at least 2 characters.');
      return;
    }

    const rawDomains = emailDomains
      .split(',')
      .map((d) => d.trim().toLowerCase())
      .filter(Boolean);

    if (rawDomains.length === 0) {
      error('Validation error', 'At least one institutional email domain is required.');
      return;
    }

    const emailWithAt = rawDomains.find((d) => d.includes('@'));
    if (emailWithAt) {
      const msg = `Enter domain only (e.g. 'iilm.edu'), not an email address like '${emailWithAt}'.`;
      setDomainError(msg);
      error('Invalid domain', msg);
      return;
    }

    const domainRegex = /^[a-z0-9]+(-[a-z0-9]+)*(\.[a-z0-9]+(-[a-z0-9]+)*)+$/i;
    const invalidDomain = rawDomains.find((d) => !domainRegex.test(d));
    if (invalidDomain) {
      const msg = `"${invalidDomain}" is not a valid domain. Example: "iilm.edu".`;
      setDomainError(msg);
      error('Invalid domain format', msg);
      return;
    }

    if (adminEmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adminEmail.trim())) {
      error('Invalid administrator email', 'Enter a valid administrator email address.');
      return;
    }

    setDomainError(null);
    setIsSubmitting(true);
    try {
      const payload: Record<string, unknown> = {
        name: name.trim(),
        shortName: shortName.trim() || undefined,
        slug: cleanSlug,
        emailDomains: rawDomains,
        city: city.trim() || 'Greater Noida',
        state: state.trim() || 'Uttar Pradesh',
        institutionType,
        website: website.trim() || undefined,
        contactEmail: contactEmail.trim() || undefined,
        initialCampus: {
          name: campusName.trim() || 'Main Campus',
          code: campusCode.trim().toUpperCase() || 'MAIN',
          addressLabel: `${name.trim()} - Main Campus`,
          initialLocationName: locationName.trim() || 'Main Desk',
        },
      };

      if (adminEmail.trim()) {
        payload.collegeAdmin = {
          email: adminEmail.trim().toLowerCase(),
          name: adminName.trim() || 'College Administrator',
        };
      }

      const res = await fetch('/api/platform-admin/colleges', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (res.status === 201 || data.success || data.college) {
        success('Institution onboarded', `Provisioned ${data.college?.name || name}.`);
        setAddModalOpen(false);
        resetAddForm();
        await loadColleges();
      } else {
        error('Onboarding failed', data.error || 'Could not provision institution.');
      }
    } catch (err: unknown) {
      error('Network error', err instanceof Error ? err.message : 'Request failed');
    } finally {
      setIsSubmitting(false);
    }
  };

  const openEditModal = (col: CollegeRow) => {
    setSelectedCollege(col);
    setEditName(col.name || '');
    setEditShortName(col.shortName || '');
    setEditWebsite(col.website || '');
    setEditContactEmail(col.contactEmail || '');
    setEditCity(col.city || '');
    setEditState(col.state || '');
    setEditDomains(col.emailDomains?.join(', ') || '');
    setEditModalOpen(true);
  };

  const handleEditCollege = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCollege || !editName.trim()) return;

    setIsSubmitting(true);
    try {
      const domains = editDomains
        .split(',')
        .map((d) => d.trim().replace(/^@/, ''))
        .filter(Boolean);

      const res = await fetch(`/api/platform-admin/colleges/${selectedCollege.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: editName.trim(),
          shortName: editShortName.trim() || null,
          website: editWebsite.trim() || '',
          contactEmail: editContactEmail.trim() || '',
          city: editCity.trim() || undefined,
          state: editState.trim() || undefined,
          emailDomains: domains.length > 0 ? domains : undefined,
        }),
      });

      const data = await res.json();
      if (res.ok && (data.college || data.success)) {
        success('Institution updated', `Saved changes to ${editName}.`);
        setEditModalOpen(false);
        await loadColleges();
      } else {
        error('Update failed', data.error || 'Could not update institution.');
      }
    } catch (err: unknown) {
      error('Network error', err instanceof Error ? err.message : 'Request failed');
    } finally {
      setIsSubmitting(false);
    }
  };

  const executeStatusAction = async (
    col: CollegeRow,
    action: 'approve' | 'suspend' | 'reactivate' | 'archive'
  ) => {
    try {
      const res = await fetch(`/api/platform-admin/colleges/${col.id}/${action}`, {
        method: 'POST',
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 403 && data.code === 'REAUTH_REQUIRED') {
        setPendingConfirm(null);
        setReauthState({
          open: true,
          description: `${action} institution ${col.name}`,
          retry: () => executeStatusAction(col, action),
        });
        return;
      }
      if (res.ok && data.success) {
        success('Institution updated', data.message);
        setPendingConfirm(null);
        await loadColleges();
      } else {
        error('Action failed', data.error || 'Request could not be completed.');
      }
    } catch (err: unknown) {
      error('Network error', err instanceof Error ? err.message : 'Request failed');
    }
  };

  const executeInviteAdmin = async (
    col: CollegeRow,
    email: string,
    fullName: string,
    role: 'COLLEGE_ADMIN' | 'COLLEGE_MODERATOR' | 'CAMPUS_SECURITY'
  ) => {
    setIsSubmitting(true);
    try {
      const res = await fetch(`/api/platform-admin/colleges/${col.id}/invite-admin`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: email.trim(),
          name: fullName.trim() || 'College Administrator',
          role,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 403 && data.code === 'REAUTH_REQUIRED') {
        setReauthState({
          open: true,
          description: `assign ${role} access for ${col.name}`,
          retry: () => executeInviteAdmin(col, email, fullName, role),
        });
        return;
      }
      if (res.ok && data.success) {
        success('Staff access processed', data.message);
        setInviteModalOpen(false);
        setInviteEmail('');
        setInviteName('');
        setInviteRole('COLLEGE_ADMIN');
        await loadColleges();
      } else {
        error('Invitation failed', data.error || 'Unable to assign administrator.');
      }
    } catch (err: unknown) {
      error('Network error', err instanceof Error ? err.message : 'Request failed');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleInviteAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCollege || !inviteEmail.trim()) return;
    await executeInviteAdmin(selectedCollege, inviteEmail, inviteName, inviteRole);
  };

  const columns: DataTableColumn<CollegeRow>[] = [
    {
      key: 'name',
      header: 'Institution',
      sortable: true,
      sortValue: (row) => row.name,
      render: (col) => (
        <div className="min-w-[180px]">
          <p className="font-semibold text-[var(--ll-ink)]">{col.name}</p>
          <p className="text-[12px] text-[var(--ll-ink-muted)] mt-0.5">
            <span className="font-mono text-[#163D30] dark:text-[#DAF69A]">{col.slug}</span>
            {col.city || col.state ? ` · ${[col.city, col.state].filter(Boolean).join(', ')}` : ''}
          </p>
        </div>
      ),
    },
    {
      key: 'domains',
      header: 'Domains',
      render: (col) => (
        <div className="flex flex-wrap gap-1 max-w-[200px]">
          {(col.emailDomains || []).map((d) => (
            <span
              key={d}
              className="px-2 py-0.5 rounded-md text-[12px] font-mono bg-[var(--ll-surface-subtle)] text-[var(--ll-ink)] border border-[var(--ll-border)]"
            >
              @{d}
            </span>
          ))}
        </div>
      ),
    },
    {
      key: 'counts',
      header: 'Scale',
      render: (col) => (
        <div className="text-[12.5px] text-[var(--ll-ink-muted)] whitespace-nowrap">
          <span className="font-semibold text-[var(--ll-ink)]">
            {col._count?.campuses ?? col.campuses?.length ?? 0}
          </span>{' '}
          campuses ·{' '}
          <span className="font-semibold text-[var(--ll-ink)]">
            {col._count?.memberships ?? 0}
          </span>{' '}
          members ·{' '}
          <span className="font-semibold text-[var(--ll-ink)]">
            {col._count?.items ?? 0}
          </span>{' '}
          reports
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      sortable: true,
      sortValue: (row) => row.status,
      render: (col) => (
        <div className="flex flex-col gap-1 items-start">
          <span
            className={`px-2 py-0.5 rounded-md text-[12px] font-semibold ${
              col.status === 'ACTIVE'
                ? 'bg-[var(--ll-success-bg)] text-[var(--ll-success)]'
                : col.status === 'PENDING'
                ? 'bg-[var(--ll-warning-bg)] text-[var(--ll-warning)]'
                : 'bg-[var(--ll-danger-bg)] text-[var(--ll-danger)]'
            }`}
          >
            {col.status}
          </span>
          <span className="text-[12px] text-[var(--ll-ink-muted)]">
            Domain: {col.domainVerificationStatus || 'PENDING'}
          </span>
        </div>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (col) => (
        <div className="flex flex-wrap items-center justify-end gap-1.5 min-w-[230px]">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              setSelectedCollege(col);
              setViewDrawerOpen(true);
            }}
          >
            <Eye className="w-3.5 h-3.5 mr-1" aria-hidden="true" />
            View
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => openEditModal(col)}
          >
            <Edit2 className="w-3.5 h-3.5 mr-1" aria-hidden="true" />
            Edit
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => openDomainModal(col)}
          >
            <Globe className="w-3.5 h-3.5 mr-1" aria-hidden="true" />
            Domains
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              setSelectedCollege(col);
              setInviteModalOpen(true);
            }}
          >
            <UserPlus className="w-3.5 h-3.5 mr-1" aria-hidden="true" />
            Staff
          </Button>
          {col.status === 'PENDING' && (
            <Button
              type="button"
              size="sm"
              variant="primary"
              onClick={() => void executeStatusAction(col, 'approve')}
            >
              Approve
            </Button>
          )}
          {col.status === 'ACTIVE' && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setPendingConfirm({ college: col, action: 'suspend' })}
              className="text-[var(--ll-warning)] border-[var(--ll-warning)]/40 hover:bg-[var(--ll-warning-bg)]"
            >
              Suspend
            </Button>
          )}
          {col.status === 'SUSPENDED' && (
            <Button
              type="button"
              size="sm"
              variant="primary"
              onClick={() => void executeStatusAction(col, 'reactivate')}
            >
              Reactivate
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => setPendingConfirm({ college: col, action: 'archive' })}
            aria-label={`Archive ${col.name}`}
            title="Archive institution"
            className="text-[var(--ll-danger)] hover:bg-[var(--ll-danger-bg)]"
          >
            <Archive className="w-4 h-4" aria-hidden="true" />
          </Button>
        </div>
      ),
    },
  ];

  const safeWebsiteHref = toSafeExternalHref(selectedCollege?.website);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-[22px] font-extrabold text-[var(--ll-ink)] tracking-[-0.02em] flex items-center gap-2">
            <Building2 className="w-5 h-5 text-[#163D30] dark:text-[#DAF69A]" aria-hidden="true" />
            Institutions &amp; tenants
          </h1>
          <p className="text-[13.5px] text-[var(--ll-ink-muted)] mt-0.5">
            Provision campuses, verify institutional email domains, and manage tenant lifecycle states.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Button type="button" size="sm" variant="outline" onClick={() => void loadColleges()}>
            <RefreshCw className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />
            Refresh
          </Button>
          <Button type="button" size="sm" variant="primary" onClick={() => setAddModalOpen(true)}>
            <Plus className="w-4 h-4 mr-1" aria-hidden="true" />
            Add institution
          </Button>
        </div>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
        <div className="md:col-span-4">
          <SearchInput
            value={search}
            onChange={(val) => {
              setSearch(val);
              setPage(1);
            }}
            placeholder="Search by name, slug, or domain..."
          />
        </div>
        <select
          aria-label="Filter by institution status"
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
          className="md:col-span-2 h-11 px-3 rounded-xl border border-[var(--ll-border)] bg-[var(--ll-surface)] text-[13.5px] text-[var(--ll-ink)]"
        >
          <option value="">All statuses</option>
          <option value="ACTIVE">Active</option>
          <option value="PENDING">Pending</option>
          <option value="SUSPENDED">Suspended</option>
        </select>

        <select
          aria-label="Filter by country"
          value={countryFilter}
          onChange={(e) => {
            setCountryFilter(e.target.value);
            setPage(1);
          }}
          className="md:col-span-2 h-11 px-3 rounded-xl border border-[var(--ll-border)] bg-[var(--ll-surface)] text-[13.5px] text-[var(--ll-ink)]"
        >
          <option value="">All countries</option>
          {availableCountries.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by institution type"
          value={typeFilter}
          onChange={(e) => {
            setTypeFilter(e.target.value);
            setPage(1);
          }}
          className="md:col-span-2 h-11 px-3 rounded-xl border border-[var(--ll-border)] bg-[var(--ll-surface)] text-[13.5px] text-[var(--ll-ink)]"
        >
          <option value="">All types</option>
          <option value="University">University</option>
          <option value="College">College</option>
          <option value="Polytechnic">Polytechnic</option>
          <option value="Institute">Institute</option>
        </select>

        <select
          aria-label="Filter by domain verification"
          value={domainVerificationFilter}
          onChange={(e) => {
            setDomainVerificationFilter(e.target.value);
            setPage(1);
          }}
          className="md:col-span-2 h-11 px-3 rounded-xl border border-[var(--ll-border)] bg-[var(--ll-surface)] text-[13.5px] text-[var(--ll-ink)]"
        >
          <option value="">All domain states</option>
          <option value="VERIFIED">Verified</option>
          <option value="PENDING_VERIFICATION">Pending</option>
          <option value="UNDER_REVIEW">Under review</option>
          <option value="REJECTED">Rejected</option>
        </select>
      </div>

      <DataTable
        columns={columns}
        data={colleges}
        keyExtractor={(row) => row.id}
        caption="Federated institutions directory"
        isLoading={isLoading}
        emptyTitle="No institutions match your filters"
        emptyDescription="Clear active search or status filters, or onboard a new university tenant."
      />

      <Pagination
        currentPage={page}
        totalPages={totalPages}
        totalItems={totalItems}
        itemsPerPage={10}
        onPageChange={setPage}
      />

      {/* Add Institution Modal */}
      <Modal
        isOpen={addModalOpen}
        onClose={() => setAddModalOpen(false)}
        title="Onboard new institution"
        description="Provision a university tenant with initial campus, desk location, and optional administrator."
        maxWidth="lg"
      >
        <form onSubmit={handleAddCollege} className="space-y-4 text-[13.5px]">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Input
              label="Institution name *"
              placeholder="e.g. IILM University, Greater Noida"
              value={name}
              onChange={(e) => {
                const val = e.target.value;
                setName(val);
                if (!slugManuallyEdited) {
                  setSlug(generateSlug(shortName || val));
                }
              }}
              required
            />
            <Input
              label="Short name"
              placeholder="e.g. IILM"
              value={shortName}
              onChange={(e) => {
                const val = e.target.value;
                setShortName(val);
                if (!slugManuallyEdited && val.trim()) {
                  setSlug(generateSlug(val));
                }
              }}
            />
            <Input
              label="Tenant slug *"
              placeholder="e.g. iilm-greater-noida"
              value={slug}
              onChange={(e) => {
                setSlugManuallyEdited(true);
                setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''));
              }}
              required
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Input
                label="Candidate email domains * (comma-separated)"
                placeholder="e.g. iilm.edu"
                value={emailDomains}
                onChange={(e) => {
                  setEmailDomains(e.target.value);
                  if (domainError) setDomainError(null);
                }}
                required
              />
              {domainError && (
                <p className="text-[12px] text-[var(--ll-danger)] font-medium mt-1">{domainError}</p>
              )}
            </div>
            <div>
              <label
                htmlFor="add-college-type"
                className="block text-[13px] font-medium text-[var(--ll-ink)] mb-1.5"
              >
                Institution type
              </label>
              <select
                id="add-college-type"
                value={institutionType}
                onChange={(e) => setInstitutionType(e.target.value)}
                className="w-full h-11 px-3 rounded-xl border border-[var(--ll-border)] bg-[var(--ll-surface)] text-[14px] text-[var(--ll-ink)]"
              >
                <option value="University">University</option>
                <option value="College">College</option>
                <option value="Polytechnic">Polytechnic</option>
                <option value="Institute">Institute</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Official website (https://)"
              placeholder="https://iilm.ac.in"
              value={website}
              onChange={(e) => setWebsite(e.target.value)}
            />
            <Input
              label="Support contact email"
              placeholder="lostfound@institution.edu"
              value={contactEmail}
              onChange={(e) => setContactEmail(e.target.value)}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input label="City" placeholder="Greater Noida" value={city} onChange={(e) => setCity(e.target.value)} />
            <Input label="State / region" placeholder="Uttar Pradesh" value={state} onChange={(e) => setState(e.target.value)} />
          </div>

          <div className="border-t border-[var(--ll-border)] pt-3.5 space-y-2.5">
            <p className="font-semibold text-[var(--ll-ink)]">Initial campus &amp; custody desk</p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Input label="Campus name" value={campusName} onChange={(e) => setCampusName(e.target.value)} />
              <Input label="Campus code" value={campusCode} onChange={(e) => setCampusCode(e.target.value)} />
              <Input label="Primary desk" value={locationName} onChange={(e) => setLocationName(e.target.value)} />
            </div>
          </div>

          <div className="border-t border-[var(--ll-border)] pt-3.5 space-y-2.5">
            <p className="font-semibold text-[var(--ll-ink)]">Initial university administrator (optional)</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input label="Administrator email" placeholder="admin@institution.edu" value={adminEmail} onChange={(e) => setAdminEmail(e.target.value)} />
              <Input label="Administrator name" placeholder="Dr. Alex Rivera" value={adminName} onChange={(e) => setAdminName(e.target.value)} />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-[var(--ll-border)]">
            <Button size="sm" variant="outline" type="button" onClick={() => setAddModalOpen(false)}>
              Cancel
            </Button>
            <Button size="sm" variant="primary" type="submit" isLoading={isSubmitting}>
              Provision institution
            </Button>
          </div>
        </form>
      </Modal>

      {/* Invite / Assign Staff Modal */}
      <Modal
        isOpen={inviteModalOpen}
        onClose={() => setInviteModalOpen(false)}
        title={`Assign institutional staff — ${selectedCollege?.name || ''}`}
        description="Assign an existing verified user or issue a 14-day single-use staff invitation."
        maxWidth="md"
      >
        <form onSubmit={handleInviteAdmin} className="space-y-4">
          <Input
            label="Staff email *"
            type="email"
            placeholder="officer@institution.edu"
            value={inviteEmail}
            onChange={(e) => setInviteEmail(e.target.value)}
            required
          />
          <Input
            label="Full name"
            placeholder="Official name"
            value={inviteName}
            onChange={(e) => setInviteName(e.target.value)}
          />
          <div>
            <label
              htmlFor="college-invite-role"
              className="block text-[13px] font-medium text-[var(--ll-ink)] mb-1.5"
            >
              Institutional role
            </label>
            <select
              id="college-invite-role"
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
            <Button size="sm" variant="outline" type="button" onClick={() => setInviteModalOpen(false)}>
              Cancel
            </Button>
            <Button size="sm" variant="primary" type="submit" isLoading={isSubmitting} disabled={!inviteEmail.trim()}>
              Assign / send invite
            </Button>
          </div>
        </form>
      </Modal>

      {/* Edit Institution Modal */}
      <Modal
        isOpen={editModalOpen}
        onClose={() => setEditModalOpen(false)}
        title={`Edit institution — ${selectedCollege?.name || ''}`}
        description="Update institution details, domains, official HTTPS website, and support contact."
        maxWidth="md"
      >
        <form onSubmit={handleEditCollege} className="space-y-4">
          <Input label="Official name *" value={editName} onChange={(e) => setEditName(e.target.value)} required />
          <Input label="Short name" value={editShortName} onChange={(e) => setEditShortName(e.target.value)} />
          <Input label="Email domains (comma-separated)" value={editDomains} onChange={(e) => setEditDomains(e.target.value)} />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input label="Official website (https://)" value={editWebsite} onChange={(e) => setEditWebsite(e.target.value)} />
            <Input label="Support email" value={editContactEmail} onChange={(e) => setEditContactEmail(e.target.value)} />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input label="City" value={editCity} onChange={(e) => setEditCity(e.target.value)} />
            <Input label="State / region" value={editState} onChange={(e) => setEditState(e.target.value)} />
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-[var(--ll-border)]">
            <Button size="sm" variant="outline" type="button" onClick={() => setEditModalOpen(false)}>
              Cancel
            </Button>
            <Button size="sm" variant="primary" type="submit" isLoading={isSubmitting} disabled={!editName.trim()}>
              Save changes
            </Button>
          </div>
        </form>
      </Modal>

      {/* Institution Profile Drawer */}
      <Drawer
        isOpen={viewDrawerOpen}
        onClose={() => setViewDrawerOpen(false)}
        title={selectedCollege?.name || 'Institution profile'}
        description={selectedCollege ? `${selectedCollege.slug} · ${selectedCollege.status}` : undefined}
        size="md"
      >
        {selectedCollege && (
          <dl className="space-y-3 text-[13.5px]">
            <div className="p-3.5 rounded-xl bg-[var(--ll-surface-subtle)] border border-[var(--ll-border)] space-y-2.5">
              <div className="flex justify-between gap-2">
                <dt className="text-[var(--ll-ink-muted)]">Short name</dt>
                <dd className="font-semibold text-[var(--ll-ink)]">{selectedCollege.shortName || '—'}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-[var(--ll-ink-muted)]">Location</dt>
                <dd className="font-medium text-[var(--ll-ink)] text-right">
                  {[selectedCollege.city, selectedCollege.state, selectedCollege.country]
                    .filter(Boolean)
                    .join(', ') || '—'}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-[var(--ll-ink-muted)]">Domains</dt>
                <dd className="font-mono text-[12.5px] text-[#163D30] dark:text-[#DAF69A] text-right">
                  {selectedCollege.emailDomains?.join(', ') || 'None'}
                </dd>
              </div>
              <div className="flex justify-between gap-2 items-center">
                <dt className="text-[var(--ll-ink-muted)]">Website</dt>
                <dd className="text-right">
                  {safeWebsiteHref ? (
                    <a
                      href={safeWebsiteHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-[#163D30] dark:text-[#DAF69A] hover:underline"
                    >
                      {safeWebsiteHref}
                      <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                    </a>
                  ) : (
                    <span className="text-[var(--ll-ink-muted)]">Not configured</span>
                  )}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-[var(--ll-ink-muted)]">Campuses</dt>
                <dd className="font-semibold tabular-nums text-[var(--ll-ink)]">
                  {selectedCollege._count?.campuses ?? selectedCollege.campuses?.length ?? 0}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-[var(--ll-ink-muted)]">Enrolled members</dt>
                <dd className="font-semibold tabular-nums text-[var(--ll-ink)]">
                  {selectedCollege._count?.memberships ?? 0}
                </dd>
              </div>
            </div>
          </dl>
        )}
      </Drawer>

      {/* Domain Governance Modal */}
      <Modal
        isOpen={domainModalOpen}
        onClose={() => setDomainModalOpen(false)}
        title={`Domain governance — ${selectedDomainCollege?.name || ''}`}
        description="Verify, approve, add, or revoke institutional email domains."
        maxWidth="md"
      >
        {selectedDomainCollege && (
          <div className="space-y-4 text-[13.5px]">
            <div className="p-3.5 rounded-xl border border-[var(--ll-border)] bg-[var(--ll-surface-subtle)] flex items-center justify-between">
              <span className="font-medium text-[var(--ll-ink)]">Verification status</span>
              <span
                className={`px-2.5 py-0.5 rounded-md text-[12px] font-semibold ${
                  selectedDomainCollege.domainVerificationStatus === 'VERIFIED'
                    ? 'bg-[var(--ll-success-bg)] text-[var(--ll-success)]'
                    : 'bg-[var(--ll-warning-bg)] text-[var(--ll-warning)]'
                }`}
              >
                {selectedDomainCollege.domainVerificationStatus || 'PENDING'}
              </span>
            </div>

            <div className="space-y-2">
              <p className="text-[13px] font-semibold text-[var(--ll-ink)]">
                Configured domains ({selectedDomainCollege.emailDomains?.length || 0})
              </p>
              <div className="space-y-1.5">
                {(selectedDomainCollege.emailDomains || []).map((dom) => (
                  <div
                    key={dom}
                    className="flex items-center justify-between px-3 py-2 rounded-xl border border-[var(--ll-border)] bg-[var(--ll-surface)]"
                  >
                    <span className="font-mono text-[13px] font-semibold text-[var(--ll-ink)]">
                      @{dom}
                    </span>
                    <button
                      type="button"
                      disabled={
                        isDomainSubmitting ||
                        (selectedDomainCollege.emailDomains?.length || 0) <= 1
                      }
                      onClick={() => void executeDomainAction(selectedDomainCollege, 'REMOVE_DOMAIN', dom)}
                      className="text-[12.5px] font-medium text-[var(--ll-danger)] hover:underline disabled:opacity-40"
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="domain-add-input"
                className="block text-[13px] font-medium text-[var(--ll-ink)]"
              >
                Add institutional domain
              </label>
              <div className="flex gap-2">
                <input
                  id="domain-add-input"
                  type="text"
                  placeholder="e.g. students.iilm.edu"
                  value={newDomainInput}
                  onChange={(e) => setNewDomainInput(e.target.value)}
                  className="flex-1 h-10 px-3 rounded-xl border border-[var(--ll-border)] bg-[var(--ll-surface)] text-[13.5px] text-[var(--ll-ink)]"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={!newDomainInput.trim() || isDomainSubmitting}
                  onClick={() => void executeDomainAction(selectedDomainCollege, 'ADD_DOMAIN')}
                >
                  Add
                </Button>
              </div>
            </div>

            <Input
              label="Audit note / verification evidence"
              value={verificationReason}
              onChange={(e) => setVerificationReason(e.target.value)}
              placeholder="e.g. Verified with university IT registrar"
            />

            <div className="pt-3 border-t border-[var(--ll-border)] flex items-center justify-end gap-2">
              {selectedDomainCollege.domainVerificationStatus !== 'VERIFIED' ? (
                <Button
                  type="button"
                  size="sm"
                  variant="primary"
                  isLoading={isDomainSubmitting}
                  onClick={() => void executeDomainAction(selectedDomainCollege, 'APPROVE')}
                >
                  Approve institutional domains
                </Button>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  variant="destructive"
                  isLoading={isDomainSubmitting}
                  onClick={() => void executeDomainAction(selectedDomainCollege, 'REVOKE')}
                >
                  Revoke verification
                </Button>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Suspend / Archive Confirmation */}
      <ConfirmDialog
        isOpen={Boolean(pendingConfirm)}
        onClose={() => setPendingConfirm(null)}
        onConfirm={() => {
          if (pendingConfirm) {
            void executeStatusAction(pendingConfirm.college, pendingConfirm.action);
          }
        }}
        title={
          pendingConfirm?.action === 'archive'
            ? `Archive ${pendingConfirm.college.name}?`
            : `Suspend ${pendingConfirm?.college.name}?`
        }
        message={
          pendingConfirm?.action === 'archive'
            ? 'Archiving removes this institution from active discovery and registration while preserving existing audit records.'
            : 'Suspending pauses campus operations and sign-in access for this institution until reactivated.'
        }
        confirmLabel={pendingConfirm?.action === 'archive' ? 'Archive institution' : 'Suspend institution'}
        variant={pendingConfirm?.action === 'archive' ? 'destructive' : 'warning'}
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
