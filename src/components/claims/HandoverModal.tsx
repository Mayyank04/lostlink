'use client';

import React, { useState, useEffect } from 'react';
import { ClaimRequest } from '@/types/claim';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { InlineNotice } from '@/components/feedback/InlineNotice';
import { ClaimService } from '@/lib/services/api';
import { useToast } from '@/context/ToastContext';
import { useAuth } from '@/context/AuthContext';
import { ShieldCheck, KeyRound, MapPin, Clock, RefreshCw, Copy, Check } from 'lucide-react';

interface HandoverModalProps {
  claim: ClaimRequest;
  isOpen: boolean;
  onClose: () => void;
  onHandoverCompleted?: () => void;
}

export const HandoverModal: React.FC<HandoverModalProps> = ({
  claim,
  isOpen,
  onClose,
  onHandoverCompleted,
}) => {
  const { user } = useAuth();
  const { success, error } = useToast();

  const [code, setCode] = useState('');
  const [issuedCode, setIssuedCode] = useState<string | null>(
    claim.handover?.secretVerificationCode && /^\d{6}$/.test(claim.handover.secretVerificationCode)
      ? claim.handover.secretVerificationCode
      : null
  );
  const [expiresAt, setExpiresAt] = useState<string | null>(claim.handover?.expiresAt || null);
  const [moderatorOverride, setModeratorOverride] = useState(false);
  const [copied, setCopied] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [inlineError, setInlineError] = useState('');

  useEffect(() => {
    setIssuedCode(
      claim.handover?.secretVerificationCode && /^\d{6}$/.test(claim.handover.secretVerificationCode)
        ? claim.handover.secretVerificationCode
        : null
    );
    setExpiresAt(claim.handover?.expiresAt || null);
    setInlineError('');
    setCode('');
    setModeratorOverride(false);
  }, [claim.id, claim.handover?.secretVerificationCode, claim.handover?.expiresAt, isOpen]);

  const isClaimant = user?.id === claim.claimantId;
  const isFinder = user?.id === claim.finderId;
  const isAdmin =
    user?.role === 'college_admin' ||
    user?.role === 'college_moderator' ||
    user?.role === 'platform_admin';

  // Claimants can NEVER confirm their own physical handover
  const canConfirmAsFinderOrAdmin = (isFinder || isAdmin) && !isClaimant;

  const attemptsUsed = claim.handover?.attempts ?? 0;
  const maxAttempts = claim.handover?.maxAttempts ?? 5;
  const challengeExpiredOrLocked = Boolean(
    claim.handover?.status === 'EXPIRED' ||
      (expiresAt && new Date(expiresAt).getTime() <= Date.now()) ||
      attemptsUsed >= maxAttempts
  );

  const handleGenerateOrRegenerate = async () => {
    setIsGenerating(true);
    setInlineError('');
    try {
      const res = claim.handover?.challengeId
        ? await ClaimService.regenerateHandoverCode(claim.id)
        : await ClaimService.initiateHandover(
            claim.id,
            claim.handover?.handoverLocation || 'Campus Lost & Found Desk'
          );

      if (res.success && res.code) {
        setIssuedCode(res.code);
        setExpiresAt(res.expiresAt || null);
        success(
          'Pickup code ready',
          'Present this single-use 6-digit code in person after inspecting your item.'
        );
        onHandoverCompleted?.();
      } else {
        const msg = res.error || 'Ensure the claim has been approved before generating a pickup code.';
        setInlineError(msg);
        error('Unable to generate code', msg);
      }
    } finally {
      setIsGenerating(false);
    }
  };

  const handleCopy = async () => {
    if (!issuedCode || typeof navigator === 'undefined' || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(issuedCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleConfirm = async () => {
    if (!canConfirmAsFinderOrAdmin || isSubmitting) return;
    setIsSubmitting(true);
    setInlineError('');
    try {
      const role = isAdmin ? 'admin' : 'finder';
      const res = await ClaimService.confirmHandover(
        claim.id,
        role,
        moderatorOverride ? undefined : code,
        { moderatorOverride }
      );
      if (res.success) {
        success(
          'Handover confirmed',
          'The return is verified and the item has been marked as returned.'
        );
        onHandoverCompleted?.();
        onClose();
      } else {
        setInlineError(res.message);
        error('Verification failed', res.message);
        onHandoverCompleted?.();
      }
    } catch {
      const msg = 'Unable to complete handover confirmation right now.';
      setInlineError(msg);
      error('Verification error', msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Verified campus handover"
      description={`${claim.referenceNumber} · ${claim.report.title}`}
      maxWidth="md"
    >
      <div className="space-y-4">
        <div className="p-4 rounded-xl bg-[var(--ll-bg)] border border-[var(--ll-border)] space-y-2.5 text-[13px]">
          <div className="flex items-start gap-2.5">
            <MapPin className="w-4 h-4 text-[#163D30] dark:text-[#DAF69A] shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <p className="font-semibold text-[var(--ll-ink)]">Campus pickup desk</p>
              <p className="text-[var(--ll-ink-muted)]">
                {claim.handover?.handoverLocation || 'Main Campus Security / Custody Desk'}
              </p>
            </div>
          </div>
          <div className="flex items-start gap-2.5">
            <Clock className="w-4 h-4 text-[var(--ll-ink-subtle)] shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <p className="font-semibold text-[var(--ll-ink)]">Safe handover practice</p>
              <p className="text-[var(--ll-ink-muted)]">
                Meet during campus operating hours at a staffed reception or security desk. Inspect the belonging before sharing your code.
              </p>
            </div>
          </div>
        </div>

        {inlineError && (
          <InlineNotice tone="danger" title="Handover check failed">
            {inlineError}
          </InlineNotice>
        )}

        {isClaimant && !canConfirmAsFinderOrAdmin ? (
          <div className="p-5 rounded-xl bg-[var(--ll-info-bg)] border border-[var(--ll-info-border)] space-y-3.5 text-center">
            <div className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-[#163D30] dark:text-[#DAF69A]">
              <KeyRound className="w-4 h-4" aria-hidden="true" />
              <span>Single-use 6-digit pickup code</span>
            </div>

            {issuedCode && !challengeExpiredOrLocked ? (
              <>
                <div className="flex items-center justify-center gap-2.5">
                  <div className="ll-mono text-[32px] font-extrabold tracking-[0.22em] text-[#163D30] dark:text-[#DAF69A] tabular-nums">
                    {issuedCode}
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={handleCopy}
                    aria-label="Copy 6-digit pickup code"
                  >
                    {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                  </Button>
                </div>

                <p className="text-[13px] text-[var(--ll-ink-muted)] leading-relaxed max-w-sm mx-auto">
                  Read this code aloud to the finder or campus desk officer only after confirming the item in person.
                </p>

                {expiresAt && (
                  <p className="text-[12px] text-[var(--ll-ink-subtle)] tabular-nums">
                    Valid until {new Date(expiresAt).toLocaleString()} · {Math.max(0, maxAttempts - attemptsUsed)} of {maxAttempts} tries remaining
                  </p>
                )}

                <div className="pt-1">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleGenerateOrRegenerate}
                    isLoading={isGenerating}
                  >
                    <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                    Regenerate pickup code
                  </Button>
                </div>
              </>
            ) : (
              <div className="space-y-3 py-1">
                <p className="text-[13px] text-[var(--ll-ink-muted)] leading-relaxed">
                  {challengeExpiredOrLocked
                    ? 'Your previous pickup code expired or reached its verification attempt limit. Generate a fresh 6-digit code to continue.'
                    : 'Generate a single-use 6-digit pickup code when you are ready to collect your item.'}
                </p>
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  onClick={handleGenerateOrRegenerate}
                  isLoading={isGenerating}
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  {claim.handover?.challengeId ? 'Generate fresh pickup code' : 'Generate pickup code'}
                </Button>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-3.5">
            {!moderatorOverride && (
              <Input
                label="Claimant's 6-digit pickup code"
                placeholder="Enter 6-digit code"
                inputMode="numeric"
                autoComplete="one-time-code"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/[^0-9]/g, '').slice(0, 6))}
                helperText={`Ask the claimant to show their single-use code in person (${Math.max(
                  0,
                  maxAttempts - attemptsUsed
                )} of ${maxAttempts} verification tries remaining).`}
              />
            )}

            {isAdmin && (
              <label className="flex items-start gap-2.5 p-3 rounded-xl bg-[var(--ll-bg)] border border-[var(--ll-border)] cursor-pointer text-[12.5px]">
                <input
                  type="checkbox"
                  checked={moderatorOverride}
                  onChange={(e) => setModeratorOverride(e.target.checked)}
                  className="mt-0.5 rounded border-[var(--ll-border-strong)]"
                />
                <span className="text-[var(--ll-ink-muted)] leading-snug">
                  <strong className="text-[var(--ll-ink)]">Campus desk ID override:</strong>{' '}
                  Confirm in-person release after physically verifying the claimant&apos;s university ID card at the desk without OTP.
                </span>
              </label>
            )}
          </div>
        )}

        <div className="p-3.5 rounded-xl bg-[var(--ll-surface-subtle)] border border-[var(--ll-border)] text-[12.5px] text-[var(--ll-ink-muted)] leading-relaxed flex items-start gap-2.5">
          <ShieldCheck className="w-4 h-4 text-[#163D30] dark:text-[#DAF69A] shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            Confirming handover logs an immutable custody record, marks the found item as returned, and resolves matching lost reports.
          </span>
        </div>

        <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[var(--ll-border)]">
          <Button type="button" variant="outline" size="sm" onClick={onClose} disabled={isSubmitting}>
            Close
          </Button>
          {canConfirmAsFinderOrAdmin && (
            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={handleConfirm}
              isLoading={isSubmitting}
              disabled={!moderatorOverride && code.trim().length !== 6}
            >
              Confirm handover complete
            </Button>
          )}
        </div>
      </div>
    </Modal>
  );
};
