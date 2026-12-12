'use client';

import React, { useState } from 'react';
import { ClaimRequest } from '@/types/claim';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { ClaimService } from '@/lib/services/api';
import { useToast } from '@/context/ToastContext';
import { useAuth } from '@/context/AuthContext';
import { ShieldCheck, KeyRound, MapPin, Clock } from 'lucide-react';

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
    claim.handover?.secretVerificationCode && claim.handover.secretVerificationCode !== '******'
      ? claim.handover.secretVerificationCode
      : null
  );
  const [expiresAt, setExpiresAt] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const isClaimant = user?.id === claim.claimantId;
  const isFinder = user?.id === claim.finderId;
  const isAdmin =
    user?.role === 'college_admin' ||
    user?.role === 'college_moderator' ||
    user?.role === 'platform_admin';

  const canConfirmAsFinderOrAdmin = isFinder || isAdmin;

  const handleGenerateCode = async () => {
    setIsGenerating(true);
    try {
      const res = await ClaimService.initiateHandover(
        claim.id,
        claim.handover?.handoverLocation || 'Campus Lost & Found Desk'
      );
      if (res.success && res.code) {
        setIssuedCode(res.code);
        setExpiresAt(res.expiresAt || null);
        success(
          'Handover Code Generated',
          'Present this single-use 6-digit code in person at pickup.'
        );
      } else {
        error('Unable to Generate Code', res.error || 'Ensure the claim has been approved first.');
      }
    } finally {
      setIsGenerating(false);
    }
  };

  const handleConfirm = async () => {
    if (!canConfirmAsFinderOrAdmin) return;
    setIsSubmitting(true);
    try {
      const role = isAdmin ? 'admin' : 'finder';
      const res = await ClaimService.confirmHandover(claim.id, role, code);
      if (res.success) {
        success('Return Finalized', 'The handover is verified and the item has been marked returned.');
        onHandoverCompleted?.();
        onClose();
      } else {
        error('Verification Failed', res.message);
      }
    } catch {
      error('Error', 'Unable to complete handover confirmation.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Verified Campus Handover"
      description={`Reference: ${claim.referenceNumber} · ${claim.report.title}`}
      maxWidth="md"
    >
      <div className="space-y-4">
        <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2.5">
          <div className="flex items-start gap-2 text-xs">
            <MapPin className="w-4 h-4 text-brandTeal-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-slate-900 dark:text-slate-100">
                Recommended Pickup Location
              </p>
              <p className="text-slate-600 dark:text-slate-400">
                {claim.handover?.handoverLocation || 'Campus Security / Lost & Found Desk'}
              </p>
            </div>
          </div>
          <div className="flex items-start gap-2 text-xs">
            <Clock className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-slate-900 dark:text-slate-100">
                Safe Exchange Guidance
              </p>
              <p className="text-slate-600 dark:text-slate-400">
                Complete handovers during campus operating hours at a supervised desk or public lobby.
              </p>
            </div>
          </div>
        </div>

        {isClaimant && !canConfirmAsFinderOrAdmin ? (
          <div className="p-4 rounded-xl bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-800 space-y-3 text-center">
            <div className="flex items-center justify-center gap-1.5 text-xs font-semibold text-teal-900 dark:text-teal-200">
              <KeyRound className="w-4 h-4" />
              <span>Single-Use 6-Digit Handover Code</span>
            </div>

            {issuedCode ? (
              <>
                <div className="font-mono text-3xl font-extrabold tracking-[0.2em] text-brandTeal-700 dark:text-brandTeal-300 tabular-nums">
                  {issuedCode}
                </div>
                <p className="text-xs text-teal-800 dark:text-teal-300 leading-relaxed max-w-sm mx-auto">
                  Inspect your item first, then read this code to the finder or campus desk officer so they can finalize the return.
                </p>
                {expiresAt && (
                  <p className="text-[11px] font-mono text-teal-700 dark:text-teal-400">
                    Expires: {new Date(expiresAt).toLocaleString()}
                  </p>
                )}
              </>
            ) : (
              <div className="space-y-3 py-1">
                <p className="text-xs text-teal-800 dark:text-teal-300 leading-relaxed">
                  Generate your single-use verification code when you are ready to pick up your belonging.
                </p>
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  onClick={handleGenerateCode}
                  isLoading={isGenerating}
                >
                  Generate Handover Code
                </Button>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            <Input
              label="Claimant's 6-Digit Handover Code"
              placeholder="Enter 6-digit code"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/[^0-9]/g, '').slice(0, 6))}
              helperText="Ask the verified claimant to show their single-use handover code in person before releasing the item."
            />
          </div>
        )}

        <div className="p-3 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs text-slate-600 dark:text-slate-400 leading-relaxed flex items-start gap-2">
          <ShieldCheck className="w-4 h-4 text-brandTeal-700 shrink-0 mt-0.5" />
          <span>
            Confirming handover records an immutable custody audit entry and marks the report as returned.
          </span>
        </div>

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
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
              disabled={!isAdmin && code.trim().length !== 6}
            >
              Confirm Handover Complete
            </Button>
          )}
        </div>
      </div>
    </Modal>
  );
};
