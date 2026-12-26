'use client';

import React from 'react';
import { Check } from 'lucide-react';

export type RegistrationStepNumber = 1 | 2 | 3 | 4 | 5;

const STEPS: { step: RegistrationStepNumber; label: string }[] = [
  { step: 1, label: 'Account' },
  { step: 2, label: 'Verify email' },
  { step: 3, label: 'Profile' },
  { step: 4, label: 'Status' },
  { step: 5, label: 'Start' },
];

interface RegistrationStepBarProps {
  currentStep: RegistrationStepNumber;
  className?: string;
}

/**
 * Compact, accessible 5-step progress indicator spanning student registration,
 * email OTP verification, required student profile details, membership outcome,
 * and redirect into the intended campus workflow.
 */
export const RegistrationStepBar: React.FC<RegistrationStepBarProps> = ({
  currentStep,
  className = '',
}) => {
  const activeStep = STEPS.find((s) => s.step === currentStep) || STEPS[0];

  return (
    <nav
      aria-label="Account setup progress"
      className={`pb-4 border-b border-[var(--ll-border)] space-y-2.5 ${className}`}
    >
      <div className="flex items-center justify-between text-[12.5px]">
        <span className="font-semibold text-[var(--ll-ink)]">
          Step {activeStep.step} of {STEPS.length}: {activeStep.label}
        </span>
        <span className="font-mono text-[12px] text-[var(--ll-ink-subtle)] tabular-nums">
          {Math.round((activeStep.step / STEPS.length) * 100)}%
        </span>
      </div>

      <ol className="grid grid-cols-5 gap-1.5" aria-label="Setup steps">
        {STEPS.map((item) => {
          const isCompleted = item.step < currentStep;
          const isCurrent = item.step === currentStep;
          return (
            <li
              key={item.step}
              aria-current={isCurrent ? 'step' : undefined}
              className="space-y-1.5"
            >
              <div
                className={`h-1.5 rounded-full transition-colors ${
                  isCompleted || isCurrent
                    ? 'bg-[#163D30] dark:bg-[#DAF69A]'
                    : 'bg-[var(--ll-border)]'
                }`}
              />
              <span
                className={`hidden sm:inline-flex items-center gap-1 text-[11.5px] leading-tight truncate ${
                  isCurrent
                    ? 'font-semibold text-[#163D30] dark:text-[#DAF69A]'
                    : isCompleted
                    ? 'font-medium text-[var(--ll-ink)]'
                    : 'text-[var(--ll-ink-subtle)]'
                }`}
              >
                {isCompleted && (
                  <Check className="w-3 h-3 shrink-0" aria-hidden="true" />
                )}
                <span className="truncate">{item.label}</span>
              </span>
            </li>
          );
        })}
      </ol>
    </nav>
  );
};
