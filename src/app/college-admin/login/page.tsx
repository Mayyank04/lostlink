'use client';

import React, { useState, useEffect, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { AuthSplitShell } from '@/components/auth/AuthSplitShell';
import { Input } from '@/components/ui/Input';
import { PasswordInput } from '@/components/ui/PasswordInput';
import { Button } from '@/components/ui/Button';
import { InlineNotice } from '@/components/feedback/InlineNotice';
import { TurnstileWidget } from '@/components/security/TurnstileWidget';
import { ShieldCheck, ArrowRight, AlertTriangle } from 'lucide-react';

function CollegeAdminLoginContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, serverAuthenticated, login, logout } = useAuth();
  const { success, error } = useToast();
  const sessionExpired = searchParams.get('reason') === 'session_expired';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [mfaRequired, setMfaRequired] = useState(false);
  const [mfaChallengeToken, setMfaChallengeToken] = useState<string | undefined>(undefined);
  const [turnstileToken, setTurnstileToken] = useState('');
  const [turnstileResetNonce, setTurnstileResetNonce] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [roleError, setRoleError] = useState<string | null>(null);

  useEffect(() => {
    if (!user || !serverAuthenticated) return;
    const r = String(user.role).toLowerCase();
    if (
      r === 'college_admin' ||
      r === 'college_moderator' ||
      r === 'campus_security' ||
      r === 'platform_admin'
    ) {
      router.replace('/college-admin');
    }
  }, [user, serverAuthenticated, router]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) return;

    setIsLoading(true);
    setRoleError(null);

    try {
      const res = await login(email.trim(), password, {
        totpCode: mfaRequired ? totpCode.trim() : undefined,
        mfaChallengeToken: mfaRequired ? mfaChallengeToken : undefined,
        turnstileToken: turnstileToken || undefined,
      });

      if (res.success && res.user) {
        const role = String(res.user.role).toUpperCase();
        if (
          role === 'COLLEGE_ADMIN' ||
          role === 'COLLEGE_MODERATOR' ||
          role === 'CAMPUS_SECURITY' ||
          role === 'PLATFORM_ADMIN'
        ) {
          success('Signed in', `Welcome back, ${res.user.name}.`);
          router.push('/college-admin');
        } else {
          await logout({ redirectTo: null });
          const msg =
            'Student accounts cannot sign in here. Use the Student Sign In page instead.';
          setRoleError(msg);
          error('Access denied', msg);
        }
      } else if (res.mfaRequired) {
        setMfaRequired(true);
        if (res.mfaChallengeToken) {
          setMfaChallengeToken(res.mfaChallengeToken);
        }
        setRoleError(null);
      } else {
        setRoleError(res.error || 'Invalid administrator credentials.');
        error('Sign-in failed', res.error || 'Invalid administrator credentials.');
        setTurnstileResetNonce((n) => n + 1);
      }
    } catch {
      const msg = 'Could not reach the authentication server.';
      setRoleError(msg);
      error('Network error', msg);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <AuthSplitShell
      portalBadge="University staff"
      asideHeading="University admin and desk custody."
      asideBody="Review pending student memberships, manage approved campus locations, and verify item handovers at security desks."
    >
      <div className="space-y-6">
        <div className="space-y-2">
          <h1 className="font-display text-[28px] sm:text-[32px] font-extrabold tracking-[-0.025em] leading-[1.12] text-[var(--ll-ink)]">
            University admin sign in
          </h1>
          <p className="text-[15px] text-[var(--ll-ink-muted)] leading-relaxed">
            For authorized university administrators, moderators, and campus desk staff.
          </p>
        </div>

        {sessionExpired && (
          <InlineNotice tone="info" title="Session ended">
            Your session ended. Sign in again to continue.
          </InlineNotice>
        )}

        {roleError && (
          <div
            role="alert"
            className="p-3.5 rounded-xl border border-[#B91C1C]/25 bg-[#FEF2F2] dark:bg-[#450A0A]/40 text-[13px] text-[#991B1B] dark:text-[#FCA5A5] flex items-start gap-2.5"
          >
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{roleError}</span>
          </div>
        )}

        <form onSubmit={handleLogin} className="space-y-4">
          <Input
            label="Staff email *"
            type="email"
            placeholder="coordinator@iilm.edu"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            autoComplete="username"
          />

          <PasswordInput
            id="college-admin-password"
            label="Password *"
            placeholder="Enter your password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            autoComplete="current-password"
            headerRight={
              <Link
                href="/auth/forgot-password"
                className="text-[13px] font-medium text-[#163D30] dark:text-[#DAF69A] hover:underline"
              >
                Forgot password?
              </Link>
            }
          />

          {mfaRequired && (
            <div className="p-4 rounded-xl bg-[var(--ll-surface-subtle)] border border-[var(--ll-border)] space-y-2.5">
              <div className="flex items-center gap-2 text-[#163D30] dark:text-[#DAF69A] font-semibold text-[13px]">
                <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Two-factor verification</span>
              </div>
              <Input
                label="6-digit authenticator code or recovery code *"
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
            action="college_admin_login"
            resetNonce={turnstileResetNonce}
            onVerify={setTurnstileToken}
          />

          <Button
            type="submit"
            variant="primary"
            size="lg"
            className="w-full"
            disabled={isLoading}
            isLoading={isLoading}
          >
            Sign in to university portal
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </Button>
        </form>

        <div className="pt-5 border-t border-[var(--ll-border)] text-center space-y-2.5 text-[13px] text-[var(--ll-ink-muted)]">
          <p>
            Are you a student?{' '}
            <Link
              href="/login"
              className="font-semibold text-[#163D30] dark:text-[#DAF69A] hover:underline"
            >
              Go to student sign in
            </Link>
          </p>
          <p>
            <Link
              href="/platform-admin/login"
              className="text-[var(--ll-ink-subtle)] hover:text-[var(--ll-ink)] transition-colors"
            >
              Platform administrator sign in
            </Link>
          </p>
        </div>
      </div>
    </AuthSplitShell>
  );
}

export default function CollegeAdminLoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[var(--ll-bg)]" />}>
      <CollegeAdminLoginContent />
    </Suspense>
  );
}
