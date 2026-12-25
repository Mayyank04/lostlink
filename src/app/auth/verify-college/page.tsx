'use client';

import React, { useState, useEffect, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { AuthSplitShell } from '@/components/auth/AuthSplitShell';
import { OtpInput } from '@/components/ui/OtpInput';
import { Button } from '@/components/ui/Button';
import {
  CheckCircle2,
  ArrowRight,
  ArrowLeft,
  RefreshCw,
  AlertCircle,
  Clock,
  KeyRound,
} from 'lucide-react';

function VerifyCollegeContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const email = searchParams.get('email') || '';
  const urlCollegeId = searchParams.get('college') || '';
  const isManualMode = searchParams.get('mode') === 'manual';
  const initialEmailFailed = searchParams.get('emailFailed') === '1';

  const { user, serverAuthenticated, logout, refreshUser } = useAuth();
  const { success, error } = useToast();

  const [otpCode, setOtpCode] = useState('');
  const [otpError, setOtpError] = useState<string | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [pendingAdminVerifiedCollege, setPendingAdminVerifiedCollege] = useState<string | null>(null);
  const [sandboxEnabled, setSandboxEnabled] = useState(
    process.env.NEXT_PUBLIC_AUTH_SANDBOX_MODE === 'true'
  );
  const [resolvedCollege, setResolvedCollege] = useState<{
    id: string;
    name: string;
    shortName: string | null;
    slug: string;
    domain?: string;
  } | null>(null);
  const [isResolving, setIsResolving] = useState(true);
  const [resolveError, setResolveError] = useState<string | null>(null);

  const hasSessionConflict = Boolean(
    serverAuthenticated && user && email && user.email.toLowerCase() !== email.toLowerCase()
  );

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const t = setInterval(() => setResendCooldown((c) => (c > 0 ? c - 1 : 0)), 1000);
    return () => clearInterval(t);
  }, [resendCooldown]);

  useEffect(() => {
    fetch('/api/auth/sandbox-status')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data && typeof data.enabled === 'boolean') {
          setSandboxEnabled(data.enabled);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!email) {
      setIsResolving(false);
      setResolveError('No email address was provided. Return to registration to start again.');
      return;
    }

    let cancelled = false;
    setIsResolving(true);
    setResolveError(null);

    const resolveContext = async () => {
      if (isManualMode) {
        try {
          const cfgRes = await fetch('/api/config/public', { cache: 'no-store' });
          const cfg = await cfgRes.json().catch(() => null);
          if (!cancelled && cfg?.defaultInstitution) {
            setResolvedCollege({
              id: cfg.defaultInstitution.id,
              name: cfg.defaultInstitution.name,
              shortName: cfg.defaultInstitution.shortName,
              slug: cfg.defaultInstitution.slug,
            });
          } else if (!cancelled && urlCollegeId) {
            setResolvedCollege({
              id: urlCollegeId,
              name: 'IILM University, Greater Noida',
              shortName: 'IILM',
              slug: 'iilm-greater-noida',
            });
          }
        } catch {
          if (!cancelled && urlCollegeId) {
            setResolvedCollege({
              id: urlCollegeId,
              name: 'IILM University, Greater Noida',
              shortName: 'IILM',
              slug: 'iilm-greater-noida',
            });
          }
        } finally {
          if (!cancelled) setIsResolving(false);
        }
        return;
      }

      try {
        const res = await fetch(`/api/auth/resolve-college?email=${encodeURIComponent(email)}`, {
          cache: 'no-store',
        });
        const data = await res.json().catch(() => null);
        if (!cancelled) {
          if (res.ok && data?.success && data.college) {
            setResolvedCollege(data.college);
            setResolveError(null);
          } else if (urlCollegeId) {
            setResolvedCollege({
              id: urlCollegeId,
              name: 'IILM University, Greater Noida',
              shortName: 'IILM',
              slug: 'iilm-greater-noida',
            });
            setResolveError(null);
          } else {
            setResolveError(
              data?.message || 'Unable to match this email domain to an approved campus.'
            );
          }
        }
      } catch {
        if (!cancelled) {
          setResolveError('Could not load campus verification details. Check your connection and retry.');
        }
      } finally {
        if (!cancelled) setIsResolving(false);
      }
    };

    void resolveContext();
    return () => {
      cancelled = true;
    };
  }, [email, isManualMode, urlCollegeId]);

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setOtpError(null);

    if (otpCode.trim().length !== 6) {
      setOtpError('Enter all 6 digits from your verification email.');
      return;
    }

    if (hasSessionConflict) {
      setOtpError('Sign out of your current session before verifying a different email.');
      return;
    }

    setIsVerifying(true);
    try {
      const res = await fetch('/api/auth/verify-college', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email,
          collegeId: resolvedCollege?.id || urlCollegeId || undefined,
          otpCode: otpCode.trim(),
        }),
      });

      const data = await res.json().catch(() => ({}));

      if (res.ok) {
        await refreshUser?.();
        if (data.pendingAdminReview) {
          setPendingAdminVerifiedCollege(
            data.college?.name || resolvedCollege?.name || 'IILM University, Greater Noida'
          );
          success('Email verified', 'A campus administrator will now review your Student ID.');
        } else {
          success('Campus email verified', 'Your student account is now active.');
          router.push('/onboarding/student');
        }
      } else {
        const msg = data.error || 'That verification code is invalid or expired.';
        setOtpError(msg);
        error('Verification failed', msg);
      }
    } catch {
      setOtpError('Unable to verify right now. Please try again.');
    } finally {
      setIsVerifying(false);
    }
  };

  const handleResendCode = async () => {
    if (!email || resendCooldown > 0 || isResending) return;

    setIsResending(true);
    setOtpError(null);
    try {
      const res = await fetch('/api/auth/resend-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });

      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setResendCooldown(60);
        success(
          'Code requested',
          data.message || 'If your registration is pending, a fresh 6-digit code was sent.'
        );
      } else {
        setOtpError(data.error || 'Could not resend code right now.');
      }
    } catch {
      setOtpError('Could not reach the authentication server.');
    } finally {
      setIsResending(false);
    }
  };

  if (pendingAdminVerifiedCollege) {
    return (
      <div className="space-y-6">
        <div className="w-12 h-12 rounded-2xl bg-[#E8EDE5] dark:bg-[#1E3A2F] text-[#15803D] dark:text-[#DAF69A] flex items-center justify-center">
          <CheckCircle2 className="w-6 h-6" aria-hidden="true" />
        </div>
        <div className="space-y-2">
          <h1 className="font-display text-[28px] sm:text-[32px] font-extrabold tracking-[-0.025em] leading-[1.12] text-[var(--ll-ink)]">
            Email verified. Awaiting campus review.
          </h1>
          <p className="text-[15px] text-[var(--ll-ink-muted)] leading-relaxed">
            Your email ({email}) is confirmed. An authorized administrator at{' '}
            <span className="font-medium text-[var(--ll-ink)]">{pendingAdminVerifiedCollege}</span>{' '}
            will verify your Student Enrollment Number before activating campus access.
          </p>
        </div>

        <div className="p-4 rounded-xl bg-[var(--ll-surface-subtle)] border border-[var(--ll-border)] text-[14px] text-[var(--ll-ink)] flex items-center gap-2.5">
          <Clock className="w-4 h-4 text-[#B45309] dark:text-[#FCD34D] shrink-0" aria-hidden="true" />
          <span>Status: Pending university administrator approval</span>
        </div>

        <div className="flex flex-col sm:flex-row gap-3 pt-2">
          <Link
            href="/login"
            className="inline-flex items-center justify-center min-h-[46px] px-5 py-2.5 rounded-xl bg-[#163D30] hover:bg-[#102F25] text-white dark:bg-[#DAF69A] dark:text-[#102F25] text-[14px] font-semibold transition-colors"
          >
            Go to sign in
          </Link>
          <Link
            href="/"
            className="inline-flex items-center justify-center min-h-[46px] px-5 py-2.5 rounded-xl border border-[var(--ll-border-strong)] text-[var(--ll-ink)] hover:bg-[var(--ll-surface-subtle)] text-[14px] font-semibold transition-colors"
          >
            Back to home
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <h1 className="font-display text-[30px] sm:text-[34px] font-extrabold tracking-[-0.025em] leading-[1.12] text-[var(--ll-ink)]">
          {isManualMode ? 'Verify your contact email' : 'Verify your university email'}
        </h1>
        <p className="text-[15px] text-[var(--ll-ink-muted)] leading-relaxed">
          Enter the 6-digit code sent to{' '}
          <span className="font-semibold text-[var(--ll-ink)]">
            {email || 'your registered email'}
          </span>
          . Codes expire in 5 minutes.
        </p>
      </div>

      {/* Step progress indicator */}
      <ol className="flex items-center gap-2 text-[13px] text-[var(--ll-ink-subtle)] pb-4 border-b border-[var(--ll-border)]">
        <li>1. Details</li>
        <li aria-hidden="true">/</li>
        <li className="font-semibold text-[#163D30] dark:text-[#DAF69A]">2. Verify email</li>
        <li aria-hidden="true">/</li>
        <li>3. Campus access</li>
      </ol>

      {initialEmailFailed && (
        <div
          role="alert"
          className="p-4 rounded-xl border border-[#F59E0B]/40 bg-[#FEF3C7]/60 dark:bg-[#451A03]/30 text-[13px] text-[#92400E] dark:text-[#FDE68A] space-y-1"
        >
          <div className="flex items-center gap-2 font-semibold">
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Account saved, email delivery delayed</span>
          </div>
          <p className="leading-relaxed">
            Your registration was saved safely, but the code could not be sent right away. Tap Resend code below to try again.
          </p>
        </div>
      )}

      {hasSessionConflict && user && (
        <div
          role="alert"
          className="p-4 rounded-xl border border-[#F59E0B]/40 bg-[#FEF3C7]/60 dark:bg-[#451A03]/30 text-[13px] text-[#92400E] dark:text-[#FDE68A] space-y-3"
        >
          <p className="leading-relaxed">
            You are signed in as <strong>{user.email}</strong>. Sign out before verifying{' '}
            <strong>{email}</strong>.
          </p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={async () => {
              await logout({ redirectTo: null });
              window.location.reload();
            }}
          >
            Sign out of {user.email}
          </Button>
        </div>
      )}

      {isResolving ? (
        <div className="p-4 rounded-xl bg-[var(--ll-surface-subtle)] border border-[var(--ll-border)] text-[14px] text-[var(--ll-ink-muted)] flex items-center gap-2.5">
          <div className="w-4 h-4 border-2 border-[#163D30] dark:border-[#DAF69A] border-t-transparent rounded-full animate-spin shrink-0" />
          <span>Loading campus details...</span>
        </div>
      ) : resolveError ? (
        <div
          role="alert"
          className="p-4 rounded-xl border border-[#B91C1C]/25 bg-[#FEF2F2] dark:bg-[#450A0A]/40 text-[13px] text-[#991B1B] dark:text-[#FCA5A5] space-y-2"
        >
          <p className="font-semibold">Unable to verify this email</p>
          <p className="leading-relaxed">{resolveError}</p>
          <Link
            href="/register"
            className="inline-flex items-center gap-1.5 pt-1 font-semibold underline"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            Return to registration
          </Link>
        </div>
      ) : resolvedCollege ? (
        <div className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[var(--ll-surface-subtle)] border border-[var(--ll-border)]">
          <div className="min-w-0">
            <p className="text-[14px] font-semibold text-[var(--ll-ink)] truncate">
              {resolvedCollege.name}
            </p>
            <p className="text-[12px] text-[var(--ll-ink-muted)]">
              {isManualMode
                ? 'Admin review follows email verification'
                : resolvedCollege.domain
                ? `Approved domain @${resolvedCollege.domain}`
                : 'Verified campus'}
            </p>
          </div>
          <Link
            href="/register"
            className="text-[13px] font-semibold text-[#163D30] dark:text-[#DAF69A] hover:underline shrink-0"
          >
            Change email
          </Link>
        </div>
      ) : null}

      {sandboxEnabled && (
        <div className="rounded-xl border border-[#F59E0B]/40 bg-[#FEF3C7]/60 dark:bg-[#451A03]/30 p-3.5 flex items-start gap-2.5 text-[13px] text-[#78350F] dark:text-[#FDE68A]">
          <KeyRound className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            Local sandbox mode active. Enter test OTP{' '}
            <code className="px-1.5 py-0.5 rounded bg-black/10 dark:bg-white/10 font-mono font-bold">
              123456
            </code>
            .
          </span>
        </div>
      )}

      <form onSubmit={handleVerify} className="space-y-5">
        <div className="space-y-2">
          <label className="block text-[13px] font-medium text-[var(--ll-ink)]">
            6-digit verification code
          </label>
          <OtpInput
            value={otpCode}
            onChange={(val) => {
              setOtpCode(val);
              if (otpError) setOtpError(null);
            }}
            error={otpError}
            disabled={Boolean(resolveError) || hasSessionConflict || isVerifying}
            autoFocus
          />
          <p className="text-[13px] text-[var(--ll-ink-subtle)]">
            Check your inbox and spam folder. You can paste all 6 digits at once.
          </p>
        </div>

        <Button
          type="submit"
          variant="primary"
          size="lg"
          className="w-full"
          isLoading={isVerifying}
          disabled={
            Boolean(resolveError) ||
            hasSessionConflict ||
            isResolving ||
            otpCode.trim().length !== 6
          }
        >
          {isManualMode ? 'Verify email and submit for review' : 'Complete verification'}
          <ArrowRight className="w-4 h-4" aria-hidden="true" />
        </Button>
      </form>

      <div className="pt-4 border-t border-[var(--ll-border)] flex flex-wrap items-center justify-between gap-3 text-[13px] text-[var(--ll-ink-muted)]">
        <Link
          href="/register"
          className="inline-flex items-center gap-1 hover:text-[var(--ll-ink)] transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
          Back to registration
        </Link>

        <button
          type="button"
          onClick={handleResendCode}
          disabled={
            isResending || resendCooldown > 0 || Boolean(resolveError) || hasSessionConflict
          }
          className={`inline-flex items-center gap-1.5 font-semibold ${
            resendCooldown > 0
              ? 'text-[var(--ll-ink-subtle)] cursor-not-allowed'
              : 'text-[#163D30] dark:text-[#DAF69A] hover:underline'
          }`}
        >
          <RefreshCw
            className={`w-3.5 h-3.5 ${isResending ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          {isResending
            ? 'Sending...'
            : resendCooldown > 0
            ? `Resend in ${resendCooldown}s`
            : 'Resend code'}
        </button>
      </div>
    </div>
  );
}

export default function VerifyCollegePage() {
  return (
    <AuthSplitShell
      asideHeading="One quick check."
      asideBody="Confirming your email keeps campus listings private to real students and makes sure ownership alerts reach the right person."
    >
      <Suspense
        fallback={
          <div className="py-12 text-center text-[14px] text-[var(--ll-ink-muted)]">
            Loading verification...
          </div>
        }
      >
        <VerifyCollegeContent />
      </Suspense>
    </AuthSplitShell>
  );
}
