import { ClaimRequest, ClaimStatus } from '@/types/claim';
import { ItemCategory } from '@/types/report';
import { getStoredClaims, saveClaim } from '@/lib/storage/localStore';
import { ReportService } from './items.client';

const IS_DEMO_ALLOWED =
  process.env.NODE_ENV !== 'production' && process.env.NEXT_PUBLIC_DEMO_MODE === 'true';

const STATUS_MAP: Record<string, ClaimStatus> = {
  PENDING: 'pending',
  UNDER_REVIEW: 'under_review',
  APPROVED: 'approved',
  HANDOVER_PENDING: 'approved',
  RETURNED: 'completed',
  COMPLETED: 'completed',
  REJECTED: 'rejected',
  CANCELLED: 'rejected',
  DISPUTED: 'under_review',
};

function mapServerClaim(c: any): ClaimRequest {
  return {
    id: c.id,
    referenceNumber: c.referenceNumber || c.itemReportNumber || `CLM-${String(c.id || '').slice(0, 8)}`,
    reportId: c.itemId,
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
      locationBuilding: c.campusName || 'Campus',
      dateOccurred: c.createdAt ? String(c.createdAt).split('T')[0] : '',
      images: c.itemImageUrl ? [c.itemImageUrl] : [],
      reporterId: c.reporterId || '',
      reporterName: c.reporterName || 'Campus Finder',
      reporterEmail: c.reporterEmail || '',
      status: c.status === 'RETURNED' || c.status === 'COMPLETED' ? 'returned' : 'pending_claim',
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
    answers: Array.isArray(c.evidenceDetails?.answers) ? c.evidenceDetails.answers : [],
    additionalProofNotes: c.additionalProofNotes || c.verificationNotes || undefined,
    status: STATUS_MAP[String(c.status || '').toUpperCase()] || 'pending',
    handover: c.handoverChallenge
      ? {
          handoverLocation: c.handoverChallenge.handoverLocation || 'Campus Lost & Found Desk',
          secretVerificationCode: c.handoverCode || '',
          claimantConfirmed: Boolean(c.handoverChallenge.completedAt || c.handoverChallenge.confirmedAt),
          finderConfirmed: Boolean(c.handoverChallenge.completedAt || c.handoverChallenge.confirmedAt),
          completedAt: c.handoverChallenge.completedAt || c.handoverChallenge.confirmedAt || undefined,
        }
      : undefined,
    timeline:
      Array.isArray(c.statusHistory) && c.statusHistory.length > 0
        ? c.statusHistory.map((h: any) => ({
            id: h.id,
            timestamp: h.createdAt,
            actorName: h.actorName || 'Reviewer',
            actorRole: 'campus_admin' as const,
            action: `Status changed to ${h.toStatus}`,
            notes: h.notes,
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
      const res = await fetch(`/api/claims?${params.toString()}`, { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.claims)) {
          let mapped = data.claims.map(mapServerClaim);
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
        if (filter?.collegeId && filter.collegeId !== 'all' && claim.collegeId !== filter.collegeId) return false;
        if (filter?.status && claim.status !== filter.status) return false;
        return true;
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  },

  async getClaimById(id: string): Promise<ClaimRequest | null> {
    try {
      const res = await fetch(`/api/claims/${encodeURIComponent(id)}`, { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        if (data.claim) {
          return mapServerClaim(data.claim);
        }
      }
      if (!IS_DEMO_ALLOWED) return null;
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
      newStatus === 'approved' || newStatus === 'completed'
        ? 'APPROVED'
        : newStatus === 'under_review'
        ? 'UNDER_REVIEW'
        : 'REJECTED';

    try {
      const res = await fetch(`/api/claims/${encodeURIComponent(claimId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: backendStatus,
          reviewNotes: notes,
        }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        if (!IS_DEMO_ALLOWED) {
          throw new Error(data.error || 'Failed to update claim status');
        }
      } else {
        return this.getClaimById(claimId);
      }
    } catch (e: unknown) {
      if (!IS_DEMO_ALLOWED) throw e;
    }

    const claim = await this.getClaimById(claimId);
    if (!claim) return null;

    claim.status = newStatus;
    claim.timeline.push({
      id: `tl-${Date.now()}`,
      timestamp: new Date().toISOString(),
      actorName,
      actorRole,
      action: `Claim status changed to ${newStatus.replace('_', ' ').toUpperCase()}`,
      notes,
    });
    saveClaim(claim);
    return claim;
  },

  /**
   * Issues (or re-issues) a single-use handover verification code for an approved claim.
   * Only the claimant or an authorized college administrator should invoke this to retrieve their code.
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
      const data = await res.json();
      if (!res.ok) {
        return { success: false, error: data.error || 'Unable to generate handover code' };
      }
      return {
        success: true,
        code: data.handoverCode || data.code,
        expiresAt: data.expiresAt || data.challenge?.expiresAt,
      };
    } catch {
      return { success: false, error: 'Network error generating handover verification code' };
    }
  },

  /**
   * Confirms physical item handover using the single-use code generated for the claimant.
   * Does NOT overwrite or regenerate the handover challenge before confirming.
   */
  async confirmHandover(
    claimId: string,
    role: 'claimant' | 'finder' | 'admin',
    verificationCodeInput?: string
  ): Promise<{ success: boolean; message: string; claim?: ClaimRequest }> {
    try {
      const res = await fetch(`/api/handovers/${encodeURIComponent(claimId)}/confirm`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: verificationCodeInput?.trim(),
          moderatorOverride: role === 'admin',
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        return {
          success: false,
          message: data.error || 'Handover verification failed',
        };
      }

      const updated = await this.getClaimById(claimId);
      return {
        success: true,
        message: data.message || 'Handover successfully verified.',
        claim: updated || undefined,
      };
    } catch (e: unknown) {
      if (!IS_DEMO_ALLOWED) {
        return {
          success: false,
          message: e instanceof Error ? e.message : 'Network error communicating with handover verification service',
        };
      }

      const claim = await this.getClaimById(claimId);
      if (!claim || !claim.handover) {
        return { success: false, message: 'Handover details not found.' };
      }

      if (role === 'claimant') {
        claim.handover.claimantConfirmed = true;
      } else {
        if (verificationCodeInput && verificationCodeInput !== claim.handover.secretVerificationCode) {
          return { success: false, message: 'Verification exchange code does not match.' };
        }
        claim.handover.finderConfirmed = true;
      }

      if (claim.handover.claimantConfirmed && claim.handover.finderConfirmed) {
        claim.status = 'completed';
        claim.handover.completedAt = new Date().toISOString();
        await ReportService.updateReport(claim.reportId, { status: 'returned' });
      }

      saveClaim(claim);
      return { success: true, message: 'Demo handover confirmed.', claim };
    }
  },
};
