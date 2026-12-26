export type ReportType = 'lost' | 'found';

export type ItemCategory =
  | 'electronics'
  | 'earphones'
  | 'chargers'
  | 'bags'
  | 'books'
  | 'stationery'
  | 'water_bottles'
  | 'clothing'
  | 'keys'
  | 'wallets'
  | 'student_id'
  | 'id_cards'
  | 'documents'
  | 'accessories'
  | 'sports'
  | 'other';

export type CustodyStatusType =
  | 'WITH_FINDER'
  | 'DEPOSITED_SECURITY_DESK'
  | 'DEPOSITED_LOST_FOUND_OFFICE'
  | 'RETURNED_TO_OWNER';

export type ItemStatus =
  | 'active'
  | 'matched'
  | 'pending_claim'
  | 'returned'
  | 'closed';

export type ModerationStatus = 'approved' | 'flagged' | 'under_review' | 'removed';

export interface ItemReport {
  id: string;
  referenceNumber: string; // e.g. "LL-2026-8812"
  type: ReportType;
  title: string;
  category: ItemCategory;
  brand?: string;
  color: string;
  secondaryColor?: string;
  publicDescription: string;

  // Location and Time
  collegeId: string;
  campusId: string;
  locationId?: string;
  locationName?: string;
  locationBuilding: string;
  locationRoomOrSpecifics?: string;
  dateOccurred: string; // YYYY-MM-DD
  timeOccurred?: string; // HH:mm

  // Media
  images: string[];
  imageKeys?: Record<string, string>;

  // Safe Public & Office Flags
  custodyStatus?: CustodyStatusType;
  finderDepositedWithOffice?: boolean;
  officeLocationNotes?: string;
  finderQuestions?: string[];
  idempotencyKey?: string;

  // Private verification data (NEVER shown publicly; used only during claim verification)
  privateEvidence?: {
    uniqueIdentifiers?: string; // e.g. Engraved initials, specific scratch, lockscreen image
    serialNumberSnippet?: string; // Last 4 digits
    privateNotes?: string;
    proofOfPurchaseUrl?: string;
  };

  // Reporter Info
  reporterId: string;
  reporterName: string;
  reporterEmail: string;
  reporterPhone?: string;

  // System & Moderation
  status: ItemStatus;
  moderationStatus: ModerationStatus;
  moderationNotes?: string;
  matchedReportId?: string;
  claimedByUserId?: string;
  claimId?: string;
  claimsCount?: number;
  matchesCount?: number;

  viewsCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface ReportFilterOptions {
  searchQuery?: string;
  type?: 'all' | ReportType;
  collegeId?: string;
  campusId?: string;
  locationId?: string;
  category?: 'all' | ItemCategory;
  color?: string;
  status?: 'all' | 'recently_resolved' | ItemStatus;
  dateFrom?: string;
  dateTo?: string;
  depositedAtOfficeOnly?: boolean;
  sortBy?: 'newest' | 'oldest' | 'date_occurred' | 'relevance';
  page?: number;
  cursor?: string;
  limit?: number;
}
