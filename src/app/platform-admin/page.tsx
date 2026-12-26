'use client';

import React, { useState, useEffect, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import {
  AdminSidebar,
  PlatformAdminSection,
  NAV_ITEMS,
} from '@/components/platform-admin/AdminSidebar';
import { OverviewSection } from '@/components/platform-admin/OverviewSection';
import { CollegesSection } from '@/components/platform-admin/CollegesSection';
import { ApplicationsSection } from '@/components/platform-admin/ApplicationsSection';
import { AdminsSection } from '@/components/platform-admin/AdminsSection';
import { StudentsSection } from '@/components/platform-admin/StudentsSection';
import { ReportsSection } from '@/components/platform-admin/ReportsSection';
import { ClaimsSection } from '@/components/platform-admin/ClaimsSection';
import { MatchingSection } from '@/components/platform-admin/MatchingSection';
import { AnnouncementsSection } from '@/components/platform-admin/AnnouncementsSection';
import { ModerationSection } from '@/components/platform-admin/ModerationSection';
import { AnalyticsSection } from '@/components/platform-admin/AnalyticsSection';
import { InfrastructureSection } from '@/components/platform-admin/InfrastructureSection';
import { AuditLogsSection } from '@/components/platform-admin/AuditLogsSection';
import { SecuritySection } from '@/components/platform-admin/SecuritySection';
import { SettingsSection } from '@/components/platform-admin/SettingsSection';
import { ShieldAlert, Globe2, RefreshCw, ChevronRight } from 'lucide-react';
import Link from 'next/link';

function PlatformAdminContent() {
  const searchParams = useSearchParams();
  const { user, role, serverAuthenticated, login } = useAuth();
  const { error, success } = useToast();

  const [activeSection, setActiveSection] = useState<PlatformAdminSection>('overview');
  const [overviewData, setOverviewData] = useState<any>(null);
  const [isLoadingOverview, setIsLoadingOverview] = useState(true);
  const [pendingAppsCount, setPendingAppsCount] = useState(0);
  const [isAuthenticating, setIsAuthenticating] = useState(false);

  useEffect(() => {
    const tab = searchParams.get('tab') as PlatformAdminSection;
    if (tab && NAV_ITEMS.some((n) => n.id === tab)) {
      setActiveSection(tab);
    }
  }, [searchParams]);

  const handleSelectSection = (section: PlatformAdminSection) => {
    setActiveSection(section);
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      params.set('tab', section);
      window.history.pushState(null, '', `?${params.toString()}`);
    }
  };

  const loadOverview = async () => {
    setIsLoadingOverview(true);
    try {
      const res = await fetch('/api/platform-admin/overview');
      const data = await res.json();
      if (data.success || data.summary) {
        setOverviewData(data);
      }
    } catch (err: any) {
      console.error('Error fetching overview', err);
    } finally {
      setIsLoadingOverview(false);
    }
  };

  const loadPendingApplications = async () => {
    try {
      const res = await fetch('/api/platform-admin/applications?status=PENDING');
      const data = await res.json();
      if (data.success && data.applications) {
        setPendingAppsCount(data.applications.length);
      }
    } catch {}
  };

  useEffect(() => {
    if (serverAuthenticated && role === 'platform_admin') {
      loadOverview();
      loadPendingApplications();
    }
  }, [serverAuthenticated, role]);

  // Auth Guard: Genuine Server Session Required
  if (!serverAuthenticated) {
    return (
      <div className="container mx-auto px-4 py-16 max-w-lg text-center space-y-4">
        <div className="w-16 h-16 mx-auto rounded-2xl bg-amber-100 text-amber-600 dark:bg-amber-950/60 flex items-center justify-center">
          <ShieldAlert className="w-8 h-8" />
        </div>
        <h1 className="text-xl font-black text-slate-900 dark:text-white">
          Platform Administrator Session Required
        </h1>
        <p className="text-xs text-slate-500 leading-relaxed">
          Accessing the Super Admin Command Center, provisioning institution tenants, and managing federation
          infrastructure requires an authenticated <code className="font-mono font-bold text-purple-600">PLATFORM_ADMIN</code> server session.
          Demo simulation mode cannot perform live database modifications.
        </p>

        <div className="pt-3 flex flex-col sm:flex-row gap-2 justify-center">
          <Link
            href="/platform-admin/login"
            className="px-5 py-2.5 rounded-lg text-xs font-semibold bg-brandTeal-700 text-white hover:bg-brandTeal-800 transition-colors"
          >
            Sign In with Administrator Credentials
          </Link>
          <Link
            href="/"
            className="px-4 py-2.5 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 transition-colors"
          >
            Return to Home
          </Link>
        </div>
      </div>
    );
  }

  if (role !== 'platform_admin') {
    const returnDestination = role === 'college_admin' || role === 'college_moderator' ? '/college-admin' : '/dashboard';
    const returnLabel = role === 'college_admin' || role === 'college_moderator' ? 'Return to College Administration' : 'Return to Student Dashboard';

    return (
      <div className="container mx-auto px-4 py-16 max-w-lg text-center space-y-5">
        <div className="w-16 h-16 mx-auto rounded-2xl bg-rose-100 text-rose-600 dark:bg-rose-950/60 flex items-center justify-center shadow-sm">
          <ShieldAlert className="w-8 h-8" />
        </div>
        <div className="space-y-2">
          <h1 className="text-xl font-black text-slate-900 dark:text-white">
            Access Denied: Platform Administrator Only
          </h1>
          <p className="text-xs text-slate-500 leading-relaxed">
            You are currently authenticated as <strong className="text-slate-800 dark:text-slate-200">{user?.name || user?.email}</strong> with role{' '}
            <code className="font-mono font-bold text-rose-600 uppercase">{role}</code>.
            Institutional students and college staff are strictly isolated from platform-wide governance.
          </p>
        </div>

        <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 text-left text-xs space-y-2">
          <p className="font-bold text-slate-700 dark:text-slate-300">Authorized Access Control Policy:</p>
          <ul className="list-disc list-inside space-y-1 text-slate-500 text-[11px]">
            <li>Students may access only their enrolled university dashboard and reports.</li>
            <li>College administrators manage only their assigned institution.</li>
            <li>Platform administrator privileges require explicit offline CLI authorization.</li>
          </ul>
        </div>

        <div className="pt-2">
          <Link
            href={returnDestination}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-bold bg-brandTeal-700 text-white hover:bg-brandTeal-800 transition-colors shadow-sm"
          >
            <span>{returnLabel}</span>
            <ChevronRight className="w-4 h-4" />
          </Link>
        </div>
      </div>
    );
  }

  const currentNav = NAV_ITEMS.find((n) => n.id === activeSection);

  return (
    <div className="container mx-auto px-4 sm:px-6 py-6 space-y-6 max-w-7xl">
      {user && !user.mfaEnabled && (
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
                Enroll an authenticator app in your profile security settings to keep platform administration controls unlocked.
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

      {/* Top Header */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-card flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-xl bg-brandTeal-700 text-white flex items-center justify-center font-bold shrink-0">
            <Globe2 className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white tracking-tight">
                Platform Administration
              </h1>
              <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-brandTeal-50 text-brandTeal-800 dark:bg-brandTeal-950 dark:text-brandTeal-300 border border-brandTeal-200 dark:border-brandTeal-900">
                PLATFORM_ADMIN
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Multi-College Governance, Institutional Verification &amp; Serverless Operations
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 self-end md:self-auto text-xs">
          <span className="text-slate-400 font-mono hidden sm:inline">
            Logged in as: <strong>{user?.email}</strong>
          </span>
          <button
            onClick={() => {
              loadOverview();
              loadPendingApplications();
            }}
            className="p-2 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
            title="Refresh All Telemetry"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Main Body: 17-Section Sidebar + Active Content Panel */}
      <div className="flex flex-col md:flex-row gap-6 items-start">
        <AdminSidebar
          currentSection={activeSection}
          onSelectSection={handleSelectSection}
          pendingApplicationsCount={pendingAppsCount}
        />

        <section className="flex-1 w-full min-w-0 space-y-4" aria-label="Platform administration content">
          {/* Breadcrumbs */}
          <div className="flex items-center gap-2 text-xs text-slate-500 px-1">
            <Link href="/dashboard" className="hover:text-slate-900 dark:hover:text-white transition-colors">
              Platform
            </Link>
            <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
            <span className="font-semibold text-brandTeal-700 dark:text-brandTeal-400">Admin</span>
            <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
            <span className="font-bold text-slate-900 dark:text-white">
              {currentNav?.label || activeSection}
            </span>
          </div>

          {activeSection === 'overview' && (
            <OverviewSection
              overviewData={overviewData}
              isLoading={isLoadingOverview}
              onRefresh={loadOverview}
              onNavigateSection={handleSelectSection}
            />
          )}

          {activeSection === 'colleges' && <CollegesSection initialAddOpen={false} />}

          {activeSection === 'add-college' && <CollegesSection initialAddOpen={true} />}

          {activeSection === 'applications' && <ApplicationsSection />}

          {activeSection === 'admins' && <AdminsSection />}

          {activeSection === 'students' && <StudentsSection />}

          {activeSection === 'reports' && <ReportsSection />}

          {activeSection === 'matching' && <MatchingSection />}

          {activeSection === 'claims' && <ClaimsSection />}

          {activeSection === 'moderation' && <ModerationSection />}

          {(activeSection === 'notifications' || (activeSection as any) === 'announcements') && (
            <AnnouncementsSection />
          )}

          {activeSection === 'analytics' && (
            <AnalyticsSection overviewData={overviewData} />
          )}

          {activeSection === 'infrastructure' && <InfrastructureSection />}

          {activeSection === 'workers' && <MatchingSection />}

          {activeSection === 'audit' && <AuditLogsSection />}

          {activeSection === 'security' && <SecuritySection />}

          {activeSection === 'settings' && <SettingsSection />}
        </section>
      </div>
    </div>
  );
}

export default function PlatformAdminPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-slate-400">Loading Command Center...</div>}>
      <PlatformAdminContent />
    </Suspense>
  );
}
