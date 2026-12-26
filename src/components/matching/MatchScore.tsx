import React from 'react';
import { cn } from '@/lib/utils';
import { MatchConfidenceTier, normalizeMatchConfidenceTier } from '@/types/match';
import { Target, CheckCircle2, AlertCircle } from 'lucide-react';

interface MatchScoreProps {
  score: number;
  confidenceTier?: MatchConfidenceTier | 'high' | 'medium' | string | null;
  size?: 'sm' | 'md';
  showExplanationHint?: boolean;
}

const TIER_STYLES: Record<
  MatchConfidenceTier,
  {
    text: string;
    bg: string;
    border: string;
    bar: string;
    label: string;
    icon: typeof Target;
  }
> = {
  strong: {
    text: 'text-[var(--ll-success)]',
    bg: 'bg-[var(--ll-success-bg)]',
    border: 'border-[var(--ll-success-border)]',
    bar: 'bg-[var(--ll-success)]',
    label: 'Strong match',
    icon: Target,
  },
  possible: {
    text: 'text-[#163D30] dark:text-[#DAF69A]',
    bg: 'bg-[var(--ll-info-bg)]',
    border: 'border-[var(--ll-info-border)]',
    bar: 'bg-[#163D30] dark:bg-[#DAF69A]',
    label: 'Possible match',
    icon: CheckCircle2,
  },
  low: {
    text: 'text-[var(--ll-ink-muted)]',
    bg: 'bg-[var(--ll-surface-subtle)]',
    border: 'border-[var(--ll-border)]',
    bar: 'bg-[var(--ll-ink-subtle)]',
    label: 'Low overlap',
    icon: AlertCircle,
  },
};

export const MatchScore: React.FC<MatchScoreProps> = ({
  score,
  confidenceTier,
  size = 'md',
  showExplanationHint = false,
}) => {
  const safeScore = Number.isFinite(score) ? Math.min(100, Math.max(0, Math.round(score))) : 0;
  const normalizedTier = normalizeMatchConfidenceTier(confidenceTier, safeScore);
  const config = TIER_STYLES[normalizedTier];
  const Icon = config.icon;

  if (size === 'sm') {
    return (
      <span
        className={cn(
          'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[12px] font-semibold border tabular-nums',
          config.bg,
          config.text,
          config.border
        )}
      >
        <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span className="ll-mono">{safeScore}%</span>
        <span>{config.label}</span>
      </span>
    );
  }

  return (
    <div className="flex items-center gap-3.5">
      <div
        className={cn(
          'flex flex-col items-center justify-center min-w-[68px] px-3 py-2 rounded-xl border',
          config.bg,
          config.border
        )}
      >
        <span className={cn('ll-mono text-[20px] font-extrabold leading-none tabular-nums', config.text)}>
          {safeScore}%
        </span>
        <div className="w-full h-1.5 rounded-full bg-[var(--ll-border)]/70 mt-1.5 overflow-hidden">
          <div
            className={cn('h-full rounded-full transition-all duration-300', config.bar)}
            style={{ width: `${safeScore}%` }}
          />
        </div>
      </div>

      <div className="min-w-0">
        <div className="flex items-center gap-1.5">
          <Icon className={cn('w-4 h-4 shrink-0', config.text)} aria-hidden="true" />
          <h3 className="font-display text-[15px] font-bold text-[var(--ll-ink)]">
            {config.label}
          </h3>
        </div>
        {showExplanationHint && (
          <p className="text-[12.5px] text-[var(--ll-ink-muted)] mt-0.5 leading-snug">
            Rule-based public similarity — private ownership proof is still required.
          </p>
        )}
      </div>
    </div>
  );
};
