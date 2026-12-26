'use client';

import React, { useState, useEffect, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { AuthSplitShell } from '@/components/auth/AuthSplitShell';
import { Input } from '@/components/ui/Input';
import { PasswordInput } from '@/components/ui/PasswordInput';
import { Button, buttonVariants } from '@/components/ui/Button';
import { AlertCircle, Building2, CheckCircle2 } from 'lucide-react';

interface InviteDetails {
  email: string;
  role: string;
  collegeName?: string;
  collegeSlug?: string;
  college?: {
    id: string;
    name: string;
    slug: string;
  };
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
      setInviteError('No invitation token was included in this link.');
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
      error('Name required', 'Enter your full name.');
      return;
    }
    if (password.length < 10) {
      error('Stronger password required', 'Administrator passwords must be at least 10 characters.');
      return;
    }
    if (password !== confirmPassword) {
      error('Password mismatch', 'Both password fields must match.');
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
        error('Activation failed', data.error || 'Unable to accept administrator invitation.');
        return;
      }

      await refreshUser();
      setCompleted(true);
      success(
        'Administrator account ready',
        `Welcome to ${invite?.college?.name || invite?.collegeName || 'LostLink'}.`
      );
      setTimeout(() => router.push('/college-admin'), 1000);
    } catch {
      error('Network error', 'Unable to reach the authentication server.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loadingInvite) {
    return (
      <div className="py-10 text-center text-[14px] text-[var(--ll-ink-muted)]">
        Verifying administrator invitation...
      </div>
    );
  }

  if (inviteError || !invite) {
    return (
      <div className="p-5 rounded-2xl bg-[var(--ll-surface-subtle)] border border-[var(--ll-border)] space-y-4">
        <div className="flex items-center gap-2.5 text-[#B91C1C] dark:text-[#FCA5A5] font-display font-bold text-[16px]">
          <AlertCircle className="w-5 h-5 shrink-0" aria-hidden="true" />
          <span>Invitation unavailable</span>
        </div>
        <p className="text-[14px] text-[var(--ll-ink-muted)] leading-relaxed">
          {inviteError || 'This invitation link is no longer valid.'}
        </p>
        <Link
          href="/college-admin/login"
          className={buttonVariants({ variant: 'outline', size: 'md' })}
        >
          Go to university admin sign in
        </Link>
      </div>
    );
  }

  if (completed) {
    return (
      <div className="p-5 rounded-2xl bg-[var(--ll-surface-subtle)] border border-[var(--ll-border)] space-y-2.5">
        <div className="flex items-center gap-2 text-[#15803D] dark:text-[#4ADE80] font-display font-bold text-[16px]">
          <CheckCircle2 className="w-5 h-5 shrink-0" aria-hidden="true" />
          <span>Administrator access activated</span>
        </div>
        <p className="text-[14px] text-[var(--ll-ink-muted)]">
          Opening your university administration workspace...
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="p-4 rounded-xl bg-[var(--ll-surface-subtle)] border border-[var(--ll-border)] flex items-start gap-3">
        <Building2 className="w-5 h-5 text-[#163D30] dark:text-[#DAF69A] shrink-0 mt-0.5" aria-hidden="true" />
        <div className="text-[13px] space-y-0.5 min-w-0">
          <p className="font-semibold text-[var(--ll-ink)]">
            {invite.college?.name || invite.collegeName}
          </p>
          <p className="text-[var(--ll-ink-muted)]">Role: {invite.role.replace('_', ' ')}</p>
          <p className="font-mono text-[12px] text-[var(--ll-ink-subtle)] truncate">{invite.email}</p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <Input
          label="Full name *"
          type="text"
          placeholder="Your full name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
          autoComplete="name"
        />

        <PasswordInput
          label="Administrator password *"
          placeholder="Minimum 10 characters"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          autoComplete="new-password"
          helperText="Use a unique passphrase of at least 10 characters."
        />

        <PasswordInput
          label="Confirm password *"
          placeholder="Repeat password"
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
          required
          autoComplete="new-password"
        />

        <Button
          type="submit"
          variant="primary"
          size="lg"
          className="w-full"
          isLoading={submitting}
          disabled={submitting}
        >
          Activate administrator account
        </Button>
      </form>
    </div>
  );
}

export default function AcceptInvitePage() {
  return (
    <AuthSplitShell
      portalBadge="University admin"
      asideHeading="Manage campus recovery cleanly."
      asideBody="Activate your staff account to verify student memberships, configure campus desk locations, and oversee ownership claims."
    >
      <div className="space-y-6">
        <div className="space-y-2">
          <h1 className="font-display text-[30px] sm:text-[34px] font-extrabold tracking-[-0.025em] leading-[1.12] text-[var(--ll-ink)]">
            Accept admin invitation
          </h1>
          <p className="text-[15px] text-[var(--ll-ink-muted)] leading-relaxed">
            Set up your password to access your institution&apos;s administration portal.
          </p>
        </div>

        <Suspense
          fallback={
            <div className="py-10 text-center text-[14px] text-[var(--ll-ink-muted)]">
              Loading invitation...
            </div>
          }
        >
          <AcceptInviteContent />
        </Suspense>
      </div>
    </AuthSplitShell>
  );
}
