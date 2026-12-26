import React from 'react';
import Link from 'next/link';
import { PageContainer } from '@/components/ui/PageShell';
import { ArrowLeft } from 'lucide-react';

export const metadata = {
  title: 'Privacy Policy',
  description:
    'How LostLink protects student identities, isolates university workspaces, strips photo GPS data, and encrypts private ownership evidence.',
};

const PRIVACY_SECTIONS = [
  { id: 'what-we-collect', label: '1. Information we collect' },
  { id: 'public-vs-private', label: '2. Listings vs private proofs' },
  { id: 'campus-isolation', label: '3. Campus isolation' },
  { id: 'photos-exif', label: '4. Photos and EXIF removal' },
  { id: 'local-matching', label: '5. Local matching without external AI' },
  { id: 'sessions-retention', label: '6. Sessions, retention & deletion' },
  { id: 'privacy-inquiries', label: '7. Privacy inquiries' },
];

export default function PrivacyPolicyPage() {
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
              Privacy policy and student data protection
            </h1>
            <p className="text-[14.5px] text-[var(--ll-ink-muted)]">
              Last updated: December 2026 · Applies to all student and staff accounts on LostLink
              (lostlink.cv).
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
          {/* Desktop Sticky Reading Index */}
          <nav
            aria-label="Privacy policy sections"
            className="hidden lg:block lg:col-span-3 sticky top-24 space-y-1.5"
          >
            <p className="text-[13px] font-semibold text-[var(--ll-ink)] mb-3">On this page</p>
            {PRIVACY_SECTIONS.map((sec) => (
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
            <section id="what-we-collect" className="scroll-mt-24 space-y-3">
              <h2 className="font-display text-[21px] font-bold text-[var(--ll-ink)]">
                1. Information we collect
              </h2>
              <p>
                LostLink collects only the account and academic details needed to verify campus
                membership and coordinate lost-and-found returns: your display name, verified email
                address, institution membership status, and student enrollment details such as
                program, department, batch, and enrollment number.
              </p>
              <p>
                LostLink never asks for government ID numbers, residential home addresses, payment
                card details, or continuous background GPS location tracking.
              </p>
            </section>

            <section id="public-vs-private" className="scroll-mt-24 space-y-4">
              <h2 className="font-display text-[21px] font-bold text-[var(--ll-ink)]">
                2. Separation of campus listings and private ownership proofs
              </h2>
              <p>
                LostLink separates general item descriptions from private ownership details so
                students can spot missing belongings without exposing sensitive personal
                information.
              </p>

              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-3 border-t border-[var(--ll-border)]">
                <div className="space-y-1.5">
                  <dt className="font-display text-[15px] font-bold text-[var(--ll-success)]">
                    Visible to verified campus members
                  </dt>
                  <dd className="text-[14.5px] leading-relaxed">
                    Item category, general description, color, brand, campus area, approximate
                    date, custody status, and optional item photo.
                  </dd>
                </div>
                <div className="space-y-1.5">
                  <dt className="font-display text-[15px] font-bold text-[var(--ll-warning)]">
                    Restricted encrypted ownership proof
                  </dt>
                  <dd className="text-[14.5px] leading-relaxed">
                    Serial number snippets, hidden markings, receipt photos, lock-screen notes,
                    student enrollment numbers, and optional desk contact numbers.
                  </dd>
                </div>
              </dl>
            </section>

            <section id="campus-isolation" className="scroll-mt-24 space-y-3">
              <h2 className="font-display text-[21px] font-bold text-[var(--ll-ink)]">
                3. Campus workspace isolation
              </h2>
              <p>
                Every participating university operates in an isolated tenant scope. Student
                accounts, lost and found reports, match alerts, claims, and conversations stay
                scoped to verified members of that institution and are excluded from public search
                engines via <code className="font-mono text-[13.5px]">robots.txt</code> and
                authentication checks.
              </p>
              <p>
                LostLink never sells, rents, or shares student data with advertisers or data
                brokers.
              </p>
            </section>

            <section id="photos-exif" className="scroll-mt-24 space-y-3">
              <h2 className="font-display text-[21px] font-bold text-[var(--ll-ink)]">
                4. Uploaded photographs and EXIF metadata removal
              </h2>
              <ul className="list-disc pl-5 space-y-2">
                <li>
                  Photographs uploaded through the web app are resized and re-encoded before
                  upload, stripping camera EXIF details and GPS geolocation tags.
                </li>
                <li>
                  Private ownership proof attachments are kept in restricted storage and served
                  only through short-lived signed URLs after verifying claim authorization.
                </li>
                <li>
                  Before photographing a found card, wallet, or device, cover full ID numbers,
                  card numbers, and personal notifications on the screen.
                </li>
              </ul>
            </section>

            <section id="local-matching" className="scroll-mt-24 space-y-3">
              <h2 className="font-display text-[21px] font-bold text-[var(--ll-ink)]">
                5. Deterministic matching without external AI sharing
              </h2>
              <p>
                Candidate item matching runs locally using a deterministic scoring formula across
                seven criteria: category, item name, description keywords, campus location, date
                window, brand, and color. Student reports and private claim proofs are never sent
                to third-party generative AI APIs. You can inspect all seven weights in the{' '}
                <Link
                  href="/help#matching"
                  className="font-semibold text-[#163D30] dark:text-[#DAF69A] underline"
                >
                  Help Center
                </Link>
                .
              </p>
            </section>

            <section id="sessions-retention" className="scroll-mt-24 space-y-3">
              <h2 className="font-display text-[21px] font-bold text-[var(--ll-ink)]">
                6. Session security, retention, and account deletion
              </h2>
              <p>
                Authentication sessions use signed HttpOnly cookies backed by database session
                records so compromised or signed-out sessions can be revoked immediately. Passwords
                are hashed with Argon2id, and one-time verification codes are stored as HMAC-SHA256
                verifiers rather than plaintext.
              </p>
              <p>
                You can update contact preferences or deactivate and anonymize your account from
                your{' '}
                <Link
                  href="/profile"
                  className="font-semibold text-[#163D30] dark:text-[#DAF69A] underline"
                >
                  Profile
                </Link>{' '}
                page. Account deletion immediately revokes active sessions and clears personal
                contact details while preserving non-personal custody handover records needed by
                campus security desks.
              </p>
            </section>

            <section id="privacy-inquiries" className="scroll-mt-24 space-y-3">
              <h2 className="font-display text-[21px] font-bold text-[var(--ll-ink)]">
                7. Privacy inquiries
              </h2>
              <p>
                For questions about how student data is handled or to request manual review of a
                privacy concern, submit a request through the{' '}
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
                href="/terms"
                className="font-semibold text-[#163D30] dark:text-[#DAF69A] hover:underline"
              >
                Read Terms of Property Custody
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
