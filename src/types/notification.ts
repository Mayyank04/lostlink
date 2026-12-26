export type NotificationType =
  | 'match_found'
  | 'strong_match'
  | 'new_message'
  | 'claim_received'
  | 'claim_approved'
  | 'claim_rejected'
  | 'claim_disputed'
  | 'claim_cancelled'
  | 'evidence_requested'
  | 'evidence_submitted'
  | 'handover_ready'
  | 'handover_locked'
  | 'handover_scheduled'
  | 'handover_completed'
  | 'membership_verified'
  | 'membership_rejected'
  | 'membership_suspended'
  | 'moderation_alert'
  | 'system_update';

export type NotificationCategoryFilter =
  | 'all'
  | 'matches'
  | 'messages'
  | 'claims'
  | 'handovers'
  | 'membership';

export interface NotificationItem {
  id: string;
  userId: string;
  collegeId?: string | null;
  type: NotificationType;
  title: string;
  message: string;
  resourceId?: string | null;
  linkUrl?: string;
  isRead: boolean;
  relatedReportId?: string;
  relatedClaimId?: string;
  createdAt: string;
}

export interface NotificationPreferencesState {
  emailMatches: boolean;
  emailClaims: boolean;
  emailMessages: boolean;
  emailHandovers: boolean;
  emailMembership: boolean;
  pushEnabled: boolean;
}
