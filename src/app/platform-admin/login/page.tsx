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

function PlatformAdminLoginContent() {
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
    if (String(user.role).toLowerCase() === 'platform_admin') {
      router.replace('/platform-admin');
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
        if (String(res.user.role).toUpperCase() === 'PLATFORM_ADMIN') {
          success('Signed in', 'Platform administrator session started.');
          router.push('/platform-admin');
        } else {
          await logout({ redirectTo: null });
          const msg = 'Only authorized platform administrators can sign in here.';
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
      portalBadge="Platform admin"
      asideHeading="Platform governance and security."
      asideBody="Manage institutional configuration, verified domains, university admin invitations, and platform-wide audit controls."
    >
      <div className="space-y-6">
        <div className="space-y-2">
          <h1 className="font-display text-[28px] sm:text-[32px] font-extrabold tracking-[-0.025em] leading-[1.12] text-[var(--ll-ink)]">
            Platform admin sign in
          </h1>
          <p className="text-[15px] text-[var(--ll-ink-muted)] leading-relaxed">
            Restricted to root platform administrators with password and two-factor authentication.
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
            label="Platform administrator email *"
            type="email"
            placeholder="admin@lostlink.cv"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            autoComplete="username"
          />

          <PasswordInput
            id="platform-admin-password"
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
            action="platform_admin_login"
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
            Sign in as platform admin
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </Button>
        </form>

        <div className="pt-5 border-t border-[var(--ll-border)] flex items-center justify-center gap-4 text-[13px] text-[var(--ll-ink-subtle)]">
          <Link href="/login" className="hover:text-[var(--ll-ink)] transition-colors">
            Student sign in
          </Link>
          <span aria-hidden="true">·</span>
          <Link href="/college-admin/login" className="hover:text-[var(--ll-ink)] transition-colors">
            University admin
          </Link>
        </div>
      </div>
    </AuthSplitShell>
  );
}

export default function PlatformAdminLoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[var(--ll-bg)]" />}>
      <PlatformAdminLoginContent />
    </Suspense>
  );
}
