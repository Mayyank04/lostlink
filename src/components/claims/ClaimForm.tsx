'use client';

import React, { useState } from 'react';
import { ItemReport } from '@/types/report';
import { ClaimRequest, VerificationAnswer } from '@/types/claim';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { ClaimService } from '@/lib/services/api';
import { generateReferenceNumber } from '@/lib/utils';
import { Input } from '@/components/ui/Input';
import { Textarea } from '@/components/ui/Textarea';
import { Button } from '@/components/ui/Button';
import { InlineNotice } from '@/components/feedback/InlineNotice';
import { PhotoUploader } from '@/components/reports/PhotoUploader';
import { ShieldAlert, ShieldCheck } from 'lucide-react';

interface ClaimFormProps {
  foundReport: ItemReport;
  linkedLostReportId?: string | null;
  onSuccess: (claim: ClaimRequest) => void;
  onCancel: () => void;
}

export const ClaimForm: React.FC<ClaimFormProps> = ({
  foundReport,
  linkedLostReportId = null,
  onSuccess,
  onCancel,
}) => {
  const { user } = useAuth();
  const { success, error } = useToast();

  const customQuestions = (foundReport.finderQuestions || [])
    .map((q) => q.trim())
    .filter(Boolean)
    .slice(0, 3);

  const [finderAnswers, setFinderAnswers] = useState<string[]>(() =>
    customQuestions.map(() => '')
  );
  const [q1, setQ1] = useState('');
  const [q2, setQ2] = useState('');
  const [q3, setQ3] = useState('');
  const [additionalNotes, setAdditionalNotes] = useState('');
  const [privateProofImages, setPrivateProofImages] = useState<string[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [validationError, setValidationError] = useState('');

  const isReporter = Boolean(user?.id && user.id === foundReport.reporterId);

  if (isReporter) {
    return (
      <div className="p-6 rounded-2xl bg-[var(--ll-warning-bg)] border border-[var(--ll-warning-border)] text-center space-y-3">
        <ShieldAlert className="w-10 h-10 text-[var(--ll-warning)] mx-auto" aria-hidden="true" />
        <h3 className="font-display text-[16px] font-bold text-[var(--ll-ink)]">
          Cannot claim your own found listing
        </h3>
        <p className="text-[13.5px] text-[var(--ll-ink-muted)] max-w-sm mx-auto leading-relaxed">
          You submitted this found report. Only another verified student from your institution can submit an ownership claim.
        </p>
        <Button type="button" size="sm" variant="outline" onClick={onCancel}>
          Go back
        </Button>
      </div>
    );
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    if (customQuestions.length > 0 && finderAnswers.some((ans) => !ans.trim())) {
      setValidationError('Please answer every verification question set by the finder.');
      return;
    }

    if (!q1.trim() || !q2.trim()) {
      setValidationError('Please describe the physical marks and interior or lock-screen clues.');
      return;
    }

    setIsSubmitting(true);
    setValidationError('');

    try {
      const answers: VerificationAnswer[] = [];

      customQuestions.forEach((question, idx) => {
        answers.push({
          questionId: `finder_q${idx + 1}`,
          question,
          answer: (finderAnswers[idx] || '').trim(),
        });
      });

      answers.push(
        {
          questionId: 'q1',
          question: 'What distinctive stickers, marks, engravings, or physical wear are present?',
          answer: q1.trim(),
        },
        {
          questionId: 'q2',
          question: 'What is the device lock screen wallpaper, account name, or interior pocket contents?',
          answer: q2.trim(),
        }
      );

      if (q3.trim()) {
        answers.push({
          questionId: 'q3',
          question: 'Serial number snippet, invoice detail, or purchase source',
          answer: q3.trim(),
        });
      }

      const newClaim: ClaimRequest = {
        id: `claim-${Date.now()}`,
        referenceNumber: generateReferenceNumber('CLM'),
        reportId: foundReport.id,
        linkedLostItemId: linkedLostReportId || null,
        report: foundReport,
        claimantId: user?.id || '',
        claimantName: user?.name || '',
        claimantEmail: user?.email || '',
        claimantPhone: user?.phone,
        claimantStudentId: user?.studentIdNumber,
        finderId: foundReport.reporterId,
        finderName: foundReport.reporterName,
        collegeId: foundReport.collegeId,
        campusId: foundReport.campusId,
        answers,
        uploadedProofUrls: privateProofImages,
        additionalProofNotes: additionalNotes.trim() || undefined,
        status: 'pending',
        timeline: [
          {
            id: `tl-${Date.now()}`,
            timestamp: new Date().toISOString(),
            actorName: user?.name || 'Claimant',
            actorRole: 'claimant',
            action: 'Ownership verification claim submitted',
            notes: 'Submitted verification evidence for review.',
          },
        ],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      const submitted = await ClaimService.submitClaim(newClaim);
      success(
        'Claim submitted for review',
        `Reference: ${submitted.referenceNumber}. The finder or campus custody desk will review your proof.`
      );
      onSuccess(submitted);
    } catch (err: unknown) {
      error(
        'Claim submission failed',
        err instanceof Error ? err.message : 'Unable to record your ownership claim.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="p-3.5 rounded-xl bg-[var(--ll-info-bg)] border border-[var(--ll-info-border)] text-[var(--ll-ink)]">
        <div className="flex items-center gap-2 font-semibold text-[13px] text-[#163D30] dark:text-[#DAF69A] mb-1">
          <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Encrypted ownership proof</span>
        </div>
        <p className="text-[13px] text-[var(--ll-ink-muted)] leading-relaxed">
          Share details only the true owner would know. Your answers and optional proof upload are encrypted and accessible only to the finder and authorized campus staff.
        </p>
      </div>

      {customQuestions.length > 0 && (
        <div className="space-y-3 p-4 rounded-xl bg-[var(--ll-bg)] border border-[var(--ll-border)]">
          <p className="text-[13px] font-semibold text-[var(--ll-ink)]">
            Finder&apos;s verification {customQuestions.length === 1 ? 'question' : 'questions'}
          </p>
          {customQuestions.map((question, idx) => (
            <Textarea
              key={`finder-q-${idx}`}
              label={`${idx + 1}. ${question} *`}
              placeholder="Write your specific answer..."
              rows={2}
              value={finderAnswers[idx] || ''}
              onChange={(e) => {
                const next = [...finderAnswers];
                next[idx] = e.target.value;
                setFinderAnswers(next);
              }}
              required
            />
          ))}
        </div>
      )}

      <Textarea
        label="Distinctive physical marks, stickers, or wear *"
        placeholder="Describe stickers, scratches, case details, engravings, or wear..."
        rows={3}
        value={q1}
        onChange={(e) => setQ1(e.target.value)}
        required
      />

      <Textarea
        label="Interior contents or lock-screen clue *"
        placeholder="Describe wallpaper, account name, items inside pockets, or keychain details..."
        rows={3}
        value={q2}
        onChange={(e) => setQ2(e.target.value)}
        required
      />

      <Input
        label="Serial number last 4 characters or receipt reference (optional)"
        placeholder="e.g. Ending in 89F2 or invoice date"
        value={q3}
        onChange={(e) => setQ3(e.target.value)}
      />

      <PhotoUploader
        images={privateProofImages}
        onChange={setPrivateProofImages}
        maxImages={1}
        isPrivate={true}
        prefix="evidence"
        collegeId={foundReport.collegeId}
        label="Private proof image (optional — receipt or ownership photo)"
        helperText="Stored in an access-controlled private bucket. Only accessible to you, the finder, and your college administrator."
      />

      <Textarea
        label="Additional notes for campus desk staff (optional)"
        placeholder="Any additional detail helpful to confirm ownership..."
        rows={2}
        value={additionalNotes}
        onChange={(e) => setAdditionalNotes(e.target.value)}
      />

      {validationError && (
        <InlineNotice tone="danger" title="Missing details">
          {validationError}
        </InlineNotice>
      )}

      <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[var(--ll-border)]">
        <Button type="button" variant="outline" size="sm" onClick={onCancel} disabled={isSubmitting}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" size="sm" isLoading={isSubmitting} disabled={isSubmitting}>
          Submit ownership claim
        </Button>
      </div>
    </form>
  );
};
