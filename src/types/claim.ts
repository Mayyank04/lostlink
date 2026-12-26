import { ItemReport } from './report';

export type ClaimStatus =
  | 'pending' // Claim submitted by claimant, awaiting finder/admin review
  | 'under_review' // Additional evidence requested or under custody inspection
  | 'approved' // Finder or Admin verified ownership answers
  | 'handover_pending' // Single-use pickup code issued, awaiting physical handover confirmation
  | 'disputed' // Escalated for campus administrator custody resolution
  | 'cancelled' // Withdrawn by claimant or cancelled by administrator
  | 'rejected' // Declined due to insufficient or conflicting proof
  | 'completed'; // Handover confirmed, item returned

export function isHandoverReadyStatus(status: ClaimStatus): boolean {
  return status === 'approved' || status === 'handover_pending';
}

export interface VerificationAnswer {
  questionId: string;
  question: string;
  answer: string;
}

export interface SupplementalProofItem {
  notes: string;
  serialSnippet?: string | null;
  fileUrl?: string | null;
  submittedAt: string;
}

export interface ClaimTimelineEvent {
  id: string;
  timestamp: string;
  actorName: string;
  actorRole: 'claimant' | 'finder' | 'campus_admin';
  action: string;
  notes?: string;
  reasonCode?: string | null;
  toStatus?: string;
}

export interface HandoverDetails {
  challengeId?: string;
  status?: string;
  handoverLocation: string; // e.g. "North Campus Lost & Found Office (Rm 102)"
  handoverTime?: string;
  secretVerificationCode: string; // Decrypted 6-digit handover code (claimant/admin only)
  expiresAt?: string;
  attempts?: number;
  maxAttempts?: number;
  claimantConfirmed: boolean;
  finderConfirmed: boolean;
  completedAt?: string;
}

export interface ClaimRequest {
  id: string;
  referenceNumber: string; // e.g. "CLM-2026-4419"
  reportId: string; // The found item report being claimed
  linkedLostItemId?: string | null;
  report: ItemReport;
  claimantId: string;
  claimantName: string;
  claimantEmail: string;
  claimantPhone?: string;
  claimantStudentId?: string;

  finderId: string;
  finderName: string;

  collegeId: string;
  campusId: string;

  answers: VerificationAnswer[];
  additionalProofNotes?: string;
  uploadedProofUrls?: string[];
  supplementalProofs?: SupplementalProofItem[];

  status: ClaimStatus;
  rejectionReason?: string;
  adminReviewNotes?: string;

  handover?: HandoverDetails;
  timeline: ClaimTimelineEvent[];

  createdAt: string;
  updatedAt: string;
}
