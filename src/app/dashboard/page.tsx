'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { ItemReport } from '@/types/report';
import { MatchResult } from '@/types/match';
import { ClaimRequest } from '@/types/claim';
import { ReportService, MatchingService, ClaimService } from '@/lib/services/api';
import { StatCard } from '@/components/analytics/StatCard';
import { StatusBadge } from '@/components/common/StatusBadge';
import { MatchScore } from '@/components/matching/MatchScore';
import { EmptyState } from '@/components/common/EmptyState';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { Button } from '@/components/ui/Button';
import { DashboardStatsSkeleton, TableRowSkeleton } from '@/components/common/LoadingSkeleton';
import { formatDate } from '@/lib/utils';
import {
  PlusCircle,
  FileText,
  Target,
  ShieldCheck,
  CheckCircle2,
  Clock,
  ArrowRight,
  School,
  Search,
  Bell,
  User as UserIcon,
  LogOut,
  FolderOpen,
  GraduationCap,
} from 'lucide-react';

export default function StudentDashboardPage() {
  const router = useRouter();
  const { user, activeCollege, logout, serverAuthenticated, isDemoMode, isLoadingSession } =
    useAuth();
  const { success, error } = useToast();

  const [myReports, setMyReports] = useState<ItemReport[]>([]);
  const [suggestedMatches, setSuggestedMatches] = useState<MatchResult[]>([]);
  const [pendingClaims, setPendingClaims] = useState<ClaimRequest[]>([]);
  const [returnedCount, setReturnedCount] = useState<number>(0);
  const [isLoading, setIsLoading] = useState(true);
  const [closingReportId, setClosingReportId] = useState<string | null>(null);
  const [isClosing, setIsClosing] = useState(false);

  useEffect(() => {
    if (!isLoadingSession && !user && !serverAuthenticated && !isDemoMode) {
      router.replace('/login');
    }
  }, [isLoadingSession, user, serverAuthenticated, isDemoMode, router]);

  const isMembershipPendingOrBlocked = Boolean(
    user &&
      !isDemoMode &&
      user.role === 'student' &&
      user.membershipStatus &&
      user.membershipStatus !== 'VERIFIED'
  );

  const loadDashboardData = useCallback(async () => {
    if (!user) return;
    if (isMembershipPendingOrBlocked) {
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    try {
      const [userReports, allMatches, claims] = await Promise.all([
        ReportService.getMyReports(),
        MatchingService.getAllMatches(activeCollege.id || undefined),
        ClaimService.getClaims({ claimantId: user.id }),
      ]);

      setMyReports(userReports);
      const myLostIds = new Set(
        userReports.filter((r) => r.type === 'lost').map((r) => r.id)
      );
      const userMatches = allMatches.filter((m) => myLostIds.has(m.lostReportId));
      setSuggestedMatches(userMatches.slice(0, 4));
      setPendingClaims(claims.filter((c) => c.status !== 'completed' && c.status !== 'rejected'));
      setReturnedCount(userReports.filter((r) => r.status === 'returned').length);
    } catch {
      // keep existing state
    } finally {
      setIsLoading(false);
    }
  }, [user, activeCollege.id, isMembershipPendingOrBlocked]);

  useEffect(() => {
    void loadDashboardData();
  }, [loadDashboardData]);

  const lostCount = myReports.filter((r) => r.type === 'lost').length;
  const foundCount = myReports.filter((r) => r.type === 'found').length;

  const confirmCloseReport = async () => {
    if (!closingReportId) return;
    setIsClosing(true);
    try {
      await ReportService.updateReport(closingReportId, { status: 'closed' });
      success('Report Closed', 'Your report has been marked closed.');
      setClosingReportId(null);
      await loadDashboardData();
    } catch (err: unknown) {
      error('Unable to Close Report', err instanceof Error ? err.message : 'Please try again.');
    } finally {
      setIsClosing(false);
    }
  };

  const academicDetails = [
    user?.studentProfile?.course,
    user?.studentProfile?.department || user?.department,
    user?.studentProfile?.batch ? `Batch ${user.studentProfile.batch}` : null,
    user?.studentProfile?.currentYear ? `Year ${user.studentProfile.currentYear}` : null,
    user?.studentProfile?.section ? `Section ${user.studentProfile.section}` : null,
    user?.studentProfile?.studentIdNumber || user?.studentIdNumber
      ? `ID: ${user?.studentProfile?.studentIdNumber || user?.studentIdNumber}`
      : null,
  ].filter(Boolean);

  if (isMembershipPendingOrBlocked && user) {
    return (
      <div className="container mx-auto px-4 sm:px-6 py-14 max-w-2xl">
        <div className="rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] p-7 sm:p-9 space-y-5">
          <div className="w-12 h-12 rounded-2xl bg-[var(--ll-warning-bg)] text-[var(--ll-warning)] flex items-center justify-center">
            <Clock className="w-6 h-6" aria-hidden="true" />
          </div>
          <div className="space-y-2">
            <h1 className="font-display text-[26px] font-extrabold text-[var(--ll-ink)] tracking-[-0.02em]">
              {user.membershipStatus === 'PENDING'
                ? 'Your campus membership is under review'
                : 'Campus membership unavailable'}
            </h1>
            <p className="text-[15px] text-[var(--ll-ink-muted)] leading-relaxed">
              {user.membershipStatus === 'PENDING'
                ? 'Private campus reports, claims, and messaging open as soon as a university administrator verifies your enrollment details.'
                : 'Your campus membership is currently declined or suspended. Contact campus support for help.'}
            </p>
          </div>
          <div className="flex flex-wrap gap-3 pt-1">
            <Link
              href="/onboarding/student"
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-5 py-2.5 rounded-xl bg-[#163D30] hover:bg-[#102F25] text-white dark:bg-[#DAF69A] dark:hover:bg-[#E7FCA8] dark:text-[#102F25] text-[14px] font-semibold transition-colors"
            >
              View membership status
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Link>
            <Link
              href="/contact"
              className="inline-flex items-center justify-center min-h-[44px] px-5 py-2.5 rounded-xl border border-[var(--ll-border-strong)] bg-[var(--ll-surface)] hover:bg-[var(--ll-surface-subtle)] text-[var(--ll-ink)] text-[14px] font-semibold transition-colors"
            >
              Contact support
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="container mx-auto px-4 sm:px-6 py-8 space-y-8 max-w-6xl">
      {user && !user.isOnboarded && !user.studentProfile?.isOnboardingDone && (
        <div className="rounded-2xl border border-amber-200 dark:border-amber-800/60 bg-amber-50/60 dark:bg-amber-950/20 p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-900/60 text-amber-800 dark:text-amber-200 flex items-center justify-center shrink-0">
              <GraduationCap className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Complete Your Student Profile
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Add your academic program and student ID to speed up custody desk verification.
              </p>
            </div>
          </div>
          <Link href="/onboarding/student">
            <Button type="button" size="sm" variant="primary" className="text-xs whitespace-nowrap">
              Complete Profile <ArrowRight className="w-3.5 h-3.5 ml-1" />
            </Button>
          </Link>
        </div>
      )}

      {/* Header Card */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
        <div className="flex items-center gap-4 min-w-0">
          <div className="w-16 h-16 rounded-2xl bg-brandTeal-700 text-white flex items-center justify-center font-display font-extrabold text-2xl overflow-hidden shrink-0">
            {user?.avatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={user.avatarUrl} alt={user.name} className="w-full h-full object-cover" />
            ) : (
              user?.name?.charAt(0).toUpperCase() || 'U'
            )}
          </div>
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
                Welcome back, {user?.name?.split(' ')[0] || 'Student'}
              </h1>
              {user?.isVerified && (
                <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900">
                  Verified Student
                </span>
              )}
            </div>
            {activeCollege?.id && (
              <p className="text-xs text-slate-700 dark:text-slate-300 font-medium">
                {activeCollege.name}
              </p>
            )}
            {academicDetails.length > 0 && (
              <div className="text-xs text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                {academicDetails.map((detail, idx) => (
                  <React.Fragment key={idx}>
                    {idx > 0 && <span aria-hidden="true">·</span>}
                    <span>{detail}</span>
                  </React.Fragment>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2.5 w-full md:w-auto shrink-0">
          <Link
            href="/report/lost"
            className="flex-1 md:flex-none inline-flex items-center justify-center h-10 px-4 rounded-lg text-xs font-semibold border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300 dark:hover:bg-amber-950/60 transition-colors whitespace-nowrap"
          >
            Report Lost
          </Link>
          <Link
            href="/report/found"
            className="flex-1 md:flex-none inline-flex items-center justify-center h-10 px-4 rounded-lg text-xs font-semibold bg-emerald-700 hover:bg-emerald-800 text-white transition-colors whitespace-nowrap"
          >
            <PlusCircle className="w-4 h-4 mr-1.5 shrink-0" />
            Report Found
          </Link>
        </div>
      </div>

      {/* Quick Sub-Navigation */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2 flex items-center justify-between gap-1 overflow-x-auto text-xs">
        <div className="flex items-center gap-1 min-w-max">
          <Link
            href="/dashboard"
            className="px-3 py-2 rounded-lg bg-brandTeal-50 dark:bg-brandTeal-950/60 text-brandTeal-700 dark:text-brandTeal-300 font-semibold flex items-center gap-1.5"
          >
            <School className="w-3.5 h-3.5" /> Dashboard
          </Link>
          <Link
            href="/discover?type=lost"
            className="px-3 py-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium flex items-center gap-1.5"
          >
            <Search className="w-3.5 h-3.5 text-slate-400" /> Browse Lost
          </Link>
          <Link
            href="/discover?type=found"
            className="px-3 py-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium flex items-center gap-1.5"
          >
            <Search className="w-3.5 h-3.5 text-slate-400" /> Browse Found
          </Link>
          <a
            href="#my-reports"
            className="px-3 py-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium flex items-center gap-1.5"
          >
            <FolderOpen className="w-3.5 h-3.5 text-slate-400" /> My Reports
          </a>
          <Link
            href="/claims"
            className="px-3 py-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium flex items-center gap-1.5"
          >
            <ShieldCheck className="w-3.5 h-3.5 text-slate-400" /> My Claims
          </Link>
          <Link
            href="/notifications"
            className="px-3 py-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium flex items-center gap-1.5"
          >
            <Bell className="w-3.5 h-3.5 text-slate-400" /> Notifications
          </Link>
          <Link
            href="/profile"
            className="px-3 py-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium flex items-center gap-1.5"
          >
            <UserIcon className="w-3.5 h-3.5 text-slate-400" /> Profile
          </Link>
        </div>

        <button
          type="button"
          onClick={() => void logout()}
          className="px-3 py-2 rounded-lg text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 font-medium flex items-center gap-1.5 shrink-0"
        >
          <LogOut className="w-3.5 h-3.5" /> Sign Out
        </button>
      </div>

      {/* Metrics */}
      {isLoading ? (
        <DashboardStatsSkeleton />
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <StatCard title="My Lost Reports" value={lostCount} subtitle="Reported missing" icon={FileText} variant="amber" />
          <StatCard title="Items I Found" value={foundCount} subtitle="Reported found" icon={ShieldCheck} variant="teal" />
          <StatCard title="Suggested Matches" value={suggestedMatches.length} subtitle="Candidate alerts" icon={Target} variant="blue" />
          <StatCard title="Returned Items" value={returnedCount} subtitle="Completed handovers" icon={CheckCircle2} variant="emerald" />
        </div>
      )}

      {/* Matches & Claims */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-7 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Target className="w-4 h-4 text-brandTeal-600" />
              Suggested Matches
            </h2>
            <Link href="/matches" className="text-xs font-semibold text-brandTeal-700 dark:text-brandTeal-400 hover:underline">
              View All Matches →
            </Link>
          </div>

          {suggestedMatches.length > 0 ? (
            <div className="space-y-3">
              {suggestedMatches.map((m) => (
                <div
                  key={m.id}
                  className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between gap-4"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <MatchScore score={m.totalScore} confidenceTier={m.confidenceTier} size="sm" />
                    <div className="min-w-0">
                      <h3 className="text-xs font-bold text-slate-900 dark:text-white truncate">
                        {m.foundReport.title}
                      </h3>
                      <p className="text-xs text-slate-500 truncate">
                        Found at {m.foundReport.locationBuilding} · {formatDate(m.foundReport.dateOccurred)}
                      </p>
                    </div>
                  </div>
                  <Link href={`/items/${m.foundReport.id}`}>
                    <Button type="button" size="sm" variant="outline" className="text-xs shrink-0">
                      Inspect
                    </Button>
                  </Link>
                </div>
              ))}
            </div>
          ) : (
            <div className="p-6 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center text-xs text-slate-500">
              No potential matches for your lost reports yet. You will be notified automatically when a candidate aligns.
            </div>
          )}
        </div>

        <div className="lg:col-span-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Clock className="w-4 h-4 text-blue-600" />
              Active Claims
            </h2>
            <Link href="/claims" className="text-xs font-semibold text-brandTeal-700 dark:text-brandTeal-400 hover:underline">
              All Claims →
            </Link>
          </div>

          {pendingClaims.length > 0 ? (
            <div className="space-y-3">
              {pendingClaims.map((claim) => (
                <div
                  key={claim.id}
                  className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-semibold text-slate-500">
                      {claim.referenceNumber}
                    </span>
                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 capitalize">
                      {claim.status.replace('_', ' ')}
                    </span>
                  </div>
                  <h3 className="text-xs font-bold text-slate-900 dark:text-white truncate">
                    {claim.report?.title}
                  </h3>
                  <div className="flex items-center justify-between pt-1">
                    <span className="text-xs text-slate-500">
                      Submitted {formatDate(claim.createdAt)}
                    </span>
                    <Link href={`/claims/${claim.id}`} className="text-xs font-semibold text-brandTeal-700 dark:text-brandTeal-400 hover:underline">
                      Track Status →
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="p-6 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center text-xs text-slate-500">
              No active ownership claims in progress.
            </div>
          )}
        </div>
      </div>

      {/* My Reports Table */}
      <section id="my-reports" className="space-y-4 scroll-mt-20">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">My Reports</h2>
            <p className="text-xs text-slate-500">Track and manage your submitted lost and found reports.</p>
          </div>
          <Link href="/discover">
            <Button type="button" size="sm" variant="outline" className="text-xs">
              Browse Campus Directory
            </Button>
          </Link>
        </div>

        {isLoading ? (
          <TableRowSkeleton columns={7} rows={3} />
        ) : myReports.length > 0 ? (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400">
                  <tr>
                    <th className="p-4 font-semibold">Reference</th>
                    <th className="p-4 font-semibold">Item</th>
                    <th className="p-4 font-semibold">Type</th>
                    <th className="p-4 font-semibold">Status</th>
                    <th className="p-4 font-semibold">Location</th>
                    <th className="p-4 font-semibold">Date</th>
                    <th className="p-4 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {myReports.map((report) => (
                    <tr key={report.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/40">
                      <td className="p-4 font-mono text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                        {report.referenceNumber}
                      </td>
                      <td className="p-4">
                        <Link
                          href={`/items/${report.id}`}
                          className="font-bold text-slate-900 dark:text-white hover:text-brandTeal-700 line-clamp-1"
                        >
                          {report.title}
                        </Link>
                        <span className="text-[11px] text-slate-500 capitalize">
                          {report.category.replace('_', ' ')}
                        </span>
                      </td>
                      <td className="p-4">
                        <span
                          className={`font-semibold px-2 py-0.5 rounded-md text-[11px] uppercase ${
                            report.type === 'lost'
                              ? 'bg-rose-50 text-rose-700 dark:bg-rose-950 dark:text-rose-300'
                              : 'bg-teal-50 text-teal-700 dark:bg-teal-950 dark:text-teal-300'
                          }`}
                        >
                          {report.type}
                        </span>
                      </td>
                      <td className="p-4">
                        <StatusBadge status={report.status} showDot={true} />
                      </td>
                      <td className="p-4 text-slate-600 dark:text-slate-300">
                        {report.locationBuilding}
                      </td>
                      <td className="p-4 text-slate-500">{formatDate(report.dateOccurred)}</td>
                      <td className="p-4 text-right space-x-1 whitespace-nowrap">
                        <Link href={`/items/${report.id}`}>
                          <Button type="button" size="sm" variant="ghost" className="h-7 px-2 text-xs">
                            View
                          </Button>
                        </Link>
                        {report.status !== 'closed' && report.status !== 'returned' && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => setClosingReportId(report.id)}
                            className="h-7 px-2 text-xs text-slate-600 hover:text-rose-600"
                          >
                            Close
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          <EmptyState
            title="No Items Reported Yet"
            description="You have not published any lost or found items yet."
            actionLabel="Report Lost Item"
            onAction={() => router.push('/report/lost')}
          />
        )}
      </section>

      <ConfirmDialog
        isOpen={Boolean(closingReportId)}
        onClose={() => setClosingReportId(null)}
        onConfirm={() => void confirmCloseReport()}
        title="Close This Report?"
        message="Closing marks this listing as resolved and stops future match alerts for it."
        confirmLabel="Close Report"
        variant="destructive"
        isLoading={isClosing}
      />
    </div>
  );
}
