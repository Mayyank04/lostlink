import { prisma } from '@/lib/db';
import { Item, ItemReportType, ItemStatus } from '@prisma/client';
import {
  recordInAppNotification,
  dispatchExternalAlerts,
  QueuedExternalAlert,
} from '@/server/services/notification.service';
import { normalizeMatchThresholdValue } from '@/lib/config/platformSettings';

function readThresholdEnv(key: string, fallback: number): number {
  const raw = Number(process.env[key]);
  return Number.isFinite(raw) && raw >= 20 && raw <= 99 ? Math.round(raw) : fallback;
}

export const MATCH_CONFIG = {
  RULE_VERSION: 3,
  // Tunable deterministic 7-factor weights summing to 100 points (Section 17)
  WEIGHTS: {
    CATEGORY: 20,
    NAME_SIMILARITY: 20,
    DESCRIPTION: 15,
    LOCATION: 15,
    CHRONOLOGY: 10,
    BRAND: 10,
    COLOR: 10,
  },
  THRESHOLDS: {
    STRONG_MATCH: readThresholdEnv('HIGH_CONFIDENCE_THRESHOLD', 80),
    POSSIBLE_MATCH: 60,
    MINIMUM_PERSISTENCE: readThresholdEnv('MIN_MATCH_THRESHOLD', 55),
  },
  MAX_INLINE_CANDIDATES: 100,
} as const;

const COMPATIBLE_CATEGORY_GROUPS: string[][] = [
  ['electronics', 'audio', 'earphones', 'headphones', 'chargers', 'accessories', 'laptops', 'phones', 'calculators'],
  ['wallets', 'student_id', 'student id', 'id_cards', 'id cards', 'documents', 'cards', 'keys'],
  ['bags', 'backpacks', 'clothing', 'accessories', 'umbrellas'],
  ['books', 'stationery', 'notebooks'],
  ['water_bottles', 'water bottles', 'bottles', 'accessories'],
  ['glasses', 'eyewear', 'jewelry', 'watches', 'accessories'],
];

const WILDCARD_CATEGORIES = new Set(['other', 'miscellaneous', 'misc']);

const SYNONYM_GROUPS: string[][] = [
  ['earbuds', 'earphones', 'wireless earphones', 'airpods', 'headphones', 'headset', 'buds'],
  ['laptop', 'macbook', 'notebook', 'thinkpad', 'chromebook', 'ultrabook'],
  ['phone', 'smartphone', 'iphone', 'galaxy', 'cellphone', 'mobile'],
  ['water bottle', 'bottle', 'flask', 'tumbler', 'hydroflask', 'thermos'],
  ['backpack', 'bag', 'rucksack', 'bookbag', 'knapsack', 'tote'],
  ['id card', 'student id', 'campus card', 'badge', 'keycard', 'student card', 'access card'],
  ['wallet', 'purse', 'billfold', 'cardholder', 'pouch'],
  ['charger', 'adapter', 'charging cable', 'power bank', 'magsafe', 'cord'],
  ['keys', 'keychain', 'car key', 'dorm key', 'room key', 'lanyard'],
  ['glasses', 'sunglasses', 'spectacles', 'eyewear', 'shades', 'frames'],
  ['watch', 'smartwatch', 'apple watch', 'fitbit', 'timepiece'],
  ['jacket', 'hoodie', 'coat', 'sweater', 'sweatshirt', 'fleece', 'windbreaker'],
  ['umbrella', 'parasol', 'rain umbrella'],
  ['calculator', 'scientific calculator', 'graphing calculator', 'ti84'],
];

const COLOR_ALIASES: Record<string, string[]> = {
  black: ['charcoal', 'midnight', 'jet', 'dark grey', 'matte black', 'obsidian'],
  blue: ['navy', 'cyan', 'royal blue', 'sky blue', 'indigo', 'azure', 'teal', 'cobalt'],
  grey: ['gray', 'silver', 'space gray', 'space grey', 'titanium', 'ash', 'slate'],
  white: ['ivory', 'pearl', 'cream', 'chalk', 'starlight'],
  red: ['crimson', 'maroon', 'burgundy', 'scarlet', 'ruby'],
  green: ['olive', 'emerald', 'forest green', 'sage', 'mint'],
  brown: ['tan', 'khaki', 'beige', 'bronze', 'camel', 'chocolate'],
  purple: ['violet', 'lavender', 'magenta', 'plum'],
  yellow: ['gold', 'mustard', 'amber'],
  pink: ['rose', 'coral', 'blush', 'salmon'],
};

export interface AttributeScoreBreakdown {
  name: string;
  score: number;
  maxScore: number;
  matched: boolean;
  explanation: string;
}

export interface MatchScoringResult {
  totalScore: number;
  confidenceTier: 'strong' | 'possible' | 'low';
  eligible: boolean;
  ineligibilityReason?: string;
  breakdown: {
    category: AttributeScoreBreakdown;
    nameSimilarity: AttributeScoreBreakdown;
    description: AttributeScoreBreakdown;
    color: AttributeScoreBreakdown;
    brand: AttributeScoreBreakdown;
    location: AttributeScoreBreakdown;
    chronology: AttributeScoreBreakdown;
  };
  matchingAttributes: string[];
  differingAttributes: string[];
  safeExplanation: string;
}

export function cleanText(input: string): string {
  return (input || '')
    .toLowerCase()
    .replace(/[^\w\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeCategoryKey(input: string): string {
  return cleanText(input).replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();
}

export function extractTokens(input: string): string[] {
  const STOPWORDS = new Set([
    'a', 'an', 'the', 'and', 'or', 'in', 'on', 'at', 'with', 'by', 'for',
    'my', 'lost', 'found', 'item', 'belonging', 'near', 'inside', 'around',
  ]);
  return cleanText(input)
    .split(' ')
    .filter((w) => w.length > 1 && !STOPWORDS.has(w));
}

/**
 * Bounded Levenshtein edit distance for typo-tolerant campus item matching
 * (e.g. "earbdus" <-> "earbuds", "macbok" <-> "macbook").
 */
export function levenshteinDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  if (Math.abs(a.length - b.length) > 2) return 3;

  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  const curr = new Array<number>(b.length + 1);

  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= b.length; j++) prev[j] = curr[j];
  }
  return prev[b.length];
}

export function isFuzzyTokenMatch(wordA: string, wordB: string): boolean {
  if (wordA === wordB) return true;
  if (wordA.length >= 4 && wordB.length >= 4) {
    const maxAllowed = Math.min(wordA.length, wordB.length) >= 6 ? 2 : 1;
    if (levenshteinDistance(wordA, wordB) <= maxAllowed) return true;
  }
  return false;
}

export function areSynonyms(wordA: string, wordB: string): boolean {
  if (isFuzzyTokenMatch(wordA, wordB)) return true;
  for (const group of SYNONYM_GROUPS) {
    const hasA = group.some((s) => s.includes(wordA) || wordA.includes(s) || isFuzzyTokenMatch(wordA, s));
    const hasB = group.some((s) => s.includes(wordB) || wordB.includes(s) || isFuzzyTokenMatch(wordB, s));
    if (hasA && hasB) return true;
  }
  return false;
}

export function areCategoriesCompatible(
  catA: string,
  catB: string
): { exact: boolean; compatible: boolean; wildcard: boolean } {
  const normA = normalizeCategoryKey(catA);
  const normB = normalizeCategoryKey(catB);

  if (!normA || !normB) {
    return { exact: false, compatible: true, wildcard: true };
  }

  if (normA === normB || areSynonyms(normA, normB)) {
    return { exact: true, compatible: true, wildcard: false };
  }

  if (WILDCARD_CATEGORIES.has(normA) || WILDCARD_CATEGORIES.has(normB)) {
    return { exact: false, compatible: true, wildcard: true };
  }

  for (const group of COMPATIBLE_CATEGORY_GROUPS) {
    const normalizedGroup = group.map(normalizeCategoryKey);
    const hasA = normalizedGroup.includes(normA);
    const hasB = normalizedGroup.includes(normB);
    if (hasA && hasB) {
      return { exact: false, compatible: true, wildcard: false };
    }
  }

  return { exact: false, compatible: false, wildcard: false };
}

export function colorsMatch(colorA?: string | null, colorB?: string | null): boolean {
  if (!colorA || !colorB) return false;
  const a = cleanText(colorA);
  const b = cleanText(colorB);
  if (!a || !b || a === 'unspecified' || b === 'unspecified') return false;
  if (a === b || a.includes(b) || b.includes(a)) return true;

  for (const [canonical, aliases] of Object.entries(COLOR_ALIASES)) {
    const matchesA = a === canonical || aliases.some((al) => a.includes(al));
    const matchesB = b === canonical || aliases.some((al) => b.includes(al));
    if (matchesA && matchesB) return true;
  }
  return false;
}

export function extractModelNumbers(text: string): string[] {
  const matches = (text || '').match(/\b\d+([a-z]?)\b/gi);
  return matches ? matches.map((m) => m.toLowerCase()) : [];
}

export function calculateNameSimilarity(nameA: string, nameB: string, descA = '', descB = ''): {
  score: number;
  matched: boolean;
  explanation: string;
} {
  const tokensA = extractTokens(nameA);
  const tokensB = extractTokens(nameB);

  if (tokensA.length === 0 || tokensB.length === 0) {
    return { score: 0, matched: false, explanation: 'Insufficient item title details provided.' };
  }

  const modelsA = extractModelNumbers(nameA);
  const modelsB = extractModelNumbers(nameB);
  const hasDistinctModelConflict =
    modelsA.length > 0 &&
    modelsB.length > 0 &&
    !modelsA.some((m) => modelsB.includes(m));

  if (hasDistinctModelConflict) {
    return {
      score: 0,
      matched: false,
      explanation: `Differing model generation numbers detected ("${modelsA.join(', ')}" vs "${modelsB.join(', ')}").`,
    };
  }

  const allTokensA = [...tokensA, ...extractTokens(descA)];
  const allTokensB = [...tokensB, ...extractTokens(descB)];

  let matchedA = 0;
  for (const tA of tokensA) {
    if (tokensB.some((tB) => areSynonyms(tA, tB))) {
      matchedA++;
    } else if (allTokensB.some((tB) => areSynonyms(tA, tB))) {
      matchedA += 0.65;
    }
  }

  let matchedB = 0;
  for (const tB of tokensB) {
    if (tokensA.some((tA) => areSynonyms(tB, tA))) {
      matchedB++;
    } else if (allTokensA.some((tA) => areSynonyms(tB, tA))) {
      matchedB += 0.65;
    }
  }

  // Sørensen–Dice coefficient prevents penalizing a detailed lost title against a concise found title
  const diceRatio = (matchedA + matchedB) / Math.max(1, tokensA.length + tokensB.length);
  const finalRatio = Math.min(1, diceRatio);
  const score = Math.round(finalRatio * MATCH_CONFIG.WEIGHTS.NAME_SIMILARITY);

  return {
    score,
    matched: score >= 10,
    explanation:
      score >= 14
        ? 'High keyword and terminology similarity between item names.'
        : score >= 10
        ? 'Partial keyword, synonym, or typo-tolerant match detected.'
        : 'Low text similarity between reported item names.',
  };
}

export function calculateDescriptionSimilarity(
  descA: string,
  descB: string,
  nameA = '',
  nameB = ''
): AttributeScoreBreakdown {
  const tokensA = extractTokens(descA);
  const tokensB = extractTokens(descB);

  if (tokensA.length === 0 || tokensB.length === 0) {
    return {
      name: 'Description Overlap',
      score: 0,
      maxScore: MATCH_CONFIG.WEIGHTS.DESCRIPTION,
      matched: false,
      explanation: 'Insufficient public description text to compare.',
    };
  }

  const contextA = [...tokensA, ...extractTokens(nameA)];
  const contextB = [...tokensB, ...extractTokens(nameB)];

  let matchedFromA = 0;
  for (const tA of tokensA) {
    if (contextB.some((tB) => areSynonyms(tA, tB))) {
      matchedFromA++;
    }
  }

  let matchedFromB = 0;
  for (const tB of tokensB) {
    if (contextA.some((tA) => areSynonyms(tB, tA))) {
      matchedFromB++;
    }
  }

  const ratioA = matchedFromA / tokensA.length;
  const ratioB = matchedFromB / tokensB.length;
  const overlapRatio = Math.min(1, Math.max(ratioA, ratioB) * 0.7 + ((ratioA + ratioB) / 2) * 0.3);
  const score = Math.round(overlapRatio * MATCH_CONFIG.WEIGHTS.DESCRIPTION);
  const matched = score >= 5;

  return {
    name: 'Description Overlap',
    score,
    maxScore: MATCH_CONFIG.WEIGHTS.DESCRIPTION,
    matched,
    explanation: matched
      ? 'Public descriptions share notable keywords and context.'
      : 'Limited overlapping detail in public descriptions.',
  };
}

function emptyBreakdown(reason: string): MatchScoringResult['breakdown'] {
  return {
    category: {
      name: 'Item Category',
      score: 0,
      maxScore: MATCH_CONFIG.WEIGHTS.CATEGORY,
      matched: false,
      explanation: reason,
    },
    nameSimilarity: {
      name: 'Item Name & Keywords',
      score: 0,
      maxScore: MATCH_CONFIG.WEIGHTS.NAME_SIMILARITY,
      matched: false,
      explanation: reason,
    },
    description: {
      name: 'Description Overlap',
      score: 0,
      maxScore: MATCH_CONFIG.WEIGHTS.DESCRIPTION,
      matched: false,
      explanation: reason,
    },
    color: {
      name: 'Color Profile',
      score: 0,
      maxScore: MATCH_CONFIG.WEIGHTS.COLOR,
      matched: false,
      explanation: reason,
    },
    brand: {
      name: 'Brand & Manufacturer',
      score: 0,
      maxScore: MATCH_CONFIG.WEIGHTS.BRAND,
      matched: false,
      explanation: reason,
    },
    location: {
      name: 'Campus Facility Proximity',
      score: 0,
      maxScore: MATCH_CONFIG.WEIGHTS.LOCATION,
      matched: false,
      explanation: reason,
    },
    chronology: {
      name: 'Timeline Plausibility',
      score: 0,
      maxScore: MATCH_CONFIG.WEIGHTS.CHRONOLOGY,
      matched: false,
      explanation: reason,
    },
  };
}

/**
 * Deterministic 7-factor rule-based match scorer across public item attributes.
 * Never reads or leaks private ownership evidence.
 */
export function evaluateItemMatch(lostItem: Item, foundItem: Item): MatchScoringResult {
  if (lostItem.type !== ItemReportType.LOST || foundItem.type !== ItemReportType.FOUND) {
    const reason = 'Matches can only be evaluated between a LOST report and a FOUND report.';
    return {
      totalScore: 0,
      confidenceTier: 'low',
      eligible: false,
      ineligibilityReason: reason,
      breakdown: emptyBreakdown(reason),
      matchingAttributes: [],
      differingAttributes: [],
      safeExplanation: 'Ineligible pair comparison.',
    };
  }

  if (lostItem.reporterId && foundItem.reporterId && lostItem.reporterId === foundItem.reporterId) {
    const reason = 'Cannot match reports submitted by the same user account.';
    return {
      totalScore: 0,
      confidenceTier: 'low',
      eligible: false,
      ineligibilityReason: reason,
      breakdown: emptyBreakdown(reason),
      matchingAttributes: [],
      differingAttributes: [],
      safeExplanation: 'Self-reporting match excluded.',
    };
  }

  if (lostItem.collegeId && foundItem.collegeId && lostItem.collegeId !== foundItem.collegeId) {
    const reason = 'Cross-institution matching is prohibited.';
    return {
      totalScore: 0,
      confidenceTier: 'low',
      eligible: false,
      ineligibilityReason: reason,
      breakdown: emptyBreakdown(reason),
      matchingAttributes: [],
      differingAttributes: ['College'],
      safeExplanation: 'Different institutions.',
    };
  }

  const matchingAttributes: string[] = [];
  const differingAttributes: string[] = [];
  let totalScore = 0;

  // 1. Category (Max 20 pts)
  const categoryCheck = areCategoriesCompatible(lostItem.category, foundItem.category);
  const categoryScore = categoryCheck.exact
    ? MATCH_CONFIG.WEIGHTS.CATEGORY
    : categoryCheck.wildcard
    ? 8
    : categoryCheck.compatible
    ? 10
    : 0;
  const categoryMatched = categoryCheck.exact || (categoryCheck.compatible && !categoryCheck.wildcard);
  totalScore += categoryScore;

  if (categoryMatched) matchingAttributes.push('Category');
  else differingAttributes.push('Category');

  const categoryBreakdown: AttributeScoreBreakdown = {
    name: 'Item Category',
    score: categoryScore,
    maxScore: MATCH_CONFIG.WEIGHTS.CATEGORY,
    matched: categoryMatched,
    explanation: categoryCheck.exact
      ? `Identical or compatible category: "${lostItem.category}".`
      : categoryCheck.wildcard
      ? `One report uses general category ("${lostItem.category}" vs "${foundItem.category}").`
      : categoryCheck.compatible
      ? `Related item categories: "${lostItem.category}" and "${foundItem.category}".`
      : `Incompatible categories: "${lostItem.category}" vs "${foundItem.category}".`,
  };

  // 2. Name Similarity (Max 20 pts)
  const nameResult = calculateNameSimilarity(
    lostItem.name,
    foundItem.name,
    lostItem.description,
    foundItem.description
  );
  totalScore += nameResult.score;
  if (nameResult.matched) matchingAttributes.push('Item Name');
  else differingAttributes.push('Item Name');

  const nameBreakdown: AttributeScoreBreakdown = {
    name: 'Item Name & Keywords',
    score: nameResult.score,
    maxScore: MATCH_CONFIG.WEIGHTS.NAME_SIMILARITY,
    matched: nameResult.matched,
    explanation: nameResult.explanation,
  };

  // 3. Public Description Similarity (Max 15 pts — NEVER uses private evidence)
  const descriptionBreakdown = calculateDescriptionSimilarity(
    lostItem.description,
    foundItem.description,
    lostItem.name,
    foundItem.name
  );
  totalScore += descriptionBreakdown.score;
  if (descriptionBreakdown.matched) matchingAttributes.push('Description');
  else differingAttributes.push('Description');

  // 4. Color & Secondary Color (Max 10 pts)
  let colorScore = 0;
  let colorMatched = false;
  let colorExplanation = 'No color specified in one or both reports.';

  const hasLostPrimary = Boolean(lostItem.color && cleanText(lostItem.color) !== 'unspecified');
  const hasFoundPrimary = Boolean(foundItem.color && cleanText(foundItem.color) !== 'unspecified');

  if (hasLostPrimary && hasFoundPrimary && colorsMatch(lostItem.color, foundItem.color)) {
    colorScore = MATCH_CONFIG.WEIGHTS.COLOR;
    colorMatched = true;
    colorExplanation = `Matching or compatible color profile: "${lostItem.color}".`;
    matchingAttributes.push('Color');
  } else if (
    colorsMatch(lostItem.color, foundItem.secondaryColor) ||
    colorsMatch(lostItem.secondaryColor, foundItem.color) ||
    colorsMatch(lostItem.secondaryColor, foundItem.secondaryColor)
  ) {
    colorScore = 7;
    colorMatched = true;
    const matchedLabel = lostItem.secondaryColor || foundItem.secondaryColor || lostItem.color;
    colorExplanation = `Secondary color alignment detected ("${matchedLabel}").`;
    matchingAttributes.push('Secondary Color');
  } else if (hasLostPrimary && hasFoundPrimary) {
    colorExplanation = `Different colors reported: "${lostItem.color}" vs "${foundItem.color}".`;
    differingAttributes.push('Color');
  }
  totalScore += colorScore;

  const colorBreakdown: AttributeScoreBreakdown = {
    name: 'Color Profile',
    score: colorScore,
    maxScore: MATCH_CONFIG.WEIGHTS.COLOR,
    matched: colorMatched,
    explanation: colorExplanation,
  };

  // 5. Brand (Max 10 pts)
  let brandScore = 0;
  let brandMatched = false;
  let brandExplanation = 'Brand omitted; neutral zero contribution applied.';

  if (lostItem.brand && foundItem.brand) {
    const brandA = cleanText(lostItem.brand);
    const brandB = cleanText(foundItem.brand);
    if (brandA === brandB || brandA.includes(brandB) || brandB.includes(brandA)) {
      brandScore = MATCH_CONFIG.WEIGHTS.BRAND;
      brandMatched = true;
      brandExplanation = `Exact brand match: ${lostItem.brand}.`;
      matchingAttributes.push('Brand');
    } else {
      brandExplanation = `Differing brands: "${lostItem.brand}" vs "${foundItem.brand}".`;
      differingAttributes.push('Brand');
    }
  }
  totalScore += brandScore;

  const brandBreakdown: AttributeScoreBreakdown = {
    name: 'Brand & Manufacturer',
    score: brandScore,
    maxScore: MATCH_CONFIG.WEIGHTS.BRAND,
    matched: brandMatched,
    explanation: brandExplanation,
  };

  // 6. Location (Max 15 pts)
  let locationScore = 0;
  let locationMatched = false;
  let locationExplanation = 'Reported in different locations.';

  if (lostItem.collegeId === foundItem.collegeId) {
    if (lostItem.campusId === foundItem.campusId) {
      const bldgA = cleanText(lostItem.locationBuilding || '');
      const bldgB = cleanText(foundItem.locationBuilding || '');
      if (bldgA && bldgB && (bldgA === bldgB || bldgA.includes(bldgB) || bldgB.includes(bldgA))) {
        locationScore = MATCH_CONFIG.WEIGHTS.LOCATION;
        locationMatched = true;
        locationExplanation = `Reported in the same facility: "${lostItem.locationBuilding}".`;
        matchingAttributes.push('Building Facility');
      } else {
        locationScore = 10;
        locationMatched = true;
        locationExplanation = 'Reported on the same campus branch.';
        matchingAttributes.push('Campus Quad');
      }
    } else {
      locationScore = 5;
      locationExplanation = 'Reported at different campuses of the same institution.';
      differingAttributes.push('Campus');
    }
  }
  totalScore += locationScore;

  const locationBreakdown: AttributeScoreBreakdown = {
    name: 'Campus Facility Proximity',
    score: locationScore,
    maxScore: MATCH_CONFIG.WEIGHTS.LOCATION,
    matched: locationMatched,
    explanation: locationExplanation,
  };

  // 7. Chronology (Max 10 pts)
  let chronologyScore = 0;
  let chronologyMatched = false;
  let chronologyExplanation = '';

  const lostTime = new Date(lostItem.occurredAt).getTime();
  const foundTime = new Date(foundItem.occurredAt).getTime();
  const hoursDifference = (foundTime - lostTime) / (1000 * 3600);
  const impossibleChronology = Number.isFinite(hoursDifference) && hoursDifference < -48;

  if (Number.isFinite(hoursDifference) && hoursDifference >= 0) {
    chronologyScore = MATCH_CONFIG.WEIGHTS.CHRONOLOGY;
    chronologyMatched = true;
    chronologyExplanation = 'Timeline is plausible (item found after reported loss date).';
    matchingAttributes.push('Chronology');
  } else if (Number.isFinite(hoursDifference) && hoursDifference >= -24) {
    chronologyScore = 5;
    chronologyMatched = true;
    chronologyExplanation = 'Approximate timeline match within 24-hour reporting tolerance.';
    matchingAttributes.push('Approximate Timeline');
  } else if (impossibleChronology) {
    chronologyExplanation =
      'Chronological mismatch: Item was found more than 48 hours before the reported loss date.';
    differingAttributes.push('Date Timeline');
  } else {
    chronologyExplanation = 'Chronological mismatch: Item was found before the reported loss date.';
    differingAttributes.push('Date Timeline');
  }
  totalScore += chronologyScore;

  const chronologyBreakdown: AttributeScoreBreakdown = {
    name: 'Timeline Plausibility',
    score: chronologyScore,
    maxScore: MATCH_CONFIG.WEIGHTS.CHRONOLOGY,
    matched: chronologyMatched,
    explanation: chronologyExplanation,
  };

  totalScore = Math.min(100, Math.max(0, totalScore));

  // Hard eligibility guards: keep full breakdown populated for transparency while blocking invalid persisted pairs
  let eligible = true;
  let ineligibilityReason: string | undefined;

  if (!categoryCheck.compatible) {
    eligible = false;
    ineligibilityReason = `Incompatible item categories cannot be matched ("${lostItem.category}" vs "${foundItem.category}").`;
    totalScore = Math.min(totalScore, 20);
  } else if (impossibleChronology) {
    eligible = false;
    ineligibilityReason =
      'Chronological mismatch: Found date precedes reported loss date by more than 48 hours.';
    totalScore = Math.min(totalScore, 25);
  }

  const confidenceTier: 'strong' | 'possible' | 'low' = !eligible
    ? 'low'
    : totalScore >= MATCH_CONFIG.THRESHOLDS.STRONG_MATCH
    ? 'strong'
    : totalScore >= MATCH_CONFIG.THRESHOLDS.POSSIBLE_MATCH
    ? 'possible'
    : 'low';

  // Plain-English, zero-private-evidence match summary (Section 17)
  const colorLabel =
    colorMatched && lostItem.color && lostItem.color.toLowerCase() !== 'unspecified'
      ? `${lostItem.color.toLowerCase()} `
      : '';
  const itemLabel = (lostItem.name || lostItem.category).trim().toLowerCase();
  const locationPhrase =
    locationScore >= MATCH_CONFIG.WEIGHTS.LOCATION && lostItem.locationBuilding
      ? ` near ${lostItem.locationBuilding}`
      : locationMatched
      ? ' on the same campus'
      : '';
  const datePhrase = chronologyMatched ? ' on similar dates' : '';

  const safeExplanation = !eligible
    ? ineligibilityReason || 'Pair is ineligible for matching.'
    : matchingAttributes.length >= 2
    ? `Potential match because both reports describe ${colorLabel}${itemLabel}${locationPhrase}${datePhrase}.`
    : matchingAttributes.length > 0
    ? `Alignment detected on: ${matchingAttributes.join(', ')}.`
    : 'Low attribute similarity between reports.';

  return {
    totalScore,
    confidenceTier,
    eligible,
    ineligibilityReason,
    breakdown: {
      category: categoryBreakdown,
      nameSimilarity: nameBreakdown,
      description: descriptionBreakdown,
      color: colorBreakdown,
      brand: brandBreakdown,
      location: locationBreakdown,
      chronology: chronologyBreakdown,
    },
    matchingAttributes,
    differingAttributes,
    safeExplanation,
  };
}

/**
 * Awaited, serverless-safe bounded matching engine.
 * Evaluates opposite-type OPEN and POTENTIAL_MATCH candidates within the same college.
 * Preserves DISMISSED/CLAIMED/RESOLVED match states and prevents duplicate notifications.
 */
export async function triggerMatchingEngineForItem(
  newItemId: string,
  options: { maxCandidates?: number } = {}
): Promise<number> {
  const item = await prisma.item.findUnique({
    where: { id: newItemId },
  });

  if (
    !item ||
    item.isArchived ||
    (item.status !== ItemStatus.OPEN && item.status !== ItemStatus.POTENTIAL_MATCH)
  ) {
    return 0;
  }

  // Respect dynamic platform threshold if configured (handles both 25-95 integer and legacy 0.25-0.95 float)
  let minThreshold: number = MATCH_CONFIG.THRESHOLDS.MINIMUM_PERSISTENCE;
  try {
    const thresholdSetting = await prisma.platformSetting.findUnique({
      where: { key: 'defaultMatchThreshold' },
    });
    if (thresholdSetting?.value !== undefined) {
      minThreshold = normalizeMatchThresholdValue(
        thresholdSetting.value,
        MATCH_CONFIG.THRESHOLDS.MINIMUM_PERSISTENCE
      );
    }
  } catch {
    // Use default threshold
  }

  const oppositeType =
    item.type === ItemReportType.LOST ? ItemReportType.FOUND : ItemReportType.LOST;

  const candidates = await prisma.item.findMany({
    where: {
      collegeId: item.collegeId,
      type: oppositeType,
      status: { in: [ItemStatus.OPEN, ItemStatus.POTENTIAL_MATCH] },
      reporterId: { not: item.reporterId },
      isArchived: false,
    },
    orderBy: { createdAt: 'desc' },
    take: options.maxCandidates || MATCH_CONFIG.MAX_INLINE_CANDIDATES,
  });

  let matchedCount = 0;

  for (const candidate of candidates) {
    const lostItem = item.type === ItemReportType.LOST ? item : candidate;
    const foundItem = item.type === ItemReportType.FOUND ? item : candidate;

    const evaluation = evaluateItemMatch(lostItem, foundItem);

    if (!evaluation.eligible || evaluation.totalScore < minThreshold) {
      continue;
    }

    const existingMatch = await prisma.match.findUnique({
      where: {
        lostItemId_foundItemId: {
          lostItemId: lostItem.id,
          foundItemId: foundItem.id,
        },
      },
      select: { id: true, status: true },
    });

    // Do NOT resurrect user-dismissed, claimed, or resolved matches
    if (
      existingMatch &&
      (existingMatch.status === 'DISMISSED' ||
        existingMatch.status === 'RESOLVED' ||
        existingMatch.status === 'CLAIMED')
    ) {
      continue;
    }

    const explanationPayload = JSON.stringify({
      breakdown: evaluation.breakdown,
      matchingAttributes: evaluation.matchingAttributes,
      differingAttributes: evaluation.differingAttributes,
      confidenceTier: evaluation.confidenceTier,
      safeExplanation: evaluation.safeExplanation,
    });

    const matchRecord = await prisma.match.upsert({
      where: {
        lostItemId_foundItemId: {
          lostItemId: lostItem.id,
          foundItemId: foundItem.id,
        },
      },
      update: {
        score: evaluation.totalScore,
        explanation: explanationPayload,
        ruleVersion: MATCH_CONFIG.RULE_VERSION,
        collegeId: item.collegeId,
      },
      create: {
        lostItemId: lostItem.id,
        foundItemId: foundItem.id,
        score: evaluation.totalScore,
        explanation: explanationPayload,
        status: 'ACTIVE',
        ruleVersion: MATCH_CONFIG.RULE_VERSION,
        collegeId: item.collegeId,
      },
    });

    matchedCount++;

    // Transition OPEN items to POTENTIAL_MATCH safely
    if (lostItem.status === ItemStatus.OPEN) {
      await prisma.item
        .updateMany({
          where: { id: lostItem.id, status: ItemStatus.OPEN },
          data: { status: ItemStatus.POTENTIAL_MATCH },
        })
        .catch(() => {});
    }
    if (foundItem.status === ItemStatus.OPEN) {
      await prisma.item
        .updateMany({
          where: { id: foundItem.id, status: ItemStatus.OPEN },
          data: { status: ItemStatus.POTENTIAL_MATCH },
        })
        .catch(() => {});
    }

    const notifType =
      evaluation.totalScore >= MATCH_CONFIG.THRESHOLDS.STRONG_MATCH ? 'strong_match' : 'match_found';

    const notifications = [
      {
        userId: lostItem.reporterId,
        title:
          evaluation.totalScore >= MATCH_CONFIG.THRESHOLDS.STRONG_MATCH
            ? 'Strong match found'
            : 'Potential match found',
        message: `Your lost "${lostItem.name}" matched a campus found report (${evaluation.totalScore}% compatibility). Review the comparison to verify ownership.`,
        linkUrl: `/matches`,
      },
      {
        userId: foundItem.reporterId,
        title: 'Potential owner match found',
        message: `Your found "${foundItem.name}" matched a student's lost report (${evaluation.totalScore}% compatibility). Review the match details in LostLink.`,
        linkUrl: `/matches`,
      },
    ];

    const queuedAlerts: QueuedExternalAlert[] = [];
    for (const n of notifications) {
      const existingNotif = await prisma.notification.findFirst({
        where: {
          userId: n.userId,
          resourceId: matchRecord.id,
        },
        select: { id: true },
      });

      if (!existingNotif) {
        try {
          const recorded = await recordInAppNotification(prisma, {
            userId: n.userId,
            collegeId: lostItem.collegeId,
            type: notifType,
            title: n.title,
            message: n.message,
            resourceId: matchRecord.id,
            linkUrl: n.linkUrl,
            ctaLabel: 'Review match',
          });
          if (recorded.externalAlert) queuedAlerts.push(recorded.externalAlert);
        } catch {
          // Non-blocking notification failure
        }
      }
    }
    if (queuedAlerts.length > 0) {
      await dispatchExternalAlerts(queuedAlerts).catch(() => {});
    }
  }

  return matchedCount;
}

/**
 * Bounded institutional match recalculation for serverless execution.
 */
export async function recalculateMatchesForCollege(
  collegeId: string,
  limit = 40
): Promise<{ processed: number; matchesCreated: number }> {
  const lostItems = await prisma.item.findMany({
    where: {
      collegeId,
      type: ItemReportType.LOST,
      status: { in: [ItemStatus.OPEN, ItemStatus.POTENTIAL_MATCH] },
      isArchived: false,
    },
    orderBy: { createdAt: 'desc' },
    take: Math.min(limit, 100),
    select: { id: true },
  });

  let matchesCreated = 0;
  for (const lost of lostItems) {
    matchesCreated += await triggerMatchingEngineForItem(lost.id);
  }

  return { processed: lostItems.length, matchesCreated };
}
