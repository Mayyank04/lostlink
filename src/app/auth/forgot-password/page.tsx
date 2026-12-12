'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useToast } from '@/context/ToastContext';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { ArrowLeft, KeyRound, CheckCircle2, AlertCircle } from 'lucide-react';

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
        error('Recovery Unavailable', msg);
        return;
      }

      setIsSent(true);
      success(
        'Recovery Request Received',
        'If an account exists for that email, reset instructions have been sent.'
      );
    } catch {
      const msg = 'Network error connecting to the authentication server.';
      setErrorMessage(msg);
      error('Network Error', msg);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="container mx-auto px-4 sm:px-6 py-12 max-w-md space-y-6">
      <div className="text-center space-y-2">
        <div className="w-12 h-12 rounded-xl bg-brandTeal-50 dark:bg-brandTeal-950 border border-brandTeal-200 dark:border-brandTeal-900 text-brandTeal-700 dark:text-brandTeal-300 flex items-center justify-center mx-auto">
          <KeyRound className="w-6 h-6" />
        </div>
        <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
          Reset Password
        </h1>
        <p className="text-xs text-slate-600 dark:text-slate-400">
          Enter your registered email address to receive a single-use password reset link.
        </p>
      </div>

      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
        {isSent ? (
          <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-center space-y-3">
            <CheckCircle2 className="w-8 h-8 text-emerald-700 dark:text-emerald-400 mx-auto" />
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Check your inbox
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              If an active LostLink account is registered to <strong>{email}</strong>, a password reset link expiring in 60 minutes has been sent.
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
              Try a different email
            </Button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4 text-xs">
            <Input
              label="Account Email Address *"
              type="email"
              placeholder="student@university.edu"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoComplete="email"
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
              Send Password Reset Link
            </Button>
          </form>
        )}

        <div className="pt-3 text-center text-xs text-slate-500 border-t border-slate-100 dark:border-slate-800">
          <Link
            href="/login"
            className="inline-flex items-center gap-1 font-semibold text-brandTeal-700 dark:text-brandTeal-400 hover:underline"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Sign In
          </Link>
        </div>
      </div>
    </div>
  );
}
