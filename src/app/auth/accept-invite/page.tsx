'use client';

import React, { useState, useEffect, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { ShieldCheck, AlertCircle, Building2, CheckCircle2 } from 'lucide-react';

interface InviteDetails {
  email: string;
  role: string;
  collegeName: string;
  collegeSlug: string;
  expiresAt: string;
}

function AcceptInviteContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get('token') || '';
  const { refreshUser } = useAuth();
  const { success, error } = useToast();

  const [invite, setInvite] = useState<InviteDetails | null>(null);
  const [loadingInvite, setLoadingInvite] = useState(true);
  const [inviteError, setInviteError] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [completed, setCompleted] = useState(false);

  useEffect(() => {
    if (!token) {
      setInviteError('No invitation token was provided in this link.');
      setLoadingInvite(false);
      return;
    }

    fetch(`/api/auth/accept-invite?token=${encodeURIComponent(token)}`, { cache: 'no-store' })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.invitation) {
          setInviteError(data.error || 'This administrator invitation is invalid or expired.');
        } else {
          setInvite(data.invitation);
        }
      })
      .catch(() => {
        setInviteError('Could not validate your invitation link right now.');
      })
      .finally(() => setLoadingInvite(false));
  }, [token]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || name.trim().length < 2) {
      error('Name Required', 'Please enter your full name.');
      return;
    }
    if (password.length < 10) {
      error('Stronger Password Required', 'Administrator passwords must be at least 10 characters.');
      return;
    }
    if (password !== confirmPassword) {
      error('Password Mismatch', 'Both password fields must match.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/accept-invite', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token,
          name: name.trim(),
          password,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        error('Activation Failed', data.error || 'Unable to accept administrator invitation.');
        return;
      }

      await refreshUser();
      setCompleted(true);
      success('Administrator Account Ready', `Welcome to ${invite?.collegeName || 'LostLink'}.`);
      setTimeout(() => router.push('/college-admin'), 1000);
    } catch {
      error('Network Error', 'Unable to reach the authentication server.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loadingInvite) {
    return (
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center text-xs text-slate-500">
        Verifying institutional administrator invitation...
      </div>
    );
  }

  if (inviteError || !invite) {
    return (
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 text-center">
        <AlertCircle className="w-8 h-8 text-rose-600 mx-auto" />
        <h2 className="text-base font-bold text-slate-900 dark:text-white">
          Invitation Unavailable
        </h2>
        <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
          {inviteError || 'This invitation link is no longer valid.'}
        </p>
        <Link href="/college-admin/login">
          <Button type="button" variant="outline" size="sm">
            Go to College Admin Sign In
          </Button>
        </Link>
      </div>
    );
  }

  if (completed) {
    return (
      <div className="rounded-2xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 p-6 text-center space-y-3">
        <CheckCircle2 className="w-8 h-8 text-emerald-700 dark:text-emerald-400 mx-auto" />
        <h2 className="text-base font-bold text-slate-900 dark:text-white">
          Administrator Access Activated
        </h2>
        <p className="text-xs text-slate-600 dark:text-slate-300">
          Opening your College Admin Dashboard...
        </p>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
      <div className="p-3.5 rounded-xl bg-teal-50 dark:bg-teal-950/30 border border-teal-200 dark:border-teal-800 flex items-start gap-3">
        <Building2 className="w-5 h-5 text-brandTeal-700 dark:text-brandTeal-400 shrink-0 mt-0.5" />
        <div className="text-xs space-y-0.5">
          <p className="font-bold text-slate-900 dark:text-white">{invite.collegeName}</p>
          <p className="text-slate-600 dark:text-slate-300">
            Role: <span className="font-semibold">{invite.role.replace('_', ' ')}</span>
          </p>
          <p className="text-slate-500 font-mono text-[11px]">{invite.email}</p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4 text-xs">
        <Input
          label="Full Name *"
          type="text"
          placeholder="Your institutional name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
          autoComplete="name"
        />

        <Input
          label="Administrator Password *"
          type="password"
          placeholder="Minimum 10 characters"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          autoComplete="new-password"
          helperText="Use a unique passphrase of at least 10 characters."
        />

        <Input
          label="Confirm Password *"
          type="password"
          placeholder="Repeat password"
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
          required
          autoComplete="new-password"
        />

        <Button
          type="submit"
          variant="primary"
          size="md"
          className="w-full text-xs font-semibold"
          isLoading={submitting}
          disabled={submitting}
        >
          Activate College Administrator Account
        </Button>
      </form>
    </div>
  );
}

export default function AcceptInvitePage() {
  return (
    <div className="container mx-auto px-4 sm:px-6 py-12 max-w-md space-y-6">
      <div className="text-center space-y-2">
        <div className="w-12 h-12 rounded-xl bg-brandTeal-700 text-white flex items-center justify-center mx-auto">
          <ShieldCheck className="w-6 h-6" />
        </div>
        <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
          Accept Administrator Invitation
        </h1>
        <p className="text-xs text-slate-600 dark:text-slate-400">
          Complete setup to manage campuses, claims, and student verification for your institution.
        </p>
      </div>

      <Suspense
        fallback={
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center text-xs text-slate-500">
            Loading invitation...
          </div>
        }
      >
        <AcceptInviteContent />
      </Suspense>
    </div>
  );
}
