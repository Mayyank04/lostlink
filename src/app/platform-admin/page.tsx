'use client';

import React, { useState, useEffect, useCallback, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import {
  PlatformAdminSection,
  NAV_ITEMS,
} from '@/components/platform-admin/AdminSidebar';
import { PlatformAdminShell } from '@/components/platform-admin/PlatformAdminShell';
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
import { AdminReauthModal } from '@/components/admin/AdminReauthModal';
import { Button, buttonVariants } from '@/components/ui/Button';
import { cn } from '@/lib/utils';
import { LostLinkLogo } from '@/components/brand/LostLinkLogo';
import { ShieldAlert, ChevronRight } from 'lucide-react';

function PlatformAdminContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, role, serverAuthenticated, isLoadingSession, logout } = useAuth();

  const [activeSection, setActiveSection] = useState<PlatformAdminSection>('overview');
  const [overviewData, setOverviewData] = useState<Record<string, unknown> | null>(null);
  const [isLoadingOverview, setIsLoadingOverview] = useState(true);
  const [pendingAppsCount, setPendingAppsCount] = useState(0);
  const [pendingModerationCount, setPendingModerationCount] = useState(0);
  const [sudoVerified, setSudoVerified] = useState(false);
  const [reauthOpen, setReauthOpen] = useState(false);

  useEffect(() => {
    const tab = searchParams.get('tab') as PlatformAdminSection | null;
    if (tab && (NAV_ITEMS.some((n) => n.id === tab) || tab === 'workers')) {
      setActiveSection(tab);
    }
  }, [searchParams]);

  const handleSelectSection = useCallback((section: PlatformAdminSection) => {
    setActiveSection(section);
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      params.set('tab', section);
      window.history.pushState(null, '', `?${params.toString()}`);
    }
  }, []);

  const loadSudoStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/reauthenticate', { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json();
      setSudoVerified(Boolean(data.sudoActive));
    } catch {
      // ignore non-fatal check
    }
  }, []);

  const loadOverview = useCallback(async () => {
    setIsLoadingOverview(true);
    try {
      const res = await fetch('/api/platform-admin/overview', { cache: 'no-store' });
      const data = await res.json();
      if (data.success || data.summary) {
        setOverviewData(data);
        setPendingAppsCount(data.summary?.pendingApplications ?? 0);
        setPendingModerationCount(data.summary?.pendingMessageReports ?? 0);
      }
    } catch {
      // keep previous state on transient network failure
    } finally {
      setIsLoadingOverview(false);
    }
  }, []);

  useEffect(() => {
    if (serverAuthenticated && role === 'platform_admin') {
      void loadOverview();
      void loadSudoStatus();
    }
  }, [serverAuthenticated, role, loadOverview, loadSudoStatus]);

  const handleSignOut = async () => {
    await logout();
    router.replace('/platform-admin/login');
  };

  if (isLoadingSession) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--ll-bg)] text-[var(--ll-ink-muted)] text-[14px]">
        Verifying platform administrator session...
      </div>
    );
  }

  if (!serverAuthenticated) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[var(--ll-bg)] px-4 py-16">
        <div className="w-full max-w-md rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] p-7 sm:p-8 text-center space-y-5">
          <div className="flex justify-center">
            <LostLinkLogo variant="wordmark" size="sm" />
          </div>
          <div className="w-14 h-14 mx-auto rounded-2xl bg-[var(--ll-warning-bg)] text-[var(--ll-warning)] flex items-center justify-center">
            <ShieldAlert className="w-7 h-7" aria-hidden="true" />
          </div>
          <div className="space-y-2">
            <h1 className="font-display text-[22px] font-extrabold text-[var(--ll-ink)] tracking-[-0.02em]">
              Platform administrator session required
            </h1>
            <p className="text-[14px] text-[var(--ll-ink-muted)] leading-relaxed">
              Managing university tenants, domain approvals, and platform configuration requires an authenticated{' '}
              <code className="font-mono font-semibold text-[var(--ll-ink)]">PLATFORM_ADMIN</code> session.
            </p>
          </div>
          <div className="pt-2 flex flex-col sm:flex-row gap-2.5 justify-center">
            <Link
              href="/platform-admin/login"
              className={cn(buttonVariants({ variant: 'primary', size: 'md' }), 'w-full sm:w-auto')}
            >
              Sign in as platform admin
            </Link>
            <Link
              href="/"
              className={cn(buttonVariants({ variant: 'outline', size: 'md' }), 'w-full sm:w-auto')}
            >
              Return home
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (role !== 'platform_admin') {
    const isStaff =
      role === 'college_admin' ||
      role === 'college_moderator' ||
      role === 'campus_security';
    const returnDestination = isStaff ? '/college-admin' : '/dashboard';
    const returnLabel = isStaff ? 'Open university console' : 'Return to student workspace';

    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[var(--ll-bg)] px-4 py-16">
        <div className="w-full max-w-lg rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] p-7 sm:p-8 text-center space-y-5">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-[var(--ll-danger-bg)] text-[var(--ll-danger)] flex items-center justify-center">
            <ShieldAlert className="w-7 h-7" aria-hidden="true" />
          </div>
          <div className="space-y-2">
            <h1 className="font-display text-[22px] font-extrabold text-[var(--ll-ink)] tracking-[-0.02em]">
              Access restricted to platform administrators
            </h1>
            <p className="text-[14px] text-[var(--ll-ink-muted)] leading-relaxed">
              You are signed in as <strong className="text-[var(--ll-ink)]">{user?.name || user?.email}</strong> with role{' '}
              <code className="font-mono font-semibold text-[var(--ll-danger)] uppercase">{role}</code>.
              Students and university staff are strictly isolated from platform-wide governance.
            </p>
          </div>
          <div className="p-4 rounded-xl bg-[var(--ll-surface-subtle)] border border-[var(--ll-border)] text-left text-[13px] space-y-1.5">
            <p className="font-semibold text-[var(--ll-ink)]">Access control boundaries:</p>
            <ul className="list-disc list-inside space-y-1 text-[var(--ll-ink-muted)]">
              <li>Students access only their verified university workspace and own claims.</li>
              <li>University staff operate strictly within their assigned campus membership.</li>
              <li>Platform administrator accounts are provisioned exclusively via offline CLI.</li>
            </ul>
          </div>
          <div className="pt-1">
            <Link
              href={returnDestination}
              className={buttonVariants({ variant: 'primary', size: 'md' })}
            >
              {returnLabel}
              <ChevronRight className="w-4 h-4 ml-1" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <>
      <PlatformAdminShell
        currentSection={activeSection}
        onSelectSection={handleSelectSection}
        pendingApplicationsCount={pendingAppsCount}
        pendingModerationCount={pendingModerationCount}
        userEmail={user?.email || ''}
        mfaEnabled={Boolean(user?.mfaEnabled)}
        sudoVerified={sudoVerified}
        onOpenReauth={() => setReauthOpen(true)}
        onRefresh={() => {
          void loadOverview();
          void loadSudoStatus();
        }}
        onSignOut={() => void handleSignOut()}
        isRefreshing={isLoadingOverview}
      >
        {activeSection === 'overview' && (
          <OverviewSection
            overviewData={overviewData}
            isLoading={isLoadingOverview}
            onRefresh={() => void loadOverview()}
            onNavigateSection={handleSelectSection}
          />
        )}

        {activeSection === 'colleges' && (
          <CollegesSection initialAddOpen={false} mfaEnabled={Boolean(user?.mfaEnabled)} />
        )}

        {activeSection === 'add-college' && (
          <CollegesSection initialAddOpen={true} mfaEnabled={Boolean(user?.mfaEnabled)} />
        )}

        {activeSection === 'applications' && <ApplicationsSection />}

        {activeSection === 'admins' && (
          <AdminsSection mfaEnabled={Boolean(user?.mfaEnabled)} />
        )}

        {activeSection === 'students' && (
          <StudentsSection mfaEnabled={Boolean(user?.mfaEnabled)} />
        )}

        {activeSection === 'reports' && <ReportsSection />}

        {(activeSection === 'matching' || activeSection === 'workers') && <MatchingSection />}

        {activeSection === 'claims' && <ClaimsSection />}

        {activeSection === 'moderation' && <ModerationSection />}

        {activeSection === 'notifications' && <AnnouncementsSection />}

        {activeSection === 'analytics' && <AnalyticsSection overviewData={overviewData} />}

        {activeSection === 'infrastructure' && <InfrastructureSection />}

        {activeSection === 'audit' && <AuditLogsSection />}

        {activeSection === 'security' && (
          <SecuritySection
            sudoVerified={sudoVerified}
            onOpenReauth={() => setReauthOpen(true)}
          />
        )}

        {activeSection === 'settings' && (
          <SettingsSection mfaEnabled={Boolean(user?.mfaEnabled)} />
        )}
      </PlatformAdminShell>

      <AdminReauthModal
        isOpen={reauthOpen}
        onClose={() => setReauthOpen(false)}
        onVerified={() => setSudoVerified(true)}
        mfaEnabled={Boolean(user?.mfaEnabled)}
        actionDescription="activate a 15-minute verified administrator session"
      />
    </>
  );
}

export default function PlatformAdminPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-[var(--ll-bg)] text-[var(--ll-ink-muted)] text-[14px]">
          Loading Platform Governance...
        </div>
      }
    >
      <PlatformAdminContent />
    </Suspense>
  );
}
