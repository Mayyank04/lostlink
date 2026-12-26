'use client';

import React, { useState, useEffect, useCallback, useMemo, Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import {
  Building2,
  Users,
  FileText,
  ShieldCheck,
  KeyRound,
  MapPin,
  ShieldAlert,
  ScrollText,
  Settings,
  Flag,
  Eye,
  BarChart3,
  Globe,
  Scale,
  PackageCheck,
  CheckCircle2,
  XCircle,
  MessageSquarePlus,
} from 'lucide-react';
import { Button, buttonVariants } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Drawer } from '@/components/ui/Drawer';
import { DataTable, type DataTableColumn } from '@/components/ui/DataTable';
import { SearchInput } from '@/components/ui/SearchInput';
import { Pagination } from '@/components/common/Pagination';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { StatusBadge } from '@/components/common/StatusBadge';
import { DashboardStatsSkeleton } from '@/components/common/LoadingSkeleton';
import { InlineNotice } from '@/components/feedback/InlineNotice';
import { AdminReauthModal } from '@/components/admin/AdminReauthModal';
import { CollegeAdminShell, type AdminNavItem } from '@/components/college-admin/CollegeAdminShell';
import {
  CampusesLocationsSection,
  InstitutionalDomainsSection,
  CollegeModerationSection,
  CollegeAnalyticsSection,
  CollegeAuditSection,
  CollegeSettingsSection,
  type CampusItem,
  type DomainItem,
  type FlaggedItemRow,
  type ReportedMessageRow,
  type AuditLogRow,
} from '@/components/college-admin/CollegeAdminSections';

type CollegeTab =
  | 'overview'
  | 'handovers'
  | 'students'
  | 'claims'
  | 'reports'
  | 'moderation'
  | 'campuses'
  | 'domains'
  | 'analytics'
  | 'audit'
  | 'settings';

function formatEvidenceEntries(evidence: unknown): Array<{ label: string; value: string }> {
  if (!evidence) return [];
  if (typeof evidence === 'string') return [{ label: 'Details', value: evidence }];
  if (typeof evidence !== 'object') return [{ label: 'Details', value: String(evidence) }];
  const rec = evidence as Record<string, unknown>;
  const out: Array<{ label: string; value: string }> = [];
  for (const [k, v] of Object.entries(rec)) {
    if (v === null || v === undefined || v === '') continue;
    if (k === 'evidenceFileUrl' || k === 'supplementalPhotos') continue;
    const label = k
      .replace(/([A-Z])/g, ' $1')
      .replace(/_/g, ' ')
      .replace(/^\w/, (c) => c.toUpperCase());
    out.push({
      label,
      value: typeof v === 'object' ? JSON.stringify(v) : String(v),
    });
  }
  return out;
}

function CollegeAdminWorkspace() {
  const searchParams = useSearchParams();
  const { user, role, activeCollege, isLoadingSession, logout } = useAuth();
  const { success, error } = useToast();

  const [activeTab, setActiveTab] = useState<CollegeTab>('overview');
  const [overview, setOverview] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Students state
  const [students, setStudents] = useState<any[]>([]);
  const [studentSearch, setStudentSearch] = useState('');
  const [studentStatusFilter, setStudentStatusFilter] = useState('ALL');
  const [studentRoleFilter, setStudentRoleFilter] = useState('ALL');
  const [studentPage, setStudentPage] = useState(1);
  const [studentTotalPages, setStudentTotalPages] = useState(1);
  const [pendingStudentsBadge, setPendingStudentsBadge] = useState(0);

  // Reports state
  const [reports, setReports] = useState<any[]>([]);
  const [reportSearch, setReportSearch] = useState('');
  const [reportTypeFilter, setReportTypeFilter] = useState('ALL');
  const [reportCustodyFilter, setReportCustodyFilter] = useState('ALL');
  const [reportPage, setReportPage] = useState(1);
  const [reportTotalPages, setReportTotalPages] = useState(1);

  // Claims & Disputes state
  const [claims, setClaims] = useState<any[]>([]);
  const [claimSearch, setClaimSearch] = useState('');
  const [claimStatusFilter, setClaimStatusFilter] = useState('ALL');
  const [claimPage, setClaimPage] = useState(1);
  const [claimTotalPages, setClaimTotalPages] = useState(1);
  const [selectedClaim, setSelectedClaim] = useState<any>(null);
  const [claimDecisionNotes, setClaimDecisionNotes] = useState('');
  const [claimHandoverLoc, setClaimHandoverLoc] = useState('');
  const [isClaimMutating, setIsClaimMutating] = useState(false);

  // Handover desk queue & OTP modal
  const [handoverClaims, setHandoverClaims] = useState<any[]>([]);
  const [handoverModalOpen, setHandoverModalOpen] = useState(false);
  const [handoverCode, setHandoverCode] = useState('');
  const [handoverClaimInput, setHandoverClaimInput] = useState('');
  const [handoverNotes, setHandoverNotes] = useState('');
  const [isVerifyingHandover, setIsVerifyingHandover] = useState(false);

  // Custody check-in drawer
  const [custodyItem, setCustodyItem] = useState<any>(null);
  const [custodyStatusInput, setCustodyStatusInput] = useState('DEPOSITED_SECURITY_DESK');
  const [custodyNotesInput, setCustodyNotesInput] = useState('');
  const [isUpdatingCustody, setIsUpdatingCustody] = useState(false);

  // Campuses, Domains, Moderation, Audit, Settings
  const [campuses, setCampuses] = useState<CampusItem[]>([]);
  const [domains, setDomains] = useState<DomainItem[]>([]);
  const [approvedDomainsCount, setApprovedDomainsCount] = useState(0);
  const [flaggedItems, setFlaggedItems] = useState<FlaggedItemRow[]>([]);
  const [reportedMessages, setReportedMessages] = useState<ReportedMessageRow[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRow[]>([]);
  const [auditSearch, setAuditSearch] = useState('');
  const [auditPage, setAuditPage] = useState(1);
  const [auditTotalPages, setAuditTotalPages] = useState(1);
  const [settingsData, setSettingsData] = useState<any>(null);

  // Confirmations & Step-up Reauth
  const [confirmState, setConfirmState] = useState<{
    title: string;
    description: string;
    confirmLabel: string;
    variant: 'destructive' | 'warning' | 'primary';
    onConfirm: () => Promise<void>;
  } | null>(null);
  const [isConfirmRunning, setIsConfirmRunning] = useState(false);

  const [reauthState, setReauthState] = useState<{
    open: boolean;
    description: string;
    retry: () => Promise<void>;
  }>({ open: false, description: '', retry: async () => {} });

  const collegeId = activeCollege?.id || '';
  const isAuthorized =
    role === 'college_admin' ||
    role === 'college_moderator' ||
    role === 'campus_security' ||
    role === 'platform_admin';
  const isSecurityOnly = role === 'campus_security';
  const isStrictAdmin = role === 'college_admin' || role === 'platform_admin';
  const isModeratorOrHigher =
    role === 'college_moderator' || role === 'college_admin' || role === 'platform_admin';

  useEffect(() => {
    const tab = searchParams.get('tab') as CollegeTab | null;
    const validTabs: CollegeTab[] = [
      'overview',
      'handovers',
      'students',
      'claims',
      'reports',
      'moderation',
      'campuses',
      'domains',
      'analytics',
      'audit',
      'settings',
    ];
    if (tab && validTabs.includes(tab)) {
      setActiveTab(tab);
    }
  }, [searchParams]);

  const handleSelectTab = (tab: CollegeTab) => {
    setActiveTab(tab);
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      params.set('tab', tab);
      window.history.replaceState(null, '', `?${params.toString()}`);
    }
  };

  const buildUrl = useCallback(
    (path: string, extra?: Record<string, string | number | undefined>) => {
      const params = new URLSearchParams();
      if (collegeId) params.set('collegeId', collegeId);
      if (extra) {
        for (const [k, v] of Object.entries(extra)) {
          if (v !== undefined && v !== '' && v !== 'ALL') {
            params.set(k, String(v));
          }
        }
      }
      const qs = params.toString();
      return qs ? `${path}?${qs}` : path;
    },
    [collegeId]
  );

  const loadCoreData = useCallback(
    async (silent = false) => {
      if (!user || !isAuthorized) return;
      if (silent) setIsRefreshing(true);
      else setIsLoading(true);
      try {
        // Tier-1 custody endpoints allowed for ALL institutional roles (fixes A-4: zero 403s for CAMPUS_SECURITY!)
        const baseFetches: Promise<Response>[] = [
          fetch(buildUrl('/api/college-admin/overview'), { cache: 'no-store' }),
          fetch(buildUrl('/api/college-admin/campuses'), { cache: 'no-store' }),
          fetch(
            buildUrl('/api/college-admin/claims', { status: 'HANDOVER_PENDING', limit: 30 }),
            { cache: 'no-store' }
          ),
        ];

        // Moderator/Admin-only endpoints fetched ONLY when caller has Tier-2+ role
        if (isModeratorOrHigher) {
          baseFetches.push(
            fetch(buildUrl('/api/college-admin/domains'), { cache: 'no-store' }),
            fetch(buildUrl('/api/college-admin/moderation'), { cache: 'no-store' }),
            fetch(buildUrl('/api/college-admin/settings'), { cache: 'no-store' })
          );
        }

        const responses = await Promise.all(baseFetches);
        const [ovJson, campJson, hoJson, domJson, modJson, setJson] = await Promise.all(
          responses.map((r) => r.json().catch(() => ({})))
        );

        if (ovJson.success) setOverview(ovJson);
        if (campJson.success) setCampuses(campJson.campuses || []);
        if (hoJson.success) setHandoverClaims(hoJson.claims || []);
        if (domJson?.success) {
          setDomains(domJson.domains || []);
          setApprovedDomainsCount(domJson.approvedDomainsCount || 0);
        }
        if (modJson?.success) {
          setFlaggedItems(modJson.flaggedItems || []);
          setReportedMessages(modJson.reportedMessages || []);
        }
        if (setJson?.success && setJson.settings) {
          setSettingsData(setJson.settings);
        }
      } catch {
        error('Load error', 'Unable to load university operations data.');
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [user, isAuthorized, isModeratorOrHigher, buildUrl, error]
  );

  const loadStudents = useCallback(async () => {
    if (!user || !isModeratorOrHigher) return;
    try {
      const res = await fetch(
        buildUrl('/api/college-admin/students', {
          search: studentSearch.trim(),
          status: studentStatusFilter,
          role: studentRoleFilter,
          page: studentPage,
          limit: 15,
        }),
        { cache: 'no-store' }
      );
      const data = await res.json().catch(() => ({}));
      if (data.success) {
        setStudents(data.students || []);
        setPendingStudentsBadge(data.pendingCount ?? 0);
        setStudentTotalPages(data.pagination?.totalPages || 1);
      }
    } catch {
      // Non-fatal
    }
  }, [user, isModeratorOrHigher, buildUrl, studentSearch, studentStatusFilter, studentRoleFilter, studentPage]);

  const loadReports = useCallback(async () => {
    if (!user || !isAuthorized) return;
    try {
      const res = await fetch(
        buildUrl('/api/college-admin/reports', {
          search: reportSearch.trim(),
          type: reportTypeFilter,
          custodyStatus: reportCustodyFilter,
          page: reportPage,
          limit: 15,
        }),
        { cache: 'no-store' }
      );
      const data = await res.json().catch(() => ({}));
      if (data.success) {
        setReports(data.reports || []);
        setReportTotalPages(data.pagination?.totalPages || 1);
      }
    } catch {
      // Non-fatal
    }
  }, [user, isAuthorized, buildUrl, reportSearch, reportTypeFilter, reportCustodyFilter, reportPage]);

  const loadClaims = useCallback(async () => {
    if (!user || !isAuthorized) return;
    try {
      const res = await fetch(
        buildUrl('/api/college-admin/claims', {
          search: claimSearch.trim(),
          status: isSecurityOnly ? 'HANDOVER_PENDING' : claimStatusFilter,
          page: claimPage,
          limit: 15,
        }),
        { cache: 'no-store' }
      );
      const data = await res.json().catch(() => ({}));
      if (data.success) {
        setClaims(data.claims || []);
        setClaimTotalPages(data.pagination?.totalPages || 1);
      }
    } catch {
      // Non-fatal
    }
  }, [user, isAuthorized, isSecurityOnly, buildUrl, claimSearch, claimStatusFilter, claimPage]);

  const loadAuditLogs = useCallback(async () => {
    if (!user || !isModeratorOrHigher) return;
    try {
      const res = await fetch(
        buildUrl('/api/college-admin/audit-logs', {
          search: auditSearch.trim(),
          page: auditPage,
          limit: 20,
        }),
        { cache: 'no-store' }
      );
      const data = await res.json().catch(() => ({}));
      if (data.success) {
        setAuditLogs(data.logs || []);
        setAuditTotalPages(data.pagination?.totalPages || 1);
      }
    } catch {
      // Non-fatal
    }
  }, [user, isModeratorOrHigher, buildUrl, auditSearch, auditPage]);

  useEffect(() => {
    void loadCoreData();
  }, [loadCoreData]);

  useEffect(() => {
    void loadStudents();
  }, [loadStudents]);

  useEffect(() => {
    void loadReports();
  }, [loadReports]);

  useEffect(() => {
    void loadClaims();
  }, [loadClaims]);

  useEffect(() => {
    void loadAuditLogs();
  }, [loadAuditLogs]);

  const refreshAll = async () => {
    await Promise.all([
      loadCoreData(true),
      loadStudents(),
      loadReports(),
      loadClaims(),
      loadAuditLogs(),
    ]);
  };

  const handleConfirmHandover = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!handoverCode.trim() || !handoverClaimInput.trim()) return;

    const trimmedRef = handoverClaimInput.trim();
    const isRefNumber = trimmedRef.toUpperCase().startsWith('CLM-');

    setIsVerifyingHandover(true);
    try {
      const res = await fetch('/api/college-admin/handover', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          claimId: !isRefNumber ? trimmedRef : undefined,
          referenceNumber: isRefNumber ? trimmedRef : undefined,
          code: handoverCode.trim(),
          notes: handoverNotes.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        error('Verification failed', data.error || 'Could not confirm item handover.');
        return;
      }
      success('Return confirmed', data.message);
      setHandoverModalOpen(false);
      setHandoverCode('');
      setHandoverClaimInput('');
      setHandoverNotes('');
      await refreshAll();
    } catch {
      error('Network error', 'Unable to verify handover code right now.');
    } finally {
      setIsVerifyingHandover(false);
    }
  };

  const handleCustodySave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!custodyItem) return;
    setIsUpdatingCustody(true);
    try {
      const res = await fetch('/api/college-admin/reports', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reportId: custodyItem.id,
          custodyStatus: custodyStatusInput,
          officeLocationNotes: custodyNotesInput.trim() || null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        error('Custody update failed', data.error || 'Could not update custody status.');
        return;
      }
      success('Custody updated', `${custodyItem.reportNumber} physical custody saved.`);
      setCustodyItem(null);
      await refreshAll();
    } catch {
      error('Network error', 'Unable to update custody details.');
    } finally {
      setIsUpdatingCustody(false);
    }
  };

  const executeMembershipUpdate = async (
    membershipId: string,
    payload: {
      status?: 'VERIFIED' | 'REJECTED' | 'SUSPENDED';
      role?: 'STUDENT' | 'CAMPUS_SECURITY' | 'COLLEGE_MODERATOR';
      notes?: string;
    },
    actionDescription: string
  ) => {
    try {
      const res = await fetch(`/api/college-admin/students/${membershipId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 403 && data.code === 'REAUTH_REQUIRED') {
        setReauthState({
          open: true,
          description: actionDescription,
          retry: () => executeMembershipUpdate(membershipId, payload, actionDescription),
        });
        return;
      }
      if (!res.ok) {
        error('Update failed', data.error || 'Unable to update member record.');
        return;
      }
      success('Updated', data.message);
      await refreshAll();
    } catch {
      error('Network error', 'Unable to update membership right now.');
    }
  };

  const executeClaimDecision = async (
    claimId: string,
    payload: {
      action?: 'REQUEST_EVIDENCE';
      status?: 'APPROVED' | 'REJECTED' | 'DISPUTED' | 'UNDER_REVIEW';
      notes?: string;
      rejectionReason?: string;
      handoverLocation?: string;
    }
  ) => {
    setIsClaimMutating(true);
    try {
      const res = await fetch(`/api/college-admin/claims/${claimId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        error('Claim action failed', data.error || 'Could not update claim.');
        return;
      }
      success('Claim updated', data.message);
      setSelectedClaim(null);
      setClaimDecisionNotes('');
      setClaimHandoverLoc('');
      await refreshAll();
    } catch {
      error('Network error', 'Unable to update claim status.');
    } finally {
      setIsClaimMutating(false);
    }
  };

  const executeReportArchiveToggle = async (reportId: string, nextArchived: boolean) => {
    try {
      const res = await fetch('/api/college-admin/reports', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reportId, isArchived: nextArchived }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        error('Moderation failed', data.error || 'Could not update listing visibility.');
        return;
      }
      success(
        nextArchived ? 'Listing hidden' : 'Listing restored',
        data.message
      );
      await refreshAll();
    } catch {
      error('Network error', 'Unable to update report.');
    }
  };

  const executeModerationAction = async (payload: {
    action:
      | 'HIDE_ITEM'
      | 'RESTORE_ITEM'
      | 'DISMISS_ITEM_FLAG'
      | 'RESOLVE_MESSAGE_REPORT'
      | 'DISMISS_MESSAGE_REPORT';
    targetId: string;
    notes?: string;
  }) => {
    try {
      const res = await fetch('/api/college-admin/moderation', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        error('Moderation failed', data.error || 'Action could not be completed.');
        return;
      }
      success('Moderation updated', data.message);
      await refreshAll();
    } catch {
      error('Network error', 'Unable to submit moderation action.');
    }
  };

  const navItems = useMemo<AdminNavItem<CollegeTab>[]>(() => {
    const stats = overview?.stats || {};
    const pendingMod =
      flaggedItems.filter((f) => f.status === 'PENDING').length +
      reportedMessages.filter((m) => m.status === 'PENDING').length;

    if (isSecurityOnly) {
      return [
        { id: 'overview', label: 'Desk overview', group: 'Campus Security Desk', icon: Building2 },
        {
          id: 'handovers',
          label: 'Handover queue',
          group: 'Campus Security Desk',
          icon: KeyRound,
          badge: stats.handoverPendingClaims || handoverClaims.length,
        },
        { id: 'reports', label: 'Custody inventory', group: 'Campus Security Desk', icon: PackageCheck },
        { id: 'campuses', label: 'Desk locations', group: 'Reference', icon: MapPin },
      ];
    }

    const items: AdminNavItem<CollegeTab>[] = [
      { id: 'overview', label: 'Overview', group: 'Operations', icon: Building2 },
      {
        id: 'students',
        label: 'Student approvals',
        group: 'Operations',
        icon: Users,
        badge: pendingStudentsBadge || stats.pendingStudents || 0,
      },
      {
        id: 'claims',
        label: 'Claims & disputes',
        group: 'Operations',
        icon: Scale,
        badge: (stats.pendingClaims || 0) + (stats.disputedClaims || 0),
      },
      {
        id: 'handovers',
        label: 'Security & handovers',
        group: 'Operations',
        icon: KeyRound,
        badge: stats.handoverPendingClaims || 0,
      },
      { id: 'reports', label: 'Campus reports', group: 'Moderation', icon: FileText },
      {
        id: 'moderation',
        label: 'Flags & abuse',
        group: 'Moderation',
        icon: Flag,
        badge: pendingMod,
      },
      { id: 'campuses', label: 'Campuses & locations', group: 'Institution', icon: MapPin },
      { id: 'domains', label: 'Email domains', group: 'Institution', icon: Globe },
      { id: 'analytics', label: 'Analytics', group: 'Oversight', icon: BarChart3 },
      { id: 'audit', label: 'Audit logs', group: 'Oversight', icon: ScrollText },
      { id: 'settings', label: 'Institution settings', group: 'Institution', icon: Settings },
    ];
    return items;
  }, [
    overview?.stats,
    flaggedItems,
    reportedMessages,
    isSecurityOnly,
    handoverClaims.length,
    pendingStudentsBadge,
  ]);

  if (isLoadingSession) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--ll-bg)] text-[14px] text-[var(--ll-ink-muted)]">
        Loading university operations session...
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--ll-bg)] px-4">
        <div className="max-w-md w-full rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] p-8 text-center space-y-4">
          <div className="w-12 h-12 mx-auto rounded-xl bg-[var(--ll-warning-bg)] text-[var(--ll-warning)] flex items-center justify-center">
            <ShieldAlert className="w-6 h-6" aria-hidden="true" />
          </div>
          <h1 className="font-display text-[20px] font-bold text-[var(--ll-ink)]">
            University staff sign-in required
          </h1>
          <p className="text-[14px] text-[var(--ll-ink-muted)] leading-relaxed">
            Sign in with your authorized university administrator, moderator, or campus security credentials.
          </p>
          <div className="pt-1">
            <Link
              href="/college-admin/login"
              className={buttonVariants({ variant: 'primary', size: 'md' })}
            >
              Sign in to University Portal
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (!isAuthorized) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--ll-bg)] px-4">
        <div className="max-w-md w-full rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] p-8 text-center space-y-4">
          <div className="w-12 h-12 mx-auto rounded-xl bg-[var(--ll-danger-bg)] text-[var(--ll-danger)] flex items-center justify-center">
            <ShieldAlert className="w-6 h-6" aria-hidden="true" />
          </div>
          <h1 className="font-display text-[20px] font-bold text-[var(--ll-ink)]">
            Institutional access restricted
          </h1>
          <p className="text-[14px] text-[var(--ll-ink-muted)] leading-relaxed">
            Student accounts cannot access university administration or campus security operations.
          </p>
          <div className="pt-1">
            <Link
              href="/dashboard"
              className={buttonVariants({ variant: 'primary', size: 'md' })}
            >
              Return to student dashboard
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const stats = overview?.stats || {
    totalStudents: 0,
    verifiedStudents: 0,
    pendingStudents: 0,
    lostItems: 0,
    foundItems: 0,
    returnedItems: 0,
    depositedOfficeItems: 0,
    pendingClaims: 0,
    underReviewClaims: 0,
    handoverPendingClaims: 0,
    disputedClaims: 0,
    reportedMessagesCount: 0,
    flaggedItemsCount: 0,
    recoveryRate: 0,
    storageFilesCount: 0,
    storageUsedBytes: 0,
    emailEstimate24h: 0,
    emailEstimate30d: 0,
  };

  const roleLabel =
    role === 'platform_admin'
      ? 'Platform Admin'
      : role === 'college_admin'
      ? 'University Admin'
      : role === 'college_moderator'
      ? 'Campus Moderator'
      : 'Campus Security';

  const institutionName =
    overview?.college?.name || activeCollege?.name || 'IILM University, Greater Noida';

  // Table columns: Students
  const studentColumns: DataTableColumn<any>[] = [
    {
      key: 'name',
      header: 'Member',
      sortable: true,
      render: (s) => (
        <div>
          <p className="font-semibold text-[var(--ll-ink)]">{s.name}</p>
          <p className="font-mono text-[12px] text-[var(--ll-ink-subtle)]">{s.email}</p>
          {s.course && (
            <p className="text-[12px] text-[var(--ll-ink-muted)] mt-0.5">
              {s.course} {s.batch ? `· ${s.batch}` : ''}
            </p>
          )}
        </div>
      ),
    },
    {
      key: 'studentIdentifier',
      header: 'Enrollment / ID',
      render: (s) => (
        <span className="font-mono text-[13px] text-[var(--ll-ink-muted)]">
          {s.studentIdentifier || '—'}
        </span>
      ),
    },
    {
      key: 'membershipRole',
      header: 'Campus role',
      render: (s) => (
        <span className="inline-flex px-2 py-0.5 rounded-md text-[12px] font-semibold bg-[var(--ll-surface-subtle)] text-[var(--ll-ink)]">
          {String(s.membershipRole || s.role || 'STUDENT').replace(/_/g, ' ')}
        </span>
      ),
    },
    {
      key: 'membershipStatus',
      header: 'Status',
      render: (s) => (
        <span
          className={`inline-flex px-2.5 py-0.5 rounded-md text-[12px] font-semibold ${
            s.membershipStatus === 'VERIFIED'
              ? 'bg-[var(--ll-success-bg)] text-[var(--ll-success)]'
              : s.membershipStatus === 'PENDING'
              ? 'bg-[var(--ll-warning-bg)] text-[var(--ll-warning)]'
              : 'bg-[var(--ll-danger-bg)] text-[var(--ll-danger)]'
          }`}
        >
          {s.membershipStatus}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (s) => {
        const effRole = s.membershipRole || s.role || 'STUDENT';
        const isProtectedAdmin =
          s.globalRole === 'PLATFORM_ADMIN' || effRole === 'COLLEGE_ADMIN';
        const isStaffTarget = effRole !== 'STUDENT';
        const canModifyTarget =
          role === 'platform_admin' ||
          (!isProtectedAdmin && (!isStaffTarget || isStrictAdmin));

        return (
          <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
            {isStrictAdmin &&
              s.membershipStatus === 'VERIFIED' &&
              !isProtectedAdmin &&
              s.userId !== user.id && (
                <select
                  aria-label={`Assign campus role for ${s.name}`}
                  value={effRole}
                  onChange={(e) => {
                    const nextRole = e.target.value as
                      | 'STUDENT'
                      | 'CAMPUS_SECURITY'
                      | 'COLLEGE_MODERATOR';
                    setConfirmState({
                      title: `Change ${s.name}'s campus role?`,
                      description: `Assign "${nextRole.replace(/_/g, ' ')}" exclusively within ${institutionName}. Existing sessions for ${s.name} will be revoked immediately.`,
                      confirmLabel: 'Assign role',
                      variant: 'warning',
                      onConfirm: () =>
                        executeMembershipUpdate(
                          s.membershipId,
                          { role: nextRole },
                          `assign ${nextRole} to ${s.email}`
                        ),
                    });
                  }}
                  className="h-8 px-2 rounded-lg border border-[var(--ll-border-strong)] bg-[var(--ll-surface)] text-[12.5px] text-[var(--ll-ink)]"
                >
                  <option value="STUDENT">Student</option>
                  <option value="CAMPUS_SECURITY">Campus Security</option>
                  <option value="COLLEGE_MODERATOR">Moderator</option>
                </select>
              )}

            {canModifyTarget && s.membershipStatus !== 'VERIFIED' && (
              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={() =>
                  void executeMembershipUpdate(
                    s.membershipId,
                    { status: 'VERIFIED' },
                    `verify ${s.email}`
                  )
                }
              >
                Approve
              </Button>
            )}

            {canModifyTarget && s.membershipStatus === 'PENDING' && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  setConfirmState({
                    title: `Decline ${s.name}?`,
                    description: `Declining this membership request prevents ${s.email} from browsing campus reports.`,
                    confirmLabel: 'Decline request',
                    variant: 'destructive',
                    onConfirm: () =>
                      executeMembershipUpdate(
                        s.membershipId,
                        { status: 'REJECTED' },
                        `decline ${s.email}`
                      ),
                  })
                }
              >
                Decline
              </Button>
            )}

            {canModifyTarget &&
              s.membershipStatus === 'VERIFIED' &&
              s.userId !== user.id && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() =>
                    setConfirmState({
                      title: `Suspend ${s.name}?`,
                      description: `Suspending ${s.email} revokes their active sessions and blocks access to ${institutionName}.`,
                      confirmLabel: 'Suspend member',
                      variant: 'destructive',
                      onConfirm: () =>
                        executeMembershipUpdate(
                          s.membershipId,
                          { status: 'SUSPENDED' },
                          `suspend ${s.email}`
                        ),
                    })
                  }
                >
                  <span className="text-[var(--ll-danger)]">Suspend</span>
                </Button>
              )}
          </div>
        );
      },
    },
  ];

  // Table columns: Reports
  const reportColumns: DataTableColumn<any>[] = [
    {
      key: 'reportNumber',
      header: 'Report #',
      sortable: true,
      render: (r) => (
        <span className="font-mono font-semibold text-[#163D30] dark:text-[#DAF69A]">
          {r.reportNumber}
        </span>
      ),
    },
    {
      key: 'name',
      header: 'Item',
      sortable: true,
      render: (r) => (
        <div>
          <p className="font-semibold text-[var(--ll-ink)]">{r.name}</p>
          <p className="text-[12px] text-[var(--ll-ink-muted)] capitalize">
            {r.type.toLowerCase()} · {r.category} · {r.color}
          </p>
        </div>
      ),
    },
    {
      key: 'locationBuilding',
      header: 'Location',
      render: (r) => (
        <div className="text-[13px] text-[var(--ll-ink-muted)]">
          <p className="text-[var(--ll-ink)]">{r.locationBuilding}</p>
          {r.officeLocationNotes && (
            <p className="text-[12px] text-[var(--ll-ink-subtle)]">Desk: {r.officeLocationNotes}</p>
          )}
        </div>
      ),
    },
    {
      key: 'custodyStatus',
      header: 'Custody',
      render: (r) => (
        <span
          className={`inline-flex px-2 py-0.5 rounded-md text-[12px] font-semibold ${
            r.custodyStatus === 'DEPOSITED_SECURITY_DESK' ||
            r.custodyStatus === 'DEPOSITED_LOST_FOUND_OFFICE' ||
            r.depositedWithOffice
              ? 'bg-[var(--ll-success-bg)] text-[var(--ll-success)]'
              : r.custodyStatus === 'RETURNED_TO_OWNER'
              ? 'bg-[var(--ll-info-bg)] text-[var(--ll-info)]'
              : 'bg-[var(--ll-surface-subtle)] text-[var(--ll-ink-muted)]'
          }`}
        >
          {r.custodyStatus === 'DEPOSITED_SECURITY_DESK'
            ? 'Security Desk'
            : r.custodyStatus === 'DEPOSITED_LOST_FOUND_OFFICE'
            ? 'Lost & Found Office'
            : r.custodyStatus === 'RETURNED_TO_OWNER'
            ? 'Returned'
            : 'With Finder'}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (r) => (
        <div className="flex items-center gap-1.5">
          <StatusBadge status={r.isArchived ? 'CLOSED' : r.status} />
          {r.isArchived && (
            <span className="text-[12px] text-[var(--ll-danger)] font-medium">Hidden</span>
          )}
        </div>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (r) => (
        <div className="inline-flex items-center justify-end gap-1.5">
          {r.type === 'FOUND' && r.status !== 'RETURNED' && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setCustodyItem(r);
                setCustodyStatusInput(
                  r.custodyStatus === 'WITH_FINDER'
                    ? 'DEPOSITED_SECURITY_DESK'
                    : r.custodyStatus
                );
                setCustodyNotesInput(r.officeLocationNotes || '');
              }}
            >
              Custody
            </Button>
          )}
          {isModeratorOrHigher && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() =>
                setConfirmState({
                  title: r.isArchived ? `Restore ${r.reportNumber}?` : `Hide ${r.reportNumber}?`,
                  description: r.isArchived
                    ? 'This item will become visible again in campus discovery.'
                    : 'Hiding removes this report from campus discovery and logs a moderation record.',
                  confirmLabel: r.isArchived ? 'Restore listing' : 'Hide listing',
                  variant: r.isArchived ? 'primary' : 'destructive',
                  onConfirm: () => executeReportArchiveToggle(r.id, !r.isArchived),
                })
              }
            >
              {r.isArchived ? 'Restore' : 'Hide'}
            </Button>
          )}
        </div>
      ),
    },
  ];

  // Table columns: Claims & Disputes
  const claimColumns: DataTableColumn<any>[] = [
    {
      key: 'referenceNumber',
      header: 'Claim ref',
      sortable: true,
      render: (c) => (
        <span className="font-mono font-semibold text-[#163D30] dark:text-[#DAF69A]">
          {c.referenceNumber}
        </span>
      ),
    },
    {
      key: 'itemTitle',
      header: 'Item',
      render: (c) => (
        <div>
          <p className="font-semibold text-[var(--ll-ink)]">{c.itemTitle}</p>
          <p className="font-mono text-[12px] text-[var(--ll-ink-subtle)]">{c.itemReportNumber}</p>
        </div>
      ),
    },
    {
      key: 'claimant',
      header: 'Claimant',
      render: (c) => (
        <div>
          <p className="font-medium text-[var(--ll-ink)]">{c.claimant?.name}</p>
          <p className="font-mono text-[12px] text-[var(--ll-ink-subtle)]">{c.claimant?.email}</p>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (c) => <StatusBadge status={c.status} />,
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (c) => (
        <div className="inline-flex items-center justify-end gap-1.5">
          {c.status === 'HANDOVER_PENDING' && (
            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={() => {
                setHandoverClaimInput(c.referenceNumber);
                setHandoverCode('');
                setHandoverModalOpen(true);
              }}
            >
              Verify OTP
            </Button>
          )}
          {isModeratorOrHigher && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setSelectedClaim(c);
                setClaimDecisionNotes('');
                setClaimHandoverLoc(
                  c.handoverLocation || campuses[0]?.lostFoundDeskRoom || 'Main Security Desk'
                );
              }}
            >
              <Eye className="w-3.5 h-3.5 mr-1" aria-hidden="true" />
              Review
            </Button>
          )}
        </div>
      ),
    },
  ];

  const primaryCampus = settingsData?.campuses?.[0] || campuses[0];

  return (
    <CollegeAdminShell
      institutionName={institutionName}
      roleLabel={roleLabel}
      userEmail={user.email}
      mfaEnabled={Boolean(user.mfaEnabled)}
      showMfaBanner={!user.mfaEnabled && isStrictAdmin}
      isPlatformAdmin={role === 'platform_admin'}
      navItems={navItems}
      activeTab={activeTab}
      onSelectTab={handleSelectTab}
      onOpenHandover={() => setHandoverModalOpen(true)}
      onRefresh={() => void refreshAll()}
      onSignOut={() => void logout({ redirectTo: '/college-admin/login' })}
      isRefreshing={isRefreshing}
    >
      {/* 1. OVERVIEW */}
      {activeTab === 'overview' &&
        (isLoading && !overview ? (
          <DashboardStatsSkeleton />
        ) : (
          <div className="space-y-6">
            <div>
              <h1 className="font-display text-[24px] font-bold tracking-[-0.02em] text-[var(--ll-ink)]">
                {isSecurityOnly ? 'Campus Security & Custody Desk' : `${institutionName} operations`}
              </h1>
              <p className="text-[14px] text-[var(--ll-ink-muted)] mt-1">
                {isSecurityOnly
                  ? 'Verify 6-digit handover codes and log found belongings deposited at campus custody desks.'
                  : 'Review pending student memberships, adjudicate ownership claims and disputes, and verify safe campus handovers.'}
              </p>
            </div>

            {/* Operational Action Strip */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
              {!isSecurityOnly ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setStudentStatusFilter('PENDING');
                      handleSelectTab('students');
                    }}
                    className="text-left p-4 rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] hover:border-[#163D30] dark:hover:border-[#DAF69A] transition-colors"
                  >
                    <span className="text-[12.5px] font-medium text-[var(--ll-ink-muted)]">
                      Pending approvals
                    </span>
                    <p className="font-mono text-[26px] font-bold text-[var(--ll-warning)] mt-1 tabular-nums">
                      {stats.pendingStudents}
                    </p>
                    <span className="text-[12.5px] text-[var(--ll-ink-subtle)]">
                      {stats.verifiedStudents} verified members
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setClaimStatusFilter('DISPUTED');
                      handleSelectTab('claims');
                    }}
                    className="text-left p-4 rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] hover:border-[#163D30] dark:hover:border-[#DAF69A] transition-colors"
                  >
                    <span className="text-[12.5px] font-medium text-[var(--ll-ink-muted)]">
                      Claims &amp; disputes
                    </span>
                    <p className="font-mono text-[26px] font-bold text-[var(--ll-ink)] mt-1 tabular-nums">
                      {stats.pendingClaims + (stats.underReviewClaims || 0) + (stats.disputedClaims || 0)}
                    </p>
                    <span className="text-[12.5px] text-[var(--ll-ink-subtle)]">
                      {stats.disputedClaims || 0} disputed · {stats.pendingClaims} pending
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSelectTab('handovers')}
                    className="text-left p-4 rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] hover:border-[#163D30] dark:hover:border-[#DAF69A] transition-colors"
                  >
                    <span className="text-[12.5px] font-medium text-[var(--ll-ink-muted)]">
                      Ready for handover
                    </span>
                    <p className="font-mono text-[26px] font-bold text-[#163D30] dark:text-[#DAF69A] mt-1 tabular-nums">
                      {stats.handoverPendingClaims || 0}
                    </p>
                    <span className="text-[12.5px] text-[var(--ll-ink-subtle)]">
                      {stats.depositedOfficeItems || 0} items at campus desk
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSelectTab('analytics')}
                    className="text-left p-4 rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] hover:border-[#163D30] dark:hover:border-[#DAF69A] transition-colors"
                  >
                    <span className="text-[12.5px] font-medium text-[var(--ll-ink-muted)]">
                      Recovery rate
                    </span>
                    <p className="font-mono text-[26px] font-bold text-[var(--ll-success)] mt-1 tabular-nums">
                      {stats.recoveryRate}%
                    </p>
                    <span className="text-[12.5px] text-[var(--ll-ink-subtle)]">
                      {stats.returnedItems} returned of {stats.lostItems + stats.foundItems} active
                    </span>
                  </button>
                </>
              ) : (
                <>
                  <div className="p-4 rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)]">
                    <span className="text-[12.5px] text-[var(--ll-ink-muted)]">Pending pickups</span>
                    <p className="font-mono text-[26px] font-bold text-[#163D30] dark:text-[#DAF69A] mt-1 tabular-nums">
                      {stats.handoverPendingClaims || 0}
                    </p>
                    <span className="text-[12.5px] text-[var(--ll-ink-subtle)]">Awaiting 6-digit OTP</span>
                  </div>
                  <div className="p-4 rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)]">
                    <span className="text-[12.5px] text-[var(--ll-ink-muted)]">Items at desk</span>
                    <p className="font-mono text-[26px] font-bold text-[var(--ll-ink)] mt-1 tabular-nums">
                      {stats.depositedOfficeItems || 0}
                    </p>
                    <span className="text-[12.5px] text-[var(--ll-ink-subtle)]">In physical custody</span>
                  </div>
                  <div className="p-4 rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)]">
                    <span className="text-[12.5px] text-[var(--ll-ink-muted)]">Active found reports</span>
                    <p className="font-mono text-[26px] font-bold text-[var(--ll-ink)] mt-1 tabular-nums">
                      {stats.foundItems}
                    </p>
                    <span className="text-[12.5px] text-[var(--ll-ink-subtle)]">{stats.lostItems} lost active</span>
                  </div>
                  <div className="p-4 rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)]">
                    <span className="text-[12.5px] text-[var(--ll-ink-muted)]">Confirmed returns</span>
                    <p className="font-mono text-[26px] font-bold text-[var(--ll-success)] mt-1 tabular-nums">
                      {stats.returnedItems}
                    </p>
                    <span className="text-[12.5px] text-[var(--ll-ink-subtle)]">Verified handovers</span>
                  </div>
                </>
              )}
            </div>

            {!isSecurityOnly && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="p-4 rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)]">
                  <span className="text-[12.5px] text-[var(--ll-ink-muted)]">Moderation queue</span>
                  <p className="font-mono text-[20px] font-bold text-[var(--ll-ink)] mt-1 tabular-nums">
                    {(stats.flaggedItemsCount || 0) + (stats.reportedMessagesCount || 0)}
                  </p>
                  <p className="text-[12.5px] text-[var(--ll-ink-subtle)]">
                    {stats.flaggedItemsCount || 0} flagged items · {stats.reportedMessagesCount || 0} chat reports
                  </p>
                </div>
                <div className="p-4 rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)]">
                  <span className="text-[12.5px] text-[var(--ll-ink-muted)]">Stored media</span>
                  <p className="font-mono text-[20px] font-bold text-[var(--ll-ink)] mt-1 tabular-nums">
                    {((stats.storageUsedBytes || 0) / (1024 * 1024)).toFixed(2)} MB
                  </p>
                  <p className="text-[12.5px] text-[var(--ll-ink-subtle)]">
                    {stats.storageFilesCount || 0} report &amp; proof objects
                  </p>
                </div>
                <div className="p-4 rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)]">
                  <span className="text-[12.5px] text-[var(--ll-ink-muted)]">Email OTP volume</span>
                  <p className="font-mono text-[20px] font-bold text-[var(--ll-ink)] mt-1 tabular-nums">
                    {stats.emailEstimate24h || 0}{' '}
                    <span className="text-[12.5px] font-sans font-normal text-[var(--ll-ink-subtle)]">
                      / 24h
                    </span>
                  </p>
                  <p className="text-[12.5px] text-[var(--ll-ink-subtle)]">
                    {stats.emailEstimate30d || 0} tokens in last 30 days
                  </p>
                </div>
              </div>
            )}

            {/* Recent activity lists */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <section className="rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-[15.5px] font-bold text-[var(--ll-ink)]">
                    Recent campus reports
                  </h2>
                  <button
                    type="button"
                    onClick={() => handleSelectTab('reports')}
                    className="text-[13px] font-semibold text-[#163D30] dark:text-[#DAF69A] hover:underline"
                  >
                    Open inventory
                  </button>
                </div>
                {overview?.recentItems?.length > 0 ? (
                  <ul className="divide-y divide-[var(--ll-border)] text-[13.5px]">
                    {overview.recentItems.map((it: any) => (
                      <li key={it.id} className="py-2.5 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="font-medium text-[var(--ll-ink)] truncate">{it.name}</p>
                          <p className="text-[12px] text-[var(--ll-ink-subtle)]">
                            <span className="font-mono">{it.reportNumber}</span> · {it.locationBuilding}
                          </p>
                        </div>
                        <StatusBadge status={it.status} />
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-[13.5px] text-[var(--ll-ink-muted)] py-4">
                    No reports filed yet for this institution.
                  </p>
                )}
              </section>

              <section className="rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-[15.5px] font-bold text-[var(--ll-ink)]">
                    {isSecurityOnly ? 'Upcoming desk handovers' : 'Recent ownership claims'}
                  </h2>
                  <button
                    type="button"
                    onClick={() => handleSelectTab(isSecurityOnly ? 'handovers' : 'claims')}
                    className="text-[13px] font-semibold text-[#163D30] dark:text-[#DAF69A] hover:underline"
                  >
                    View queue
                  </button>
                </div>
                {overview?.recentClaims?.length > 0 ? (
                  <ul className="divide-y divide-[var(--ll-border)] text-[13.5px]">
                    {overview.recentClaims.map((cl: any) => (
                      <li key={cl.id} className="py-2.5 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="font-medium text-[var(--ll-ink)] truncate">
                            {cl.item?.name}
                          </p>
                          <p className="text-[12px] text-[var(--ll-ink-subtle)]">
                            <span className="font-mono">{cl.referenceNumber}</span> ·{' '}
                            {cl.claimant?.name}
                          </p>
                        </div>
                        <StatusBadge status={cl.status} />
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-[13.5px] text-[var(--ll-ink-muted)] py-4">
                    No active claims in queue right now.
                  </p>
                )}
              </section>
            </div>
          </div>
        ))}

      {/* 2. HANDOVERS & CAMPUS SECURITY DESK */}
      {activeTab === 'handovers' && (
        <div className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h1 className="font-display text-[22px] font-bold tracking-[-0.02em] text-[var(--ll-ink)]">
                Campus security &amp; handover desk
              </h1>
              <p className="text-[13.5px] text-[var(--ll-ink-muted)] mt-0.5">
                Confirm 6-digit single-use pickup codes presented by verified claimants at the desk.
              </p>
            </div>
            <Button
              type="button"
              variant="primary"
              size="md"
              onClick={() => setHandoverModalOpen(true)}
            >
              <KeyRound className="w-4 h-4 mr-1.5" aria-hidden="true" />
              Enter 6-digit pickup code
            </Button>
          </div>

          <DataTable
            columns={claimColumns}
            data={handoverClaims}
            keyExtractor={(c) => c.id}
            caption="Approved claims ready for physical desk handover"
            isLoading={isLoading}
            emptyTitle="No pending handovers"
            emptyDescription="Approved claims waiting for in-person 6-digit OTP verification appear here."
          />
        </div>
      )}

      {/* 3. STUDENT APPROVALS & DIRECTORY */}
      {activeTab === 'students' && isModeratorOrHigher && (
        <div className="space-y-5">
          <div>
            <h1 className="font-display text-[22px] font-bold tracking-[-0.02em] text-[var(--ll-ink)]">
              Student approvals &amp; campus members
            </h1>
            <p className="text-[13.5px] text-[var(--ll-ink-muted)] mt-0.5">
              Verify manual enrollment requests, manage suspensions, and assign institution-scoped staff roles.
            </p>
          </div>

          <div className="flex flex-col md:flex-row items-stretch md:items-center gap-3">
            <div className="flex-1 min-w-[220px]">
              <SearchInput
                value={studentSearch}
                onChange={(v) => {
                  setStudentSearch(v);
                  setStudentPage(1);
                }}
                placeholder="Search by name, email, or enrollment number..."
              />
            </div>
            <select
              aria-label="Filter by membership status"
              value={studentStatusFilter}
              onChange={(e) => {
                setStudentStatusFilter(e.target.value);
                setStudentPage(1);
              }}
              className="h-11 px-3 rounded-xl border border-[var(--ll-border-strong)] bg-[var(--ll-surface)] text-[13.5px] text-[var(--ll-ink)]"
            >
              <option value="ALL">All statuses</option>
              <option value="PENDING">Pending approval</option>
              <option value="VERIFIED">Verified</option>
              <option value="SUSPENDED">Suspended</option>
              <option value="REJECTED">Declined</option>
            </select>
            <select
              aria-label="Filter by campus role"
              value={studentRoleFilter}
              onChange={(e) => {
                setStudentRoleFilter(e.target.value);
                setStudentPage(1);
              }}
              className="h-11 px-3 rounded-xl border border-[var(--ll-border-strong)] bg-[var(--ll-surface)] text-[13.5px] text-[var(--ll-ink)]"
            >
              <option value="ALL">All roles</option>
              <option value="STUDENT">Students</option>
              <option value="STAFF">All campus staff</option>
              <option value="CAMPUS_SECURITY">Campus Security</option>
              <option value="COLLEGE_MODERATOR">Moderators</option>
              <option value="COLLEGE_ADMIN">University Admins</option>
            </select>
          </div>

          <DataTable
            columns={studentColumns}
            data={students}
            keyExtractor={(s) => s.membershipId}
            caption="Institutional members and pending student verification requests"
            emptyTitle="No matching members"
            emptyDescription="Adjust your search or status filters to view other campus accounts."
          />

          {studentTotalPages > 1 && (
            <Pagination
              currentPage={studentPage}
              totalPages={studentTotalPages}
              onPageChange={setStudentPage}
            />
          )}
        </div>
      )}

      {/* 4. CLAIMS & DISPUTES */}
      {activeTab === 'claims' && isModeratorOrHigher && (
        <div className="space-y-5">
          <div>
            <h1 className="font-display text-[22px] font-bold tracking-[-0.02em] text-[var(--ll-ink)]">
              Ownership claims &amp; disputes
            </h1>
            <p className="text-[13.5px] text-[var(--ll-ink-muted)] mt-0.5">
              Compare private ownership proof, request supplemental evidence, and resolve disputed handovers.
            </p>
          </div>

          <div className="flex flex-col md:flex-row items-stretch md:items-center gap-3">
            <div className="flex-1 min-w-[220px]">
              <SearchInput
                value={claimSearch}
                onChange={(v) => {
                  setClaimSearch(v);
                  setClaimPage(1);
                }}
                placeholder="Search claim ref, report #, item, or claimant..."
              />
            </div>
            <select
              aria-label="Filter by claim status"
              value={claimStatusFilter}
              onChange={(e) => {
                setClaimStatusFilter(e.target.value);
                setClaimPage(1);
              }}
              className="h-11 px-3 rounded-xl border border-[var(--ll-border-strong)] bg-[var(--ll-surface)] text-[13.5px] text-[var(--ll-ink)]"
            >
              <option value="ALL">All claims</option>
              <option value="PENDING">Pending</option>
              <option value="UNDER_REVIEW">Under review</option>
              <option value="DISPUTED">Disputed</option>
              <option value="HANDOVER_PENDING">Handover pending</option>
              <option value="RETURNED">Returned</option>
              <option value="REJECTED">Rejected</option>
            </select>
          </div>

          <DataTable
            columns={claimColumns}
            data={claims}
            keyExtractor={(c) => c.id}
            caption="Campus ownership claims and disputes"
            emptyTitle="No matching claims"
            emptyDescription="Ownership claims submitted for campus found reports will appear here."
          />

          {claimTotalPages > 1 && (
            <Pagination
              currentPage={claimPage}
              totalPages={claimTotalPages}
              onPageChange={setClaimPage}
            />
          )}
        </div>
      )}

      {/* 5. REPORTS INVENTORY */}
      {activeTab === 'reports' && (
        <div className="space-y-5">
          <div>
            <h1 className="font-display text-[22px] font-bold tracking-[-0.02em] text-[var(--ll-ink)]">
              {isSecurityOnly ? 'Physical custody inventory' : 'Campus lost & found inventory'}
            </h1>
            <p className="text-[13.5px] text-[var(--ll-ink-muted)] mt-0.5">
              Track campus reports, record found items deposited at the security desk, and moderate visibility.
            </p>
          </div>

          <div className="flex flex-col md:flex-row items-stretch md:items-center gap-3">
            <div className="flex-1 min-w-[220px]">
              <SearchInput
                value={reportSearch}
                onChange={(v) => {
                  setReportSearch(v);
                  setReportPage(1);
                }}
                placeholder="Search report #, item name, location, or reporter..."
              />
            </div>
            <select
              aria-label="Filter by report type"
              value={reportTypeFilter}
              onChange={(e) => {
                setReportTypeFilter(e.target.value);
                setReportPage(1);
              }}
              className="h-11 px-3 rounded-xl border border-[var(--ll-border-strong)] bg-[var(--ll-surface)] text-[13.5px] text-[var(--ll-ink)]"
            >
              <option value="ALL">Lost &amp; Found</option>
              <option value="FOUND">Found only</option>
              <option value="LOST">Lost only</option>
            </select>
            <select
              aria-label="Filter by custody location"
              value={reportCustodyFilter}
              onChange={(e) => {
                setReportCustodyFilter(e.target.value);
                setReportPage(1);
              }}
              className="h-11 px-3 rounded-xl border border-[var(--ll-border-strong)] bg-[var(--ll-surface)] text-[13.5px] text-[var(--ll-ink)]"
            >
              <option value="ALL">All custody states</option>
              <option value="DEPOSITED_SECURITY_DESK">Security Desk</option>
              <option value="DEPOSITED_LOST_FOUND_OFFICE">Lost &amp; Found Office</option>
              <option value="WITH_FINDER">With Finder</option>
              <option value="RETURNED_TO_OWNER">Returned</option>
            </select>
          </div>

          <DataTable
            columns={reportColumns}
            data={reports}
            keyExtractor={(r) => r.id}
            caption="Campus lost and found reports"
            emptyTitle="No matching reports"
            emptyDescription="Submitted campus reports matching your filters will appear here."
          />

          {reportTotalPages > 1 && (
            <Pagination
              currentPage={reportPage}
              totalPages={reportTotalPages}
              onPageChange={setReportPage}
            />
          )}
        </div>
      )}

      {/* 6. MODERATION */}
      {activeTab === 'moderation' && isModeratorOrHigher && (
        <CollegeModerationSection
          flaggedItems={flaggedItems}
          reportedMessages={reportedMessages}
          onModerate={executeModerationAction}
        />
      )}

      {/* 7. CAMPUSES & LOCATIONS */}
      {activeTab === 'campuses' && (
        <CampusesLocationsSection
          collegeId={overview?.college?.id || collegeId}
          campuses={campuses}
          canEdit={isStrictAdmin}
          onRefresh={refreshAll}
          onSuccess={success}
          onError={error}
        />
      )}

      {/* 8. APPROVED EMAIL DOMAINS */}
      {activeTab === 'domains' && isModeratorOrHigher && (
        <InstitutionalDomainsSection
          collegeId={overview?.college?.id || collegeId}
          domains={domains}
          approvedDomainsCount={approvedDomainsCount}
          canSubmit={isStrictAdmin}
          onRefresh={refreshAll}
          onSuccess={success}
          onError={error}
        />
      )}

      {/* 9. ANALYTICS */}
      {activeTab === 'analytics' && isModeratorOrHigher && (
        <CollegeAnalyticsSection
          analytics={overview?.analytics || null}
          recoveryRate={stats.recoveryRate || 0}
        />
      )}

      {/* 10. AUDIT LOGS */}
      {activeTab === 'audit' && isModeratorOrHigher && (
        <CollegeAuditSection
          logs={auditLogs}
          isLoading={isLoading}
          search={auditSearch}
          onSearchChange={(val) => {
            setAuditSearch(val);
            setAuditPage(1);
          }}
          page={auditPage}
          totalPages={auditTotalPages}
          onPageChange={setAuditPage}
        />
      )}

      {/* 11. INSTITUTION SETTINGS */}
      {activeTab === 'settings' && isModeratorOrHigher && (
        <CollegeSettingsSection
          key={settingsData?.id || 'init-settings'}
          collegeId={overview?.college?.id || collegeId}
          initialSettings={{
            contactEmail: settingsData?.contactEmail || '',
            contactPhone: settingsData?.contactPhone || '',
            address: settingsData?.address || '',
            website: settingsData?.website || '',
            primaryCampusId: primaryCampus?.id || '',
            lostFoundDeskRoom: primaryCampus?.lostFoundDeskRoom || '',
            operatingHours: primaryCampus?.operatingHours || '',
          }}
          canEdit={isStrictAdmin}
          onSaved={refreshAll}
          onSuccess={success}
          onError={error}
        />
      )}

      {/* Claim Adjudication & Private Proof Drawer */}
      <Drawer
        isOpen={Boolean(selectedClaim)}
        onClose={() => setSelectedClaim(null)}
        title={selectedClaim ? `Claim ${selectedClaim.referenceNumber}` : 'Review claim'}
        description={
          selectedClaim
            ? `${selectedClaim.itemTitle} (${selectedClaim.itemReportNumber})`
            : undefined
        }
      >
        {selectedClaim && (
          <div className="space-y-5 text-[13.5px]">
            <div className="flex items-center justify-between">
              <StatusBadge status={selectedClaim.status} />
              <span className="font-mono text-[12px] text-[var(--ll-ink-subtle)]">
                Filed {new Date(selectedClaim.createdAt).toLocaleDateString()}
              </span>
            </div>

            <div className="p-4 rounded-xl bg-[var(--ll-surface-subtle)] border border-[var(--ll-border)] space-y-1.5">
              <p className="text-[12px] font-semibold text-[var(--ll-ink-subtle)]">Claimant</p>
              <p className="font-semibold text-[var(--ll-ink)]">{selectedClaim.claimant?.name}</p>
              <p className="font-mono text-[12.5px] text-[var(--ll-ink-muted)]">
                {selectedClaim.claimant?.email}
              </p>
            </div>

            <div className="p-4 rounded-xl border border-[var(--ll-border)] bg-[var(--ll-surface)] space-y-3">
              <p className="font-semibold text-[var(--ll-ink)]">Private ownership proof</p>
              {selectedClaim.additionalProofNotes && (
                <p className="text-[var(--ll-ink)] whitespace-pre-wrap">
                  {selectedClaim.additionalProofNotes}
                </p>
              )}
              {formatEvidenceEntries(selectedClaim.evidence).length > 0 ? (
                <dl className="space-y-2 pt-2 border-t border-[var(--ll-border)]">
                  {formatEvidenceEntries(selectedClaim.evidence).map((entry) => (
                    <div key={entry.label}>
                      <dt className="text-[12px] text-[var(--ll-ink-subtle)]">{entry.label}</dt>
                      <dd className="text-[var(--ll-ink)]">{entry.value}</dd>
                    </div>
                  ))}
                </dl>
              ) : !selectedClaim.additionalProofNotes ? (
                <p className="text-[var(--ll-ink-muted)]">No structured proof attached.</p>
              ) : null}

              {selectedClaim.evidence?.evidenceFileUrl && (
                <div className="pt-2 border-t border-[var(--ll-border)]">
                  <p className="text-[12px] text-[var(--ll-ink-subtle)] mb-1.5">Private proof photo</p>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={selectedClaim.evidence.evidenceFileUrl}
                    alt="Private ownership proof"
                    loading="lazy"
                    decoding="async"
                    className="rounded-xl border border-[var(--ll-border)] max-h-52 object-contain bg-[var(--ll-surface-subtle)]"
                  />
                </div>
              )}
            </div>

            {['PENDING', 'UNDER_REVIEW', 'DISPUTED'].includes(selectedClaim.status) && (
              <div className="space-y-3.5 pt-2 border-t border-[var(--ll-border)]">
                {selectedClaim.status === 'DISPUTED' && (
                  <InlineNotice
                    tone="warning"
                    title="Disputed claim requires administrative resolution"
                  >
                    Approving resolves the dispute and opens a 6-digit pickup code; rejecting returns the item to active discovery.
                  </InlineNotice>
                )}

                <Input
                  label="Handover desk location (if approving)"
                  value={claimHandoverLoc}
                  onChange={(e) => setClaimHandoverLoc(e.target.value)}
                  placeholder="Main Security Desk"
                />

                <div>
                  <label
                    htmlFor="claim-admin-notes"
                    className="block text-[13px] font-medium text-[var(--ll-ink)] mb-1.5"
                  >
                    Reviewer notes / proof request / rejection reason
                  </label>
                  <textarea
                    id="claim-admin-notes"
                    rows={3}
                    value={claimDecisionNotes}
                    onChange={(e) => setClaimDecisionNotes(e.target.value)}
                    placeholder="Record why this claim is approved, escalated, or needs extra proof..."
                    className="w-full p-3 rounded-xl border border-[var(--ll-border-strong)] bg-[var(--ll-surface)] text-[13.5px] text-[var(--ll-ink)]"
                  />
                </div>

                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    disabled={isClaimMutating}
                    onClick={() =>
                      void executeClaimDecision(selectedClaim.id, {
                        status: 'APPROVED',
                        notes: claimDecisionNotes.trim() || 'Ownership verified by campus administration.',
                        handoverLocation: claimHandoverLoc.trim() || undefined,
                      })
                    }
                  >
                    <CheckCircle2 className="w-4 h-4 mr-1.5" aria-hidden="true" />
                    Approve for handover
                  </Button>

                  {selectedClaim.status !== 'DISPUTED' && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={isClaimMutating}
                      onClick={() =>
                        void executeClaimDecision(selectedClaim.id, {
                          action: 'REQUEST_EVIDENCE',
                          notes:
                            claimDecisionNotes.trim() ||
                            'Please upload an additional ownership clue or purchase proof.',
                        })
                      }
                    >
                      <MessageSquarePlus className="w-4 h-4 mr-1.5" aria-hidden="true" />
                      Request proof
                    </Button>
                  )}

                  <Button
                    type="button"
                    variant="destructive"
                    size="sm"
                    disabled={isClaimMutating}
                    onClick={() =>
                      void executeClaimDecision(selectedClaim.id, {
                        status: 'REJECTED',
                        rejectionReason:
                          claimDecisionNotes.trim() || 'Ownership evidence did not match item details.',
                      })
                    }
                  >
                    <XCircle className="w-4 h-4 mr-1.5" aria-hidden="true" />
                    Reject claim
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
      </Drawer>

      {/* Physical Custody Check-In Drawer */}
      <Drawer
        isOpen={Boolean(custodyItem)}
        onClose={() => setCustodyItem(null)}
        title="Physical custody check-in"
        description={
          custodyItem ? `${custodyItem.name} (${custodyItem.reportNumber})` : undefined
        }
      >
        {custodyItem && (
          <form onSubmit={handleCustodySave} className="space-y-4 text-[13.5px]">
            <div>
              <label
                htmlFor="custody-status-select"
                className="block text-[13px] font-medium text-[var(--ll-ink)] mb-1.5"
              >
                Current physical custody *
              </label>
              <select
                id="custody-status-select"
                value={custodyStatusInput}
                onChange={(e) => setCustodyStatusInput(e.target.value)}
                className="w-full h-11 px-3 rounded-xl border border-[var(--ll-border-strong)] bg-[var(--ll-surface)] text-[14px] text-[var(--ll-ink)]"
              >
                <option value="DEPOSITED_SECURITY_DESK">Deposited at Security Desk</option>
                <option value="DEPOSITED_LOST_FOUND_OFFICE">Deposited at Lost &amp; Found Office</option>
                <option value="WITH_FINDER">With Finder</option>
              </select>
            </div>
            <Input
              label="Desk shelf / locker / receipt note"
              value={custodyNotesInput}
              onChange={(e) => setCustodyNotesInput(e.target.value)}
              placeholder="e.g. Bin B-12, logged by Guard Desk"
            />
            <div className="flex justify-end gap-2 pt-3 border-t border-[var(--ll-border)]">
              <Button type="button" variant="outline" size="sm" onClick={() => setCustodyItem(null)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" size="sm" isLoading={isUpdatingCustody}>
                Save custody record
              </Button>
            </div>
          </form>
        )}
      </Drawer>

      {/* Verify 6-Digit Handover Code Modal */}
      <Modal
        isOpen={handoverModalOpen}
        onClose={() => setHandoverModalOpen(false)}
        title="Verify in-person item return"
        description="Confirm the claimant's 6-digit single-use pickup code after checking campus ID."
        maxWidth="sm"
      >
        <form onSubmit={handleConfirmHandover} className="space-y-4">
          <Input
            label="Claim reference number *"
            placeholder="CLM-2026-..."
            value={handoverClaimInput}
            onChange={(e) => setHandoverClaimInput(e.target.value)}
            required
          />
          <Input
            label="6-digit handover code *"
            placeholder="000000"
            value={handoverCode}
            onChange={(e) => setHandoverCode(e.target.value.replace(/[^0-9]/g, '').slice(0, 6))}
            required
            className="font-mono tracking-[0.2em]"
          />
          <Input
            label="Desk officer notes"
            placeholder="e.g. Checked student ID card at Main Security Desk"
            value={handoverNotes}
            onChange={(e) => setHandoverNotes(e.target.value)}
          />
          <div className="flex justify-end gap-2 pt-3 border-t border-[var(--ll-border)]">
            <Button type="button" variant="outline" size="sm" onClick={() => setHandoverModalOpen(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              isLoading={isVerifyingHandover}
              disabled={isVerifyingHandover || handoverCode.trim().length !== 6}
            >
              Confirm return
            </Button>
          </div>
        </form>
      </Modal>

      {/* Reusable Confirm Dialog */}
      <ConfirmDialog
        isOpen={Boolean(confirmState)}
        onClose={() => setConfirmState(null)}
        onConfirm={async () => {
          if (!confirmState) return;
          setIsConfirmRunning(true);
          try {
            await confirmState.onConfirm();
            setConfirmState(null);
          } finally {
            setIsConfirmRunning(false);
          }
        }}
        isLoading={isConfirmRunning}
        title={confirmState?.title || 'Confirm action'}
        message={confirmState?.description || ''}
        confirmLabel={confirmState?.confirmLabel || 'Confirm'}
        variant={confirmState?.variant || 'primary'}
      />

      {/* Step-Up Sudo Reauthentication Modal */}
      <AdminReauthModal
        isOpen={reauthState.open}
        onClose={() => setReauthState((prev) => ({ ...prev, open: false }))}
        onVerified={reauthState.retry}
        mfaEnabled={Boolean(user.mfaEnabled)}
        actionDescription={reauthState.description}
      />
    </CollegeAdminShell>
  );
}

export default function CollegeAdminPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-[var(--ll-bg)] text-[14px] text-[var(--ll-ink-muted)]">
          Loading university operations portal...
        </div>
      }
    >
      <CollegeAdminWorkspace />
    </Suspense>
  );
}
