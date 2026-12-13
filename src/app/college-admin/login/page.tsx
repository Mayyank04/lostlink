'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { TurnstileWidget } from '@/components/security/TurnstileWidget';
import { ShieldCheck, Building2, Eye, EyeOff, ArrowRight, AlertTriangle } from 'lucide-react';

export default function CollegeAdminLoginPage() {
  const router = useRouter();
  const { user, serverAuthenticated, login, logout } = useAuth();
  const { success, error } = useToast();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [mfaRequired, setMfaRequired] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState('');
  const [turnstileResetNonce, setTurnstileResetNonce] = useState(0);
  const [showPassword, setShowPassword] = useState(false);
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
          success('Administrative Session Established', `Welcome back, ${res.user.name}.`);
          router.push('/college-admin');
        } else {
          await logout({ redirectTo: null });
          const msg =
            'Student accounts cannot access the University Administration Portal. Use the Student Sign In page instead.';
          setRoleError(msg);
          error('Administrative Access Denied', msg);
        }
      } else if (res.mfaRequired) {
        setMfaRequired(true);
        setRoleError(null);
        error(
          'Authenticator Code Required',
          res.error || 'Enter your 6-digit TOTP authenticator code or recovery code.'
        );
      } else {
        setRoleError(res.error || 'Invalid administrator credentials.');
        error('Sign In Failed', res.error || 'Invalid administrator credentials.');
        setTurnstileResetNonce((n) => n + 1);
      }
    } catch {
      const msg = 'Could not communicate with authentication server.';
      setRoleError(msg);
      error('Network Error', msg);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="container mx-auto px-4 sm:px-6 py-12 max-w-md space-y-6">
      <div className="text-center space-y-2">
        <div className="w-12 h-12 rounded-2xl bg-brandTeal-600 text-white flex items-center justify-center mx-auto shadow-sm">
          <Building2 className="w-6 h-6" />
        </div>
        <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-brandTeal-50 dark:bg-brandTeal-950/60 text-brandTeal-700 dark:text-brandTeal-300 border border-brandTeal-200 dark:border-brandTeal-800/60">
          <ShieldCheck className="w-3.5 h-3.5" />
          <span>University Administration Portal</span>
        </div>
        <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
          University Admin &amp; Campus Desk Sign In
        </h1>
        <p className="text-xs text-slate-500 max-w-sm mx-auto">
          Restricted to authorized university administrators, moderators, and campus security desk staff.
        </p>
      </div>

      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm space-y-5">
        {roleError && (
          <div
            role="alert"
            className="p-3.5 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/30 text-xs text-rose-800 dark:text-rose-200 flex items-start gap-2.5"
          >
            <AlertTriangle className="w-4 h-4 text-rose-600 mt-0.5 shrink-0" />
            <div>
              <p className="font-semibold">Sign-In Notice</p>
              <p className="text-[11px] mt-0.5">{roleError}</p>
            </div>
          </div>
        )}

        <form onSubmit={handleLogin} className="space-y-4 text-xs">
          <Input
            label="Staff / Administrator Email *"
            type="email"
            placeholder="coordinator@iilm.edu"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            autoComplete="username"
          />

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label
                htmlFor="college-admin-password"
                className="block text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300"
              >
                Password *
              </label>
              <Link
                href="/auth/forgot-password"
                className="text-[11px] text-brandTeal-700 dark:text-brandTeal-400 hover:underline"
              >
                Forgot password?
              </Link>
            </div>
            <div className="relative">
              <input
                id="college-admin-password"
                type={showPassword ? 'text' : 'password'}
                placeholder="••••••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                autoComplete="current-password"
                className="w-full px-3.5 py-2.5 pr-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-brandTeal-500/20 focus:border-brandTeal-600 transition"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-700 dark:hover:text-slate-300"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {mfaRequired && (
            <div className="p-3.5 rounded-xl bg-brandTeal-50/70 dark:bg-brandTeal-950/30 border border-brandTeal-200 dark:border-brandTeal-900 space-y-2">
              <div className="flex items-center gap-1.5 text-brandTeal-800 dark:text-brandTeal-300 font-semibold text-xs">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>Two-Factor Verification</span>
              </div>
              <Input
                label="6-Digit Authenticator Code or Recovery Code *"
                placeholder="123456 or XXXX-XXXX"
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value)}
                required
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
            className="w-full flex items-center justify-center gap-2 py-2.5 font-semibold text-xs mt-2"
            disabled={isLoading}
            isLoading={isLoading}
          >
            Sign In to University Administration
            <ArrowRight className="w-3.5 h-3.5" />
          </Button>
        </form>

        <div className="pt-2 border-t border-slate-100 dark:border-slate-800 text-center space-y-2">
          <p className="text-xs text-slate-500">
            Are you a student?{' '}
            <Link
              href="/login"
              className="font-semibold text-brandTeal-700 dark:text-brandTeal-400 hover:underline"
            >
              Sign In to Student Portal
            </Link>
          </p>

          <div className="pt-1 text-[11px] text-slate-500">
            <Link
              href="/platform-admin/login"
              className="hover:text-slate-800 dark:hover:text-slate-200 transition underline underline-offset-2"
            >
              Platform Administrator Sign In
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
