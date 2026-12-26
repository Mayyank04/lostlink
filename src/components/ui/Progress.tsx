import React from 'react';
import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface ProgressBarProps {
  value?: number;
  max?: number;
  label?: string;
  showValue?: boolean;
  indeterminate?: boolean;
  tone?: 'primary' | 'success' | 'warning' | 'danger';
  size?: 'sm' | 'md';
  className?: string;
}

const TONE_FILL: Record<NonNullable<ProgressBarProps['tone']>, string> = {
  primary: 'bg-[#163D30] dark:bg-[#DAF69A]',
  success: 'bg-[var(--ll-success)]',
  warning: 'bg-[var(--ll-warning)]',
  danger: 'bg-[var(--ll-danger)]',
};

export const ProgressBar: React.FC<ProgressBarProps> = ({
  value = 0,
  max = 100,
  label,
  showValue = false,
  indeterminate = false,
  tone = 'primary',
  size = 'md',
  className,
}) => {
  const safeMax = max > 0 ? max : 100;
  const clamped = Math.max(0, Math.min(safeMax, value));
  const percent = Math.round((clamped / safeMax) * 100);

  return (
    <div className={cn('w-full space-y-1.5', className)}>
      {(label || (showValue && !indeterminate)) && (
        <div className="flex items-center justify-between gap-2 text-[13px]">
          {label ? (
            <span className="font-medium text-[var(--ll-ink)]">{label}</span>
          ) : (
            <span />
          )}
          {showValue && !indeterminate && (
            <span className="font-mono text-[12px] font-semibold text-[var(--ll-ink-muted)] tabular-nums">
              {percent}%
            </span>
          )}
        </div>
      )}
      <div
        role="progressbar"
        aria-label={label || 'Progress'}
        aria-valuemin={0}
        aria-valuemax={safeMax}
        aria-valuenow={indeterminate ? undefined : clamped}
        className={cn(
          'w-full rounded-full bg-[var(--ll-surface-subtle)] border border-[var(--ll-border)] overflow-hidden',
          size === 'sm' ? 'h-1.5' : 'h-2.5'
        )}
      >
        <div
          className={cn(
            'h-full rounded-full transition-all duration-300',
            TONE_FILL[tone],
            indeterminate && 'w-2/5 animate-pulse'
          )}
          style={indeterminate ? undefined : { width: `${percent}%` }}
        />
      </div>
    </div>
  );
};

export interface StepItem {
  id: string;
  label: string;
  description?: string;
}

export interface StepIndicatorProps {
  steps: StepItem[];
  currentStep: number; // 0-indexed
  onStepClick?: (index: number) => void;
  className?: string;
}

export const StepIndicator: React.FC<StepIndicatorProps> = ({
  steps,
  currentStep,
  onStepClick,
  className,
}) => {
  return (
    <nav aria-label="Progress steps" className={cn('w-full', className)}>
      <ol className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {steps.map((step, index) => {
          const isCompleted = index < currentStep;
          const isCurrent = index === currentStep;
          const clickable = Boolean(onStepClick && index <= currentStep);

          const content = (
            <div className="flex items-start gap-3 text-left">
              <span
                className={cn(
                  'w-7 h-7 rounded-full flex items-center justify-center text-[12px] font-bold shrink-0 tabular-nums transition-colors',
                  isCompleted
                    ? 'bg-[#163D30] text-white dark:bg-[#DAF69A] dark:text-[#102F25]'
                    : isCurrent
                    ? 'border-2 border-[#163D30] dark:border-[#DAF69A] text-[#163D30] dark:text-[#DAF69A] bg-[var(--ll-surface)]'
                    : 'border border-[var(--ll-border-strong)] text-[var(--ll-ink-muted)] bg-[var(--ll-surface)]'
                )}
              >
                {isCompleted ? <Check className="w-3.5 h-3.5" aria-hidden="true" /> : index + 1}
              </span>
              <span className="min-w-0">
                <span
                  className={cn(
                    'block text-[14px] font-semibold leading-snug',
                    isCurrent || isCompleted
                      ? 'text-[var(--ll-ink)]'
                      : 'text-[var(--ll-ink-muted)]'
                  )}
                >
                  {step.label}
                </span>
                {step.description && (
                  <span className="block text-[12px] text-[var(--ll-ink-muted)] mt-0.5 leading-relaxed">
                    {step.description}
                  </span>
                )}
              </span>
            </div>
          );

          return (
            <li
              key={step.id}
              aria-current={isCurrent ? 'step' : undefined}
              className={cn(
                'rounded-xl border p-3.5 transition-colors',
                isCurrent
                  ? 'border-[#163D30] dark:border-[#DAF69A] bg-[var(--ll-surface)]'
                  : isCompleted
                  ? 'border-[var(--ll-border)] bg-[var(--ll-surface-subtle)]/70'
                  : 'border-[var(--ll-border)] bg-[var(--ll-surface)]/60'
              )}
            >
              {clickable ? (
                <button
                  type="button"
                  onClick={() => onStepClick?.(index)}
                  className="w-full focus-visible:outline-none"
                >
                  {content}
                </button>
              ) : (
                content
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
};
