import React from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { getCurrentUser } from '@/lib/auth/session';
import { getDefaultInstitution } from '@/lib/config/institution';
import { PageContainer } from '@/components/ui/PageShell';
import { ArrowRight, ShieldCheck, Lock, MessageSquare, KeyRound, Building2 } from 'lucide-react';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'How LostLink Works',
  description:
    'See how students report lost or found belongings, discover campus matches, prove ownership privately, and complete safe handovers.',
};

const RECOVERY_STAGES = [
  {
    step: '01',
    title: 'Report what went missing or what you found',
    summary:
      'Pick Lost or Found, describe the item, choose the campus zone where it was last seen, and optionally upload a photo.',
    details: [
      'Photos are resized and stripped of camera EXIF GPS coordinates before storage.',
      'Finders can withhold one unique detail, such as a sticker inside a case or the last four serial digits, so only the true owner can verify it later.',
      'You can report an item in under two minutes without attaching a photo.',
    ],
  },
  {
    step: '02',
    title: 'Campus-only match checks run automatically',
    summary:
      'Each new lost report is compared against active found reports inside your university, and vice versa.',
    details: [
      'LostLink highlights likely pairs in plain language inside your dashboard and sends an in-app notification.',
      'All matching runs locally on LostLink servers without sending student descriptions to external AI services.',
      'No personal contact details or private ownership notes are ever revealed in match hints.',
    ],
  },
  {
    step: '03',
    title: 'Verify ownership privately through a claim',
    summary:
      'When an item looks like yours, submit a claim with identifying proof that only the owner would know.',
    details: [
      'Ownership clues and optional receipt uploads are stored in encrypted form and visible only to the finder or authorized campus staff reviewing that claim.',
      'Use the built-in claim thread to clarify pickup timing without sharing your phone number, social media handle, or hostel room.',
    ],
  },
  {
    step: '04',
    title: 'Complete a verified desk handover',
    summary:
      'Once the claim is approved, LostLink generates an expiring six-digit handover code for the owner.',
    details: [
      'Meet at an approved campus security desk, reception, or lost-and-found office during operating hours.',
      'Inspect your item first, then share the six-digit code with the finder or desk officer so the custody record closes cleanly.',
    ],
  },
];

const CUSTODY_OPTIONS = [
  {
    option: 'Deposited at campus security desk',
    recommendedFor: 'Phones, laptops, wallets, ID cards, keys, and payment cards',
    howItWorks:
      'Hand the item directly to campus security, then mark its custody status in your found report so the owner knows where to pick it up after verification.',
  },
  {
    option: 'Deposited at campus lost-and-found office',
    recommendedFor: 'Backpacks, books, calculators, chargers, and headphones',
    howItWorks:
      'Authorized campus staff log custody and verify the student claimant using their six-digit handover code.',
  },
  {
    option: 'Held briefly by finder',
    recommendedFor: 'Everyday low-risk items when a desk is closed',
    howItWorks:
      'Arrange pickup at a staffed public area on campus during daytime hours once ownership is confirmed in the app.',
  },
];

export default async function HowItWorksPage() {
  const [institution, sessionUser] = await Promise.all([
    getDefaultInstitution().catch(() => null),
    getCurrentUser().catch(() => null),
  ]);

  const institutionName = institution?.name || 'IILM University, Greater Noida';
  const lostHref = sessionUser ? '/report/lost' : '/register?intent=lost';
  const foundHref = sessionUser ? '/report/found' : '/register?intent=found';

  return (
    <div className="bg-[var(--ll-bg)] text-[var(--ll-ink)]">
      {/* Editorial Intro */}
      <section className="border-b border-[var(--ll-border)]">
        <PageContainer className="py-12 sm:py-16 lg:py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            <div className="lg:col-span-7 space-y-5">
              <h1 className="font-display text-[34px] sm:text-[46px] font-extrabold tracking-[-0.03em] leading-[1.08] text-[#163D30] dark:text-[#EEF3EC] text-balance">
                How belongings get back to their owners on campus
              </h1>
              <p className="text-[16px] sm:text-[17px] text-[var(--ll-ink-muted)] leading-relaxed max-w-[56ch]">
                LostLink gives verified students at{' '}
                <span className="font-medium text-[var(--ll-ink)]">{institutionName}</span> a
                single, private workflow from the moment an item goes missing to the verified desk
                handover.
              </p>

              <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-3 pt-2">
                <Link
                  href={lostHref}
                  prefetch={false}
                  className="inline-flex items-center justify-center gap-2 min-h-[48px] px-6 py-3 rounded-xl bg-[#163D30] hover:bg-[#102F25] text-white dark:bg-[#DAF69A] dark:hover:bg-[#E7FCA8] dark:text-[#102F25] text-[15px] font-semibold transition-colors"
                >
                  I lost something
                  <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                </Link>
                <Link
                  href={foundHref}
                  prefetch={false}
                  className="inline-flex items-center justify-center gap-2 min-h-[48px] px-6 py-3 rounded-xl border border-[var(--ll-border-strong)] bg-[var(--ll-surface)] hover:bg-[var(--ll-surface-subtle)] text-[var(--ll-ink)] text-[15px] font-semibold transition-colors"
                >
                  I found something
                </Link>
              </div>
            </div>

            <div className="lg:col-span-5">
              <div className="relative aspect-[4/3] w-full rounded-2xl overflow-hidden border border-[var(--ll-border)] bg-[var(--ll-surface-subtle)]">
                <Image
                  src="/images/auth-campus-desk.webp"
                  alt="Everyday campus belongings organized on a sunlit wooden desk: wireless headphones, notebook, mug, and brass keys"
                  fill
                  priority
                  sizes="(min-width: 1024px) 40vw, 100vw"
                  className="object-cover"
                />
              </div>
            </div>
          </div>
        </PageContainer>
      </section>

      {/* Four Recovery Stages */}
      <section className="border-b border-[var(--ll-border)] bg-[var(--ll-surface)]">
        <PageContainer className="py-14 sm:py-20 space-y-10">
          <div className="max-w-[58ch] space-y-2.5">
            <h2 className="font-display text-[26px] sm:text-[34px] font-extrabold tracking-[-0.025em] leading-[1.14] text-[var(--ll-ink)]">
              Four stages from report to verified return
            </h2>
            <p className="text-[15px] text-[var(--ll-ink-muted)] leading-relaxed">
              Every stage protects student privacy while keeping a clear record for campus staff.
            </p>
          </div>

          <ol className="divide-y divide-[var(--ll-border)] border-t border-b border-[var(--ll-border)]">
            {RECOVERY_STAGES.map((stage) => (
              <li
                key={stage.step}
                className="py-7 sm:py-8 grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-8 items-start"
              >
                <div className="lg:col-span-5 space-y-2">
                  <span className="font-mono text-[13px] font-semibold text-[#163D30] dark:text-[#DAF69A] tabular-nums">
                    Step {stage.step}
                  </span>
                  <h3 className="font-display text-[20px] font-bold text-[var(--ll-ink)] tracking-[-0.015em] leading-snug">
                    {stage.title}
                  </h3>
                  <p className="text-[15px] text-[var(--ll-ink-muted)] leading-relaxed">
                    {stage.summary}
                  </p>
                </div>

                <ul className="lg:col-span-7 space-y-2.5 text-[14.5px] text-[var(--ll-ink-muted)] leading-relaxed list-disc pl-5">
                  {stage.details.map((detail) => (
                    <li key={detail}>{detail}</li>
                  ))}
                </ul>
              </li>
            ))}
          </ol>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-2 text-[14px]">
            <p className="text-[var(--ll-ink-muted)]">
              Curious how candidate match scores are calculated?
            </p>
            <Link
              href="/help#matching"
              className="inline-flex items-center gap-1.5 font-semibold text-[#163D30] dark:text-[#DAF69A] hover:underline"
            >
              View matching transparency details
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Link>
          </div>
        </PageContainer>
      </section>

      {/* Custody Paths */}
      <section className="border-b border-[var(--ll-border)] bg-[var(--ll-surface-subtle)]">
        <PageContainer className="py-14 sm:py-20 space-y-8">
          <div className="max-w-[58ch] space-y-2.5">
            <h2 className="font-display text-[26px] sm:text-[32px] font-extrabold tracking-[-0.025em] leading-[1.14] text-[var(--ll-ink)]">
              Where found items should be kept
            </h2>
            <p className="text-[15px] text-[var(--ll-ink-muted)] leading-relaxed">
              Valuable items and personal identification documents belong with authorized campus staff right away.
            </p>
          </div>

          <div className="overflow-hidden rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)]">
            <div className="divide-y divide-[var(--ll-border)]">
              {CUSTODY_OPTIONS.map((row) => (
                <div
                  key={row.option}
                  className="p-6 grid grid-cols-1 md:grid-cols-12 gap-4 items-baseline"
                >
                  <div className="md:col-span-4 space-y-1">
                    <h3 className="font-display text-[16px] font-bold text-[var(--ll-ink)] flex items-center gap-2">
                      <Building2
                        className="w-4 h-4 text-[#163D30] dark:text-[#DAF69A] shrink-0"
                        aria-hidden="true"
                      />
                      <span>{row.option}</span>
                    </h3>
                    <p className="text-[13px] text-[var(--ll-ink-subtle)]">
                      Best for: {row.recommendedFor}
                    </p>
                  </div>
                  <p className="md:col-span-8 text-[14.5px] text-[var(--ll-ink-muted)] leading-relaxed">
                    {row.howItWorks}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </PageContainer>
      </section>

      {/* Privacy & Verification Summary */}
      <section className="bg-[var(--ll-bg)]">
        <PageContainer className="py-14 sm:py-20 space-y-8">
          <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
            <div className="pt-5 border-t border-[var(--ll-border)] space-y-2">
              <dt className="flex items-center gap-2 font-display text-[16px] font-bold text-[var(--ll-ink)]">
                <ShieldCheck className="w-4 h-4 text-[#163D30] dark:text-[#DAF69A]" aria-hidden="true" />
                <span>Verified access</span>
              </dt>
              <dd className="text-[14px] text-[var(--ll-ink-muted)] leading-relaxed">
                Students join via approved campus email or administrator-reviewed enrollment verification.
              </dd>
            </div>
            <div className="pt-5 border-t border-[var(--ll-border)] space-y-2">
              <dt className="flex items-center gap-2 font-display text-[16px] font-bold text-[var(--ll-ink)]">
                <Lock className="w-4 h-4 text-[#163D30] dark:text-[#DAF69A]" aria-hidden="true" />
                <span>Encrypted proofs</span>
              </dt>
              <dd className="text-[14px] text-[var(--ll-ink-muted)] leading-relaxed">
                Hidden markings and receipts stay encrypted and out of public listings.
              </dd>
            </div>
            <div className="pt-5 border-t border-[var(--ll-border)] space-y-2">
              <dt className="flex items-center gap-2 font-display text-[16px] font-bold text-[var(--ll-ink)]">
                <MessageSquare className="w-4 h-4 text-[#163D30] dark:text-[#DAF69A]" aria-hidden="true" />
                <span>Private threads</span>
              </dt>
              <dd className="text-[14px] text-[var(--ll-ink-muted)] leading-relaxed">
                Coordinate pickup times inside the platform with no phone numbers posted publicly.
              </dd>
            </div>
            <div className="pt-5 border-t border-[var(--ll-border)] space-y-2">
              <dt className="flex items-center gap-2 font-display text-[16px] font-bold text-[var(--ll-ink)]">
                <KeyRound className="w-4 h-4 text-[#163D30] dark:text-[#DAF69A]" aria-hidden="true" />
                <span>Single-use PIN</span>
              </dt>
              <dd className="text-[14px] text-[var(--ll-ink-muted)] leading-relaxed">
                Expiring six-digit codes confirm physical pickup before marking an item returned.
              </dd>
            </div>
          </dl>

          <div className="rounded-2xl bg-[#163D30] text-[#EEF3EC] px-6 py-8 sm:px-9 sm:py-10 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
            <div className="space-y-1.5 max-w-xl">
              <h2 className="font-display text-[22px] sm:text-[26px] font-bold text-white">
                Ready to get started?
              </h2>
              <p className="text-[14.5px] text-[#EEF3EC]/80 leading-relaxed">
                Create your verified student account once to post missing belongings, report found items, and track claims.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <Link
                href={sessionUser ? '/dashboard' : '/register'}
                className="inline-flex items-center justify-center gap-2 min-h-[46px] px-5 py-2.5 rounded-xl bg-[#DAF69A] hover:bg-[#E7FCA8] text-[#102F25] text-[14px] font-semibold transition-colors"
              >
                {sessionUser ? 'Open dashboard' : 'Create student account'}
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Link>
              <Link
                href="/faq"
                className="inline-flex items-center justify-center min-h-[46px] px-4 py-2.5 rounded-xl border border-white/25 text-white hover:bg-white/10 text-[14px] font-semibold transition-colors"
              >
                Read FAQ
              </Link>
            </div>
          </div>
        </PageContainer>
      </section>
    </div>
  );
}
