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
import { PhotoUploader } from '@/components/reports/PhotoUploader';
import { ShieldAlert, ShieldCheck } from 'lucide-react';

interface ClaimFormProps {
  foundReport: ItemReport;
  onSuccess: (claim: ClaimRequest) => void;
  onCancel: () => void;
}

export const ClaimForm: React.FC<ClaimFormProps> = ({
  foundReport,
  onSuccess,
  onCancel,
}) => {
  const { user } = useAuth();
  const { success, error } = useToast();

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
      <div className="p-6 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-center space-y-3">
        <ShieldAlert className="w-10 h-10 text-amber-600 mx-auto" />
        <h3 className="text-base font-bold text-amber-900 dark:text-amber-100">
          Cannot Claim Own Found Listing
        </h3>
        <p className="text-xs text-amber-800 dark:text-amber-300 max-w-sm mx-auto leading-relaxed">
          You submitted this found report. Only another verified student from your institution can submit an ownership claim.
        </p>
        <Button type="button" size="sm" variant="outline" onClick={onCancel}>
          Go Back
        </Button>
      </div>
    );
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    if (!q1.trim() || !q2.trim()) {
      setValidationError('Please answer the first two ownership verification questions in detail.');
      return;
    }

    setIsSubmitting(true);
    setValidationError('');

    try {
      const answers: VerificationAnswer[] = [
        {
          questionId: 'q1',
          question: 'What distinctive stickers, marks, engravings, or physical wear are present?',
          answer: q1.trim(),
        },
        {
          questionId: 'q2',
          question: 'What is the device lock screen wallpaper, account name, or interior pocket contents?',
          answer: q2.trim(),
        },
      ];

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
        'Claim Submitted for Review',
        `Reference: ${submitted.referenceNumber}. The finder or campus custody desk will review your proof.`
      );
      onSuccess(submitted);
    } catch (err: unknown) {
      error(
        'Claim Submission Error',
        err instanceof Error ? err.message : 'Unable to record your ownership claim.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4 text-xs">
      <div className="p-3.5 rounded-xl bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-800 text-teal-900 dark:text-teal-200">
        <div className="flex items-center gap-2 font-bold text-xs mb-1">
          <ShieldCheck className="w-4 h-4 text-teal-700" />
          <span>Encrypted Ownership Proof Review</span>
        </div>
        <p className="text-xs text-teal-800 dark:text-teal-300 leading-relaxed">
          Describe details only the true owner would know. Your answers and optional receipt upload are encrypted and accessible only to the finder or authorized campus staff.
        </p>
      </div>

      <Textarea
        label="1. Distinctive Physical Marks or Stickers *"
        placeholder="Describe stickers, scratches, case details, engravings, or wear..."
        rows={3}
        value={q1}
        onChange={(e) => setQ1(e.target.value)}
      />

      <Textarea
        label="2. Interior Contents or Lock Screen Clue *"
        placeholder="Describe wallpaper, account name, items inside pockets, or keychain details..."
        rows={3}
        value={q2}
        onChange={(e) => setQ2(e.target.value)}
      />

      <Input
        label="3. Serial Number Last 4 Characters or Receipt Reference (Optional)"
        placeholder="e.g. Ending in 89F2 or campus store invoice date"
        value={q3}
        onChange={(e) => setQ3(e.target.value)}
      />

      <PhotoUploader
        images={privateProofImages}
        onChange={setPrivateProofImages}
        maxImages={1}
        isPrivate={true}
        prefix="evidence"
        label="Private Proof Image (Optional — Receipt or Ownership Photo)"
        helperText="Stored in a private access-controlled bucket. Only accessible to you, the finder, and your college administrator."
      />

      <Textarea
        label="Additional Notes (Optional)"
        placeholder="Any additional detail helpful to campus desk staff..."
        rows={2}
        value={additionalNotes}
        onChange={(e) => setAdditionalNotes(e.target.value)}
      />

      {validationError && (
        <p className="text-xs text-rose-700 dark:text-rose-400 font-semibold">{validationError}</p>
      )}

      <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
        <Button type="button" variant="outline" size="sm" onClick={onCancel} disabled={isSubmitting}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" size="sm" isLoading={isSubmitting} disabled={isSubmitting}>
          Submit Ownership Claim
        </Button>
      </div>
    </form>
  );
};
