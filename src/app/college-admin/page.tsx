'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import {
  Building2,
  Users,
  FileText,
  ShieldCheck,
  RefreshCw,
  KeyRound,
  MapPin,
  ShieldAlert,
  ScrollText,
  Settings,
  Flag,
  Eye,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { DashboardStatsSkeleton, TableRowSkeleton } from '@/components/common/LoadingSkeleton';

type TabType =
  | 'overview'
  | 'students'
  | 'reports'
  | 'claims'
  | 'campuses'
  | 'moderation'
  | 'audit'
  | 'settings';

export default function CollegeAdminPage() {
  const { user, role, activeCollege, isLoadingSession } = useAuth();
  const { success, error } = useToast();

  const [activeTab, setActiveTab] = useState<TabType>('overview');
  const [overview, setOverview] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(true);

  const [students, setStudents] = useState<any[]>([]);
  const [reports, setReports] = useState<any[]>([]);
  const [claims, setClaims] = useState<any[]>([]);
  const [campuses, setCampuses] = useState<any[]>([]);
  const [reportedMessages, setReportedMessages] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);

  // Institution settings form
  const [contactEmail, setContactEmail] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [collegeAddress, setCollegeAddress] = useState('');
  const [collegeWebsite, setCollegeWebsite] = useState('');
  const [savingSettings, setSavingSettings] = useState(false);

  // Modals & Forms
  const [handoverModalOpen, setHandoverModalOpen] = useState(false);
  const [handoverCode, setHandoverCode] = useState('');
  const [handoverClaimInput, setHandoverClaimInput] = useState('');
  const [handoverNotes, setHandoverNotes] = useState('');
  const [isVerifyingHandover, setIsVerifyingHandover] = useState(false);

  const [addCampusOpen, setAddCampusOpen] = useState(false);
  const [campusName, setCampusName] = useState('');
  const [campusCode, setCampusCode] = useState('');
  const [addressLabel, setAddressLabel] = useState('');
  const [deskRoom, setDeskRoom] = useState('Main Lost & Found Desk');

  const [addLocationOpen, setAddLocationOpen] = useState(false);
  const [selectedCampusId, setSelectedCampusId] = useState('');
  const [locName, setLocName] = useState('');
  const [locBuilding, setLocBuilding] = useState('');

  const [selectedClaim, setSelectedClaim] = useState<any>(null);

  const collegeId = activeCollege?.id || '';
  const isAuthorized =
    role === 'college_admin' ||
    role === 'college_moderator' ||
    role === 'campus_security' ||
    role === 'platform_admin';
  const canManageRoles = role === 'college_admin' || role === 'platform_admin';

  const buildQuery = useCallback(
    (path: string) => (collegeId ? `${path}?collegeId=${encodeURIComponent(collegeId)}` : path),
    [collegeId]
  );

  const loadAll = useCallback(async () => {
    setIsLoading(true);
    try {
      const [ovRes, stRes, repRes, clRes, cpRes, modRes, audRes, setRes] = await Promise.all([
        fetch(buildQuery('/api/college-admin/overview'), { cache: 'no-store' }),
        fetch(buildQuery('/api/college-admin/students'), { cache: 'no-store' }),
        fetch(buildQuery('/api/college-admin/reports'), { cache: 'no-store' }),
        fetch(buildQuery('/api/college-admin/claims'), { cache: 'no-store' }),
        fetch(buildQuery('/api/college-admin/campuses'), { cache: 'no-store' }),
        fetch(buildQuery('/api/admin/messages/reports'), { cache: 'no-store' }),
        fetch(buildQuery('/api/college-admin/audit-logs'), { cache: 'no-store' }),
        fetch(buildQuery('/api/college-admin/settings'), { cache: 'no-store' }),
      ]);

      const ovData = await ovRes.json().catch(() => ({}));
      if (ovData.success) setOverview(ovData);

      const stData = await stRes.json().catch(() => ({}));
      if (stData.success) setStudents(stData.students || []);

      const repData = await repRes.json().catch(() => ({}));
      if (repData.success) setReports(repData.reports || []);

      const clData = await clRes.json().catch(() => ({}));
      if (clData.success) setClaims(clData.claims || []);

      const cpData = await cpRes.json().catch(() => ({}));
      if (cpData.success) setCampuses(cpData.campuses || []);

      const modData = await modRes.json().catch(() => ({}));
      if (Array.isArray(modData.reports)) setReportedMessages(modData.reports);

      const audData = await audRes.json().catch(() => ({}));
      if (audData.success) setAuditLogs(audData.logs || []);

      const setData = await setRes.json().catch(() => ({}));
      if (setData.success && setData.settings) {
        setContactEmail(setData.settings.contactEmail || '');
        setContactPhone(setData.settings.contactPhone || '');
        setCollegeAddress(setData.settings.address || '');
        setCollegeWebsite(setData.settings.website || '');
      }
    } catch {
      error('Load Error', 'Unable to fetch institutional dashboard records.');
    } finally {
      setIsLoading(false);
    }
  }, [buildQuery, error]);

  useEffect(() => {
    if (user && isAuthorized) {
      void loadAll();
    }
  }, [user, isAuthorized, loadAll]);

  const handleConfirmHandover = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!handoverCode.trim()) return;

    const trimmedRef = handoverClaimInput.trim();
    const isRefNumber = trimmedRef.toUpperCase().startsWith('CLM-');

    setIsVerifyingHandover(true);
    try {
      const res = await fetch('/api/college-admin/handover', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          claimId: trimmedRef && !isRefNumber ? trimmedRef : undefined,
          referenceNumber: trimmedRef && isRefNumber ? trimmedRef : undefined,
          code: handoverCode.trim(),
          notes: handoverNotes.trim() || undefined,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (data.success) {
        success('Item Return Confirmed', data.message);
        setHandoverModalOpen(false);
        setHandoverCode('');
        setHandoverClaimInput('');
        setHandoverNotes('');
        void loadAll();
      } else {
        error('Verification Failed', data.error || 'Could not confirm handover.');
      }
    } catch {
      error('Network Error', 'Unable to verify handover right now.');
    } finally {
      setIsVerifyingHandover(false);
    }
  };

  const handleAddCampus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!campusName.trim() || !campusCode.trim() || !addressLabel.trim()) return;

    try {
      const res = await fetch('/api/college-admin/campuses', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          collegeId: overview?.college?.id || collegeId || undefined,
          name: campusName.trim(),
          code: campusCode.trim(),
          addressLabel: addressLabel.trim(),
          lostFoundDeskRoom: deskRoom.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (data.success) {
        success('Campus Added', data.message);
        setAddCampusOpen(false);
        setCampusName('');
        setCampusCode('');
        setAddressLabel('');
        void loadAll();
      } else {
        error('Failed to Add Campus', data.error);
      }
    } catch {
      error('Network Error', 'Could not create campus.');
    }
  };

  const handleAddLocation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCampusId || !locName.trim() || !locBuilding.trim()) return;

    try {
      const res = await fetch('/api/college-admin/locations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          campusId: selectedCampusId,
          name: locName.trim(),
          building: locBuilding.trim(),
          hasDesk: true,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (data.success) {
        success('Location Added', data.message);
        setAddLocationOpen(false);
        setLocName('');
        setLocBuilding('');
        void loadAll();
      } else {
        error('Failed to Add Location', data.error);
      }
    } catch {
      error('Network Error', 'Could not add location.');
    }
  };

  const handleMembershipDecision = async (
    membershipId: string,
    status: 'VERIFIED' | 'REJECTED' | 'SUSPENDED'
  ) => {
    try {
      const res = await fetch(`/api/college-admin/students/${membershipId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      const data = await res.json().catch(() => ({}));
      if (data.success) {
        success('Membership Updated', data.message);
        void loadAll();
      } else {
        error('Update Failed', data.error);
      }
    } catch {
      error('Network Error', 'Could not update membership.');
    }
  };

  const handleAssignRole = async (
    membershipId: string,
    nextRole: 'STUDENT' | 'CAMPUS_SECURITY' | 'COLLEGE_MODERATOR'
  ) => {
    try {
      const res = await fetch(`/api/college-admin/students/${membershipId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: nextRole }),
      });
      const data = await res.json().catch(() => ({}));
      if (data.success) {
        success('Role Updated', data.message);
        void loadAll();
      } else {
        error('Role Update Failed', data.error || 'Unable to change staff role.');
      }
    } catch {
      error('Network Error', 'Could not update member role.');
    }
  };

  const handleClaimDecision = async (claimId: string, status: 'APPROVED' | 'REJECTED') => {
    try {
      const res = await fetch(`/api/college-admin/claims/${claimId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      const data = await res.json().catch(() => ({}));
      if (data.success) {
        success('Claim Updated', data.message);
        setSelectedClaim(null);
        void loadAll();
      } else {
        error('Update Failed', data.error);
      }
    } catch {
      error('Network Error', 'Could not update claim status.');
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      const res = await fetch('/api/college-admin/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          collegeId: overview?.college?.id || collegeId || undefined,
          contactEmail: contactEmail.trim(),
          contactPhone: contactPhone.trim() || null,
          address: collegeAddress.trim() || null,
          website: collegeWebsite.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (data.success) {
        success('Settings Saved', 'Institution profile details were updated.');
        void loadAll();
      } else {
        error('Save Failed', data.error || 'Unable to update institution settings.');
      }
    } catch {
      error('Network Error', 'Could not save institution settings.');
    } finally {
      setSavingSettings(false);
    }
  };

  if (isLoadingSession) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center text-xs text-slate-500">
        Loading administrator session...
      </div>
    );
  }

  if (!user) {
    return (
      <div className="container mx-auto px-4 py-16 max-w-md text-center space-y-4">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-50 dark:bg-amber-950 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-900 flex items-center justify-center">
          <ShieldAlert className="w-7 h-7" />
        </div>
        <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white">
          College Administrator Sign-In Required
        </h1>
        <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
          Sign in with your verified College Administrator or Campus Moderator account to manage student verification, reports, and handovers.
        </p>
        <Link href="/college-admin/login">
          <Button type="button" variant="primary" size="sm">
            Sign In to College Admin Portal
          </Button>
        </Link>
      </div>
    );
  }

  if (!isAuthorized) {
    return (
      <div className="container mx-auto px-4 py-16 max-w-md text-center space-y-4">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-rose-50 dark:bg-rose-950 text-rose-600 flex items-center justify-center">
          <ShieldAlert className="w-7 h-7" />
        </div>
        <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white">
          Institutional Access Restricted
        </h1>
        <p className="text-xs text-slate-600 dark:text-slate-400">
          Only verified College Administrators and Campus Moderators may access this dashboard.
        </p>
        <Link href="/dashboard">
          <Button type="button" variant="primary" size="sm">
            Return to Student Dashboard
          </Button>
        </Link>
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
    pendingClaims: 0,
    underReviewClaims: 0,
    reportedMessagesCount: 0,
    recoveryRate: 0,
  };

  return (
    <div className="container mx-auto px-4 sm:px-6 py-6 space-y-6 max-w-7xl">
      {user && !user.mfaEnabled && (role === 'college_admin' || role === 'platform_admin') && (
        <div
          role="alert"
          className="rounded-2xl border border-[#B45309]/30 bg-[#FEF7E6] dark:bg-[#2A2110] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-3">
            <ShieldAlert className="w-5 h-5 text-[#B45309] dark:text-[#FBBF24] shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-0.5">
              <p className="text-[14px] font-semibold text-[#171C19] dark:text-[#EEF3EC]">
                Two-factor authentication required for production administration
              </p>
              <p className="text-[13px] text-[#4B5D53] dark:text-[#AEC0B5]">
                Enroll an authenticator app in your profile security settings to keep university administration controls unlocked.
              </p>
            </div>
          </div>
          <Link
            href="/profile"
            className="inline-flex items-center justify-center shrink-0 min-h-[40px] px-4 py-2 rounded-xl bg-[#163D30] hover:bg-[#102F25] text-white dark:bg-[#DAF69A] dark:text-[#102F25] text-[13px] font-semibold transition-colors"
          >
            Set up two-factor authentication
          </Link>
        </div>
      )}

      {/* Header */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-brandTeal-700 text-white flex items-center justify-center shrink-0">
            <Building2 className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white tracking-tight">
                {overview?.college?.name || 'College Administration'}
              </h1>
              <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-brandTeal-50 text-brandTeal-800 dark:bg-brandTeal-950 dark:text-brandTeal-300 border border-brandTeal-200 dark:border-brandTeal-900 uppercase">
                {role.replace('_', ' ')}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Student verification, campus inventory, claims adjudication, and desk handover confirmation
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="primary"
            onClick={() => setHandoverModalOpen(true)}
            className="text-xs font-semibold"
          >
            <KeyRound className="w-3.5 h-3.5 mr-1.5" />
            Verify Handover Code
          </Button>
          <Button type="button" size="sm" variant="outline" onClick={() => void loadAll()} className="text-xs">
            <RefreshCw className="w-3.5 h-3.5 mr-1" />
            Refresh
          </Button>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex items-center gap-1 border-b border-slate-200 dark:border-slate-800 overflow-x-auto pb-1 text-xs font-semibold">
        {[
          { id: 'overview', label: 'Overview', icon: Building2 },
          { id: 'students', label: `Students (${students.length})`, icon: Users },
          { id: 'reports', label: `Reports (${reports.length})`, icon: FileText },
          { id: 'claims', label: `Claims (${claims.length})`, icon: ShieldCheck },
          { id: 'campuses', label: `Campuses (${campuses.length})`, icon: MapPin },
          { id: 'moderation', label: `Moderation (${reportedMessages.length})`, icon: Flag },
          { id: 'audit', label: 'Audit History', icon: ScrollText },
          { id: 'settings', label: 'Settings', icon: Settings },
        ].map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              type="button"
              key={tab.id}
              onClick={() => setActiveTab(tab.id as TabType)}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-t-lg transition-colors whitespace-nowrap ${
                isActive
                  ? 'border-b-2 border-brandTeal-700 text-brandTeal-700 dark:text-brandTeal-400 font-bold bg-brandTeal-50/50 dark:bg-brandTeal-950/20'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Icon className="w-4 h-4" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Overview */}
      {activeTab === 'overview' &&
        (isLoading ? (
          <DashboardStatsSkeleton />
        ) : (
          <div className="space-y-6">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                <span className="text-xs font-medium text-slate-500">Registered Students</span>
                <p className="text-2xl font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
                  {stats.totalStudents}
                </p>
                <p className="text-xs text-brandTeal-700 dark:text-brandTeal-400 font-medium">
                  {stats.verifiedStudents} verified · {stats.pendingStudents} pending
                </p>
              </div>

              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                <span className="text-xs font-medium text-slate-500">Active Reports</span>
                <p className="text-2xl font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
                  {stats.lostItems + stats.foundItems}
                </p>
                <p className="text-xs text-slate-500">
                  {stats.lostItems} lost · {stats.foundItems} found
                </p>
              </div>

              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                <span className="text-xs font-medium text-slate-500">Pending Claims</span>
                <p className="text-2xl font-bold text-amber-700 dark:text-amber-400 mt-1 tabular-nums">
                  {stats.pendingClaims + (stats.underReviewClaims || 0)}
                </p>
                <p className="text-xs text-slate-500">Awaiting review</p>
              </div>

              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                <span className="text-xs font-medium text-slate-500">Recovery Rate</span>
                <p className="text-2xl font-bold text-emerald-700 dark:text-emerald-400 mt-1 tabular-nums">
                  {stats.recoveryRate}%
                </p>
                <p className="text-xs text-slate-500">{stats.returnedItems} returned items</p>
              </div>
            </div>

            {/* Free-Tier Storage, Email Estimates & Disputes */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                <span className="text-xs font-medium text-slate-500">Disputed Claims &amp; Flags</span>
                <p className="text-xl font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
                  {(stats.disputedClaims || 0) + (stats.reportedMessagesCount || 0)}
                </p>
                <p className="text-xs text-slate-500">
                  {stats.disputedClaims || 0} disputed claims · {stats.reportedMessagesCount || 0} reported messages
                </p>
              </div>

              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                <span className="text-xs font-medium text-slate-500">Stored Media Usage</span>
                <p className="text-xl font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
                  {((stats.storageUsedBytes || 0) / (1024 * 1024)).toFixed(2)} MB
                </p>
                <p className="text-xs text-slate-500">
                  {stats.storageFilesCount || 0} uploaded report &amp; proof files
                </p>
              </div>

              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                <span className="text-xs font-medium text-slate-500">Email Volume Estimate</span>
                <p className="text-xl font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
                  {stats.emailEstimate24h || 0} <span className="text-xs font-normal text-slate-500">/ 24h</span>
                </p>
                <p className="text-xs text-slate-500">
                  {stats.emailEstimate30d || 0} verification &amp; reset tokens in last 30 days
                </p>
              </div>
            </div>
          </div>
        ))}

      {/* Students */}
      {activeTab === 'students' &&
        (isLoading ? (
          <TableRowSkeleton columns={6} rows={5} />
        ) : (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400">
                  <tr>
                    <th className="p-3.5 font-semibold">Student</th>
                    <th className="p-3.5 font-semibold">Student ID</th>
                    <th className="p-3.5 font-semibold">Method</th>
                    <th className="p-3.5 font-semibold">Status</th>
                    <th className="p-3.5 font-semibold">Joined</th>
                    <th className="p-3.5 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {students.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="p-8 text-center text-slate-500">
                        No students registered for this institution yet.
                      </td>
                    </tr>
                  ) : (
                    students.map((s) => (
                      <tr key={s.membershipId} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/40">
                        <td className="p-3.5">
                          <p className="font-semibold text-slate-900 dark:text-white">{s.name}</p>
                          <p className="text-[11px] text-slate-500 font-mono">{s.email}</p>
                        </td>
                        <td className="p-3.5 font-mono text-slate-700 dark:text-slate-300">
                          {s.studentIdentifier || '—'}
                        </td>
                        <td className="p-3.5 text-slate-500">
                          {s.verificationMethod || 'EMAIL_OTP'}
                        </td>
                        <td className="p-3.5">
                          <span
                            className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                              s.membershipStatus === 'VERIFIED'
                                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                                : s.membershipStatus === 'SUSPENDED' || s.membershipStatus === 'REJECTED'
                                ? 'bg-rose-50 text-rose-700 dark:bg-rose-950 dark:text-rose-300'
                                : 'bg-amber-50 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                            }`}
                          >
                            {s.membershipStatus}
                          </span>
                        </td>
                        <td className="p-3.5 text-slate-500">
                          {new Date(s.createdAt).toLocaleDateString()}
                        </td>
                        <td className="p-3.5 text-right space-x-1 whitespace-nowrap">
                          {canManageRoles &&
                            s.membershipStatus === 'VERIFIED' &&
                            s.role !== 'COLLEGE_ADMIN' &&
                            s.role !== 'PLATFORM_ADMIN' && (
                              <select
                                aria-label={`Assign role for ${s.name}`}
                                value={s.role || 'STUDENT'}
                                onChange={(e) =>
                                  void handleAssignRole(
                                    s.membershipId,
                                    e.target.value as
                                      | 'STUDENT'
                                      | 'CAMPUS_SECURITY'
                                      | 'COLLEGE_MODERATOR'
                                  )
                                }
                                className="h-7 px-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-medium mr-1"
                              >
                                <option value="STUDENT">Student</option>
                                <option value="CAMPUS_SECURITY">Campus Security</option>
                                <option value="COLLEGE_MODERATOR">Moderator</option>
                              </select>
                            )}
                          {s.membershipStatus !== 'VERIFIED' && (
                            <button
                              type="button"
                              onClick={() => void handleMembershipDecision(s.membershipId, 'VERIFIED')}
                              className="px-2.5 py-1 rounded-md text-xs font-semibold bg-emerald-700 text-white hover:bg-emerald-800"
                            >
                              Verify
                            </button>
                          )}
                          {s.membershipStatus === 'PENDING' && (
                            <button
                              type="button"
                              onClick={() => void handleMembershipDecision(s.membershipId, 'REJECTED')}
                              className="px-2.5 py-1 rounded-md text-xs font-semibold bg-rose-50 text-rose-700 hover:bg-rose-100"
                            >
                              Reject
                            </button>
                          )}
                          {s.membershipStatus === 'VERIFIED' && (
                            <button
                              type="button"
                              onClick={() => void handleMembershipDecision(s.membershipId, 'SUSPENDED')}
                              className="px-2.5 py-1 rounded-md text-xs font-semibold bg-rose-50 text-rose-700 hover:bg-rose-100"
                            >
                              Suspend
                            </button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        ))}

      {/* Reports */}
      {activeTab === 'reports' &&
        (isLoading ? (
          <TableRowSkeleton columns={6} rows={5} />
        ) : (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400">
                  <tr>
                    <th className="p-3.5 font-semibold">Report #</th>
                    <th className="p-3.5 font-semibold">Item</th>
                    <th className="p-3.5 font-semibold">Type</th>
                    <th className="p-3.5 font-semibold">Campus / Location</th>
                    <th className="p-3.5 font-semibold">Custody</th>
                    <th className="p-3.5 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {reports.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="p-8 text-center text-slate-500">
                        No lost-and-found reports submitted for this institution yet.
                      </td>
                    </tr>
                  ) : (
                    reports.map((r) => (
                      <tr key={r.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/40">
                        <td className="p-3.5 font-mono font-semibold text-brandTeal-700 dark:text-brandTeal-400">
                          {r.reportNumber}
                        </td>
                        <td className="p-3.5 font-semibold text-slate-900 dark:text-white">
                          {r.name}
                        </td>
                        <td className="p-3.5 text-slate-700 dark:text-slate-300">{r.type}</td>
                        <td className="p-3.5 text-slate-600 dark:text-slate-300">
                          {r.campus?.name ? `${r.campus.name} · ` : ''}
                          {r.locationBuilding}
                        </td>
                        <td className="p-3.5">
                          <span
                            className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                              r.depositedWithOffice ||
                              r.custodyStatus === 'DEPOSITED_SECURITY_DESK' ||
                              r.custodyStatus === 'DEPOSITED_LOST_FOUND_OFFICE'
                                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                                : r.custodyStatus === 'RETURNED_TO_OWNER'
                                ? 'bg-brandTeal-50 text-brandTeal-700 dark:bg-brandTeal-950 dark:text-brandTeal-300'
                                : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                            }`}
                          >
                            {r.custodyStatus === 'DEPOSITED_SECURITY_DESK'
                              ? 'Security Desk'
                              : r.custodyStatus === 'DEPOSITED_LOST_FOUND_OFFICE'
                              ? 'Lost & Found Office'
                              : r.custodyStatus === 'RETURNED_TO_OWNER'
                              ? 'Returned to Owner'
                              : r.depositedWithOffice
                              ? 'Security Desk'
                              : 'With Finder'}
                          </span>
                        </td>
                        <td className="p-3.5 font-semibold text-slate-800 dark:text-slate-200">
                          {r.status}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        ))}

      {/* Claims */}
      {activeTab === 'claims' &&
        (isLoading ? (
          <TableRowSkeleton columns={5} rows={5} />
        ) : (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400">
                  <tr>
                    <th className="p-3.5 font-semibold">Claim Ref</th>
                    <th className="p-3.5 font-semibold">Item</th>
                    <th className="p-3.5 font-semibold">Claimant</th>
                    <th className="p-3.5 font-semibold">Status</th>
                    <th className="p-3.5 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {claims.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="p-8 text-center text-slate-500">
                        No ownership claims filed yet.
                      </td>
                    </tr>
                  ) : (
                    claims.map((c) => (
                      <tr key={c.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/40">
                        <td className="p-3.5 font-mono font-semibold text-brandTeal-700 dark:text-brandTeal-400">
                          {c.referenceNumber}
                        </td>
                        <td className="p-3.5 font-semibold text-slate-900 dark:text-white">
                          {c.itemTitle}
                        </td>
                        <td className="p-3.5 text-slate-700 dark:text-slate-300">
                          {c.claimant?.name} ({c.claimant?.email})
                        </td>
                        <td className="p-3.5 font-semibold">{c.status}</td>
                        <td className="p-3.5 text-right space-x-1 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => setSelectedClaim(c)}
                            className="px-2.5 py-1 rounded-md text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                          >
                            <Eye className="w-3.5 h-3.5 inline mr-1" /> Proof
                          </button>
                          {(c.status === 'PENDING' || c.status === 'UNDER_REVIEW') && (
                            <>
                              <button
                                type="button"
                                onClick={() => void handleClaimDecision(c.id, 'APPROVED')}
                                className="px-2.5 py-1 rounded-md text-xs font-semibold bg-emerald-700 text-white hover:bg-emerald-800"
                              >
                                Approve
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleClaimDecision(c.id, 'REJECTED')}
                                className="px-2.5 py-1 rounded-md text-xs font-semibold bg-rose-600 text-white hover:bg-rose-700"
                              >
                                Reject
                              </button>
                            </>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        ))}

      {/* Campuses & Locations */}
      {activeTab === 'campuses' && (
        <div className="space-y-4">
          <div className="flex flex-wrap justify-between items-center gap-2">
            <h2 className="font-bold text-sm text-slate-900 dark:text-white">
              Campuses &amp; Custody Desks
            </h2>
            <div className="flex gap-2">
              <Button type="button" size="sm" variant="primary" onClick={() => setAddCampusOpen(true)} className="text-xs">
                Add Campus
              </Button>
              <Button type="button" size="sm" variant="outline" onClick={() => setAddLocationOpen(true)} className="text-xs">
                Add Location
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {campuses.map((camp) => (
              <div
                key={camp.id}
                className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3 text-xs"
              >
                <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
                  <div>
                    <h3 className="font-bold text-slate-900 dark:text-white">{camp.name}</h3>
                    <p className="text-[11px] text-slate-500 font-mono">Code: {camp.code}</p>
                  </div>
                  <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-brandTeal-50 text-brandTeal-800 dark:bg-brandTeal-950 dark:text-brandTeal-300">
                    {camp.locations?.length || 0} Locations
                  </span>
                </div>
                <div className="space-y-1 text-slate-600 dark:text-slate-300">
                  <p>
                    <strong>Primary Desk:</strong> {camp.lostFoundDeskRoom}
                  </p>
                  <p>
                    <strong>Hours:</strong> {camp.operatingHours}
                  </p>
                  <p>
                    <strong>Contact:</strong> {camp.contactEmail}
                  </p>
                </div>
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                  <p className="font-semibold text-slate-800 dark:text-slate-200 mb-1.5">Locations:</p>
                  <div className="flex flex-wrap gap-1.5">
                    {camp.locations?.map((loc: any) => (
                      <span
                        key={loc.id}
                        className="px-2 py-0.5 rounded-md text-[11px] bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
                      >
                        {loc.name} ({loc.building})
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Moderation (Reported Messages) */}
      {activeTab === 'moderation' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400">
                <tr>
                  <th className="p-3.5 font-semibold">Reported By</th>
                  <th className="p-3.5 font-semibold">Reason</th>
                  <th className="p-3.5 font-semibold">Excerpt</th>
                  <th className="p-3.5 font-semibold">Status</th>
                  <th className="p-3.5 font-semibold">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {reportedMessages.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="p-8 text-center text-slate-500">
                      No reported messages in your institution.
                    </td>
                  </tr>
                ) : (
                  reportedMessages.map((m) => (
                    <tr key={m.id}>
                      <td className="p-3.5 font-medium text-slate-900 dark:text-white">
                        {m.reporter?.name || m.reporterId}
                      </td>
                      <td className="p-3.5 text-slate-700 dark:text-slate-300">{m.reason}</td>
                      <td className="p-3.5 text-slate-500 max-w-xs truncate">
                        {m.message?.content || '—'}
                      </td>
                      <td className="p-3.5 font-semibold">{m.status}</td>
                      <td className="p-3.5 text-slate-500">
                        {new Date(m.createdAt).toLocaleDateString()}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Audit History */}
      {activeTab === 'audit' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400">
                <tr>
                  <th className="p-3.5 font-semibold">Action</th>
                  <th className="p-3.5 font-semibold">Actor</th>
                  <th className="p-3.5 font-semibold">Resource</th>
                  <th className="p-3.5 font-semibold">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {auditLogs.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="p-8 text-center text-slate-500">
                      No institutional audit logs recorded yet.
                    </td>
                  </tr>
                ) : (
                  auditLogs.map((log) => (
                    <tr key={log.id}>
                      <td className="p-3.5 font-mono font-semibold text-slate-900 dark:text-white">
                        {log.action}
                      </td>
                      <td className="p-3.5 text-slate-600 dark:text-slate-300">
                        {log.actor?.name || 'System'} ({log.actor?.email || '—'})
                      </td>
                      <td className="p-3.5 text-slate-500">{log.resourceType}</td>
                      <td className="p-3.5 font-mono text-slate-500">
                        {new Date(log.timestamp).toLocaleString()}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Institution Settings */}
      {activeTab === 'settings' && (
        <form
          onSubmit={handleSaveSettings}
          className="max-w-xl rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 text-xs"
        >
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            Institution Contact &amp; Desk Settings
          </h2>
          <Input
            label="Official Contact Email"
            type="email"
            value={contactEmail}
            onChange={(e) => setContactEmail(e.target.value)}
            placeholder="lostfound@university.edu"
          />
          <Input
            label="Campus Desk Phone"
            value={contactPhone}
            onChange={(e) => setContactPhone(e.target.value)}
            placeholder="Optional office number"
          />
          <Input
            label="Campus Street Address"
            value={collegeAddress}
            onChange={(e) => setCollegeAddress(e.target.value)}
          />
          <Input
            label="Institution Website"
            type="url"
            value={collegeWebsite}
            onChange={(e) => setCollegeWebsite(e.target.value)}
            placeholder="https://university.edu"
          />
          <Button type="submit" size="sm" variant="primary" isLoading={savingSettings}>
            Save Institution Settings
          </Button>
        </form>
      )}

      {/* Claim Evidence Review Modal */}
      {selectedClaim && (
        <Modal
          isOpen={true}
          onClose={() => setSelectedClaim(null)}
          title={`Ownership Evidence — ${selectedClaim.referenceNumber}`}
          description={`Claimant: ${selectedClaim.claimant?.name} · Item: ${selectedClaim.itemTitle}`}
          maxWidth="md"
        >
          <div className="space-y-4 text-xs">
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2">
              <p className="font-semibold text-slate-900 dark:text-white">
                Decrypted Proof Submission
              </p>
              <pre className="whitespace-pre-wrap font-mono text-[11px] text-slate-700 dark:text-slate-300 overflow-x-auto">
                {selectedClaim.evidence
                  ? JSON.stringify(selectedClaim.evidence, null, 2)
                  : selectedClaim.additionalProofNotes || 'No structured evidence attached.'}
              </pre>
            </div>
            {(selectedClaim.status === 'PENDING' || selectedClaim.status === 'UNDER_REVIEW') && (
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <Button
                  type="button"
                  size="sm"
                  variant="destructive"
                  onClick={() => void handleClaimDecision(selectedClaim.id, 'REJECTED')}
                >
                  Reject Claim
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="primary"
                  onClick={() => void handleClaimDecision(selectedClaim.id, 'APPROVED')}
                >
                  Approve Claim
                </Button>
              </div>
            )}
          </div>
        </Modal>
      )}

      {/* Verify Return Modal */}
      <Modal
        isOpen={handoverModalOpen}
        onClose={() => setHandoverModalOpen(false)}
        title="Verify In-Person Item Return"
        description="Enter the claimant's 6-digit single-use handover code and claim reference."
        maxWidth="md"
      >
        <form onSubmit={handleConfirmHandover} className="space-y-4 text-xs">
          <Input
            label="6-Digit Handover Verification Code *"
            placeholder="e.g. 849201"
            value={handoverCode}
            onChange={(e) => setHandoverCode(e.target.value.replace(/[^0-9]/g, '').slice(0, 6))}
            required
          />
          <Input
            label="Claim Reference Number *"
            placeholder="e.g. CLM-2026-..."
            value={handoverClaimInput}
            onChange={(e) => setHandoverClaimInput(e.target.value)}
            required
          />
          <Input
            label="Custody Desk Officer Notes"
            placeholder="e.g. Verified student ID at main desk"
            value={handoverNotes}
            onChange={(e) => setHandoverNotes(e.target.value)}
          />
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
            <Button size="sm" variant="outline" type="button" onClick={() => setHandoverModalOpen(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              variant="primary"
              type="submit"
              isLoading={isVerifyingHandover}
              disabled={isVerifyingHandover || handoverCode.trim().length !== 6}
            >
              Confirm Return
            </Button>
          </div>
        </form>
      </Modal>

      {/* Add Campus Modal */}
      <Modal
        isOpen={addCampusOpen}
        onClose={() => setAddCampusOpen(false)}
        title="Add Campus"
        description="Configure an additional campus site and custody desk."
        maxWidth="md"
      >
        <form onSubmit={handleAddCampus} className="space-y-3 text-xs">
          <Input label="Campus Name *" placeholder="North Campus" value={campusName} onChange={(e) => setCampusName(e.target.value)} required />
          <Input label="Campus Code *" placeholder="NORTH" value={campusCode} onChange={(e) => setCampusCode(e.target.value)} required />
          <Input label="Address Label *" placeholder="Plot 16, Knowledge Park II" value={addressLabel} onChange={(e) => setAddressLabel(e.target.value)} required />
          <Input label="Custody Desk Room" placeholder="Student Center Room 102" value={deskRoom} onChange={(e) => setDeskRoom(e.target.value)} />
          <div className="flex justify-end gap-2 pt-2">
            <Button size="sm" variant="outline" type="button" onClick={() => setAddCampusOpen(false)}>Cancel</Button>
            <Button size="sm" variant="primary" type="submit">Create Campus</Button>
          </div>
        </form>
      </Modal>

      {/* Add Location Modal */}
      <Modal
        isOpen={addLocationOpen}
        onClose={() => setAddLocationOpen(false)}
        title="Add Campus Location"
        description="Add a building or drop-off desk under an existing campus."
        maxWidth="md"
      >
        <form onSubmit={handleAddLocation} className="space-y-3 text-xs">
          <div>
            <label htmlFor="select-campus" className="block font-semibold mb-1">
              Select Campus *
            </label>
            <select
              id="select-campus"
              value={selectedCampusId}
              onChange={(e) => setSelectedCampusId(e.target.value)}
              className="w-full p-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
            >
              <option value="">Choose campus...</option>
              {campuses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.code})
                </option>
              ))}
            </select>
          </div>
          <Input label="Location Name *" placeholder="Central Library Desk" value={locName} onChange={(e) => setLocName(e.target.value)} required />
          <Input label="Building *" placeholder="Main Academic Block" value={locBuilding} onChange={(e) => setLocBuilding(e.target.value)} required />
          <div className="flex justify-end gap-2 pt-2">
            <Button size="sm" variant="outline" type="button" onClick={() => setAddLocationOpen(false)}>Cancel</Button>
            <Button size="sm" variant="primary" type="submit" disabled={!selectedCampusId}>Add Location</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
