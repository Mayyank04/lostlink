import React from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/Button';
import { AlertTriangle, Lock } from 'lucide-react';

export const metadata = {
  title: 'Help, Matching & Safe Handover Guide',
  description:
    'Step-by-step guide to filing reports, how LostLink matches lost and found items, and how to complete safe handovers at campus desks.',
};

const MATCH_WEIGHTS = [
  { label: 'Item category alignment', weight: 20 },
  { label: 'Item name and synonym match', weight: 20 },
  { label: 'Description keyword overlap', weight: 15 },
  { label: 'Campus location proximity', weight: 15 },
  { label: 'Lost-to-found date window', weight: 10 },
  { label: 'Brand or manufacturer', weight: 10 },
  { label: 'Color and finish match', weight: 10 },
];

export default function HelpCenterPage() {
  const steps = [
    {
      step: '01',
      title: 'Search campus listings or review match alerts',
      desc: 'Check your campus feed or Match Radar after filing a lost report. When you spot a found item that looks like yours, open it and select "Claim item".',
    },
    {
      step: '02',
      title: 'Submit private ownership proof',
      desc: 'Provide distinguishing marks, serial snippets, contents, or an optional private receipt image. Only the finder or authorized campus staff reviewing your claim can inspect these proofs.',
    },
    {
      step: '03',
      title: 'Wait for verification approval',
      desc: 'Once the finder or campus administrator confirms your ownership details, your claim moves to Approved status and generates a single-use handover code.',
    },
    {
      step: '04',
      title: 'Complete handover at a campus desk',
      desc: 'Meet at an approved campus security desk or lost-and-found office, inspect your item, and share your six-digit handover code to close the record.',
    },
  ];

  return (
    <div className="container mx-auto px-4 sm:px-6 py-12 sm:py-16 max-w-4xl space-y-12">
      <div className="space-y-3">
        <h1 className="font-display text-[32px] sm:text-[40px] font-extrabold text-[var(--ll-ink)] tracking-[-0.025em] leading-[1.12]">
          Help center and safe handover guide
        </h1>
        <p className="text-[16px] text-[var(--ll-ink-muted)] max-w-2xl leading-relaxed">
          How to report lost or found belongings, understand match suggestions, and complete safe returns on campus.
        </p>
      </div>

      <section className="space-y-4">
        <h2 className="font-display text-[22px] font-bold text-[var(--ll-ink)]">
          Recovering an item step by step
        </h2>
        <ol className="divide-y divide-[var(--ll-border)] border-t border-b border-[var(--ll-border)]">
          {steps.map((s) => (
            <li key={s.step} className="py-5 grid grid-cols-1 sm:grid-cols-12 gap-2 sm:gap-6 items-baseline">
              <span className="sm:col-span-2 font-mono text-[13px] font-semibold text-[#163D30] dark:text-[#DAF69A] tabular-nums">
                {s.step}
              </span>
              <div className="sm:col-span-10 space-y-1.5">
                <h3 className="font-display text-[16px] font-bold text-[var(--ll-ink)]">{s.title}</h3>
                <p className="text-[14px] text-[var(--ll-ink-muted)] leading-relaxed">{s.desc}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      {/* Deterministic Matching Methodology (Moved from Homepage per Section 4) */}
      <section
        id="matching"
        className="scroll-mt-24 rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] p-6 sm:p-8 space-y-6"
      >
        <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-[var(--ll-border)]">
          <div className="space-y-1.5 max-w-xl">
            <h2 className="font-display text-[22px] font-bold text-[var(--ll-ink)]">
              How deterministic matching works
            </h2>
            <p className="text-[14px] text-[var(--ll-ink-muted)] leading-relaxed">
              LostLink scores complementary lost and found reports inside your university using seven tunable criteria without external AI APIs. Scores suggest candidates to review and never confirm ownership on their own.
            </p>
          </div>
          <span className="font-mono text-[13px] font-semibold px-3 py-1 rounded-lg bg-[var(--ll-surface-subtle)] text-[#163D30] dark:text-[#DAF69A] border border-[var(--ll-border)] tabular-nums shrink-0">
            100 pts max
          </span>
        </div>

        <div className="space-y-3.5">
          {MATCH_WEIGHTS.map((factor) => (
            <div key={factor.label} className="space-y-1.5">
              <div className="flex items-center justify-between text-[14px]">
                <span className="font-medium text-[var(--ll-ink)]">{factor.label}</span>
                <span className="font-mono text-[13px] font-semibold text-[var(--ll-ink-muted)] tabular-nums">
                  {factor.weight}%
                </span>
              </div>
              <div className="h-2 w-full rounded-full bg-[var(--ll-surface-subtle)] overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#163D30] dark:bg-[#DAF69A]"
                  style={{ width: `${Math.min(100, factor.weight * 5)}%` }}
                />
              </div>
            </div>
          ))}
        </div>

        <div className="pt-5 border-t border-[var(--ll-border)] flex items-start gap-3">
          <Lock className="w-4 h-4 text-[#163D30] dark:text-[#DAF69A] shrink-0 mt-0.5" aria-hidden="true" />
          <p className="text-[13px] text-[var(--ll-ink-muted)] leading-relaxed">
            Private identifying clues (serial numbers, hidden markings, and purchase receipts) are excluded from public listings and never disclosed in match explanations.
          </p>
        </div>
      </section>

      <section className="p-6 rounded-2xl bg-[#FEF3C7]/60 dark:bg-[#451A03]/30 border border-[#F59E0B]/30 space-y-3">
        <div className="flex items-center gap-2 text-[#92400E] dark:text-[#FCD34D] font-display font-bold text-[15px]">
          <AlertTriangle className="w-5 h-5 shrink-0" aria-hidden="true" />
          <span>Campus safety rules</span>
        </div>
        <ul className="space-y-2 text-[14px] text-[#78350F] dark:text-[#FDE68A] list-disc pl-5 leading-relaxed">
          <li>
            Always meet at a supervised campus desk during daytime hours, such as the campus security office, library desk, or student reception.
          </li>
          <li>
            Never send money or pay fees. LostLink is completely free for students.
          </li>
          <li>
            Never share device passcodes, payment cards, or residential room numbers in messages.
          </li>
          <li>
            If you come across a suspicious or potentially hazardous item, leave it untouched and notify campus security immediately.
          </li>
        </ul>
      </section>

      <div className="flex flex-wrap items-center justify-between gap-4 pt-4 border-t border-[var(--ll-border)]">
        <span className="text-[14px] text-[var(--ll-ink-muted)]">
          Need assistance with a disputed claim or campus account?
        </span>
        <Link href="/contact">
          <Button type="button" size="sm" variant="outline">
            Contact support
          </Button>
        </Link>
      </div>
    </div>
  );
}
