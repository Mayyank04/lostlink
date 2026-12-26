'use client';

import React, { useState, useEffect, useCallback, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { AuthSplitShell } from '@/components/auth/AuthSplitShell';
import { RegistrationStepBar } from '@/components/auth/RegistrationStepBar';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Button } from '@/components/ui/Button';
import { InlineNotice } from '@/components/feedback/InlineNotice';
import { resolveStudentDestination } from '@/lib/navigation/safeRedirect';
import {
  Building2,
  ShieldCheck,
  CheckCircle2,
  Clock,
  ArrowRight,
  RefreshCw,
  LogOut,
  ShieldAlert,
} from 'lucide-react';

interface CollegeContext {
  id: string;
  name: string;
  slug: string;
  city: string;
  state: string;
  logoUrl?: string | null;
}

type MembershipOutcome = 'VERIFIED' | 'PENDING' | 'REJECTED' | 'SUSPENDED' | 'NONE';

interface OnboardingStudentData {
  id: string;
  name: string;
  email: string;
  emailVerified: string | null;
  membershipStatus: MembershipOutcome;
  verificationMethod: string | null;
  studentIdentifier: string | null;
  college: CollegeContext | null;
  profile: {
    studentIdNumber: string | null;
    course: string;
    department: string;
    batch: string;
    admissionYear: number;
    currentYear: number;
    section: string | null;
    phoneNumber: string | null;
    isOnboardingDone?: boolean;
  } | null;
  isOnboarded: boolean;
}

function StudentOnboardingContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const intent = searchParams.get('intent');
  const nextParam = searchParams.get('next');
  const fromParam = searchParams.get('from');

  const { refreshUser, logout } = useAuth();
  const { success, error } = useToast();

  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshingStatus, setIsRefreshingStatus] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const [student, setStudent] = useState<OnboardingStudentData | null>(null);
  const [stage, setStage] = useState<'profile' | 'outcome'>('profile');
  const [resolvedRedirect, setResolvedRedirect] = useState<{ href: string; label: string } | null>(
    null
  );
  const [countdownSeconds, setCountdownSeconds] = useState<number | null>(null);

  // Clean empty academic fields (NEVER pre-fill fabricated course/department/batch defaults)
  const currentCalendarYear = new Date().getFullYear();
  const [name, setName] = useState('');
  const [studentIdNumber, setStudentIdNumber] = useState('');
  const [course, setCourse] = useState('');
  const [department, setDepartment] = useState('');
  const [batch, setBatch] = useState('');
  const [admissionYear, setAdmissionYear] = useState(String(currentCalendarYear));
  const [currentYear, setCurrentYear] = useState('1');
  const [section, setSection] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');

  const loadOnboarding = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (!opts?.silent) setIsLoading(true);
      setLoadError(null);
      try {
        const res = await fetch('/api/onboarding/student', { cache: 'no-store' });
        if (res.status === 401) {
          router.replace('/login');
          return;
        }

        const data = await res.json().catch(() => null);
        if (res.status === 403 && data?.code === 'EMAIL_NOT_VERIFIED' && data?.verifyUrl) {
          router.replace(data.verifyUrl);
          return;
        }

        if (!res.ok || !data?.student) {
          setLoadError(
            data?.error || 'Unable to load your student profile context right now. Try again shortly.'
          );
          return;
        }

        const loaded: OnboardingStudentData = data.student;
        setStudent(loaded);
        setName(loaded.name || '');

        if (loaded.profile) {
          setStudentIdNumber(loaded.profile.studentIdNumber || loaded.studentIdentifier || '');
          setCourse(loaded.profile.course || '');
          setDepartment(loaded.profile.department || '');
          setBatch(loaded.profile.batch || '');
          setAdmissionYear(String(loaded.profile.admissionYear || currentCalendarYear));
          setCurrentYear(String(loaded.profile.currentYear || '1'));
          setSection(loaded.profile.section || '');
          setPhoneNumber(loaded.profile.phoneNumber || '');
        } else {
          setStudentIdNumber(loaded.studentIdentifier || '');
        }

        const defaultCampusDashboard = loaded.college?.slug
          ? `/campus/${loaded.college.slug}/dashboard`
          : '/dashboard';
        const dest = resolveStudentDestination({
          intent,
          next: nextParam,
          from: fromParam,
          fallback: defaultCampusDashboard,
        });
        setResolvedRedirect({ href: dest.href, label: dest.label });

        // Show Step 4 Membership Outcome directly when membership is declined/suspended
        // or when a pending student has already submitted their profile.
        if (
          loaded.membershipStatus === 'REJECTED' ||
          loaded.membershipStatus === 'SUSPENDED' ||
          loaded.membershipStatus === 'NONE' ||
          (loaded.isOnboarded && loaded.membershipStatus === 'PENDING')
        ) {
          setStage('outcome');
        } else if (loaded.isOnboarded && loaded.membershipStatus === 'VERIFIED' && opts?.silent) {
          setStage('outcome');
        }
      } catch {
        setLoadError('Could not connect to LostLink. Check your connection and retry.');
      } finally {
        if (!opts?.silent) setIsLoading(false);
      }
    },
    [router, currentCalendarYear, intent, nextParam, fromParam]
  );

  useEffect(() => {
    void loadOnboarding();
  }, [loadOnboarding]);

  // Step 5 smooth auto-redirect countdown once Verified & Outcome is shown
  useEffect(() => {
    if (
      stage !== 'outcome' ||
      student?.membershipStatus !== 'VERIFIED' ||
      !resolvedRedirect ||
      countdownSeconds === null
    ) {
      return;
    }

    if (countdownSeconds <= 0) {
      router.push(resolvedRedirect.href);
      return;
    }

    const timer = setTimeout(() => {
      setCountdownSeconds((s) => (s !== null ? s - 1 : null));
    }, 1000);
    return () => clearTimeout(timer);
  }, [stage, student?.membershipStatus, resolvedRedirect, countdownSeconds, router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (name.trim().length < 2) {
      setFormError('Please enter your full official name.');
      return;
    }
    if (studentIdNumber.trim().length < 2) {
      setFormError('Please enter your institutional Student Enrollment Number.');
      return;
    }
    if (course.trim().length < 2) {
      setFormError('Please enter your degree course or program.');
      return;
    }
    if (department.trim().length < 2) {
      setFormError('Please enter your academic department or school.');
      return;
    }
    if (batch.trim().length < 4) {
      setFormError('Please enter your academic batch (for example, 2023-2027).');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch('/api/onboarding/student', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          studentIdNumber: studentIdNumber.trim(),
          course: course.trim(),
          department: department.trim(),
          batch: batch.trim(),
          admissionYear: parseInt(admissionYear, 10),
          currentYear: parseInt(currentYear, 10),
          section: section.trim() || null,
          phoneNumber: phoneNumber.trim() || null,
          intent: intent || undefined,
          next: nextParam || fromParam || undefined,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        const msg = data.error || 'Could not save your student profile.';
        setFormError(msg);
        error('Profile not saved', msg);
        return;
      }

      await refreshUser?.();

      const updatedStatus: MembershipOutcome =
        data.membershipStatus || student?.membershipStatus || 'PENDING';

      setStudent((prev) =>
        prev
          ? {
              ...prev,
              name: name.trim(),
              membershipStatus: updatedStatus,
              studentIdentifier: studentIdNumber.trim(),
              isOnboarded: true,
              profile: {
                studentIdNumber: studentIdNumber.trim(),
                course: course.trim(),
                department: department.trim(),
                batch: batch.trim(),
                admissionYear: parseInt(admissionYear, 10),
                currentYear: parseInt(currentYear, 10),
                section: section.trim() || null,
                phoneNumber: phoneNumber.trim() || null,
                isOnboardingDone: true,
              },
            }
          : prev
      );

      if (updatedStatus === 'VERIFIED') {
        const nextHref = data.redirectTo || resolvedRedirect?.href || '/dashboard';
        const nextLabel = data.redirectLabel || resolvedRedirect?.label || 'Open campus dashboard';
        setResolvedRedirect({ href: nextHref, label: nextLabel });
        setStage('outcome');
        setCountdownSeconds(3);
        success('Campus access active', 'Your student profile is saved.');
      } else {
        setStage('outcome');
        setCountdownSeconds(null);
        success(
          'Profile saved for review',
          'A campus administrator will now verify your enrollment details.'
        );
      }
    } catch {
      const msg = 'Unable to reach LostLink right now. Check your connection and try again.';
      setFormError(msg);
      error('Network error', msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCheckApprovalStatus = async () => {
    setIsRefreshingStatus(true);
    try {
      await loadOnboarding({ silent: true });
      await refreshUser?.();
    } finally {
      setIsRefreshingStatus(false);
    }
  };

  const campusLabel = student?.college?.name || 'IILM University, Greater Noida';
  const signOutAction = (
    <button
      type="button"
      onClick={() => void logout({ redirectTo: '/login' })}
      className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-lg text-[13px] font-medium text-[var(--ll-ink-muted)] hover:text-[var(--ll-ink)] hover:bg-[var(--ll-surface-subtle)] transition-colors"
    >
      <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
      Sign out
    </button>
  );

  if (isLoading) {
    return (
      <AuthSplitShell
        asideHeading="Setting up your campus profile."
        asideBody="One quick step so campus desks can confirm ownership accurately if one of your belongings turns up."
        campusLabel={campusLabel}
        contentMaxWidthClass="max-w-[520px]"
        topBarAction={signOutAction}
      >
        <div className="py-12 text-center space-y-3">
          <div className="w-6 h-6 border-2 border-[#163D30] dark:border-[#DAF69A] border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-[14px] text-[var(--ll-ink-muted)]">Loading your student profile...</p>
        </div>
      </AuthSplitShell>
    );
  }

  if (loadError) {
    return (
      <AuthSplitShell
        asideHeading="Setting up your campus profile."
        asideBody="One quick step so campus desks can confirm ownership accurately."
        campusLabel={campusLabel}
        contentMaxWidthClass="max-w-[520px]"
        topBarAction={signOutAction}
      >
        <div className="space-y-5">
          <RegistrationStepBar currentStep={3} />
          <InlineNotice
            tone="warning"
            title="Could not load your profile details"
            actionLabel="Retry"
            onAction={() => void loadOnboarding()}
          >
            {loadError}
          </InlineNotice>
        </div>
      </AuthSplitShell>
    );
  }

  const isVerifiedOutcome = stage === 'outcome' && student?.membershipStatus === 'VERIFIED';
  const isPendingOutcome = stage === 'outcome' && student?.membershipStatus === 'PENDING';
  const isBlockedOutcome =
    stage === 'outcome' &&
    (student?.membershipStatus === 'REJECTED' ||
      student?.membershipStatus === 'SUSPENDED' ||
      student?.membershipStatus === 'NONE');

  const activeStepNumber =
    stage === 'profile'
      ? 3
      : isVerifiedOutcome && countdownSeconds !== null
      ? 5
      : 4;

  return (
    <AuthSplitShell
      asideHeading={
        isVerifiedOutcome
          ? 'You are ready for campus.'
          : isPendingOutcome
          ? 'Almost there.'
          : 'Complete your student profile.'
      }
      asideBody={
        isVerifiedOutcome
          ? 'Your membership is verified. You can report lost belongings, list found items, and track ownership claims safely.'
          : isPendingOutcome
          ? 'Your email and academic details are saved. Campus staff review enrollment numbers to keep reports private to real students.'
          : 'Confirm your academic enrollment details so campus security desks can verify ownership smoothly during handovers.'
      }
      campusLabel={campusLabel}
      contentMaxWidthClass="max-w-[520px]"
      topBarAction={signOutAction}
    >
      <div className="space-y-6">
        {/* STEP 4 & 5: MEMBERSHIP OUTCOME */}
        {stage === 'outcome' ? (
          <div className="space-y-6">
            <RegistrationStepBar currentStep={activeStepNumber} />
            {isVerifiedOutcome && (
              <>
                <div className="w-12 h-12 rounded-2xl bg-[var(--ll-success-bg)] text-[var(--ll-success)] flex items-center justify-center">
                  <CheckCircle2 className="w-6 h-6" aria-hidden="true" />
                </div>

                <div className="space-y-2">
                  <h1 className="font-display text-[28px] sm:text-[32px] font-extrabold tracking-[-0.025em] leading-[1.12] text-[var(--ll-ink)]">
                    Campus membership active
                  </h1>
                  <p className="text-[15px] text-[var(--ll-ink-muted)] leading-relaxed">
                    Welcome to LostLink at{' '}
                    <strong className="text-[var(--ll-ink)]">{campusLabel}</strong>. Your student
                    profile is saved and verified campus features are unlocked.
                  </p>
                </div>

                <dl className="p-4 rounded-xl bg-[var(--ll-surface-subtle)] border border-[var(--ll-border)] grid grid-cols-1 sm:grid-cols-2 gap-3 text-[13.5px]">
                  <div>
                    <dt className="text-[var(--ll-ink-subtle)]">Student</dt>
                    <dd className="font-semibold text-[var(--ll-ink)]">{student?.name}</dd>
                  </div>
                  <div>
                    <dt className="text-[var(--ll-ink-subtle)]">Enrollment ID</dt>
                    <dd className="font-mono font-semibold text-[var(--ll-ink)]">
                      {student?.profile?.studentIdNumber || student?.studentIdentifier}
                    </dd>
                  </div>
                  {student?.profile?.course && (
                    <div className="sm:col-span-2">
                      <dt className="text-[var(--ll-ink-subtle)]">Academic program</dt>
                      <dd className="font-medium text-[var(--ll-ink)]">
                        {student.profile.course} · {student.profile.department} ({student.profile.batch})
                      </dd>
                    </div>
                  )}
                </dl>

                {resolvedRedirect && (
                  <div className="space-y-3 pt-1">
                    <Button
                      type="button"
                      variant="primary"
                      size="lg"
                      className="w-full"
                      onClick={() => router.push(resolvedRedirect.href)}
                    >
                      {resolvedRedirect.label}
                      <ArrowRight className="w-4 h-4" aria-hidden="true" />
                    </Button>
                    {countdownSeconds !== null && (
                      <p className="text-center text-[13px] text-[var(--ll-ink-subtle)]">
                        Continuing automatically in{' '}
                        <span className="font-mono font-semibold tabular-nums">
                          {countdownSeconds}s
                        </span>
                        ...
                      </p>
                    )}
                  </div>
                )}
              </>
            )}

            {isPendingOutcome && (
              <>
                <div className="w-12 h-12 rounded-2xl bg-[var(--ll-warning-bg)] text-[var(--ll-warning)] flex items-center justify-center">
                  <Clock className="w-6 h-6" aria-hidden="true" />
                </div>

                <div className="space-y-2">
                  <h1 className="font-display text-[28px] sm:text-[32px] font-extrabold tracking-[-0.025em] leading-[1.12] text-[var(--ll-ink)]">
                    Profile saved. Awaiting campus review.
                  </h1>
                  <p className="text-[15px] text-[var(--ll-ink-muted)] leading-relaxed">
                    Your email ({student?.email}) and academic profile are confirmed. An authorized
                    administrator at <strong className="text-[var(--ll-ink)]">{campusLabel}</strong>{' '}
                    will verify your Student Enrollment Number before activating private campus
                    reports and claims.
                  </p>
                </div>

                <dl className="p-4 rounded-xl bg-[var(--ll-surface-subtle)] border border-[var(--ll-border)] grid grid-cols-1 sm:grid-cols-2 gap-3 text-[13.5px]">
                  <div>
                    <dt className="text-[var(--ll-ink-subtle)]">Membership status</dt>
                    <dd className="font-semibold text-[var(--ll-warning)]">
                      Pending campus approval
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[var(--ll-ink-subtle)]">Enrollment ID submitted</dt>
                    <dd className="font-mono font-semibold text-[var(--ll-ink)]">
                      {student?.profile?.studentIdNumber || student?.studentIdentifier || 'Recorded'}
                    </dd>
                  </div>
                  {student?.profile?.course && (
                    <div className="sm:col-span-2">
                      <dt className="text-[var(--ll-ink-subtle)]">Program &amp; department</dt>
                      <dd className="font-medium text-[var(--ll-ink)]">
                        {student.profile.course} · {student.profile.department}
                      </dd>
                    </div>
                  )}
                </dl>

                <div className="flex flex-col sm:flex-row gap-3 pt-1">
                  <Button
                    type="button"
                    variant="primary"
                    size="lg"
                    className="flex-1"
                    isLoading={isRefreshingStatus}
                    onClick={handleCheckApprovalStatus}
                  >
                    <RefreshCw className="w-4 h-4" aria-hidden="true" />
                    Check approval status
                  </Button>
                  <Link
                    href="/"
                    className="inline-flex items-center justify-center min-h-[48px] px-5 py-2.5 rounded-xl border border-[var(--ll-border-strong)] bg-[var(--ll-surface)] hover:bg-[var(--ll-surface-subtle)] text-[var(--ll-ink)] text-[14px] font-semibold transition-colors"
                  >
                    Back to home
                  </Link>
                </div>

                <p className="text-[13px] text-[var(--ll-ink-subtle)] leading-relaxed">
                  Need to update your enrollment details or ask campus staff about your review?{' '}
                  <button
                    type="button"
                    onClick={() => setStage('profile')}
                    className="font-semibold text-[#163D30] dark:text-[#DAF69A] hover:underline"
                  >
                    Edit profile details
                  </button>{' '}
                  or{' '}
                  <Link
                    href="/contact"
                    className="font-semibold text-[#163D30] dark:text-[#DAF69A] hover:underline"
                  >
                    contact support
                  </Link>
                  .
                </p>
              </>
            )}

            {isBlockedOutcome && (
              <>
                <div className="w-12 h-12 rounded-2xl bg-[var(--ll-danger-bg)] text-[var(--ll-danger)] flex items-center justify-center">
                  <ShieldAlert className="w-6 h-6" aria-hidden="true" />
                </div>

                <div className="space-y-2">
                  <h1 className="font-display text-[28px] sm:text-[32px] font-extrabold tracking-[-0.025em] leading-[1.12] text-[var(--ll-ink)]">
                    Campus membership unavailable
                  </h1>
                  <p className="text-[15px] text-[var(--ll-ink-muted)] leading-relaxed">
                    {student?.membershipStatus === 'REJECTED'
                      ? `Your membership request for ${campusLabel} was declined by campus administration.`
                      : student?.membershipStatus === 'SUSPENDED'
                      ? `Your campus membership at ${campusLabel} is currently suspended.`
                      : 'No active campus membership is associated with this account.'}{' '}
                    Reach out through campus support if you believe this is a mistake.
                  </p>
                </div>

                <div className="flex flex-col sm:flex-row gap-3 pt-1">
                  <Link
                    href="/contact"
                    className="inline-flex items-center justify-center min-h-[46px] px-5 py-2.5 rounded-xl bg-[#163D30] hover:bg-[#102F25] text-white dark:bg-[#DAF69A] dark:hover:bg-[#E7FCA8] dark:text-[#102F25] text-[14px] font-semibold transition-colors"
                  >
                    Contact support
                  </Link>
                  <Button
                    type="button"
                    variant="outline"
                    size="md"
                    onClick={() => void logout({ redirectTo: '/login' })}
                  >
                    Sign out
                  </Button>
                </div>
              </>
            )}
          </div>
        ) : (
          /* STEP 3: REQUIRED STUDENT PROFILE DETAILS */
          <div className="space-y-6">
            <div className="space-y-2">
              <h1 className="font-display text-[28px] sm:text-[32px] font-extrabold tracking-[-0.025em] leading-[1.12] text-[var(--ll-ink)]">
                Complete your student profile
              </h1>
              <p className="text-[15px] text-[var(--ll-ink-muted)] leading-relaxed">
                {student?.membershipStatus === 'PENDING'
                  ? 'Add your academic details so a campus administrator can verify your enrollment.'
                  : 'Confirm your academic details once to activate campus lost-and-found reporting.'}
              </p>
            </div>

            <RegistrationStepBar currentStep={3} />

            {/* Read-only Institution Context */}
            <div className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[var(--ll-surface-subtle)] border border-[var(--ll-border)]">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-lg bg-[#163D30] dark:bg-[#DAF69A] text-white dark:text-[#102F25] flex items-center justify-center shrink-0">
                  <Building2 className="w-4 h-4" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <p className="text-[14px] font-semibold text-[var(--ll-ink)] truncate">
                    {campusLabel}
                  </p>
                  <p className="text-[12px] text-[var(--ll-ink-muted)] truncate">
                    {student?.membershipStatus === 'PENDING'
                      ? 'Email verified · Pending campus admin review'
                      : 'Verified university membership'}
                  </p>
                </div>
              </div>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11.5px] font-semibold bg-[var(--ll-surface)] border border-[var(--ll-border)] text-[var(--ll-ink)] shrink-0">
                <ShieldCheck className="w-3.5 h-3.5 text-[var(--ll-success)]" aria-hidden="true" />
                {student?.membershipStatus === 'PENDING' ? 'Pending' : 'Verified'}
              </span>
            </div>

            <form onSubmit={handleSubmit} noValidate className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Input
                  id="onboarding-name"
                  label="Full name *"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (formError) setFormError(null);
                  }}
                  placeholder="Your full name"
                  required
                  autoComplete="name"
                />

                <Input
                  id="onboarding-student-id"
                  label="Student Enrollment Number *"
                  value={studentIdNumber}
                  onChange={(e) => {
                    setStudentIdNumber(e.target.value);
                    if (formError) setFormError(null);
                  }}
                  placeholder="e.g. 23CS1042"
                  helperText="Used only for desk verification, never shown publicly."
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Input
                  id="onboarding-course"
                  label="Program or degree *"
                  value={course}
                  onChange={(e) => {
                    setCourse(e.target.value);
                    if (formError) setFormError(null);
                  }}
                  placeholder="e.g. B.Tech CSE, BBA"
                  required
                />

                <Input
                  id="onboarding-department"
                  label="Department or school *"
                  value={department}
                  onChange={(e) => {
                    setDepartment(e.target.value);
                    if (formError) setFormError(null);
                  }}
                  placeholder="e.g. Computer Science"
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <Input
                  id="onboarding-batch"
                  label="Batch *"
                  value={batch}
                  onChange={(e) => {
                    setBatch(e.target.value);
                    if (formError) setFormError(null);
                  }}
                  placeholder="e.g. 2024-2028"
                  required
                />

                <Input
                  id="onboarding-admission-year"
                  label="Admission year *"
                  type="number"
                  value={admissionYear}
                  onChange={(e) => setAdmissionYear(e.target.value)}
                  min="2000"
                  max="2035"
                  required
                />

                <Select
                  id="onboarding-current-year"
                  label="Academic year *"
                  value={currentYear}
                  onChange={(e) => setCurrentYear(e.target.value)}
                >
                  <option value="1">1st Year</option>
                  <option value="2">2nd Year</option>
                  <option value="3">3rd Year</option>
                  <option value="4">4th Year</option>
                  <option value="5">5th Year</option>
                  <option value="6">6th Year</option>
                </Select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Input
                  id="onboarding-section"
                  label="Section (Optional)"
                  value={section}
                  onChange={(e) => setSection(e.target.value)}
                  placeholder="e.g. Section A"
                />

                <Input
                  id="onboarding-phone"
                  label="Desk contact number (Optional)"
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                  placeholder="Optional private desk number"
                  helperText="Never shown on listings."
                />
              </div>

              {formError && (
                <InlineNotice tone="danger">{formError}</InlineNotice>
              )}

              <Button
                type="submit"
                variant="primary"
                size="lg"
                className="w-full"
                isLoading={isSubmitting}
                disabled={isSubmitting}
              >
                {student?.membershipStatus === 'PENDING'
                  ? 'Save profile and check status'
                  : 'Save profile and continue'}
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Button>
            </form>
          </div>
        )}
      </div>
    </AuthSplitShell>
  );
}

export default function StudentOnboardingPage() {
  return (
    <Suspense
      fallback={
        <AuthSplitShell contentMaxWidthClass="max-w-[520px]">
          <div className="py-12 text-center text-[14px] text-[var(--ll-ink-muted)]">
            Loading student profile...
          </div>
        </AuthSplitShell>
      }
    >
      <StudentOnboardingContent />
    </Suspense>
  );
}
