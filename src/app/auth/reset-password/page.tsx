'use client';

import React, { useState, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useToast } from '@/context/ToastContext';
import { AuthSplitShell } from '@/components/auth/AuthSplitShell';
import { PasswordInput } from '@/components/ui/PasswordInput';
import { Button } from '@/components/ui/Button';
import { AlertCircle, CheckCircle2 } from 'lucide-react';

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
      <div className="p-5 rounded-2xl bg-[var(--ll-surface-subtle)] border border-[var(--ll-border)] space-y-4">
        <div className="flex items-center gap-2.5 text-[#B45309] dark:text-[#FCD34D] font-display font-bold text-[16px]">
          <AlertCircle className="w-5 h-5 shrink-0" aria-hidden="true" />
          <span>Missing reset link</span>
        </div>
        <p className="text-[14px] text-[var(--ll-ink-muted)] leading-relaxed">
          Open the password reset link from your email, or request a fresh recovery link.
        </p>
        <Link href="/auth/forgot-password">
          <Button type="button" variant="primary" size="md">
            Request new reset link
          </Button>
        </Link>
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
        error('Reset failed', msg);
        return;
      }

      setIsComplete(true);
      success('Password updated', 'Previous sessions were revoked. You can sign in now.');
      setTimeout(() => router.push('/login'), 1500);
    } catch {
      const msg = 'Could not connect to the authentication server.';
      setErrorMessage(msg);
      error('Network error', msg);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="space-y-5">
      {isComplete ? (
        <div className="p-5 rounded-2xl bg-[var(--ll-surface-subtle)] border border-[var(--ll-border)] space-y-2.5">
          <div className="flex items-center gap-2 text-[#15803D] dark:text-[#4ADE80] font-display font-bold text-[16px]">
            <CheckCircle2 className="w-5 h-5 shrink-0" aria-hidden="true" />
            <span>Password updated</span>
          </div>
          <p className="text-[14px] text-[var(--ll-ink-muted)]">
            Redirecting you to sign in...
          </p>
        </div>
      ) : (
        <form onSubmit={handleReset} className="space-y-4">
          <PasswordInput
            label="New password *"
            placeholder="At least 8 characters"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            autoComplete="new-password"
          />

          <PasswordInput
            label="Confirm new password *"
            placeholder="Repeat new password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            required
            autoComplete="new-password"
          />

          {errorMessage && (
            <div
              role="alert"
              className="flex items-start gap-2.5 p-3.5 rounded-xl bg-[#FEF2F2] dark:bg-[#450A0A]/40 border border-[#B91C1C]/25 text-[13px] text-[#991B1B] dark:text-[#FCA5A5]"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{errorMessage}</span>
            </div>
          )}

          <Button
            type="submit"
            variant="primary"
            size="lg"
            className="w-full"
            isLoading={isLoading}
            disabled={isLoading}
          >
            Update password
          </Button>
        </form>
      )}

      <div className="pt-4 border-t border-[var(--ll-border)] text-center">
        <Link
          href="/login"
          className="text-[14px] font-semibold text-[#163D30] dark:text-[#DAF69A] hover:underline"
        >
          Return to sign in
        </Link>
      </div>
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <AuthSplitShell
      asideHeading="Choose a fresh password."
      asideBody="Once saved, all prior active sessions are signed out automatically to keep your campus account protected."
    >
      <div className="space-y-6">
        <div className="space-y-2">
          <h1 className="font-display text-[30px] sm:text-[34px] font-extrabold tracking-[-0.025em] leading-[1.12] text-[var(--ll-ink)]">
            Set new password
          </h1>
          <p className="text-[15px] text-[var(--ll-ink-muted)] leading-relaxed">
            Pick a strong password of at least 8 characters for your LostLink account.
          </p>
        </div>

        <Suspense
          fallback={
            <div className="py-10 text-center text-[14px] text-[var(--ll-ink-muted)]">
              Validating recovery link...
            </div>
          }
        >
          <ResetPasswordForm />
        </Suspense>
      </div>
    </AuthSplitShell>
  );
}
