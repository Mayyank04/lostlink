'use client';

import React, { useState, useEffect } from 'react';
import { ShieldCheck, AlertTriangle } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { PasswordInput } from '@/components/ui/PasswordInput';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';

interface AdminReauthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onVerified: () => void | Promise<void>;
  mfaEnabled?: boolean;
  actionDescription?: string;
}

/**
 * Step-up administrator reauthentication modal (Sudo Mode — 15-minute window).
 * Verifies Argon2id password plus TOTP/recovery code when MFA is active.
 */
export function AdminReauthModal({
  isOpen,
  onClose,
  onVerified,
  mfaEnabled = false,
  actionDescription = 'confirm this sensitive administrative action',
}: AdminReauthModalProps) {
  const [password, setPassword] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [requiresMfa, setRequiresMfa] = useState(mfaEnabled);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setPassword('');
      setTotpCode('');
      setRequiresMfa(mfaEnabled);
      setErrorMsg(null);
      setIsSubmitting(false);
    }
  }, [isOpen, mfaEnabled]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password) return;

    setIsSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/auth/reauthenticate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          currentPassword: password,
          totpCode: totpCode.trim() || undefined,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (data.mfaRequired) {
          setRequiresMfa(true);
        }
        setErrorMsg(data.error || 'Could not verify administrator credentials.');
        return;
      }

      setPassword('');
      setTotpCode('');
      onClose();
      await onVerified();
    } catch {
      setErrorMsg('Unable to reach the authentication server. Please retry.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Confirm administrator identity"
      description={`Reauthenticate to ${actionDescription}. Verification stays active for 15 minutes.`}
      maxWidth="sm"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {errorMsg && (
          <div
            role="alert"
            className="flex items-start gap-2.5 p-3 rounded-xl border border-[var(--ll-danger)]/30 bg-[var(--ll-danger-bg)] text-[13px] text-[var(--ll-danger)]"
          >
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{errorMsg}</span>
          </div>
        )}

        <PasswordInput
          id="admin-reauth-password"
          label="Administrator password *"
          placeholder="Enter your current password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          autoComplete="current-password"
        />

        {requiresMfa && (
          <div className="p-3.5 rounded-xl bg-[var(--ll-surface-subtle)] border border-[var(--ll-border)] space-y-2">
            <div className="flex items-center gap-2 text-[13px] font-semibold text-[#163D30] dark:text-[#DAF69A]">
              <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Two-factor verification required</span>
            </div>
            <Input
              id="admin-reauth-totp"
              label="6-digit authenticator code or recovery code *"
              placeholder="123456 or XXXX-XXXX"
              value={totpCode}
              onChange={(e) => setTotpCode(e.target.value)}
              required
              autoComplete="one-time-code"
            />
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-3 border-t border-[var(--ll-border)]">
          <Button type="button" variant="outline" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            variant="primary"
            size="sm"
            isLoading={isSubmitting}
            disabled={isSubmitting || !password || (requiresMfa && !totpCode.trim())}
          >
            Verify &amp; continue
          </Button>
        </div>
      </form>
    </Modal>
  );
}
