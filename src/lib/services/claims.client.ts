import { ClaimRequest, ClaimStatus, SupplementalProofItem } from '@/types/claim';
import { ItemCategory } from '@/types/report';
import { getStoredClaims, saveClaim } from '@/lib/storage/localStore';
import { ReportService } from './items.client';
import { dedupedFetch, invalidateSyncTags } from '@/lib/sync/clientSync';

const IS_DEMO_ALLOWED =
  process.env.NODE_ENV !== 'production' && process.env.NEXT_PUBLIC_DEMO_MODE === 'true';

const STATUS_MAP: Record<string, ClaimStatus> = {
  PENDING: 'pending',
  UNDER_REVIEW: 'under_review',
  APPROVED: 'approved',
  HANDOVER_PENDING: 'handover_pending',
  DISPUTED: 'disputed',
  CANCELLED: 'cancelled',
  RETURNED: 'completed',
  COMPLETED: 'completed',
  REJECTED: 'rejected',
};

function formatTimelineAction(toStatus?: string, reasonCode?: string | null): string {
  if (reasonCode === 'EVIDENCE_REQUESTED') return 'Additional ownership proof requested';
  if (reasonCode === 'SUPPLEMENTAL_PROOF_SUBMITTED') return 'Supplemental ownership proof submitted';
  if (reasonCode === 'DISPUTE_OPENED') return 'Escalated for campus custody review';
  if (reasonCode === 'CLAIM_WITHDRAWN') return 'Claim withdrawn';
  if (reasonCode === 'HANDOVER_CODE_REGENERATED') return 'Pickup verification code regenerated';
  if (reasonCode === 'HANDOVER_SCHEDULED') return 'Campus handover scheduled';
  if (reasonCode === 'HANDOVER_CONFIRMED') return 'Physical handover confirmed';

  switch (String(toStatus || '').toUpperCase()) {
    case 'PENDING':
      return 'Ownership claim submitted';
    case 'UNDER_REVIEW':
      return 'Moved to verification review';
    case 'APPROVED':
      return 'Ownership claim approved';
    case 'HANDOVER_PENDING':
      return 'Approved — ready for campus handover';
    case 'DISPUTED':
      return 'Marked as disputed for admin review';
    case 'CANCELLED':
      return 'Claim withdrawn';
    case 'REJECTED':
      return 'Claim declined';
    case 'RETURNED':
    case 'COMPLETED':
      return 'Item verified and returned';
    default:
      return `Status updated to ${toStatus || 'Updated'}`;
  }
}

function mapServerClaim(c: any): ClaimRequest {
  const evidenceDetails =
    c.evidenceDetails && typeof c.evidenceDetails === 'object' ? c.evidenceDetails : {};

  const supplementalProofs: SupplementalProofItem[] = Array.isArray(
    evidenceDetails.supplementalProofs
  )
    ? evidenceDetails.supplementalProofs
        .filter((p: any) => p && typeof p.notes === 'string')
        .map((p: any) => ({
          notes: p.notes,
          serialSnippet: p.serialSnippet || null,
          fileUrl: p.fileUrl || null,
          submittedAt: p.submittedAt || c.updatedAt || c.createdAt,
        }))
    : [];

  const uploadedProofUrls: string[] = [];
  if (typeof evidenceDetails.evidenceFileUrl === 'string' && evidenceDetails.evidenceFileUrl) {
    uploadedProofUrls.push(evidenceDetails.evidenceFileUrl);
  }
  for (const sup of supplementalProofs) {
    if (sup.fileUrl && !uploadedProofUrls.includes(sup.fileUrl)) {
      uploadedProofUrls.push(sup.fileUrl);
    }
  }

  const mappedStatus = STATUS_MAP[String(c.status || '').toUpperCase()] || 'pending';

  return {
    id: c.id,
    referenceNumber:
      c.referenceNumber || c.itemReportNumber || `CLM-${String(c.id || '').slice(0, 8)}`,
    reportId: c.itemId,
    linkedLostItemId: c.linkedLostItemId || null,
    report: {
      id: c.itemId,
      referenceNumber: c.itemReportNumber || '',
      type: 'found',
      title: c.itemTitle || 'Campus Item',
      category: (c.itemCategory?.toLowerCase() || 'other') as ItemCategory,
      color: c.itemColor || 'Unspecified',
      publicDescription: '',
      collegeId: c.collegeId || '',
      campusId: c.campusId || '',
      locationBuilding: c.locationBuilding || c.campusName || 'Campus',
      dateOccurred: c.createdAt ? String(c.createdAt).split('T')[0] : '',
      images: c.itemImageUrl ? [c.itemImageUrl] : [],
      reporterId: c.reporterId || '',
      reporterName: c.reporterName || 'Campus Finder',
      reporterEmail: c.reporterEmail || '',
      status:
        c.status === 'RETURNED' || c.status === 'COMPLETED' ? 'returned' : 'pending_claim',
      moderationStatus: 'approved',
      viewsCount: 0,
      createdAt: c.createdAt || new Date().toISOString(),
      updatedAt: c.updatedAt || new Date().toISOString(),
    },
    claimantId: c.claimantId,
    claimantName: c.claimantName || 'Student',
    claimantEmail: c.claimantEmail || '',
    finderId: c.reporterId || '',
    finderName: c.reporterName || 'Campus Finder',
    collegeId: c.collegeId || '',
    campusId: c.campusId || '',
    answers: Array.isArray(evidenceDetails.answers) ? evidenceDetails.answers : [],
    additionalProofNotes: c.additionalProofNotes || c.verificationNotes || undefined,
    uploadedProofUrls,
    supplementalProofs,
    rejectionReason: c.rejectionReason || undefined,
    status: mappedStatus,
    handover:
      c.handoverChallenge || c.hasHandoverChallenge
        ? {
            challengeId: c.handoverChallenge?.id,
            status: c.handoverChallenge?.status || c.handoverStatus || undefined,
            handoverLocation:
              c.handoverChallenge?.handoverLocation ||
              c.handoverLocation ||
              c.custodyDesk ||
              'Campus Lost & Found Desk',
            secretVerificationCode: c.handoverCode || '',
            expiresAt: c.handoverChallenge?.expiresAt || undefined,
            attempts:
              typeof c.handoverChallenge?.attempts === 'number'
                ? c.handoverChallenge.attempts
                : undefined,
            maxAttempts:
              typeof c.handoverChallenge?.maxAttempts === 'number'
                ? c.handoverChallenge.maxAttempts
                : undefined,
            claimantConfirmed: Boolean(
              c.handoverChallenge?.confirmedAt || c.handoverChallenge?.completedAt
            ),
            finderConfirmed: Boolean(
              c.handoverChallenge?.confirmedAt || c.handoverChallenge?.completedAt
            ),
            completedAt:
              c.handoverChallenge?.confirmedAt ||
              c.handoverChallenge?.completedAt ||
              undefined,
          }
        : undefined,
    timeline:
      Array.isArray(c.statusHistory) && c.statusHistory.length > 0
        ? c.statusHistory.map((h: any) => ({
            id: h.id,
            timestamp: h.createdAt,
            actorName: h.actorName || 'Reviewer',
            actorRole:
              h.actorId && h.actorId === c.claimantId
                ? ('claimant' as const)
                : h.actorId && h.actorId === c.reporterId
                ? ('finder' as const)
                : ('campus_admin' as const),
            action: formatTimelineAction(h.toStatus, h.reasonCode),
            notes: h.notes || undefined,
            reasonCode: h.reasonCode || null,
            toStatus: h.toStatus,
          }))
        : [
            {
              id: `tl-${c.id}`,
              timestamp: c.createdAt,
              actorName: c.claimantName || 'Claimant',
              actorRole: 'claimant' as const,
              action: 'Ownership claim submitted with verification evidence',
            },
          ],
    createdAt: c.createdAt || new Date().toISOString(),
    updatedAt: c.updatedAt || new Date().toISOString(),
  };
}

/**
 * Claim Service: Manages ownership verification claims and verified handovers
 */
export const ClaimService = {
  async getClaims(filter?: {
    claimantId?: string;
    finderId?: string;
    collegeId?: string;
    status?: ClaimStatus;
  }): Promise<ClaimRequest[]> {
    try {
      const params = new URLSearchParams();
      if (filter?.collegeId && filter.collegeId !== 'all') {
        params.append('collegeId', filter.collegeId);
      }
      const qs = params.toString();
      const rawClaims = await dedupedFetch(
        `claims:list:${qs}`,
        async () => {
          const res = await fetch(`/api/claims?${qs}`, { cache: 'no-store' });
          if (res.ok) {
            const data = await res.json();
            if (Array.isArray(data.claims)) {
              return data.claims.map(mapServerClaim) as ClaimRequest[];
            }
          }
          return null;
        },
        { ttlMs: 2500, tags: ['claims'] }
      );
      if (rawClaims) {
        let mapped = rawClaims;
        if (filter?.claimantId) {
          mapped = mapped.filter((c: ClaimRequest) => c.claimantId === filter.claimantId);
        }
        if (filter?.finderId) {
          mapped = mapped.filter((c: ClaimRequest) => c.finderId === filter.finderId);
        }
        if (filter?.status) {
          mapped = mapped.filter((c: ClaimRequest) => c.status === filter.status);
        }
        return mapped;
      }
      if (!IS_DEMO_ALLOWED) return [];
    } catch {
      if (!IS_DEMO_ALLOWED) return [];
    }

    const all = getStoredClaims();
    return all
      .filter((claim) => {
        if (filter?.claimantId && claim.claimantId !== filter.claimantId) return false;
        if (filter?.finderId && claim.finderId !== filter.finderId) return false;
        if (
          filter?.collegeId &&
          filter.collegeId !== 'all' &&
          claim.collegeId !== filter.collegeId
        ) {
          return false;
        }
        if (filter?.status && claim.status !== filter.status) return false;
        return true;
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  },

  async getClaimById(id: string): Promise<ClaimRequest | null> {
    try {
      const serverClaim = await dedupedFetch(
        `claims:detail:${id}`,
        async () => {
          const res = await fetch(`/api/claims/${encodeURIComponent(id)}`, { cache: 'no-store' });
          if (res.ok) {
            const data = await res.json();
            if (data.claim) {
              return mapServerClaim(data.claim);
            }
          }
          return null;
        },
        { ttlMs: 1200, tags: ['claims'] }
      );
      if (serverClaim || !IS_DEMO_ALLOWED) return serverClaim;
    } catch {
      if (!IS_DEMO_ALLOWED) return null;
    }

    return getStoredClaims().find((c) => c.id === id) || null;
  },

  async submitClaim(claim: ClaimRequest): Promise<ClaimRequest> {
    try {
      const res = await fetch('/api/claims', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          itemId: claim.reportId,
          linkedLostItemId: claim.linkedLostItemId || null,
          verificationNotes: claim.additionalProofNotes || 'Ownership proof submitted',
          evidenceDetails: {
            answers: claim.answers,
          },
          evidenceFileUrl: claim.uploadedProofUrls?.[0] || null,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to submit ownership claim');
      }

      if (data.claim) {
        claim.id = data.claim.id;
        claim.referenceNumber = data.claim.referenceNumber;
      }

      invalidateSyncTags(['claims', 'items', 'matches', 'notifications']);
      return claim;
    } catch (e: unknown) {
      if (!IS_DEMO_ALLOWED) {
        throw e;
      }
      saveClaim(claim);
      await ReportService.updateReport(claim.reportId, { status: 'pending_claim' });
      return claim;
    }
  },

  async updateClaimStatus(
    claimId: string,
    newStatus: ClaimStatus,
    actorName: string,
    actorRole: 'claimant' | 'finder' | 'campus_admin',
    notes?: string
  ): Promise<ClaimRequest | null> {
    const backendStatus =
      newStatus === 'approved' || newStatus === 'handover_pending' || newStatus === 'completed'
        ? 'APPROVED'
        : newStatus === 'under_review'
        ? 'UNDER_REVIEW'
        : newStatus === 'disputed'
        ? 'DISPUTED'
        : newStatus === 'cancelled'
        ? 'CANCELLED'
        : 'REJECTED';

    const res = await fetch(`/api/claims/${encodeURIComponent(claimId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        status: backendStatus,
        reviewNotes: notes,
        reasonCode: backendStatus === 'REJECTED' ? notes?.slice(0, 80) : undefined,
      }),
    });

    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || 'Failed to update claim status');
    }

    invalidateSyncTags(['claims', 'items', 'matches', 'notifications']);
    return this.getClaimById(claimId);
  },

  async requestAdditionalEvidence(
    claimId: string,
    message: string
  ): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await fetch(`/api/claims/${encodeURIComponent(claimId)}/request-evidence`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return { success: false, error: data.error || 'Unable to request additional proof.' };
      }
      invalidateSyncTags(['claims', 'notifications']);
      return { success: true };
    } catch {
      return { success: false, error: 'Network error requesting additional proof.' };
    }
  },

  async submitSupplementalEvidence(
    claimId: string,
    payload: { notes: string; serialSnippet?: string | null; fileUrl?: string | null }
  ): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await fetch(`/api/claims/${encodeURIComponent(claimId)}/evidence`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return { success: false, error: data.error || 'Unable to record supplemental proof.' };
      }
      invalidateSyncTags(['claims', 'notifications']);
      return { success: true };
    } catch {
      return { success: false, error: 'Network error submitting supplemental proof.' };
    }
  },

  async disputeClaim(
    claimId: string,
    reason: string
  ): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await fetch(`/api/claims/${encodeURIComponent(claimId)}/dispute`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return { success: false, error: data.error || 'Unable to raise dispute.' };
      }
      invalidateSyncTags(['claims', 'notifications']);
      return { success: true };
    } catch {
      return { success: false, error: 'Network error raising claim dispute.' };
    }
  },

  async cancelClaim(
    claimId: string,
    notes?: string
  ): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await fetch(`/api/claims/${encodeURIComponent(claimId)}/cancel`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ notes }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return { success: false, error: data.error || 'Unable to withdraw claim.' };
      }
      invalidateSyncTags(['claims', 'items', 'matches', 'notifications']);
      return { success: true };
    } catch {
      return { success: false, error: 'Network error withdrawing claim.' };
    }
  },

  /**
   * Issues a single-use handover verification code for an approved claim (Fixes A-3).
   */
  async initiateHandover(
    claimId: string,
    handoverLocation?: string
  ): Promise<{ success: boolean; code?: string; expiresAt?: string; error?: string }> {
    try {
      const res = await fetch('/api/handovers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ claimId, handoverLocation }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return { success: false, error: data.error || 'Unable to generate handover code' };
      }
      invalidateSyncTags(['claims', 'notifications']);
      return {
        success: true,
        code: data.handover?.exchangeOtp || data.handoverCode || data.code,
        expiresAt: data.handover?.expiresAt || data.expiresAt || data.challenge?.expiresAt,
      };
    } catch {
      return { success: false, error: 'Network error generating handover verification code' };
    }
  },

  /**
   * Regenerates a fresh 6-digit pickup code (resets attempt counter & 24h expiration).
   */
  async regenerateHandoverCode(
    claimId: string
  ): Promise<{ success: boolean; code?: string; expiresAt?: string; error?: string }> {
    try {
      const res = await fetch(`/api/handovers/${encodeURIComponent(claimId)}/regenerate`, {
        method: 'POST',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return { success: false, error: data.error || 'Unable to regenerate handover code' };
      }
      invalidateSyncTags(['claims', 'notifications']);
      return {
        success: true,
        code: data.handover?.exchangeOtp || data.handoverCode || data.code,
        expiresAt: data.handover?.expiresAt || data.expiresAt,
      };
    } catch {
      return { success: false, error: 'Network error regenerating handover code' };
    }
  },

  /**
   * Confirms physical item handover using the single-use code generated for the claimant.
   */
  async confirmHandover(
    claimId: string,
    role: 'claimant' | 'finder' | 'admin',
    verificationCodeInput?: string,
    options?: { moderatorOverride?: boolean; notes?: string }
  ): Promise<{ success: boolean; message: string; claim?: ClaimRequest }> {
    try {
      const trimmedCode = verificationCodeInput?.trim() || undefined;
      const res = await fetch(`/api/handovers/${encodeURIComponent(claimId)}/confirm`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: trimmedCode,
          moderatorOverride:
            options?.moderatorOverride ?? (role === 'admin' && !trimmedCode),
          notes: options?.notes,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return {
          success: false,
          message: data.error || 'Handover verification failed',
        };
      }

      invalidateSyncTags(['claims', 'items', 'matches', 'notifications']);
      const updated = await this.getClaimById(claimId);
      return {
        success: true,
        message: data.message || 'Handover successfully verified.',
        claim: updated || undefined,
      };
    } catch (e: unknown) {
      return {
        success: false,
        message:
          e instanceof Error
            ? e.message
            : 'Network error communicating with handover verification service',
      };
    }
  },
};
