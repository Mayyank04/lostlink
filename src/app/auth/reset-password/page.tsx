'use client';

import React, { useState, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useToast } from '@/context/ToastContext';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { Lock, AlertCircle, CheckCircle2 } from 'lucide-react';

function ResetPasswordForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get('token') || '';
  const { success, error } = useToast();

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isComplete, setIsComplete] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (!token) {
    return (
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 text-center">
        <AlertCircle className="w-8 h-8 text-amber-600 mx-auto" />
        <h2 className="text-base font-bold text-slate-900 dark:text-white">
          Missing Reset Token
        </h2>
        <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
          Open the password reset link sent to your email address, or request a new recovery link.
        </p>
        <div className="pt-1">
          <Link href="/auth/forgot-password">
            <Button type="button" variant="primary" size="sm">
              Request New Reset Link
            </Button>
          </Link>
        </div>
      </div>
    );
  }

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (password.length < 8) {
      setErrorMessage('Password must be at least 8 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMessage('Passwords do not match.');
      return;
    }

    setIsLoading(true);
    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = data.error || 'This reset link is invalid or has expired.';
        setErrorMessage(msg);
        error('Reset Failed', msg);
        return;
      }

      setIsComplete(true);
      success('Password Updated', 'All previous sessions were revoked. You may now sign in.');
      setTimeout(() => router.push('/login'), 1500);
    } catch {
      const msg = 'Network error connecting to the authentication server.';
      setErrorMessage(msg);
      error('Network Error', msg);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
      {isComplete ? (
        <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-center space-y-3">
          <CheckCircle2 className="w-8 h-8 text-emerald-700 dark:text-emerald-400 mx-auto" />
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            Password Changed Successfully
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-300">
            Redirecting you to the sign-in screen...
          </p>
        </div>
      ) : (
        <form onSubmit={handleReset} className="space-y-4 text-xs">
          <Input
            label="New Password *"
            type="password"
            placeholder="At least 8 characters"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            autoComplete="new-password"
          />

          <Input
            label="Confirm New Password *"
            type="password"
            placeholder="Repeat new password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            required
            autoComplete="new-password"
          />

          {errorMessage && (
            <div className="flex items-start gap-2 p-3 rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          )}

          <Button
            type="submit"
            variant="primary"
            size="md"
            className="w-full text-xs font-semibold"
            isLoading={isLoading}
            disabled={isLoading}
          >
            Update Password &amp; Revoke Old Sessions
          </Button>
        </form>
      )}

      <div className="pt-3 text-center text-xs text-slate-500 border-t border-slate-100 dark:border-slate-800">
        <Link
          href="/login"
          className="font-semibold text-brandTeal-700 dark:text-brandTeal-400 hover:underline"
        >
          Return to Sign In
        </Link>
      </div>
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <div className="container mx-auto px-4 sm:px-6 py-12 max-w-md space-y-6">
      <div className="text-center space-y-2">
        <div className="w-12 h-12 rounded-xl bg-brandTeal-50 dark:bg-brandTeal-950 border border-brandTeal-200 dark:border-brandTeal-900 text-brandTeal-700 dark:text-brandTeal-300 flex items-center justify-center mx-auto">
          <Lock className="w-6 h-6" />
        </div>
        <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
          Set New Password
        </h1>
        <p className="text-xs text-slate-600 dark:text-slate-400">
          Choose a strong password for your LostLink account.
        </p>
      </div>

      <Suspense
        fallback={
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center text-xs text-slate-500">
            Validating recovery link...
          </div>
        }
      >
        <ResetPasswordForm />
      </Suspense>
    </div>
  );
}
