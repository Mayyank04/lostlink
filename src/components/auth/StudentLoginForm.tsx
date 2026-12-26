'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { Input } from '@/components/ui/Input';
import { PasswordInput } from '@/components/ui/PasswordInput';
import { OtpInput } from '@/components/ui/OtpInput';
import { Button } from '@/components/ui/Button';
import { ServiceStatusNotice } from '@/components/feedback/ServiceStatusNotice';
import { InlineNotice } from '@/components/feedback/InlineNotice';
import { TurnstileWidget } from '@/components/security/TurnstileWidget';
import { appendFlowParams, resolveStudentDestination } from '@/lib/navigation/safeRedirect';
import {
  CheckCircle2,
  AlertCircle,
  ArrowRight,
  ArrowLeft,
  KeyRound,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';

interface DetectedCollege {
  id: string;
  name: string;
  shortName: string | null;
  slug: string;
  domain: string;
  campusSlug?: string;
  primaryColor?: string;
  logoUrl?: string | null;
}

interface SandboxStatus {
  enabled: boolean;
  sandboxOtp: string | null;
  label: string | null;
}

function StudentLoginFormContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, serverAuthenticated, loginWithOtp, sendOtp, login } = useAuth();
  const { success, error } = useToast();

  const intentParam = searchParams.get('intent');
  const nextParam = searchParams.get('next');
  const fromParam = searchParams.get('from');

  const resolvePostAuthTarget = useCallback(
    (apiRedirectTo?: string) => {
      const target = apiRedirectTo || '/dashboard';
      // Always honor required security, verification, onboarding, and admin routes first
      if (
        target.startsWith('/platform-admin') ||
        target.startsWith('/college-admin') ||
        target.startsWith('/profile')
      ) {
        return target;
      }
      if (target.startsWith('/auth/verify-college') || target.startsWith('/onboarding/student')) {
        return appendFlowParams(target, { intent: intentParam, next: nextParam, from: fromParam });
      }
      const resolved = resolveStudentDestination({
        intent: intentParam,
        next: nextParam,
        from: fromParam,
        fallback: target,
      });
      return resolved.href;
    },
    [intentParam, nextParam, fromParam]
  );

  // Redirect already-authenticated users cleanly
  useEffect(() => {
    if (user && serverAuthenticated) {
      const role = String(user.role).toLowerCase();
      if (role === 'platform_admin') {
        router.replace('/platform-admin');
      } else if (
        role === 'college_admin' ||
        role === 'college_moderator' ||
        role === 'campus_security'
      ) {
        router.replace('/college-admin');
      } else if (!user.isOnboarded || (user.membershipStatus && user.membershipStatus !== 'VERIFIED')) {
        router.replace(
          appendFlowParams('/onboarding/student', {
            intent: intentParam,
            next: nextParam,
            from: fromParam,
          })
        );
      } else {
        router.replace(resolvePostAuthTarget('/dashboard'));
      }
    }
  }, [user, serverAuthenticated, router, intentParam, nextParam, fromParam, resolvePostAuthTarget]);

  const [step, setStep] = useState<'email' | 'otp' | 'password'>('email');
  const [email, setEmail] = useState(searchParams.get('email') || '');
  const [otp, setOtp] = useState('');
  const [otpError, setOtpError] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [mfaPromptVisible, setMfaPromptVisible] = useState(false);
  const [mfaChallengeToken, setMfaChallengeToken] = useState<string | undefined>(undefined);
  const [turnstileToken, setTurnstileToken] = useState('');
  const [turnstileResetNonce, setTurnstileResetNonce] = useState(0);
  const [googleOAuthEnabled, setGoogleOAuthEnabled] = useState(
    process.env.NEXT_PUBLIC_GOOGLE_OAUTH_ENABLED === 'true'
  );
  const [serviceUnavailable, setServiceUnavailable] = useState(false);
  const [serviceRequestId, setServiceRequestId] = useState<string | null>(null);
  const [serviceMessage, setServiceMessage] = useState<string | null>(null);
  const [retryingConfig, setRetryingConfig] = useState(false);

  const oauthError = searchParams.get('error');
  const sessionExpired = searchParams.get('reason') === 'session_expired';

  const [isLoading, setIsLoading] = useState(false);
  const [isSendingOtp, setIsSendingOtp] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [detectedCollege, setDetectedCollege] = useState<DetectedCollege | null>(null);
  const [detectionError, setDetectionError] = useState<string | null>(null);
  const [isDetecting, setIsDetecting] = useState(false);

  const [sandboxStatus, setSandboxStatus] = useState<SandboxStatus>({
    enabled: false,
    sandboxOtp: null,
    label: null,
  });

  const [cooldown, setCooldown] = useState(0);

  const fetchPublicStatus = useCallback(async () => {
    setRetryingConfig(true);
    try {
      const [sandboxRes, configRes] = await Promise.all([
        fetch('/api/auth/sandbox-status', { cache: 'no-store' }).catch(() => null),
        fetch('/api/config/public', { cache: 'no-store' }).catch(() => null),
      ]);

      if (sandboxRes?.ok) {
        const sData = await sandboxRes.json().catch(() => null);
        if (sData) setSandboxStatus(sData);
      }

      if (configRes) {
        const cData = await configRes.json().catch(() => null);
        if (typeof cData?.googleOAuthEnabled === 'boolean') {
          setGoogleOAuthEnabled(cData.googleOAuthEnabled);
        }
        if (
          !configRes.ok ||
          cData?.status === 'database_unavailable' ||
          cData?.status === 'schema_not_migrated'
        ) {
          setServiceUnavailable(true);
          setServiceRequestId(cData?.requestId || null);
          setServiceMessage(
            cData?.userMessage || "We're getting things ready. Please try again shortly."
          );
        } else {
          setServiceUnavailable(false);
          setServiceRequestId(null);
          setServiceMessage(null);
        }
      }
    } finally {
      setRetryingConfig(false);
    }
  }, []);

  useEffect(() => {
    void fetchPublicStatus();
  }, [fetchPublicStatus]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => {
      setCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  // Real-time campus email domain detection
  useEffect(() => {
    if (serviceUnavailable) {
      setDetectedCollege(null);
      setDetectionError(null);
      setIsDetecting(false);
      return;
    }

    const trimmed = email.trim();
    if (!trimmed.includes('@') || !trimmed.split('@')[1]?.includes('.')) {
      setDetectedCollege(null);
      setDetectionError(null);
      setIsDetecting(false);
      return;
    }

    const timer = setTimeout(async () => {
      setIsDetecting(true);
      setDetectionError(null);
      try {
        const res = await fetch(`/api/auth/resolve-college?email=${encodeURIComponent(trimmed)}`, {
          cache: 'no-store',
        });
        const data = await res.json().catch(() => null);
        if (res.ok && data?.success && data.college) {
          setDetectedCollege(data.college);
          setDetectionError(null);
        } else if (res.status >= 500) {
          setDetectedCollege(null);
          setServiceUnavailable(true);
        } else {
          setDetectedCollege(null);
          setDetectionError(
            data?.message || 'This domain is not approved for one-time email sign-in.'
          );
        }
      } catch {
        setDetectedCollege(null);
        setDetectionError('Unable to check your campus email domain right now.');
      } finally {
        setIsDetecting(false);
      }
    }, 260);

    return () => clearTimeout(timer);
  }, [email, serviceUnavailable]);

  const handleRequestOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedEmail = email.trim();
    if (!trimmedEmail) return;
    setFormError(null);

    if (!detectedCollege) {
      const msg = detectionError || 'Enter your approved university email address.';
      setFormError(msg);
      return;
    }

    setIsSendingOtp(true);
    try {
      const res = await sendOtp(trimmedEmail);
      if (res.success) {
        if (res.sandboxMode) {
          setSandboxStatus({
            enabled: true,
            sandboxOtp: '123456',
            label: 'LOCAL SANDBOX MODE: TEST OTP 123456',
          });
          success('Sandbox code ready', 'Use local test code 123456.');
        } else {
          success('Code sent', `Check ${trimmedEmail} for your 6-digit code.`);
        }
        setOtp('');
        setOtpError(null);
        setStep('otp');
        setCooldown(60);
      } else {
        setFormError(res.error || 'Could not send a verification code right now.');
        error('Could not send code', res.error || 'Try again shortly.');
      }
    } catch {
      setFormError('Unable to reach the sign-in service. Check your connection and try again.');
    } finally {
      setIsSendingOtp(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedEmail = email.trim();
    const trimmedOtp = otp.trim();
    setOtpError(null);

    if (trimmedOtp.length !== 6) {
      setOtpError('Enter all 6 digits from your verification email.');
      return;
    }

    setIsLoading(true);
    try {
      const res = await loginWithOtp(trimmedEmail, trimmedOtp);
      if (res.success) {
        success('Signed in', 'Welcome back to LostLink.');
        router.push(resolvePostAuthTarget(res.redirectTo));
      } else {
        const msg = res.error || 'That code is invalid or expired.';
        setOtpError(msg);
        error('Verification failed', msg);
      }
    } catch {
      setOtpError('Unable to verify right now. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  const handlePasswordLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) return;
    setFormError(null);

    setIsLoading(true);
    try {
      const res = await login(email.trim(), password, {
        totpCode: mfaPromptVisible ? totpCode.trim() : undefined,
        mfaChallengeToken: mfaPromptVisible ? mfaChallengeToken : undefined,
        turnstileToken: turnstileToken || undefined,
      });
      if (res.success) {
        success('Signed in', 'Welcome back to LostLink.');
        router.push(resolvePostAuthTarget(res.redirectTo));
      } else if (res.mfaRequired) {
        setMfaPromptVisible(true);
        if (res.mfaChallengeToken) {
          setMfaChallengeToken(res.mfaChallengeToken);
        }
        setFormError(null);
      } else {
        const msg = res.error || 'Invalid email or password.';
        setFormError(msg);
        error('Sign-in failed', msg);
        setTurnstileResetNonce((n) => n + 1);
      }
    } catch {
      setFormError('Could not connect to the authentication server.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleResend = async () => {
    if (cooldown > 0 || isSendingOtp) return;
    setIsSendingOtp(true);
    setOtpError(null);
    try {
      const res = await sendOtp(email.trim());
      if (res.success) {
        setCooldown(60);
        success(
          res.sandboxMode ? 'Sandbox code ready' : 'Code resent',
          res.sandboxMode
            ? 'Use local test code 123456.'
            : `A new 6-digit code was sent to ${email.trim()}.`
        );
      } else {
        setOtpError(res.error || 'Could not resend code right now.');
      }
    } catch {
      setOtpError('Could not reach the sign-in service.');
    } finally {
      setIsSendingOtp(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <h1 className="font-display text-[30px] sm:text-[34px] font-extrabold tracking-[-0.025em] leading-[1.12] text-[var(--ll-ink)]">
          {step === 'otp' ? 'Check your inbox' : 'Welcome back'}
        </h1>
        <p className="text-[15px] text-[var(--ll-ink-muted)] leading-relaxed">
          {step === 'otp'
            ? `Enter the 6-digit code we sent to ${email}. Codes expire in 5 minutes.`
            : 'Sign in with a one-time email code or your account password.'}
        </p>
      </div>

      {serviceUnavailable && (
        <ServiceStatusNotice
          title="We're getting things ready."
          message={serviceMessage || 'Please try again shortly.'}
          requestId={serviceRequestId}
          onRetry={() => void fetchPublicStatus()}
          isRetrying={retryingConfig}
        />
      )}

      {sessionExpired && (
        <InlineNotice tone="info" title="Session ended">
          Your session ended. Sign in again to continue.
        </InlineNotice>
      )}

      {oauthError && (
        <div
          role="alert"
          className="rounded-xl border border-[#F59E0B]/40 bg-[#FEF3C7]/60 dark:bg-[#451A03]/35 p-3.5 flex items-start gap-2.5 text-[13px] text-[#92400E] dark:text-[#FDE68A]"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            {oauthError === 'admin_password_mfa_required'
              ? 'Administrator and campus staff accounts must sign in with password and two-factor authentication.'
              : oauthError === 'registration_closed'
              ? 'New account registration is currently closed for this institution.'
              : oauthError === 'membership_pending' || oauthError === 'membership_pending_approval'
              ? 'Your campus membership is awaiting administrator review. You can access campus features once approved.'
              : oauthError === 'membership_declined'
              ? 'Your campus membership request was declined or suspended. Contact your campus administrator for assistance.'
              : oauthError === 'account_suspended'
              ? 'This account is currently suspended. Contact your campus administrator.'
              : 'Google sign-in could not be completed. Use your campus email or password below.'}
          </span>
        </div>
      )}

      {sandboxStatus.enabled && (
        <div className="rounded-xl border border-[#F59E0B]/40 bg-[#FEF3C7]/60 dark:bg-[#451A03]/30 p-3.5 flex items-start gap-2.5 text-[13px] text-[#78350F] dark:text-[#FDE68A]">
          <KeyRound className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="space-y-0.5">
            <p className="font-semibold">Local sandbox mode active</p>
            <p className="opacity-90">
              Request a code first, then enter test OTP{' '}
              <code className="px-1.5 py-0.5 rounded bg-black/10 dark:bg-white/10 font-mono font-bold">
                123456
              </code>
              . No external email is sent.
            </p>
          </div>
        </div>
      )}

      {/* Mode Switcher (Email Code vs Password) when not inside OTP code entry */}
      {step !== 'otp' && (
        <div
          role="tablist"
          aria-label="Sign-in method"
          className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[var(--ll-surface-subtle)] border border-[var(--ll-border)]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={step === 'email'}
            onClick={() => {
              setStep('email');
              setFormError(null);
            }}
            className={`min-h-[40px] px-3 rounded-lg text-[14px] font-semibold transition-colors ${
              step === 'email'
                ? 'bg-[var(--ll-surface)] text-[var(--ll-ink)] shadow-xs'
                : 'text-[var(--ll-ink-muted)] hover:text-[var(--ll-ink)]'
            }`}
          >
            Email code
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={step === 'password'}
            onClick={() => {
              setStep('password');
              setFormError(null);
            }}
            className={`min-h-[40px] px-3 rounded-lg text-[14px] font-semibold transition-colors ${
              step === 'password'
                ? 'bg-[var(--ll-surface)] text-[var(--ll-ink)] shadow-xs'
                : 'text-[var(--ll-ink-muted)] hover:text-[var(--ll-ink)]'
            }`}
          >
            Password
          </button>
        </div>
      )}

      {/* STEP 1: University Email for OTP */}
      {step === 'email' && (
        <form onSubmit={handleRequestOtp} className="space-y-4">
          <Input
            label="University email"
            type="email"
            placeholder="name@university.edu"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              setFormError(null);
            }}
            required
            autoFocus
            autoComplete="email"
            disabled={serviceUnavailable}
          />

          {isDetecting && (
            <div className="flex items-center gap-2 text-[13px] text-[var(--ll-ink-muted)]">
              <div className="w-3.5 h-3.5 border-2 border-[#163D30] dark:border-[#DAF69A] border-t-transparent rounded-full animate-spin" />
              <span>Checking campus domain...</span>
            </div>
          )}

          {detectedCollege && !isDetecting && (
            <div className="flex items-center gap-3 p-3.5 rounded-xl bg-[var(--ll-surface-subtle)] border border-[var(--ll-border)]">
              <CheckCircle2
                className="w-4 h-4 text-[#15803D] dark:text-[#4ADE80] shrink-0"
                aria-hidden="true"
              />
              <div className="min-w-0">
                <p className="text-[14px] font-semibold text-[var(--ll-ink)] truncate">
                  {detectedCollege.name}
                </p>
                <p className="text-[12px] text-[var(--ll-ink-muted)]">
                  Approved domain @{detectedCollege.domain}
                </p>
              </div>
            </div>
          )}

          {detectionError && !isDetecting && email.includes('@') && (
            <div
              role="alert"
              className="flex items-start gap-2.5 p-3.5 rounded-xl border border-[#B91C1C]/25 bg-[#FEF2F2] dark:bg-[#450A0A]/40 text-[13px] text-[#991B1B] dark:text-[#FCA5A5]"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <div className="space-y-1">
                <p>{detectionError}</p>
                <button
                  type="button"
                  onClick={() => {
                    setStep('password');
                    setFormError(null);
                  }}
                  className="font-semibold underline"
                >
                  Registered with a personal email? Sign in with password
                </button>
              </div>
            </div>
          )}

          {formError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 p-3.5 rounded-xl border border-[#B91C1C]/25 bg-[#FEF2F2] dark:bg-[#450A0A]/40 text-[13px] text-[#991B1B] dark:text-[#FCA5A5]"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{formError}</span>
            </div>
          )}

          <Button
            type="submit"
            variant="primary"
            size="lg"
            className="w-full"
            isLoading={isSendingOtp}
            disabled={isSendingOtp || !detectedCollege || serviceUnavailable}
          >
            Send verification code
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </Button>

          {googleOAuthEnabled && (
            <div className="pt-1 space-y-1.5">
              <a
                href="/api/auth/google"
                className="w-full inline-flex items-center justify-center gap-2 min-h-[46px] px-4 rounded-xl border border-[var(--ll-border-strong)] bg-[var(--ll-surface)] hover:bg-[var(--ll-surface-subtle)] text-[var(--ll-ink)] text-[14px] font-semibold transition-colors"
              >
                Continue with Google (Campus email)
              </a>
              <p className="text-[12px] text-center text-[var(--ll-ink-subtle)]">
                Personal Gmail accounts require administrator-reviewed Student ID approval.
              </p>
            </div>
          )}
        </form>
      )}

      {/* STEP 2: 6-Slot OTP Verification */}
      {step === 'otp' && (
        <form onSubmit={handleVerifyOtp} className="space-y-5">
          {detectedCollege && (
            <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-[var(--ll-surface-subtle)] border border-[var(--ll-border)] text-[13px]">
              <span className="font-medium text-[var(--ll-ink)] truncate">{email}</span>
              <button
                type="button"
                onClick={() => {
                  setStep('email');
                  setOtp('');
                  setOtpError(null);
                }}
                className="inline-flex items-center gap-1 font-semibold text-[#163D30] dark:text-[#DAF69A] hover:underline shrink-0"
              >
                <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                Change
              </button>
            </div>
          )}

          <div className="space-y-2">
            <label className="block text-[13px] font-medium text-[var(--ll-ink)]">
              6-digit verification code
            </label>
            <OtpInput
              value={otp}
              onChange={(val) => {
                setOtp(val);
                if (otpError) setOtpError(null);
              }}
              error={otpError}
              disabled={isLoading}
              autoFocus
            />
          </div>

          <Button
            type="submit"
            variant="primary"
            size="lg"
            className="w-full"
            isLoading={isLoading}
            disabled={isLoading || otp.length !== 6}
          >
            Verify and sign in
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </Button>

          <div className="flex items-center justify-between text-[13px] text-[var(--ll-ink-muted)]">
            <button
              type="button"
              onClick={() => {
                setStep('email');
                setOtp('');
                setOtpError(null);
              }}
              className="inline-flex items-center gap-1 hover:text-[var(--ll-ink)] transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              Change email
            </button>

            <button
              type="button"
              onClick={handleResend}
              disabled={cooldown > 0 || isSendingOtp}
              className={`inline-flex items-center gap-1.5 font-semibold ${
                cooldown > 0
                  ? 'text-[var(--ll-ink-subtle)] cursor-not-allowed'
                  : 'text-[#163D30] dark:text-[#DAF69A] hover:underline'
              }`}
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${isSendingOtp ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              {cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend code'}
            </button>
          </div>
        </form>
      )}

      {/* Password Sign-In */}
      {step === 'password' && (
        <form onSubmit={handlePasswordLogin} className="space-y-4">
          <Input
            label="Email address"
            type="email"
            placeholder="you@example.com"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              setFormError(null);
            }}
            required
            autoComplete="username"
            disabled={serviceUnavailable}
          />

          <PasswordInput
            label="Password"
            placeholder="Enter your password"
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              setFormError(null);
            }}
            required
            autoComplete="current-password"
            disabled={serviceUnavailable}
            headerRight={
              <Link
                href="/auth/forgot-password"
                className="text-[13px] font-medium text-[#163D30] dark:text-[#DAF69A] hover:underline"
              >
                Forgot password?
              </Link>
            }
          />

          {mfaPromptVisible && (
            <div className="p-4 rounded-xl bg-[var(--ll-surface-subtle)] border border-[var(--ll-border)] space-y-2.5">
              <div className="flex items-center gap-2 text-[#163D30] dark:text-[#DAF69A] font-semibold text-[13px]">
                <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Two-factor verification required</span>
              </div>
              <Input
                label="Authenticator code or recovery code"
                placeholder="123456 or XXXX-XXXX"
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value)}
                required
                autoFocus
                autoComplete="one-time-code"
              />
            </div>
          )}

          <TurnstileWidget
            resetNonce={turnstileResetNonce}
            onVerify={setTurnstileToken}
          />

          {formError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 p-3.5 rounded-xl border border-[#B91C1C]/25 bg-[#FEF2F2] dark:bg-[#450A0A]/40 text-[13px] text-[#991B1B] dark:text-[#FCA5A5]"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{formError}</span>
            </div>
          )}

          <Button
            type="submit"
            variant="primary"
            size="lg"
            className="w-full"
            isLoading={isLoading}
            disabled={isLoading || serviceUnavailable}
          >
            Sign in with password
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </Button>
        </form>
      )}

      {/* Footer links */}
      <div className="pt-5 border-t border-[var(--ll-border)] space-y-3 text-center">
        <p className="text-[14px] text-[var(--ll-ink-muted)]">
          New to LostLink?{' '}
          <Link
            href={appendFlowParams('/register', {
              intent: intentParam,
              next: nextParam,
              from: fromParam,
            })}
            className="font-semibold text-[#163D30] dark:text-[#DAF69A] hover:underline"
          >
            Create student account
          </Link>
        </p>

        <div className="flex items-center justify-center gap-4 text-[13px] text-[var(--ll-ink-subtle)]">
          <Link
            href="/college-admin/login"
            className="hover:text-[var(--ll-ink)] transition-colors"
          >
            University admin
          </Link>
          <span aria-hidden="true">·</span>
          <Link
            href="/platform-admin/login"
            className="hover:text-[var(--ll-ink)] transition-colors"
          >
            Platform admin
          </Link>
        </div>
      </div>
    </div>
  );
}

export function StudentLoginForm() {
  return (
    <React.Suspense
      fallback={
        <div className="py-12 text-center text-[14px] text-[var(--ll-ink-muted)]">
          Loading sign-in...
        </div>
      }
    >
      <StudentLoginFormContent />
    </React.Suspense>
  );
}
