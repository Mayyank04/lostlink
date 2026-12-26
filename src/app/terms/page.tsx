import React from 'react';
import Link from 'next/link';
import { PageContainer } from '@/components/ui/PageShell';
import { ArrowLeft } from 'lucide-react';

export const metadata = {
  title: 'Terms of Property Custody',
  description:
    'Terms governing student eligibility, found item custody, honest ownership verification, and safe campus handovers on LostLink.',
};

const TERMS_SECTIONS = [
  { id: 'scope', label: '1. Platform scope & independence' },
  { id: 'eligibility', label: '2. Eligibility & honest use' },
  { id: 'finder-duties', label: '3. Finder responsibilities' },
  { id: 'claims', label: '4. Ownership claims & review' },
  { id: 'handovers', label: '5. Supervised campus handovers' },
  { id: 'custody-policy', label: '6. Unclaimed property & contact' },
];

export default function TermsPage() {
  return (
    <div className="bg-[var(--ll-bg)] text-[var(--ll-ink)]">
      <PageContainer className="py-10 sm:py-16 space-y-8">
        <div className="space-y-4 border-b border-[var(--ll-border)] pb-8">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-[14px] font-medium text-[var(--ll-ink-muted)] hover:text-[var(--ll-ink)] transition-colors"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            Back to home
          </Link>

          <div className="space-y-2.5 max-w-[66ch]">
            <h1 className="font-display text-[32px] sm:text-[42px] font-extrabold text-[var(--ll-ink)] tracking-[-0.028em] leading-[1.1]">
              Terms of service and campus custody protocol
            </h1>
            <p className="text-[14.5px] text-[var(--ll-ink-muted)]">
              Last updated: December 2026 · Governing use of LostLink across participating campus
              communities.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
          {/* Desktop Sticky Reading Index */}
          <nav
            aria-label="Terms sections"
            className="hidden lg:block lg:col-span-3 sticky top-24 space-y-1.5"
          >
            <p className="text-[13px] font-semibold text-[var(--ll-ink)] mb-3">On this page</p>
            {TERMS_SECTIONS.map((sec) => (
              <a
                key={sec.id}
                href={`#${sec.id}`}
                className="block py-1.5 text-[13.5px] text-[var(--ll-ink-muted)] hover:text-[#163D30] dark:hover:text-[#DAF69A] transition-colors"
              >
                {sec.label}
              </a>
            ))}
          </nav>

          {/* Editorial Read Column (65–72ch measure) */}
          <article className="lg:col-span-9 max-w-[68ch] space-y-10 text-[15.5px] leading-[1.7] text-[var(--ll-ink-muted)]">
            <section id="scope" className="scroll-mt-24 space-y-3">
              <h2 className="font-display text-[21px] font-bold text-[var(--ll-ink)]">
                1. Platform scope and independent status
              </h2>
              <p>
                LostLink provides digital reporting, matching, private ownership verification, and
                handover code records for campus communities. LostLink is an independent
                student-first web service and does not imply official university endorsement unless
                explicitly authorized by the institution.
              </p>
              <p>
                Physical custody of found belongings remains with the finder or with the
                institution&apos;s designated campus security or lost-and-found desk once
                deposited. LostLink does not take physical possession of items.
              </p>
            </section>

            <section id="eligibility" className="scroll-mt-24 space-y-3">
              <h2 className="font-display text-[21px] font-bold text-[var(--ll-ink)]">
                2. Account eligibility and honest representation
              </h2>
              <p>
                Students must register with an approved institutional email address or complete
                administrator-reviewed enrollment verification before accessing campus reports.
                Impersonating another student, submitting fabricated ownership claims, demanding
                fees for returned belongings, or misusing in-app messaging leads to immediate
                account suspension and referral to campus administration.
              </p>
            </section>

            <section id="finder-duties" className="scroll-mt-24 space-y-3">
              <h2 className="font-display text-[21px] font-bold text-[var(--ll-ink)]">
                3. Finder responsibilities
              </h2>
              <ul className="list-disc pl-5 space-y-2">
                <li>
                  Deposit high-value or sensitive belongings (phones, laptops, wallets, keys,
                  payment cards, and ID cards) at a staffed campus security or student affairs desk
                  promptly.
                </li>
                <li>
                  Keep custody status accurate so owners know whether an item is held by the finder
                  or waiting at a campus desk.
                </li>
                <li>
                  Do not browse personal files, unlocked messages, or signed-in accounts on found
                  electronic devices.
                </li>
                <li>
                  Do not touch suspicious or potentially hazardous unattended items; report them to
                  campus security immediately.
                </li>
              </ul>
            </section>

            <section id="claims" className="scroll-mt-24 space-y-3">
              <h2 className="font-display text-[21px] font-bold text-[var(--ll-ink)]">
                4. Ownership claims and fraud prevention
              </h2>
              <p>
                Claimants must submit truthful identifying details that confirm rightful ownership.
                Claim submissions, reviewer decisions, and handover confirmations are written to
                institutional audit logs to protect both owners and finders during disputes.
              </p>
            </section>

            <section id="handovers" className="scroll-mt-24 space-y-3">
              <h2 className="font-display text-[21px] font-bold text-[var(--ll-ink)]">
                5. Supervised campus handovers
              </h2>
              <p>
                Approved claims generate a single-use, expiring six-digit handover code. Meet
                during daytime hours at a staffed campus security desk, library desk, or supervised
                public campus office. Inspect your item before confirming the code, and never pay
                money or share private account passwords to recover an item.
              </p>
            </section>

            <section id="custody-policy" className="scroll-mt-24 space-y-3">
              <h2 className="font-display text-[21px] font-bold text-[var(--ll-ink)]">
                6. Institutional custody policies and support
              </h2>
              <p>
                Retention windows and disposal procedures for unclaimed physical items are governed
                by your university&apos;s official campus lost-and-found policy. For questions or
                disputed claims, reach out through the{' '}
                <Link
                  href="/contact"
                  className="font-semibold text-[#163D30] dark:text-[#DAF69A] underline"
                >
                  Support Contact Form
                </Link>
                .
              </p>
            </section>

            <footer className="pt-8 border-t border-[var(--ll-border)] flex flex-wrap items-center justify-between gap-4 text-[13.5px] text-[var(--ll-ink-subtle)]">
              <Link
                href="/privacy"
                className="font-semibold text-[#163D30] dark:text-[#DAF69A] hover:underline"
              >
                Read Privacy Policy
              </Link>
              <Link href="/help" className="hover:text-[var(--ll-ink)] transition-colors">
                Safe Handover Guide
              </Link>
            </footer>
          </article>
        </div>
      </PageContainer>
    </div>
  );
}
