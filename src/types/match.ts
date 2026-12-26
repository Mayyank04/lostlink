import { ItemReport } from './report';

export type MatchConfidenceTier = 'strong' | 'possible' | 'low';

export interface AttributeScore {
  name: string;
  score: number;
  maxScore: number;
  matched: boolean;
  explanation: string;
}

export interface MatchScoreBreakdown {
  category: AttributeScore;
  nameSimilarity: AttributeScore;
  description: AttributeScore;
  color: AttributeScore;
  brand: AttributeScore;
  location: AttributeScore;
  chronology: AttributeScore;
  /** Optional legacy alias normalized into chronology */
  timePlausibility?: AttributeScore;
}

export interface MatchResult {
  id: string;
  lostReportId: string;
  foundReportId: string;
  lostReport: ItemReport;
  foundReport: ItemReport;
  totalScore: number; // 0 to 100
  confidenceTier: MatchConfidenceTier;
  breakdown: MatchScoreBreakdown;
  matchingAttributes: string[];
  differingAttributes: string[];
  safeExplanation?: string | null;
  status?: string;
  isDismissed: boolean;
  hasClaimInitiated: boolean;
  existingClaimId?: string | null;
  createdAt: string;
}

export function normalizeMatchConfidenceTier(
  tier?: string | null,
  score = 0
): MatchConfidenceTier {
  const normalized = String(tier || '').toLowerCase();
  if (normalized === 'strong' || normalized === 'high') return 'strong';
  if (normalized === 'possible' || normalized === 'medium') return 'possible';
  if (normalized === 'low') return 'low';
  if (score >= 80) return 'strong';
  if (score >= 60) return 'possible';
  return 'low';
}
