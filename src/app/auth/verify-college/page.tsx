'use client';

import React, { useState, useEffect, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { AuthSplitShell } from '@/components/auth/AuthSplitShell';
import { RegistrationStepBar } from '@/components/auth/RegistrationStepBar';
import { OtpInput } from '@/components/ui/OtpInput';
import { Button } from '@/components/ui/Button';
import { InlineNotice } from '@/components/feedback/InlineNotice';
import { appendFlowParams } from '@/lib/navigation/safeRedirect';
import {
  ArrowRight,
  ArrowLeft,
  RefreshCw,
  KeyRound,
} from 'lucide-react';

function VerifyCollegeContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const email = searchParams.get('email') || '';
  const urlCollegeId = searchParams.get('college') || '';
  const isManualMode = searchParams.get('mode') === 'manual';
  const initialEmailFailed = searchParams.get('emailFailed') === '1';
  const intent = searchParams.get('intent');
  const nextParam = searchParams.get('next');
  const fromParam = searchParams.get('from');

  const { user, serverAuthenticated, logout, refreshUser } = useAuth();
  const { success, error } = useToast();

  const [otpCode, setOtpCode] = useState('');
  const [otpError, setOtpError] = useState<string | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [isChangingEmail, setIsChangingEmail] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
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

  const registerHref = appendFlowParams('/register', {
    intent,
    next: nextParam,
    from: fromParam,
  });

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
          setResolveError(
            'Could not load campus verification details. Check your connection and retry.'
          );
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

  // Clear unverified session cleanly so middleware does not trap the student away from /register
  const handleReturnToRegistration = async () => {
    setIsChangingEmail(true);
    try {
      if (serverAuthenticated && user && !user.isVerified) {
        await logout({ redirectTo: null });
      }
    } finally {
      setIsChangingEmail(false);
      router.push(registerHref);
    }
  };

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
          success(
            'Email verified',
            'Next, add your student profile details for campus administrator review.'
          );
        } else {
          success('Campus email verified', 'Next, confirm your student profile details.');
        }

        // Advance BOTH university-email and admin-reviewed students cleanly into Step 3 (/onboarding/student)
        const onboardingHref = appendFlowParams('/onboarding/student', {
          intent,
          next: nextParam,
          from: fromParam,
        });
        router.push(onboardingHref);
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

      <RegistrationStepBar currentStep={2} />

      {initialEmailFailed && (
        <InlineNotice tone="warning" title="Account saved, email delivery delayed">
          Your registration was saved safely, but the code could not be sent right away. Tap
          Resend code below to try again.
        </InlineNotice>
      )}

      {hasSessionConflict && user && (
        <InlineNotice
          tone="warning"
          title="Different account signed in"
          actionLabel={`Sign out of ${user.email}`}
          onAction={async () => {
            await logout({ redirectTo: null });
            window.location.reload();
          }}
        >
          You are signed in as <strong>{user.email}</strong>. Sign out before verifying{' '}
          <strong>{email}</strong>.
        </InlineNotice>
      )}

      {isResolving ? (
        <div className="p-4 rounded-xl bg-[var(--ll-surface-subtle)] border border-[var(--ll-border)] text-[14px] text-[var(--ll-ink-muted)] flex items-center gap-2.5">
          <div className="w-4 h-4 border-2 border-[#163D30] dark:border-[#DAF69A] border-t-transparent rounded-full animate-spin shrink-0" />
          <span>Loading campus details...</span>
        </div>
      ) : resolveError ? (
        <InlineNotice
          tone="danger"
          title="Unable to verify this email"
          actionLabel="Return to registration"
          onAction={() => void handleReturnToRegistration()}
        >
          {resolveError}
        </InlineNotice>
      ) : resolvedCollege ? (
        <div className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[var(--ll-surface-subtle)] border border-[var(--ll-border)]">
          <div className="min-w-0">
            <p className="text-[14px] font-semibold text-[var(--ll-ink)] truncate">
              {resolvedCollege.name}
            </p>
            <p className="text-[12px] text-[var(--ll-ink-muted)]">
              {isManualMode
                ? 'Student profile & campus admin review follow email verification'
                : resolvedCollege.domain
                ? `Approved domain @${resolvedCollege.domain}`
                : 'Verified campus'}
            </p>
          </div>
          <button
            type="button"
            onClick={handleReturnToRegistration}
            disabled={isChangingEmail}
            className="text-[13px] font-semibold text-[#163D30] dark:text-[#DAF69A] hover:underline shrink-0"
          >
            Change email
          </button>
        </div>
      ) : null}

      {sandboxEnabled && (
        <div className="rounded-xl border border-[var(--ll-warning)]/35 bg-[var(--ll-warning-bg)] p-3.5 flex items-start gap-2.5 text-[13px] text-[var(--ll-warning)]">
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
          Continue to student profile
          <ArrowRight className="w-4 h-4" aria-hidden="true" />
        </Button>
      </form>

      <div className="pt-4 border-t border-[var(--ll-border)] flex flex-wrap items-center justify-between gap-3 text-[13px] text-[var(--ll-ink-muted)]">
        <button
          type="button"
          onClick={handleReturnToRegistration}
          disabled={isChangingEmail}
          className="inline-flex items-center gap-1 hover:text-[var(--ll-ink)] transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
          Back to registration
        </button>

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
