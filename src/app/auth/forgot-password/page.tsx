'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useToast } from '@/context/ToastContext';
import { AuthSplitShell } from '@/components/auth/AuthSplitShell';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { ArrowLeft, CheckCircle2, AlertCircle } from 'lucide-react';

export default function ForgotPasswordPage() {
  const { success, error } = useToast();
  const [email, setEmail] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isSent, setIsSent] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = email.trim().toLowerCase();
    if (!trimmed) return;

    setIsLoading(true);
    setErrorMessage(null);
    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: trimmed }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = data.error || 'Unable to process password recovery right now.';
        setErrorMessage(msg);
        error('Recovery unavailable', msg);
        return;
      }

      setIsSent(true);
      success(
        'Check your inbox',
        'If an account exists for that email, reset instructions have been sent.'
      );
    } catch {
      const msg = 'Could not connect to the authentication server.';
      setErrorMessage(msg);
      error('Network error', msg);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <AuthSplitShell
      asideHeading="Back in quickly."
      asideBody="Reset your password with a single-use recovery link. Previous active sessions are revoked automatically once you set a new password."
    >
      <div className="space-y-6">
        <div className="space-y-2">
          <h1 className="font-display text-[30px] sm:text-[34px] font-extrabold tracking-[-0.025em] leading-[1.12] text-[var(--ll-ink)]">
            Reset password
          </h1>
          <p className="text-[15px] text-[var(--ll-ink-muted)] leading-relaxed">
            Enter your registered email address to receive a single-use reset link.
          </p>
        </div>

        {isSent ? (
          <div className="p-5 rounded-2xl bg-[var(--ll-surface-subtle)] border border-[var(--ll-border)] space-y-3.5">
            <div className="flex items-center gap-2.5 text-[#15803D] dark:text-[#4ADE80] font-display font-bold text-[16px]">
              <CheckCircle2 className="w-5 h-5 shrink-0" aria-hidden="true" />
              <span>Check your inbox</span>
            </div>
            <p className="text-[14px] text-[var(--ll-ink-muted)] leading-relaxed">
              If an active LostLink account is registered to <strong className="text-[var(--ll-ink)]">{email}</strong>, a reset link expiring in 60 minutes has been sent.
            </p>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                setIsSent(false);
                setEmail('');
              }}
            >
              Use a different email
            </Button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <Input
              label="Account email *"
              type="email"
              placeholder="name@iilm.edu"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoFocus
              autoComplete="email"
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
              Send reset link
            </Button>
          </form>
        )}

        <div className="pt-4 border-t border-[var(--ll-border)] text-center">
          <Link
            href="/login"
            className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-[#163D30] dark:text-[#DAF69A] hover:underline"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            Back to sign in
          </Link>
        </div>
      </div>
    </AuthSplitShell>
  );
}
