'use client';

import React, { useState, useEffect, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Mail, CheckCircle2, ArrowRight, RefreshCw, AlertCircle, Clock } from 'lucide-react';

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
    primaryColor?: string;
    logoUrl?: string | null;
  } | null>(null);
  const [isResolving, setIsResolving] = useState(true);
  const [resolveError, setResolveError] = useState<string | null>(null);

  // Active session conflict detection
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

  // Resolve campus context: supports BOTH Method A (university email) & Method B (personal email + manual admin review)
  useEffect(() => {
    if (!email) {
      setIsResolving(false);
      setResolveError('No email address provided. Please return to registration or sign in.');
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
          if (!cancelled) {
            setResolvedCollege(
              urlCollegeId
                ? {
                    id: urlCollegeId,
                    name: 'IILM University, Greater Noida',
                    shortName: 'IILM',
                    slug: 'iilm-greater-noida',
                  }
                : null
            );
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
            // Allow manual-review personal email verification if user navigated directly with collegeId
            setResolvedCollege({
              id: urlCollegeId,
              name: 'IILM University, Greater Noida',
              shortName: 'IILM',
              slug: 'iilm-greater-noida',
            });
            setResolveError(null);
          } else {
            setResolveError(
              data?.message ||
                'Unable to resolve your email domain to an approved university.'
            );
          }
        }
      } catch {
        if (!cancelled) {
          setResolveError(
            'Failed to connect to university domain registry. Check your internet connection and retry.'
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

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!otpCode.trim() || otpCode.trim().length !== 6) {
      error('Input Required', 'Please enter the 6-digit verification code.');
      return;
    }

    if (hasSessionConflict) {
      error(
        'Active Session Conflict',
        'Please sign out of your current session before verifying a new account.'
      );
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
          success(
            'Email Verified',
            'Your email is confirmed. A campus administrator will now review your Student ID.'
          );
        } else {
          success('University Email Verified', 'Your student identity is now active.');
          router.push('/onboarding/student');
        }
      } else {
        error('Verification Failed', data.error || 'The code provided is invalid or has expired.');
      }
    } catch (err: any) {
      error('Verification Error', err.message || 'Unable to complete verification right now.');
    } finally {
      setIsVerifying(false);
    }
  };

  const handleResendCode = async () => {
    if (!email || resendCooldown > 0) return;

    setIsResending(true);
    try {
      const res = await fetch('/api/auth/resend-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email,
          collegeId: resolvedCollege?.id || urlCollegeId || undefined,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setResendCooldown(60);
        success(
          'Verification Code Requested',
          data.message || 'A fresh 6-digit code has been sent to your inbox.'
        );
      } else {
        error('Resend Failed', data.error || 'Failed to send verification code.');
      }
    } catch (err: any) {
      error('Network Error', err.message || 'Could not communicate with authentication server.');
    } finally {
      setIsResending(false);
    }
  };

  if (pendingAdminVerifiedCollege) {
    return (
      <div className="container mx-auto px-4 sm:px-6 py-12 max-w-md">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 text-center space-y-4">
          <div className="w-12 h-12 rounded-full bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-6 h-6" />
          </div>
          <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white">
            Email Verified — Awaiting Campus Approval
          </h1>
          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            Your email address (<strong>{email}</strong>) is verified. Your enrollment request for{' '}
            <strong>{pendingAdminVerifiedCollege}</strong> is queued for review by an authorized university administrator. Campus lost-and-found browsing unlocks immediately once approved.
          </p>
          <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200 flex items-center justify-center gap-2">
            <Clock className="w-4 h-4 shrink-0" />
            <span>Status: Pending University Administrator Approval</span>
          </div>
          <div className="pt-2 flex flex-col sm:flex-row gap-2 justify-center">
            <Link
              href="/login"
              className="inline-flex items-center justify-center px-4 py-2 rounded-lg bg-brandTeal-600 hover:bg-brandTeal-700 text-white text-xs font-semibold transition-colors"
            >
              Go to Sign In
            </Link>
            <Link
              href="/"
              className="inline-flex items-center justify-center px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            >
              Back to Home
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="container mx-auto px-4 sm:px-6 py-12 max-w-md space-y-6">
      <div className="text-center space-y-2">
        <div className="w-12 h-12 rounded-2xl bg-brandTeal-100 dark:bg-brandTeal-950 text-brandTeal-700 dark:text-brandTeal-300 flex items-center justify-center mx-auto shadow-sm">
          <Mail className="w-6 h-6" />
        </div>
        <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
          {isManualMode ? 'Verify Your Contact Email' : 'Verify University Email'}
        </h1>
        <p className="text-xs text-slate-500">
          Enter the 6-digit verification code sent to{' '}
          <strong className="text-slate-800 dark:text-slate-200">
            {email || 'your registered email'}
          </strong>
        </p>
      </div>

      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-card space-y-5">
        {/* Email delivery failure recovery banner */}
        {initialEmailFailed && (
          <div
            role="alert"
            className="p-3.5 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 text-xs text-amber-900 dark:text-amber-200 space-y-1.5"
          >
            <div className="flex items-center gap-2 font-semibold">
              <AlertCircle className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
              <span>Account Created — Verification Email Delayed</span>
            </div>
            <p className="leading-relaxed">
              Your account was saved safely, but the verification email could not be delivered right now. Tap <strong>Resend Code</strong> below to try sending it again.
            </p>
          </div>
        )}

        {/* Active Session Conflict Alert */}
        {hasSessionConflict && user && (
          <div className="p-4 rounded-xl border border-amber-300 dark:border-amber-700/60 bg-amber-50/80 dark:bg-amber-950/30 text-xs space-y-2">
            <div className="flex items-center gap-2 font-bold text-amber-900 dark:text-amber-200">
              <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
              Active Session Conflict
            </div>
            <p className="text-amber-800 dark:text-amber-300 leading-relaxed">
              You are currently signed in as <strong>{user.email}</strong>. Sign out before verifying{' '}
              <strong>{email}</strong>.
            </p>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="text-xs w-full font-semibold border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200"
              onClick={async () => {
                await logout();
                window.location.reload();
              }}
            >
              Sign Out of {user.email} to Proceed
            </Button>
          </div>
        )}

        {/* Resolved University Banner */}
        {isResolving ? (
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-xs text-center text-slate-500 animate-pulse">
            Loading campus verification details...
          </div>
        ) : resolveError ? (
          <div className="p-4 rounded-xl border border-rose-300 dark:border-rose-800/60 bg-rose-50/80 dark:bg-rose-950/30 text-xs space-y-2">
            <div className="flex items-center gap-2 font-bold text-rose-900 dark:text-rose-200">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              Verification Setup Error
            </div>
            <p className="text-rose-800 dark:text-rose-300 leading-relaxed">{resolveError}</p>
            <Link
              href="/register"
              className="inline-block pt-1 font-semibold text-brandTeal-700 dark:text-brandTeal-400 hover:underline"
            >
              Return to Registration →
            </Link>
          </div>
        ) : resolvedCollege ? (
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-xs space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500 font-semibold uppercase text-[10px]">
                {isManualMode ? 'Campus Membership Request' : 'Verified Campus'}
              </span>
              <span className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-400 px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/60">
                {isManualMode ? 'Admin Review After Email' : 'Institutional Domain'}
              </span>
            </div>
            <p className="font-bold text-slate-900 dark:text-white text-sm">
              {resolvedCollege.name}
            </p>
            {resolvedCollege.domain && (
              <p className="text-[11px] text-slate-500">
                Approved Domain: @{resolvedCollege.domain}
              </p>
            )}
          </div>
        ) : null}

        {sandboxEnabled && (
          <div className="rounded-xl border border-amber-300 dark:border-amber-700/60 bg-amber-50/80 dark:bg-amber-950/30 p-3 text-xs space-y-1">
            <span className="font-bold text-amber-900 dark:text-amber-200 uppercase tracking-wider text-[11px] block">
              SANDBOX MODE — TEST OTP: 123456
            </span>
            <p className="text-[11px] text-amber-800 dark:text-amber-300">
              Submit code{' '}
              <code className="px-1 py-0.5 rounded bg-amber-200/60 dark:bg-amber-900/60 font-mono font-bold">
                123456
              </code>{' '}
              to verify locally without waiting for email.
            </p>
          </div>
        )}

        <form onSubmit={handleVerify} className="space-y-4 text-xs">
          <Input
            label="6-Digit Email Code"
            value={otpCode}
            onChange={(e) => setOtpCode(e.target.value.replace(/[^0-9]/g, '').slice(0, 6))}
            placeholder="123456"
            inputMode="numeric"
            helperText="Check your inbox and spam folder for the 6-digit verification code."
            className="text-center font-mono text-lg font-bold tracking-widest"
            maxLength={6}
            disabled={Boolean(resolveError) || hasSessionConflict}
            required
          />

          <Button
            type="submit"
            variant="primary"
            size="md"
            className="w-full text-xs font-bold"
            isLoading={isVerifying}
            disabled={
              Boolean(resolveError) ||
              hasSessionConflict ||
              isResolving ||
              otpCode.trim().length !== 6
            }
          >
            {isManualMode ? 'Verify Email & Submit for Review' : 'Complete Verification'}
            <ArrowRight className="w-4 h-4 ml-1" />
          </Button>
        </form>

        <div className="pt-2 text-center text-xs text-slate-500 flex items-center justify-center gap-1.5">
          <span>Didn&apos;t receive the code?</span>
          <button
            type="button"
            onClick={handleResendCode}
            disabled={
              isResending || resendCooldown > 0 || Boolean(resolveError) || hasSessionConflict
            }
            className="inline-flex items-center gap-1 text-brandTeal-700 dark:text-brandTeal-400 font-semibold hover:underline disabled:opacity-50"
          >
            <RefreshCw className={`w-3 h-3 ${isResending ? 'animate-spin' : ''}`} />
            {isResending
              ? 'Sending...'
              : resendCooldown > 0
              ? `Resend in ${resendCooldown}s`
              : 'Resend Code'}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function VerifyCollegePage() {
  return (
    <Suspense
      fallback={
        <div className="p-12 text-center text-xs text-slate-500">
          Loading verification session...
        </div>
      }
    >
      <VerifyCollegeContent />
    </Suspense>
  );
}
