'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { ClaimRequest, ClaimStatus, isHandoverReadyStatus } from '@/types/claim';
import { ClaimService, MessageService } from '@/lib/services/api';
import { useCampusSync } from '@/hooks/useCampusSync';
import { ClaimStatusTimeline } from '@/components/claims/ClaimStatusTimeline';
import { HandoverModal } from '@/components/claims/HandoverModal';
import { PhotoUploader } from '@/components/reports/PhotoUploader';
import { PageContainer } from '@/components/ui/PageShell';
import { Badge } from '@/components/ui/Badge';
import { Button, buttonVariants } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Textarea } from '@/components/ui/Textarea';
import { Modal } from '@/components/ui/Modal';
import { InlineNotice } from '@/components/feedback/InlineNotice';
import { formatDate, formatDateTime } from '@/lib/utils';
import {
  ShieldCheck,
  CheckCircle2,
  XCircle,
  KeyRound,
  ArrowLeft,
  MapPin,
  AlertTriangle,
  FilePlus2,
  MessageSquare,
  MessageSquarePlus,
  RefreshCw,
  ExternalLink,
  Ban,
  Flag,
  Lock,
} from 'lucide-react';

const LIFECYCLE_STEPS = [
  { key: 'submitted', label: 'Claim submitted' },
  { key: 'review', label: 'Proof review' },
  { key: 'handover', label: 'Campus handover' },
  { key: 'returned', label: 'Returned' },
] as const;

function getProgressStepIndex(status: ClaimStatus): number {
  if (status === 'completed') return 3;
  if (status === 'approved' || status === 'handover_pending') return 2;
  if (status === 'under_review' || status === 'disputed') return 1;
  return 0;
}

function getStatusBadgeProps(status: ClaimStatus): {
  label: string;
  variant: 'warning' | 'info' | 'success' | 'danger' | 'secondary';
} {
  switch (status) {
    case 'pending':
      return { label: 'Awaiting review', variant: 'warning' };
    case 'under_review':
      return { label: 'Under review', variant: 'info' };
    case 'approved':
    case 'handover_pending':
      return { label: 'Ready for handover', variant: 'success' };
    case 'disputed':
      return { label: 'Disputed — admin review', variant: 'danger' };
    case 'completed':
      return { label: 'Returned', variant: 'success' };
    case 'cancelled':
      return { label: 'Withdrawn', variant: 'secondary' };
    case 'rejected':
      return { label: 'Declined', variant: 'danger' };
  }
}

export default function ClaimDetailPage() {
  const params = useParams();
  const router = useRouter();
  const id = params?.id as string;
  const { user } = useAuth();
  const { success, error } = useToast();

  const [claim, setClaim] = useState<ClaimRequest | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isUpdating, setIsUpdating] = useState(false);
  const [isOpeningChat, setIsOpeningChat] = useState(false);

  // Modals
  const [handoverModalOpen, setHandoverModalOpen] = useState(false);
  const [rejectModalOpen, setRejectModalOpen] = useState(false);
  const [requestEvidenceModalOpen, setRequestEvidenceModalOpen] = useState(false);
  const [addEvidenceModalOpen, setAddEvidenceModalOpen] = useState(false);
  const [disputeModalOpen, setDisputeModalOpen] = useState(false);
  const [cancelModalOpen, setCancelModalOpen] = useState(false);

  // Modal form fields
  const [rejectReason, setRejectReason] = useState('');
  const [evidencePrompt, setEvidencePrompt] = useState('');
  const [supplementalNotes, setSupplementalNotes] = useState('');
  const [supplementalSerial, setSupplementalSerial] = useState('');
  const [supplementalImages, setSupplementalImages] = useState<string[]>([]);
  const [disputeReason, setDisputeReason] = useState('');

  const loadClaim = useCallback(
    async (options?: { silent?: boolean }) => {
      if (!id) return;
      if (!options?.silent) {
        setIsLoading(true);
      }
      try {
        const data = await ClaimService.getClaimById(id);
        if (data || !options?.silent) {
          setClaim(data);
        }
      } catch {
        if (!options?.silent) {
          setClaim(null);
        }
      } finally {
        if (!options?.silent) {
          setIsLoading(false);
        }
      }
    },
    [id]
  );

  useEffect(() => {
    void loadClaim();
  }, [loadClaim]);

  const anyModalOpen =
    handoverModalOpen ||
    rejectModalOpen ||
    requestEvidenceModalOpen ||
    addEvidenceModalOpen ||
    disputeModalOpen ||
    cancelModalOpen;

  useCampusSync({
    tags: ['claims', 'items'],
    enabled: Boolean(id),
    pollIntervalMs: 15000,
    pauseWhen: anyModalOpen || isUpdating,
    onSync: () => loadClaim({ silent: true }),
  });

  if (isLoading) {
    return (
      <PageContainer size="narrow" className="py-14 text-center space-y-3">
        <div
          className="w-9 h-9 border-2 border-[#163D30] dark:border-[#DAF69A] border-t-transparent rounded-full animate-spin mx-auto"
          aria-hidden="true"
        />
        <p className="text-[13.5px] text-[var(--ll-ink-muted)]">Loading claim verification case...</p>
      </PageContainer>
    );
  }

  if (!claim) {
    return (
      <PageContainer size="narrow" className="py-16 text-center space-y-4">
        <h1 className="font-display text-[22px] font-bold text-[var(--ll-ink)]">Claim not found</h1>
        <p className="text-[14px] text-[var(--ll-ink-muted)] max-w-md mx-auto">
          This ownership claim does not exist or you do not have permission to inspect it.
        </p>
        <Link href="/claims" className={buttonVariants({ variant: 'primary', size: 'sm' })}>
          Return to claims
        </Link>
      </PageContainer>
    );
  }

  const isClaimant = user?.id === claim.claimantId;
  const isFinder = user?.id === claim.finderId;
  const isAdmin =
    user?.role === 'college_admin' ||
    user?.role === 'college_moderator' ||
    user?.role === 'platform_admin';

  // Dispute governance: Finder can review PENDING/UNDER_REVIEW; ONLY admins can decide DISPUTED claims
  const canDecideOpen = (isFinder || isAdmin) && !isClaimant;
  const canResolveDispute = isAdmin && !isClaimant;
  const canReviewNow =
    (canDecideOpen && (claim.status === 'pending' || claim.status === 'under_review')) ||
    (canResolveDispute && claim.status === 'disputed');

  const handoverReady = isHandoverReadyStatus(claim.status);
  const isTerminal =
    claim.status === 'completed' || claim.status === 'rejected' || claim.status === 'cancelled';

  const canClaimantSubmitEvidence =
    isClaimant &&
    (claim.status === 'pending' || claim.status === 'under_review' || claim.status === 'disputed');
  const canWithdraw =
    (isClaimant || isAdmin) &&
    !isTerminal;
  const canRaiseDispute =
    (isClaimant || isFinder || isAdmin) &&
    (claim.status === 'pending' ||
      claim.status === 'under_review' ||
      claim.status === 'approved' ||
      claim.status === 'handover_pending');

  const statusBadge = getStatusBadgeProps(claim.status);
  const activeStep = getProgressStepIndex(claim.status);
  const attemptsUsed = claim.handover?.attempts ?? 0;
  const maxAttempts = claim.handover?.maxAttempts ?? 5;
  const challengeExpiredOrLocked = Boolean(
    claim.handover?.status === 'EXPIRED' ||
      (claim.handover?.expiresAt && new Date(claim.handover.expiresAt).getTime() <= Date.now()) ||
      attemptsUsed >= maxAttempts
  );

  const canMessageCounterpart = Boolean(
    user &&
      ((isClaimant && claim.finderId && claim.finderId !== user.id) ||
        ((isFinder || isAdmin) && claim.claimantId && claim.claimantId !== user.id))
  );

  const handleOpenClaimChat = async () => {
    if (!user || !claim) return;
    const recipientId = isClaimant ? claim.finderId : claim.claimantId;
    const recipientName = isClaimant ? claim.finderName : claim.claimantName;
    if (!recipientId || recipientId === user.id) {
      router.push('/messages');
      return;
    }
    setIsOpeningChat(true);
    try {
      const created = await MessageService.createConversation({
        id: '',
        reportId: claim.reportId,
        claimId: claim.id,
        itemTitle: claim.report?.title || 'Campus Claim',
        itemReference: claim.referenceNumber || claim.id,
        participants: [{ id: recipientId, name: recipientName || 'Participant', role: 'student' }],
        unreadCount: 0,
      });
      router.push(
        created.id ? `/messages?conversationId=${encodeURIComponent(created.id)}` : '/messages'
      );
    } catch (err: unknown) {
      error(
        'Cannot open chat',
        err instanceof Error ? err.message : 'Unable to start claim conversation.'
      );
    } finally {
      setIsOpeningChat(false);
    }
  };

  const handleApprove = async () => {
    setIsUpdating(true);
    try {
      const actorRole = isAdmin ? 'campus_admin' : 'finder';
      const actorName = user?.name || (isAdmin ? 'Campus Custodian' : 'Finder');
      await ClaimService.updateClaimStatus(
        claim.id,
        'approved',
        actorName,
        actorRole,
        'Ownership proof confirmed. Single-use pickup code issued for campus handover.'
      );
      success('Claim approved', 'A single-use 6-digit pickup code has been issued to the claimant.');
      await loadClaim();
    } catch (e: unknown) {
      error('Could not approve claim', e instanceof Error ? e.message : 'Please try again.');
    } finally {
      setIsUpdating(false);
    }
  };

  const handleReject = async () => {
    if (!rejectReason.trim()) return;
    setIsUpdating(true);
    try {
      const actorRole = isAdmin ? 'campus_admin' : 'finder';
      const actorName = user?.name || (isAdmin ? 'Campus Custodian' : 'Finder');
      await ClaimService.updateClaimStatus(
        claim.id,
        'rejected',
        actorName,
        actorRole,
        rejectReason.trim()
      );
      success('Claim declined', 'The claimant has been notified.');
      setRejectModalOpen(false);
      setRejectReason('');
      await loadClaim();
    } catch (e: unknown) {
      error('Could not decline claim', e instanceof Error ? e.message : 'Please try again.');
    } finally {
      setIsUpdating(false);
    }
  };

  const handleRequestEvidence = async () => {
    if (evidencePrompt.trim().length < 5) return;
    setIsUpdating(true);
    try {
      const res = await ClaimService.requestAdditionalEvidence(claim.id, evidencePrompt.trim());
      if (res.success) {
        success('Proof requested', 'The claimant has been asked to submit additional proof.');
        setRequestEvidenceModalOpen(false);
        setEvidencePrompt('');
        await loadClaim();
      } else {
        error('Request failed', res.error || 'Unable to send proof request.');
      }
    } finally {
      setIsUpdating(false);
    }
  };

  const handleSubmitEvidence = async () => {
    if (supplementalNotes.trim().length < 3) return;
    setIsUpdating(true);
    try {
      const res = await ClaimService.submitSupplementalEvidence(claim.id, {
        notes: supplementalNotes.trim(),
        serialSnippet: supplementalSerial.trim() || null,
        fileUrl: supplementalImages[0] || null,
      });
      if (res.success) {
        success('Evidence submitted', 'Your encrypted supplemental proof has been added to this case.');
        setAddEvidenceModalOpen(false);
        setSupplementalNotes('');
        setSupplementalSerial('');
        setSupplementalImages([]);
        await loadClaim();
      } else {
        error('Submission failed', res.error || 'Unable to record supplemental proof.');
      }
    } finally {
      setIsUpdating(false);
    }
  };

  const handleDispute = async () => {
    if (disputeReason.trim().length < 5) return;
    setIsUpdating(true);
    try {
      const res = await ClaimService.disputeClaim(claim.id, disputeReason.trim());
      if (res.success) {
        success('Dispute escalated', 'Campus custodians have been notified to review this claim.');
        setDisputeModalOpen(false);
        setDisputeReason('');
        await loadClaim();
      } else {
        error('Escalation failed', res.error || 'Unable to raise dispute.');
      }
    } finally {
      setIsUpdating(false);
    }
  };

  const handleCancel = async () => {
    setIsUpdating(true);
    try {
      const res = await ClaimService.cancelClaim(claim.id);
      if (res.success) {
        success('Claim withdrawn', 'This ownership claim has been closed.');
        setCancelModalOpen(false);
        await loadClaim();
      } else {
        error('Withdrawal failed', res.error || 'Unable to withdraw claim.');
      }
    } finally {
      setIsUpdating(false);
    }
  };

  const handleRegenerateCode = async () => {
    setIsUpdating(true);
    try {
      const res = await ClaimService.regenerateHandoverCode(claim.id);
      if (res.success) {
        success('Pickup code rotated', 'A fresh single-use 6-digit pickup code is now active.');
        await loadClaim();
      } else {
        error('Could not regenerate code', res.error || 'Please try again.');
      }
    } finally {
      setIsUpdating(false);
    }
  };

  return (
    <PageContainer size="default" className="py-8 sm:py-10 space-y-6">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/claims"
          className="inline-flex items-center gap-1.5 text-[13.5px] font-semibold text-[var(--ll-ink-muted)] hover:text-[var(--ll-ink)] transition-colors"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          Back to claims
        </Link>

        <div className="flex items-center gap-2.5">
          <span className="ll-mono text-[12px] font-semibold text-[var(--ll-ink)] bg-[var(--ll-surface)] border border-[var(--ll-border)] px-2.5 py-1 rounded-lg">
            {claim.referenceNumber}
          </span>
          <Badge variant={statusBadge.variant}>
            {statusBadge.label}
          </Badge>
        </div>
      </div>

      {/* Main Case Shell */}
      <div className="rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] overflow-hidden">
        {/* Case Header */}
        <div className="p-6 border-b border-[var(--ll-border)] flex flex-col lg:flex-row lg:items-start justify-between gap-5">
          <div className="space-y-1.5 min-w-0">
            <h1 className="font-display text-[24px] sm:text-[28px] font-extrabold text-[var(--ll-ink)] tracking-tight">
              {claim.report?.title}
            </h1>
            <p className="text-[13.5px] text-[var(--ll-ink-muted)]">
              Found listing{' '}
              <Link
                href={`/items/${claim.reportId}`}
                className="ll-mono font-semibold text-[#163D30] dark:text-[#DAF69A] hover:underline"
              >
                {claim.report?.referenceNumber || claim.reportId}
              </Link>{' '}
              · {claim.report?.locationBuilding} · Opened {formatDate(claim.createdAt)}
            </p>
          </div>

          {/* Primary Role-Based Action Bar */}
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {canMessageCounterpart && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => void handleOpenClaimChat()}
                isLoading={isOpeningChat}
              >
                <MessageSquare className="w-4 h-4" aria-hidden="true" />
                {isClaimant ? 'Message finder' : 'Message claimant'}
              </Button>
            )}

            {handoverReady && (
              <Button
                type="button"
                size="sm"
                variant="primary"
                onClick={() => setHandoverModalOpen(true)}
              >
                <KeyRound className="w-4 h-4" aria-hidden="true" />
                {isClaimant && !isAdmin ? 'View pickup code' : 'Verify 6-digit pickup code'}
              </Button>
            )}

            {canReviewNow && (
              <>
                <Button
                  type="button"
                  size="sm"
                  variant="primary"
                  onClick={handleApprove}
                  isLoading={isUpdating}
                >
                  <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                  Approve for handover
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setRequestEvidenceModalOpen(true)}
                  disabled={isUpdating}
                >
                  <MessageSquarePlus className="w-4 h-4" aria-hidden="true" />
                  Request more proof
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="destructive"
                  onClick={() => setRejectModalOpen(true)}
                  disabled={isUpdating}
                >
                  <XCircle className="w-4 h-4" aria-hidden="true" />
                  Decline
                </Button>
              </>
            )}

            {canClaimantSubmitEvidence && (
              <Button
                type="button"
                size="sm"
                variant="primary"
                onClick={() => setAddEvidenceModalOpen(true)}
                disabled={isUpdating}
              >
                <FilePlus2 className="w-4 h-4" aria-hidden="true" />
                Add ownership proof
              </Button>
            )}
          </div>
        </div>

        <div className="p-6 space-y-6">
          {/* 4-Stage Visual Recovery Progress */}
          {!isTerminal || claim.status === 'completed' ? (
            <div className="p-4 rounded-xl bg-[var(--ll-bg)] border border-[var(--ll-border)]">
              <ol className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {LIFECYCLE_STEPS.map((step, index) => {
                  const completed = index < activeStep || claim.status === 'completed';
                  const current = index === activeStep && claim.status !== 'completed';
                  return (
                    <li key={step.key} className="flex items-center gap-2.5">
                      <span
                        className={`w-6 h-6 rounded-full text-[12px] font-bold flex items-center justify-center shrink-0 tabular-nums ${
                          completed
                            ? 'bg-[#163D30] text-white dark:bg-[#DAF69A] dark:text-[#102F25]'
                            : current
                            ? 'bg-[var(--ll-info-bg)] text-[#163D30] dark:text-[#DAF69A] border border-[#163D30] dark:border-[#DAF69A]'
                            : 'bg-[var(--ll-surface-subtle)] text-[var(--ll-ink-subtle)] border border-[var(--ll-border)]'
                        }`}
                      >
                        {completed ? <CheckCircle2 className="w-3.5 h-3.5" /> : index + 1}
                      </span>
                      <span
                        className={`text-[12.5px] font-semibold leading-tight ${
                          completed || current ? 'text-[var(--ll-ink)]' : 'text-[var(--ll-ink-subtle)]'
                        }`}
                      >
                        {step.label}
                      </span>
                    </li>
                  );
                })}
              </ol>
            </div>
          ) : null}

          {/* Status Notices (Disputed / Rejected / Cancelled / Returned) */}
          {claim.status === 'disputed' && (
            <InlineNotice tone="warning" title="Dispute under campus administrator review">
              {isAdmin
                ? 'This claim has been escalated. Review the encrypted ownership answers below and approve for handover, request more proof, or decline.'
                : 'Any active pickup code has been paused while an authorized campus administrator reviews the submitted proof.'}
            </InlineNotice>
          )}

          {claim.status === 'rejected' && (
            <InlineNotice tone="danger" title="Claim declined">
              {claim.rejectionReason || 'Submitted ownership details did not match the found belonging.'}
            </InlineNotice>
          )}

          {claim.status === 'cancelled' && (
            <InlineNotice tone="info" title="Claim withdrawn">
              This claim was withdrawn before handover. Any issued pickup code has been invalidated.
            </InlineNotice>
          )}

          {claim.status === 'completed' && (
            <InlineNotice tone="success" title="Belonging returned and recorded">
              Physical handover was verified on{' '}
              {claim.handover?.completedAt
                ? formatDateTime(claim.handover.completedAt)
                : formatDate(claim.updatedAt)}
              . Matching reports have been resolved automatically.
            </InlineNotice>
          )}

          {/* Active Handover Box */}
          {claim.handover && handoverReady && (
            <div className="p-5 rounded-xl bg-[var(--ll-info-bg)] border border-[var(--ll-info-border)] space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-display text-[15px] font-bold text-[#163D30] dark:text-[#DAF69A]">
                  <MapPin className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Handover desk: {claim.handover.handoverLocation}</span>
                </div>
                {claim.handover.expiresAt && (
                  <span className="text-[12px] text-[var(--ll-ink-muted)] tabular-nums">
                    Expires {formatDateTime(claim.handover.expiresAt)}
                  </span>
                )}
              </div>

              {isClaimant && (
                <div className="p-4 rounded-xl bg-[var(--ll-surface)] border border-[var(--ll-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <p className="text-[12.5px] font-medium text-[var(--ll-ink-muted)]">
                      Your single-use pickup verification code
                    </p>
                    {claim.handover.secretVerificationCode && !challengeExpiredOrLocked ? (
                      <p className="ll-mono text-[28px] font-extrabold tracking-[0.2em] text-[#163D30] dark:text-[#DAF69A] tabular-nums mt-1">
                        {claim.handover.secretVerificationCode}
                      </p>
                    ) : (
                      <p className="text-[13px] font-semibold text-[var(--ll-warning)] mt-1">
                        Code expired or locked — generate a fresh code before pickup.
                      </p>
                    )}
                    <p className="text-[12px] text-[var(--ll-ink-subtle)] mt-1 tabular-nums">
                      {Math.max(0, maxAttempts - attemptsUsed)} of {maxAttempts} verification attempts remaining
                    </p>
                  </div>

                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={handleRegenerateCode}
                    isLoading={isUpdating}
                  >
                    <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                    Regenerate code
                  </Button>
                </div>
              )}

              {!isClaimant && (isFinder || isAdmin) && (
                <p className="text-[13px] text-[var(--ll-ink-muted)] leading-relaxed">
                  Meet the verified claimant at the campus desk above. Ask them to inspect the belonging and share their single-use 6-digit pickup code, then click <strong>Verify 6-digit pickup code</strong>.
                </p>
              )}
            </div>
          )}

          {/* Participants Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-xl bg-[var(--ll-bg)] border border-[var(--ll-border)] text-[13px]">
            <div className="space-y-0.5">
              <p className="text-[12px] font-medium text-[var(--ll-ink-subtle)]">Claimant</p>
              <p className="font-semibold text-[var(--ll-ink)]">{claim.claimantName}</p>
              {claim.claimantEmail && (
                <p className="text-[var(--ll-ink-muted)]">{claim.claimantEmail}</p>
              )}
            </div>
            <div className="space-y-0.5">
              <p className="text-[12px] font-medium text-[var(--ll-ink-subtle)]">
                Finder / custody holder
              </p>
              <p className="font-semibold text-[var(--ll-ink)]">{claim.finderName}</p>
              <p className="text-[var(--ll-ink-muted)]">{claim.report?.locationBuilding}</p>
            </div>
          </div>

          {/* Private Ownership Evidence Section */}
          <section className="space-y-3.5" aria-label="Encrypted ownership verification proof">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-[16px] font-bold text-[var(--ll-ink)] flex items-center gap-2">
                <Lock className="w-4 h-4 text-[#163D30] dark:text-[#DAF69A]" aria-hidden="true" />
                Private ownership proof
              </h2>
              <span className="text-[12px] text-[var(--ll-ink-subtle)]">
                Visible only to claimant, finder, and authorized campus staff
              </span>
            </div>

            {claim.answers.length > 0 ? (
              <div className="space-y-2.5">
                {claim.answers.map((ans, idx) => (
                  <div
                    key={ans.questionId || idx}
                    className="p-4 rounded-xl border border-[var(--ll-border)] bg-[var(--ll-bg)] space-y-1.5"
                  >
                    <p className="text-[13px] font-semibold text-[var(--ll-ink)]">
                      {idx + 1}. {ans.question}
                    </p>
                    <p className="text-[13.5px] text-[var(--ll-ink-muted)] leading-relaxed">
                      {ans.answer}
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-[13px] text-[var(--ll-ink-muted)]">
                No structured question answers recorded on this claim.
              </p>
            )}

            {/* Supplemental Proof Submissions */}
            {claim.supplementalProofs && claim.supplementalProofs.length > 0 && (
              <div className="space-y-2.5 pt-1">
                <h3 className="text-[13.5px] font-semibold text-[var(--ll-ink)]">
                  Supplemental proof submitted
                </h3>
                {claim.supplementalProofs.map((sup, idx) => (
                  <div
                    key={`${sup.submittedAt}-${idx}`}
                    className="p-4 rounded-xl border border-[var(--ll-border)] bg-[var(--ll-bg)] space-y-2 text-[13px]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[var(--ll-ink)]">
                        Additional evidence #{idx + 1}
                      </span>
                      <time className="text-[12px] text-[var(--ll-ink-subtle)] tabular-nums">
                        {formatDateTime(sup.submittedAt)}
                      </time>
                    </div>
                    <p className="text-[var(--ll-ink-muted)] leading-relaxed">{sup.notes}</p>
                    {sup.serialSnippet && (
                      <p className="text-[12.5px] text-[var(--ll-ink)]">
                        Serial / invoice reference:{' '}
                        <span className="ll-mono font-semibold">{sup.serialSnippet}</span>
                      </p>
                    )}
                    {sup.fileUrl && (
                      <a
                        href={sup.fileUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-[#163D30] dark:text-[#DAF69A] hover:underline"
                      >
                        Open access-controlled proof attachment
                        <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                      </a>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* Initial Private Proof Attachments */}
            {claim.uploadedProofUrls && claim.uploadedProofUrls.length > 0 && (
              <div className="p-4 rounded-xl border border-[var(--ll-border)] bg-[var(--ll-bg)] space-y-2">
                <p className="text-[13px] font-semibold text-[var(--ll-ink)]">
                  Private proof attachments ({claim.uploadedProofUrls.length})
                </p>
                <div className="flex flex-wrap gap-2">
                  {claim.uploadedProofUrls.map((url, idx) => (
                    <a
                      key={url}
                      href={url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--ll-border-strong)] bg-[var(--ll-surface)] text-[12.5px] font-semibold text-[#163D30] dark:text-[#DAF69A] hover:bg-[var(--ll-surface-subtle)] transition-colors"
                    >
                      View private proof #{idx + 1}
                      <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                    </a>
                  ))}
                </div>
              </div>
            )}

            {claim.additionalProofNotes && (
              <div className="p-4 rounded-xl border border-[var(--ll-border)] bg-[var(--ll-bg)] text-[13px] space-y-1">
                <p className="font-semibold text-[var(--ll-ink)]">Case notes &amp; prompts</p>
                <p className="text-[var(--ll-ink-muted)] whitespace-pre-line leading-relaxed">
                  {claim.additionalProofNotes}
                </p>
              </div>
            )}
          </section>

          {/* Secondary Governance Actions (Dispute / Withdraw) */}
          {(canRaiseDispute || canWithdraw) && (
            <div className="pt-4 border-t border-[var(--ll-border)] flex flex-wrap items-center justify-between gap-3">
              <p className="text-[12.5px] text-[var(--ll-ink-muted)]">
                Need help resolving ownership or submitted this claim by mistake?
              </p>
              <div className="flex flex-wrap items-center gap-2">
                {canRaiseDispute && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setDisputeModalOpen(true)}
                    disabled={isUpdating}
                  >
                    <Flag className="w-3.5 h-3.5" aria-hidden="true" />
                    Raise dispute
                  </Button>
                )}
                {canWithdraw && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => setCancelModalOpen(true)}
                    disabled={isUpdating}
                  >
                    <Ban className="w-3.5 h-3.5" aria-hidden="true" />
                    Withdraw claim
                  </Button>
                )}
              </div>
            </div>
          )}

          {/* Audit Timeline */}
          <div className="pt-5 border-t border-[var(--ll-border)]">
            <ClaimStatusTimeline timeline={claim.timeline} currentStatus={claim.status} />
          </div>
        </div>
      </div>

      {/* Handover Verification Modal */}
      {handoverModalOpen && (
        <HandoverModal
          claim={claim}
          isOpen={handoverModalOpen}
          onClose={() => setHandoverModalOpen(false)}
          onHandoverCompleted={() => void loadClaim()}
        />
      )}

      {/* Request Additional Evidence Modal (Finder / Admin) */}
      <Modal
        isOpen={requestEvidenceModalOpen}
        onClose={() => setRequestEvidenceModalOpen(false)}
        title="Request additional ownership proof"
        description="Ask the claimant for a specific detail or document before approving handover."
        maxWidth="md"
      >
        <div className="space-y-4">
          <Textarea
            label="What additional proof do you need? *"
            placeholder="e.g. Please share the last 4 digits of the serial number or describe what is inside the zippered front pocket."
            rows={3}
            value={evidencePrompt}
            onChange={(e) => setEvidencePrompt(e.target.value)}
            required
          />
          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--ll-border)]">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setRequestEvidenceModalOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              variant="primary"
              onClick={handleRequestEvidence}
              disabled={evidencePrompt.trim().length < 5}
              isLoading={isUpdating}
            >
              Send request
            </Button>
          </div>
        </div>
      </Modal>

      {/* Submit Supplemental Evidence Modal (Claimant) */}
      <Modal
        isOpen={addEvidenceModalOpen}
        onClose={() => setAddEvidenceModalOpen(false)}
        title="Submit additional ownership proof"
        description="Your proof is encrypted at rest and visible only to authorized reviewers."
        maxWidth="md"
      >
        <div className="space-y-4">
          <Textarea
            label="Additional ownership details *"
            placeholder="Describe invoice details, hidden markings, or answer the reviewer's follow-up question..."
            rows={3}
            value={supplementalNotes}
            onChange={(e) => setSupplementalNotes(e.target.value)}
            required
          />
          <Input
            label="Serial number snippet or receipt ID (optional)"
            placeholder="e.g. Ends in 9X2J"
            value={supplementalSerial}
            onChange={(e) => setSupplementalSerial(e.target.value)}
          />
          <PhotoUploader
            images={supplementalImages}
            onChange={setSupplementalImages}
            maxImages={1}
            isPrivate={true}
            prefix="evidence"
            collegeId={claim.collegeId}
            label="Private proof image (optional)"
            helperText="Stored in an access-controlled private bucket tied strictly to this claim."
          />
          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--ll-border)]">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setAddEvidenceModalOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              variant="primary"
              onClick={handleSubmitEvidence}
              disabled={supplementalNotes.trim().length < 3}
              isLoading={isUpdating}
            >
              Submit proof
            </Button>
          </div>
        </div>
      </Modal>

      {/* Decline Claim Modal (Finder / Admin) */}
      <Modal
        isOpen={rejectModalOpen}
        onClose={() => setRejectModalOpen(false)}
        title="Decline ownership claim"
        description="Provide a clear reason explaining why the submitted proof could not confirm ownership."
        maxWidth="sm"
      >
        <div className="space-y-4">
          <Textarea
            label="Reason for declining *"
            placeholder="e.g. Unique stickers and accessories described do not match the found item."
            rows={3}
            value={rejectReason}
            onChange={(e) => setRejectReason(e.target.value)}
            required
          />
          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--ll-border)]">
            <Button type="button" size="sm" variant="outline" onClick={() => setRejectModalOpen(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              variant="destructive"
              onClick={handleReject}
              disabled={!rejectReason.trim()}
              isLoading={isUpdating}
            >
              Confirm decline
            </Button>
          </div>
        </div>
      </Modal>

      {/* Raise Dispute Modal */}
      <Modal
        isOpen={disputeModalOpen}
        onClose={() => setDisputeModalOpen(false)}
        title="Escalate to campus custody review"
        description="Pauses pickup codes and assigns this case to an authorized college administrator."
        maxWidth="sm"
      >
        <div className="space-y-4">
          <Textarea
            label="Why does this claim need administrator review? *"
            placeholder="Describe the disagreement or concern clearly..."
            rows={3}
            value={disputeReason}
            onChange={(e) => setDisputeReason(e.target.value)}
            required
          />
          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--ll-border)]">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setDisputeModalOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              variant="destructive"
              onClick={handleDispute}
              disabled={disputeReason.trim().length < 5}
              isLoading={isUpdating}
            >
              Escalate dispute
            </Button>
          </div>
        </div>
      </Modal>

      {/* Withdraw Claim Confirmation Modal */}
      <Modal
        isOpen={cancelModalOpen}
        onClose={() => setCancelModalOpen(false)}
        title="Withdraw ownership claim?"
        description="Withdrawing closes this claim permanently and reopens the found item for other students."
        maxWidth="sm"
      >
        <div className="space-y-4">
          <InlineNotice tone="warning" title="Confirm withdrawal">
            Any issued pickup code will be invalidated immediately. You can submit a new claim later if needed.
          </InlineNotice>
          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--ll-border)]">
            <Button type="button" size="sm" variant="outline" onClick={() => setCancelModalOpen(false)}>
              Keep claim
            </Button>
            <Button
              type="button"
              size="sm"
              variant="destructive"
              onClick={handleCancel}
              isLoading={isUpdating}
            >
              Withdraw claim
            </Button>
          </div>
        </div>
      </Modal>
    </PageContainer>
  );
}
