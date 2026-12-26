import React from 'react';
import Link from 'next/link';
import { PageContainer } from '@/components/ui/PageShell';
import { ProgressBar } from '@/components/ui/Progress';
import { InlineNotice } from '@/components/feedback/InlineNotice';
import { ArrowRight, Lock } from 'lucide-react';

export const metadata = {
  title: 'Help, Matching & Safe Handover Guide',
  description:
    'Step-by-step guide to filing reports, how LostLink matches lost and found items, and how to complete safe handovers at campus desks.',
};

const MATCH_WEIGHTS = [
  { label: 'Item category alignment', weight: 20, max: 20 },
  { label: 'Item name and synonym match', weight: 20, max: 20 },
  { label: 'Description keyword overlap', weight: 15, max: 15 },
  { label: 'Campus location proximity', weight: 15, max: 15 },
  { label: 'Lost-to-found date window', weight: 10, max: 10 },
  { label: 'Brand or manufacturer', weight: 10, max: 10 },
  { label: 'Color and finish match', weight: 10, max: 10 },
];

const RECOVERY_STEPS = [
  {
    step: '01',
    title: 'Search campus listings or check match alerts',
    desc: 'Browse your campus feed or review suggested matches after filing a lost report. When a found listing resembles your item, open it and select "Claim item".',
  },
  {
    step: '02',
    title: 'Submit private ownership proof',
    desc: 'Share distinguishing marks, serial snippets, bag contents, or an optional private receipt photo. Only the finder or authorized campus staff reviewing your claim can inspect these details.',
  },
  {
    step: '03',
    title: 'Wait for verification approval',
    desc: 'Once the finder or campus administrator confirms your ownership details, your claim moves to Approved status and issues a single-use six-digit handover code.',
  },
  {
    step: '04',
    title: 'Complete handover at a campus desk',
    desc: 'Meet at an approved campus security desk or lost-and-found office, inspect your belonging, and provide your six-digit handover code so the record closes accurately.',
  },
];

export default function HelpCenterPage() {
  return (
    <div className="bg-[var(--ll-bg)] text-[var(--ll-ink)]">
      <PageContainer size="narrow" className="py-12 sm:py-16 space-y-12">
        <header className="space-y-3">
          <h1 className="font-display text-[32px] sm:text-[42px] font-extrabold text-[var(--ll-ink)] tracking-[-0.028em] leading-[1.1]">
            Help center and safe handover guide
          </h1>
          <p className="text-[16px] text-[var(--ll-ink-muted)] max-w-[60ch] leading-relaxed">
            How to report lost or found belongings, understand candidate match scoring, and complete safe returns on campus.
          </p>
        </header>

        <section className="space-y-4">
          <h2 className="font-display text-[22px] font-bold text-[var(--ll-ink)]">
            Recovering an item step by step
          </h2>
          <ol className="divide-y divide-[var(--ll-border)] border-t border-b border-[var(--ll-border)]">
            {RECOVERY_STEPS.map((s) => (
              <li
                key={s.step}
                className="py-5 grid grid-cols-1 sm:grid-cols-12 gap-2 sm:gap-6 items-baseline"
              >
                <span className="sm:col-span-2 font-mono text-[13px] font-semibold text-[#163D30] dark:text-[#DAF69A] tabular-nums">
                  {s.step}
                </span>
                <div className="sm:col-span-10 space-y-1.5">
                  <h3 className="font-display text-[16px] font-bold text-[var(--ll-ink)]">
                    {s.title}
                  </h3>
                  <p className="text-[14.5px] text-[var(--ll-ink-muted)] leading-relaxed">
                    {s.desc}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        {/* Deterministic Matching Methodology Transparency Section */}
        <section
          id="matching"
          className="scroll-mt-24 rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] p-6 sm:p-8 space-y-6"
        >
          <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-[var(--ll-border)]">
            <div className="space-y-1.5 max-w-xl">
              <h2 className="font-display text-[22px] font-bold text-[var(--ll-ink)]">
                How deterministic matching works
              </h2>
              <p className="text-[14.5px] text-[var(--ll-ink-muted)] leading-relaxed">
                LostLink scores complementary lost and found reports inside your university using seven weighted criteria without external AI APIs. Scores highlight candidates to inspect and never prove ownership on their own.
              </p>
            </div>
            <span className="font-mono text-[13px] font-semibold px-3 py-1 rounded-lg bg-[var(--ll-surface-subtle)] text-[#163D30] dark:text-[#DAF69A] border border-[var(--ll-border)] tabular-nums shrink-0">
              100 pts max
            </span>
          </div>

          <div className="space-y-4">
            {MATCH_WEIGHTS.map((factor) => (
              <ProgressBar
                key={factor.label}
                value={factor.weight * 5}
                max={100}
                label={factor.label}
                tone="primary"
                size="sm"
                showValue={false}
                className="space-y-1.5"
              />
            ))}
          </div>

          <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
            {MATCH_WEIGHTS.map((factor) => (
              <div
                key={factor.label}
                className="py-2.5 px-3 rounded-xl bg-[var(--ll-surface-subtle)] border border-[var(--ll-border)]"
              >
                <dt className="text-[12px] text-[var(--ll-ink-muted)] truncate">{factor.label}</dt>
                <dd className="font-mono text-[14px] font-bold text-[var(--ll-ink)] tabular-nums mt-0.5">
                  {factor.weight} pts
                </dd>
              </div>
            ))}
          </dl>

          <div className="pt-5 border-t border-[var(--ll-border)] flex items-start gap-3">
            <Lock
              className="w-4 h-4 text-[#163D30] dark:text-[#DAF69A] shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <p className="text-[13.5px] text-[var(--ll-ink-muted)] leading-relaxed">
              Private identifying clues (serial numbers, hidden markings, and purchase receipts) are excluded from public listings and never disclosed in match explanations.
            </p>
          </div>
        </section>

        <section className="space-y-4">
          <InlineNotice tone="warning" title="Campus safety rules">
            <ul className="space-y-2 list-disc pl-5 mt-1 text-[14px] leading-relaxed">
              <li>
                Meet at a supervised campus desk during daytime hours, such as the campus security office, library desk, or student reception.
              </li>
              <li>
                Never pay fees or send money to retrieve a belonging. LostLink is free for students.
              </li>
              <li>
                Never share device passcodes, payment card details, or private hostel room numbers in messages.
              </li>
              <li>
                If you encounter a suspicious or potentially hazardous item, leave it untouched and notify campus security right away.
              </li>
            </ul>
          </InlineNotice>
        </section>

        <div className="flex flex-wrap items-center justify-between gap-4 pt-4 border-t border-[var(--ll-border)]">
          <div className="space-y-0.5">
            <p className="text-[15px] font-semibold text-[var(--ll-ink)]">
              Still need help with a claim or campus account?
            </p>
            <p className="text-[13.5px] text-[var(--ll-ink-muted)]">
              Check common answers in the FAQ or send a message to campus support.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Link
              href="/faq"
              className="inline-flex items-center justify-center min-h-[44px] px-4 py-2 rounded-xl border border-[var(--ll-border-strong)] bg-[var(--ll-surface)] hover:bg-[var(--ll-surface-subtle)] text-[14px] font-semibold text-[var(--ll-ink)] transition-colors"
            >
              Read FAQ
            </Link>
            <Link
              href="/contact"
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 py-2 rounded-xl bg-[#163D30] hover:bg-[#102F25] text-white dark:bg-[#DAF69A] dark:hover:bg-[#E7FCA8] dark:text-[#102F25] text-[14px] font-semibold transition-colors"
            >
              Contact support
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </PageContainer>
    </div>
  );
}
