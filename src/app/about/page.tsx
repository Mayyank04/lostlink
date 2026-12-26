import React from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { getDefaultInstitution, isMultiUniversityEnabled } from '@/lib/config/institution';
import { getCurrentUser } from '@/lib/auth/session';
import { PageContainer } from '@/components/ui/PageShell';
import { ArrowRight } from 'lucide-react';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'About LostLink',
  description:
    'Why LostLink was built for campus lost-and-found recovery with verified student access, private ownership claims, and supervised desk handovers.',
};

const OPERATING_COMMITMENTS = [
  {
    title: 'Private to verified campus members',
    detail:
      'Reports, claims, and messages stay inside your university workspace. Search engines and outside visitors never see student listings or personal profiles.',
  },
  {
    title: 'Ownership proofs kept out of public view',
    detail:
      'Unique identifying markers such as serial digits, stickers inside a case, or purchase receipts are encrypted for claim review and excluded from public descriptions.',
  },
  {
    title: 'Clear custody and supervised handovers',
    detail:
      'Finders can record when an item is dropped at a campus security desk or lost-and-found office, and approved owners confirm pickup with a single-use six-digit code.',
  },
  {
    title: 'Free for students',
    detail:
      'LostLink charges nothing to report lost belongings, submit claims, or recover items. Any request for money in exchange for returning an item violates campus rules.',
  },
];

export default async function AboutPage() {
  const multiUniversity = isMultiUniversityEnabled();
  const [institution, sessionUser] = await Promise.all([
    getDefaultInstitution().catch(() => null),
    getCurrentUser().catch(() => null),
  ]);

  const institutionName = institution?.name || 'IILM University, Greater Noida';

  return (
    <div className="bg-[var(--ll-bg)] text-[var(--ll-ink)]">
      {/* Editorial Header */}
      <section className="border-b border-[var(--ll-border)]">
        <PageContainer className="py-12 sm:py-16 lg:py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            <div className="lg:col-span-7 space-y-5">
              <h1 className="font-display text-[34px] sm:text-[46px] font-extrabold tracking-[-0.03em] leading-[1.08] text-[#163D30] dark:text-[#EEF3EC] text-balance">
                A calmer way to recover lost belongings on campus
              </h1>
              <p className="text-[16px] sm:text-[17px] text-[var(--ll-ink-muted)] leading-relaxed max-w-[58ch]">
                LostLink replaces scattered chat forwards, hallway noticeboards, and paper desk
                notebooks with one searchable lost-and-found platform launching first for{' '}
                <span className="font-medium text-[var(--ll-ink)]">{institutionName}</span>.
              </p>
              <p className="text-[15px] text-[var(--ll-ink-muted)] leading-relaxed max-w-[58ch]">
                Every day on a university campus, notebooks, earbuds, chargers, water bottles, and
                ID cards go missing between lectures, labs, and the cafeteria. Most are picked up
                by another student who simply has no reliable way to return them without posting
                personal contact information in a huge group chat.
              </p>
            </div>

            <div className="lg:col-span-5">
              <div className="relative aspect-[4/3] w-full rounded-2xl overflow-hidden border border-[var(--ll-border)] bg-[var(--ll-surface-subtle)]">
                <Image
                  src="/images/hero-campus-essentials.webp"
                  alt="Everyday student belongings including a water bottle, earbuds, notebook, keys, charging cable, and backpack on a sunlit wooden table"
                  fill
                  sizes="(min-width: 1024px) 40vw, 100vw"
                  className="object-cover"
                />
              </div>
            </div>
          </div>
        </PageContainer>
      </section>

      {/* Operating Commitments */}
      <section className="border-b border-[var(--ll-border)] bg-[var(--ll-surface)]">
        <PageContainer className="py-14 sm:py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
            <div className="lg:col-span-4 space-y-3">
              <h2 className="font-display text-[26px] sm:text-[32px] font-extrabold tracking-[-0.025em] leading-[1.14] text-[var(--ll-ink)]">
                How LostLink is designed to work
              </h2>
              <p className="text-[15px] text-[var(--ll-ink-muted)] leading-relaxed">
                Built around minimal student data collection, transparent local matching, and real campus desk custody.
              </p>
              <div className="pt-2">
                <Link
                  href="/help#matching"
                  className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-[#163D30] dark:text-[#DAF69A] hover:underline"
                >
                  Read matching transparency details
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </Link>
              </div>
            </div>

            <dl className="lg:col-span-8 divide-y divide-[var(--ll-border)] border-t border-b border-[var(--ll-border)]">
              {OPERATING_COMMITMENTS.map((item) => (
                <div
                  key={item.title}
                  className="py-6 grid grid-cols-1 sm:grid-cols-12 gap-3 sm:gap-6 items-baseline"
                >
                  <dt className="sm:col-span-5 font-display text-[16px] font-bold text-[var(--ll-ink)]">
                    {item.title}
                  </dt>
                  <dd className="sm:col-span-7 text-[14.5px] text-[var(--ll-ink-muted)] leading-relaxed">
                    {item.detail}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </PageContainer>
      </section>

      {/* Independence & Institutional Scope */}
      <section className="bg-[var(--ll-bg)]">
        <PageContainer className="py-14 sm:py-20 space-y-8">
          <div className="max-w-[66ch] space-y-3">
            <h2 className="font-display text-[22px] sm:text-[26px] font-bold text-[var(--ll-ink)]">
              Campus scope and independence
            </h2>
            <p className="text-[15px] text-[var(--ll-ink-muted)] leading-relaxed">
              LostLink is currently operating for {institutionName} with multi-institution database
              isolation built in for future universities. LostLink is an independent student-first
              web platform and does not claim official university endorsement unless formally
              authorized by the institution.
            </p>
          </div>

          <div className="rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
            <div className="space-y-1.5 max-w-xl">
              <h3 className="font-display text-[20px] font-bold text-[var(--ll-ink)]">
                {multiUniversity
                  ? 'Looking for your university?'
                  : `Student or staff at ${institutionName}?`}
              </h3>
              <p className="text-[14.5px] text-[var(--ll-ink-muted)] leading-relaxed">
                {multiUniversity
                  ? 'Browse active institutions or reach out to discuss onboarding your campus lost-and-found desk.'
                  : 'Create your student account to start reporting items, or contact us if you represent campus administration.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              {multiUniversity ? (
                <Link
                  href="/colleges"
                  className="inline-flex items-center justify-center gap-2 min-h-[46px] px-5 py-2.5 rounded-xl bg-[#163D30] hover:bg-[#102F25] text-white dark:bg-[#DAF69A] dark:hover:bg-[#E7FCA8] dark:text-[#102F25] text-[14px] font-semibold transition-colors"
                >
                  Browse institutions
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </Link>
              ) : (
                <Link
                  href={sessionUser ? '/dashboard' : '/register'}
                  className="inline-flex items-center justify-center gap-2 min-h-[46px] px-5 py-2.5 rounded-xl bg-[#163D30] hover:bg-[#102F25] text-white dark:bg-[#DAF69A] dark:hover:bg-[#E7FCA8] dark:text-[#102F25] text-[14px] font-semibold transition-colors"
                >
                  {sessionUser ? 'Open dashboard' : 'Join campus'}
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </Link>
              )}
              <Link
                href="/contact"
                className="inline-flex items-center justify-center min-h-[46px] px-4 py-2.5 rounded-xl border border-[var(--ll-border-strong)] text-[var(--ll-ink)] hover:bg-[var(--ll-surface-subtle)] text-[14px] font-semibold transition-colors"
              >
                Contact support
              </Link>
            </div>
          </div>
        </PageContainer>
      </section>
    </div>
  );
}
