import { describe, it, expect } from 'vitest';
import { CustodyStatus, Item, ItemReportType, ItemStatus } from '@prisma/client';
import {
  areCategoriesCompatible,
  evaluateItemMatch,
  MATCH_CONFIG,
} from './matchEngine';

const baseLostItem: Item = {
  id: 'lost-101',
  reportNumber: 'LL-2026-101',
  reporterId: 'user-1',
  collegeId: 'college-iilm',
  campusId: 'iilm-greater-noida',
  locationId: null,
  locationBuilding: 'Engineering Hall',
  locationSpecifics: 'Lab 302',
  type: ItemReportType.LOST,
  name: 'Apple MacBook Pro 14" Space Gray',
  category: 'electronics',
  brand: 'Apple',
  color: 'Space Gray',
  secondaryColor: 'Black',
  description: 'Left on desk in engineering lab with silver sleeve',
  occurredAt: new Date('2026-10-10T14:30:00Z'),
  reportedAt: new Date('2026-10-10T15:00:00Z'),
  status: ItemStatus.OPEN,
  custodyStatus: CustodyStatus.WITH_FINDER,
  depositedWithOffice: false,
  officeLocationNotes: null,
  finderQuestions: null,
  idempotencyKey: null,
  expiresAt: null,
  viewsCount: 12,
  isArchived: false,
  createdAt: new Date('2026-10-10T15:00:00Z'),
  updatedAt: new Date('2026-10-10T15:00:00Z'),
};

const baseFoundItem: Item = {
  id: 'found-201',
  reportNumber: 'FD-2026-201',
  reporterId: 'user-2',
  collegeId: 'college-iilm',
  campusId: 'iilm-greater-noida',
  locationId: null,
  locationBuilding: 'Engineering Hall',
  locationSpecifics: 'Desk 12',
  type: ItemReportType.FOUND,
  name: 'MacBook Pro laptop',
  category: 'electronics',
  brand: 'Apple',
  color: 'Space Gray',
  secondaryColor: null,
  description: 'Found near power outlet in engineering lab with sleeve',
  occurredAt: new Date('2026-10-10T17:00:00Z'),
  reportedAt: new Date('2026-10-10T17:30:00Z'),
  status: ItemStatus.OPEN,
  custodyStatus: CustodyStatus.DEPOSITED_LOST_FOUND_OFFICE,
  depositedWithOffice: true,
  officeLocationNotes: 'Reception desk',
  finderQuestions: null,
  idempotencyKey: null,
  expiresAt: null,
  viewsCount: 5,
  isArchived: false,
  createdAt: new Date('2026-10-10T17:30:00Z'),
  updatedAt: new Date('2026-10-10T17:30:00Z'),
};

describe('LostLink Deterministic 7-Factor Matching Engine (matchEngine)', () => {
  it('calculates a strong confidence score for closely matching lost and found items', () => {
    const result = evaluateItemMatch(baseLostItem, baseFoundItem);

    expect(result.eligible).toBe(true);
    expect(result.totalScore).toBeGreaterThanOrEqual(MATCH_CONFIG.THRESHOLDS.STRONG_MATCH);
    expect(result.confidenceTier).toBe('strong');
    expect(result.breakdown.category.matched).toBe(true);
    expect(result.breakdown.nameSimilarity.matched).toBe(true);
    expect(result.breakdown.description.matched).toBe(true);
    expect(result.breakdown.brand.matched).toBe(true);
    expect(result.breakdown.color.matched).toBe(true);
    expect(result.breakdown.location.matched).toBe(true);
    expect(result.breakdown.chronology.matched).toBe(true);
  });

  it('rejects matches between identical report types and same-account self-reports', () => {
    const sameType = evaluateItemMatch(baseLostItem, {
      ...baseLostItem,
      id: 'lost-102',
      reporterId: 'user-3',
    });
    expect(sameType.eligible).toBe(false);
    expect(sameType.totalScore).toBe(0);

    const selfReport = evaluateItemMatch(baseLostItem, {
      ...baseFoundItem,
      reporterId: baseLostItem.reporterId,
    });
    expect(selfReport.eligible).toBe(false);
    expect(selfReport.totalScore).toBe(0);
  });

  it('rejects mutually incompatible categories while preserving a complete breakdown', () => {
    const bottleFound: Item = {
      ...baseFoundItem,
      id: 'found-203',
      name: 'Hydro Flask Water Bottle',
      category: 'water_bottles',
      brand: 'Hydro Flask',
      color: 'Black',
    };

    expect(areCategoriesCompatible('electronics', 'water_bottles').compatible).toBe(false);

    const result = evaluateItemMatch(baseLostItem, bottleFound);
    expect(result.eligible).toBe(false);
    expect(result.breakdown.category.score).toBe(0);
    expect(result.breakdown.category.matched).toBe(false);
    expect(result.totalScore).toBeLessThanOrEqual(20);
    expect(result.confidenceTier).toBe('low');
  });

  it('allows related category pairings such as electronics and earphones', () => {
    expect(areCategoriesCompatible('electronics', 'earphones').compatible).toBe(true);
    expect(areCategoriesCompatible('wallets', 'student_id').compatible).toBe(true);
    expect(areCategoriesCompatible('electronics', 'other').compatible).toBe(true);
  });

  it('awards partial color credit when secondaryColor aligns', () => {
    const secondaryMatchFound: Item = {
      ...baseFoundItem,
      color: 'Red',
      secondaryColor: 'Charcoal', // Alias of black (baseLostItem.secondaryColor)
    };

    const result = evaluateItemMatch(baseLostItem, secondaryMatchFound);
    expect(result.eligible).toBe(true);
    expect(result.breakdown.color.matched).toBe(true);
    expect(result.breakdown.color.score).toBe(7);
  });

  it('rejects chronologically impossible pairs where found precedes lost by over 48 hours', () => {
    const prematureFound: Item = {
      ...baseFoundItem,
      occurredAt: new Date('2026-09-01T10:00:00Z'),
    };

    const result = evaluateItemMatch(baseLostItem, prematureFound);
    expect(result.eligible).toBe(false);
    expect(result.breakdown.chronology.score).toBe(0);
    expect(result.breakdown.chronology.matched).toBe(false);
    expect(result.breakdown.chronology.explanation).toContain('Chronological mismatch');
    expect(result.totalScore).toBeLessThanOrEqual(25);
    expect(result.confidenceTier).toBe('low');
  });

  it('rejects cross-institution comparisons strictly', () => {
    const otherCollegeFound: Item = {
      ...baseFoundItem,
      collegeId: 'college-other',
      campusId: 'other-main',
    };

    const result = evaluateItemMatch(baseLostItem, otherCollegeFound);
    expect(result.eligible).toBe(false);
    expect(result.totalScore).toBe(0);
  });

  it('computes a possible tier score for partial matches with different color and building', () => {
    const partialFound: Item = {
      ...baseFoundItem,
      brand: null,
      color: 'Blue',
      secondaryColor: null,
      locationBuilding: 'Campus Library',
      occurredAt: new Date('2026-10-12T10:00:00Z'),
    };

    const result = evaluateItemMatch(baseLostItem, partialFound);
    expect(result.eligible).toBe(true);
    expect(result.totalScore).toBeGreaterThanOrEqual(MATCH_CONFIG.THRESHOLDS.POSSIBLE_MATCH);
    expect(result.totalScore).toBeLessThan(MATCH_CONFIG.THRESHOLDS.STRONG_MATCH);
    expect(result.confidenceTier).toBe('possible');
  });
});
