'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { MatchResult } from '@/types/match';
import { MatchScore } from '@/components/matching/MatchScore';
import { CategoryVisualFallback } from '@/components/items/ItemCard';
import { formatDate } from '@/lib/utils';
import { Button, buttonVariants } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Modal } from '@/components/ui/Modal';
import { InlineNotice } from '@/components/feedback/InlineNotice';
import {
  CheckCircle2,
  XCircle,
  HelpCircle,
  ArrowRight,
  ShieldCheck,
  RotateCcw,
  EyeOff,
  MapPin,
  Calendar,
  Tag,
} from 'lucide-react';

interface MatchComparisonProps {
  match: MatchResult;
  currentUserId?: string;
  onDismiss?: (matchId: string) => void;
  onRestore?: (matchId: string) => void;
  busyAction?: 'dismiss' | 'restore' | null;
}

export const MatchComparison: React.FC<MatchComparisonProps> = ({
  match,
  currentUserId,
  onDismiss,
  onRestore,
  busyAction = null,
}) => {
  const [detailsModalOpen, setDetailsModalOpen] = useState(false);
  const {
    lostReport,
    foundReport,
    breakdown,
    totalScore,
    confidenceTier,
    safeExplanation,
    isDismissed,
    hasClaimInitiated,
    existingClaimId,
  } = match;

  const scoreRows = [
    { key: 'category', label: 'Category', attr: breakdown.category },
    { key: 'nameSimilarity', label: 'Item Name', attr: breakdown.nameSimilarity },
    { key: 'description', label: 'Description', attr: breakdown.description },
    { key: 'location', label: 'Location', attr: breakdown.location },
    { key: 'chronology', label: 'Timeline', attr: breakdown.chronology },
    { key: 'brand', label: 'Brand', attr: breakdown.brand },
    { key: 'color', label: 'Color', attr: breakdown.color },
  ].filter((row) => Boolean(row.attr));

  const isFoundItemReporter = Boolean(currentUserId && currentUserId === foundReport.reporterId);
  const foundItemClosed =
    foundReport.status === 'returned' || foundReport.status === 'closed';

  return (
    <article className="rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] overflow-hidden">
      {/* Header Bar */}
      <div className="px-5 py-4 border-b border-[var(--ll-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <MatchScore
            score={totalScore}
            confidenceTier={confidenceTier}
            showExplanationHint={true}
          />
          {isDismissed && (
            <Badge variant="secondary">
              Dismissed
            </Badge>
          )}
          {match.status === 'RESOLVED' && (
            <Badge variant="success">
              Returned &amp; Resolved
            </Badge>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => setDetailsModalOpen(true)}
            className="text-[12.5px]"
          >
            <HelpCircle className="w-3.5 h-3.5" aria-hidden="true" />
            Explain score
          </Button>

          {isDismissed && onRestore ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => onRestore(match.id)}
              isLoading={busyAction === 'restore'}
              disabled={Boolean(busyAction)}
              className="text-[12.5px]"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              Restore match
            </Button>
          ) : !isDismissed && onDismiss && match.status !== 'RESOLVED' ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => onDismiss(match.id)}
              isLoading={busyAction === 'dismiss'}
              disabled={Boolean(busyAction)}
              className="text-[12.5px]"
            >
              <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
              Not my item
            </Button>
          ) : null}
        </div>
      </div>

      <div className="p-5 space-y-5">
        {/* Plain-English Rule Summary */}
        {safeExplanation && (
          <p className="text-[13.5px] text-[var(--ll-ink-muted)] leading-relaxed bg-[var(--ll-surface-subtle)]/70 border border-[var(--ll-border)] rounded-xl px-4 py-3">
            {safeExplanation}
          </p>
        )}

        {/* Side-by-Side Comparison */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Lost Report Column */}
          <div className="rounded-xl border border-[var(--ll-border)] bg-[var(--ll-bg)] p-4 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <Badge variant="warning">
                Lost report
              </Badge>
              <span className="ll-mono text-[11.5px] text-[var(--ll-ink-subtle)]">
                {lostReport.referenceNumber}
              </span>
            </div>

            <div className="flex gap-3.5">
              <div className="w-16 h-16 rounded-xl bg-[var(--ll-surface-subtle)] border border-[var(--ll-border)] shrink-0 overflow-hidden">
                {lostReport.images[0] ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={lostReport.images[0]}
                    alt={lostReport.title}
                    loading="lazy"
                    decoding="async"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <CategoryVisualFallback category={lostReport.category} compact />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <h4 className="font-display text-[15px] font-bold text-[var(--ll-ink)] line-clamp-1">
                  {lostReport.title}
                </h4>
                <p className="text-[13px] text-[var(--ll-ink-muted)] line-clamp-2 mt-1 leading-relaxed">
                  {lostReport.publicDescription || 'No additional public summary provided.'}
                </p>
              </div>
            </div>

            <dl className="pt-3 border-t border-[var(--ll-border)] text-[12.5px] space-y-1.5">
              <div className="flex items-center justify-between gap-3">
                <dt className="text-[var(--ll-ink-subtle)] flex items-center gap-1.5 shrink-0 whitespace-nowrap">
                  <MapPin className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  Location
                </dt>
                <dd className="font-medium text-[var(--ll-ink)] text-right truncate">
                  {lostReport.locationBuilding || 'Campus'}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-[var(--ll-ink-subtle)] flex items-center gap-1.5 shrink-0 whitespace-nowrap">
                  <Calendar className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  Date lost
                </dt>
                <dd className="font-medium text-[var(--ll-ink)] tabular-nums">
                  {lostReport.dateOccurred ? formatDate(lostReport.dateOccurred) : 'Unspecified'}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-[var(--ll-ink-subtle)] flex items-center gap-1.5 shrink-0 whitespace-nowrap">
                  <Tag className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  Color &amp; brand
                </dt>
                <dd className="font-medium text-[var(--ll-ink)] text-right truncate">
                  {lostReport.color || 'Unspecified'}
                  {lostReport.secondaryColor ? ` / ${lostReport.secondaryColor}` : ''} ·{' '}
                  {lostReport.brand || 'Unbranded'}
                </dd>
              </div>
            </dl>
          </div>

          {/* Found Report Column */}
          <div className="rounded-xl border border-[var(--ll-border)] bg-[var(--ll-bg)] p-4 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <Badge variant="success">
                Found report
              </Badge>
              <span className="ll-mono text-[11.5px] text-[var(--ll-ink-subtle)]">
                {foundReport.referenceNumber}
              </span>
            </div>

            <div className="flex gap-3.5">
              <div className="w-16 h-16 rounded-xl bg-[var(--ll-surface-subtle)] border border-[var(--ll-border)] shrink-0 overflow-hidden">
                {foundReport.images[0] ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={foundReport.images[0]}
                    alt={foundReport.title}
                    loading="lazy"
                    decoding="async"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <CategoryVisualFallback category={foundReport.category} compact />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <h4 className="font-display text-[15px] font-bold text-[var(--ll-ink)] line-clamp-1">
                  {foundReport.title}
                </h4>
                <p className="text-[13px] text-[var(--ll-ink-muted)] line-clamp-2 mt-1 leading-relaxed">
                  {foundReport.publicDescription || 'No additional public summary provided.'}
                </p>
              </div>
            </div>

            <dl className="pt-3 border-t border-[var(--ll-border)] text-[12.5px] space-y-1.5">
              <div className="flex items-center justify-between gap-3">
                <dt className="text-[var(--ll-ink-subtle)] flex items-center gap-1.5 shrink-0 whitespace-nowrap">
                  <MapPin className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  Location
                </dt>
                <dd className="font-medium text-[var(--ll-ink)] text-right truncate">
                  {foundReport.locationBuilding || 'Campus'}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-[var(--ll-ink-subtle)] flex items-center gap-1.5 shrink-0 whitespace-nowrap">
                  <Calendar className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  Date found
                </dt>
                <dd className="font-medium text-[var(--ll-ink)] tabular-nums">
                  {foundReport.dateOccurred ? formatDate(foundReport.dateOccurred) : 'Unspecified'}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-[var(--ll-ink-subtle)] flex items-center gap-1.5 shrink-0 whitespace-nowrap">
                  <Tag className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  Color &amp; brand
                </dt>
                <dd className="font-medium text-[var(--ll-ink)] text-right truncate">
                  {foundReport.color || 'Unspecified'}
                  {foundReport.secondaryColor ? ` / ${foundReport.secondaryColor}` : ''} ·{' '}
                  {foundReport.brand || 'Unbranded'}
                </dd>
              </div>
            </dl>
          </div>
        </div>

        {/* 7-Factor Attribute Chips */}
        <div className="flex flex-wrap items-center gap-2">
          {scoreRows.map((row) => (
            <span
              key={row.key}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[12px] font-medium border tabular-nums ${
                row.attr.matched
                  ? 'bg-[var(--ll-success-bg)] text-[var(--ll-success)] border-[var(--ll-success-border)]'
                  : 'bg-[var(--ll-surface-subtle)] text-[var(--ll-ink-muted)] border-[var(--ll-border)]'
              }`}
            >
              {row.attr.matched ? (
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              ) : (
                <XCircle className="w-3.5 h-3.5 shrink-0 opacity-75" aria-hidden="true" />
              )}
              <span>{row.label}</span>
              <span className="ll-mono text-[12px] opacity-85">
                {row.attr.score}/{row.attr.maxScore}
              </span>
            </span>
          ))}
        </div>

        {/* Footer Actions */}
        <div className="pt-4 border-t border-[var(--ll-border)] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-4 text-[13px]">
            <Link
              href={`/items/${foundReport.id}`}
              className="font-semibold text-[#163D30] dark:text-[#DAF69A] hover:underline inline-flex items-center gap-1"
            >
              Inspect found item
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </Link>
            <Link
              href={`/items/${lostReport.id}`}
              className="font-medium text-[var(--ll-ink-muted)] hover:text-[var(--ll-ink)] hover:underline"
            >
              Inspect lost report
            </Link>
          </div>

          <div className="flex items-center gap-2">
            {hasClaimInitiated && existingClaimId ? (
              <Link
                href={`/claims/${existingClaimId}`}
                className={buttonVariants({ variant: 'secondary', size: 'sm' })}
              >
                <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                View active claim
              </Link>
            ) : !isFoundItemReporter && !foundItemClosed && !isDismissed ? (
              <Link
                href={`/claims?initiateFoundId=${encodeURIComponent(foundReport.id)}&lostId=${encodeURIComponent(lostReport.id)}`}
                className={buttonVariants({ variant: 'primary', size: 'sm' })}
              >
                <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                Claim this belonging
              </Link>
            ) : isFoundItemReporter ? (
              <span className="text-[12.5px] text-[var(--ll-ink-muted)]">
                You reported the found item — waiting for the owner to submit a claim.
              </span>
            ) : null}
          </div>
        </div>
      </div>

      {/* Deterministic 7-Factor Breakdown Modal */}
      <Modal
        isOpen={detailsModalOpen}
        onClose={() => setDetailsModalOpen(false)}
        title="Rule-based match score breakdown"
        description="Deterministic 7-factor comparison across public report details (100-point scale)"
        maxWidth="lg"
      >
        <div className="space-y-4">
          <div className="p-4 rounded-xl bg-[var(--ll-bg)] border border-[var(--ll-border)] flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-[12.5px] font-medium text-[var(--ll-ink-muted)]">
                Total deterministic score
              </p>
              <p className="font-display text-[22px] font-extrabold text-[var(--ll-ink)] tabular-nums">
                {totalScore} / 100 points
              </p>
            </div>
            <MatchScore score={totalScore} confidenceTier={confidenceTier} size="sm" />
          </div>

          <div className="divide-y divide-[var(--ll-border)] rounded-xl border border-[var(--ll-border)] bg-[var(--ll-surface)] overflow-hidden">
            {scoreRows.map((row) => (
              <div
                key={row.key}
                className="p-3.5 flex items-start justify-between gap-3"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2">
                    {row.attr.matched ? (
                      <CheckCircle2
                        className="w-4 h-4 text-[var(--ll-success)] shrink-0"
                        aria-hidden="true"
                      />
                    ) : (
                      <XCircle
                        className="w-4 h-4 text-[var(--ll-ink-subtle)] shrink-0"
                        aria-hidden="true"
                      />
                    )}
                    <span className="text-[13px] font-semibold text-[var(--ll-ink)]">
                      {row.attr.name || row.label}
                    </span>
                  </div>
                  <p className="text-[12.5px] text-[var(--ll-ink-muted)] pl-6 leading-relaxed">
                    {row.attr.explanation}
                  </p>
                </div>
                <span className="ll-mono text-[12px] font-semibold text-[var(--ll-ink)] bg-[var(--ll-surface-subtle)] border border-[var(--ll-border)] px-2.5 py-1 rounded-lg shrink-0 tabular-nums">
                  {row.attr.score} / {row.attr.maxScore}
                </span>
              </div>
            ))}
          </div>

          <InlineNotice tone="info" title="Explainable rule-based matching">
            LostLink compares public item attributes using fixed scoring rules rather than AI predictions. Private ownership details are never shared here and are verified separately during claim review.
          </InlineNotice>
        </div>
      </Modal>
    </article>
  );
};
