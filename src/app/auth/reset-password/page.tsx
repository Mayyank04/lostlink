'use client';

import React, { useState, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useToast } from '@/context/ToastContext';
import { AuthSplitShell } from '@/components/auth/AuthSplitShell';
import { PasswordInput } from '@/components/ui/PasswordInput';
import { Button } from '@/components/ui/Button';
import { InlineNotice } from '@/components/feedback/InlineNotice';
import { CheckCircle2 } from 'lucide-react';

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
      <div className="space-y-4">
        <InlineNotice tone="warning" title="Missing reset link">
          Open the password reset link directly from your email, or request a fresh recovery link.
        </InlineNotice>
        <Link
          href="/auth/forgot-password"
          className="inline-flex items-center justify-center min-h-[44px] px-5 py-2.5 rounded-xl bg-[#163D30] hover:bg-[#102F25] text-white dark:bg-[#DAF69A] dark:hover:bg-[#E7FCA8] dark:text-[#102F25] text-[14px] font-semibold transition-colors"
        >
          Request new reset link
        </Link>
      </div>
    );
  }

  const mismatch = confirmPassword.length > 0 && password !== confirmPassword;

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
          <div className="flex items-center gap-2 text-[var(--ll-success)] font-display font-bold text-[16px]">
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
            onChange={(e) => {
              setPassword(e.target.value);
              if (errorMessage) setErrorMessage(null);
            }}
            showStrength
            required
            autoComplete="new-password"
          />

          <PasswordInput
            label="Confirm new password *"
            placeholder="Repeat new password"
            value={confirmPassword}
            onChange={(e) => {
              setConfirmPassword(e.target.value);
              if (errorMessage) setErrorMessage(null);
            }}
            error={mismatch ? 'Passwords do not match.' : undefined}
            required
            autoComplete="new-password"
          />

          {errorMessage && (
            <InlineNotice tone="danger">{errorMessage}</InlineNotice>
          )}

          <Button
            type="submit"
            variant="primary"
            size="lg"
            className="w-full"
            isLoading={isLoading}
            disabled={isLoading || mismatch}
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
