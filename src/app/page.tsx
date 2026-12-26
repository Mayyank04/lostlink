import React from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { prisma } from '@/lib/db';
import { getCurrentUser } from '@/lib/auth/session';
import {
  getDefaultInstitution,
  isMultiUniversityEnabled,
} from '@/lib/config/institution';
import { CollegeStatus } from '@prisma/client';
import {
  ArrowRight,
  Lock,
  MessageSquare,
  MapPin,
  CheckCircle2,
  UserCheck,
  KeyRound,
  Sparkles,
} from 'lucide-react';

export const dynamic = 'force-dynamic';

interface PublicCollegeSummary {
  id: string;
  name: string;
  shortName: string | null;
  slug: string;
  institutionType: string | null;
  city: string;
  state: string;
  country: string;
  _count: { campuses: number };
}

const HOW_IT_WORKS_STEPS = [
  {
    number: '01',
    title: 'Report an item',
    description:
      'Describe what went missing or what you found, pick the campus area, and add a photo if you have one. Unique identifying marks stay hidden from public listings.',
  },
  {
    number: '02',
    title: 'Discover potential matches',
    description:
      'LostLink checks new lost and found reports inside your university and explains in plain language why two listings might be the same item.',
  },
  {
    number: '03',
    title: 'Verify ownership and arrange a safe return',
    description:
      'Confirm private details through a claim, message inside the app, and close the handover with a single-use six-digit code at a campus desk.',
  },
];

const ILLUSTRATIVE_REPORTS = [
  {
    title: 'Matte white wireless earbuds',
    type: 'Found',
    typeTone: 'bg-[var(--ll-success-bg)] text-[var(--ll-success)] border border-[var(--ll-success)]/20',
    location: 'Library reading room',
    custody: 'Deposited at campus security desk',
    time: 'Example · 2h ago',
  },
  {
    title: 'Forest green insulated water bottle',
    type: 'Lost',
    typeTone: 'bg-[var(--ll-warning-bg)] text-[var(--ll-warning)] border border-[var(--ll-warning)]/20',
    location: 'Academic block courtyard',
    custody: 'Looking for return',
    time: 'Example · Yesterday',
  },
  {
    title: 'Black canvas backpack with notebook',
    type: 'Found',
    typeTone: 'bg-[var(--ll-success-bg)] text-[var(--ll-success)] border border-[var(--ll-success)]/20',
    location: 'Cafeteria seating area',
    custody: 'With finder · Ready for desk drop-off',
    time: 'Example · 2d ago',
  },
];

const SAFETY_PRINCIPLES = [
  {
    icon: UserCheck,
    title: 'Verified campus membership',
    detail:
      'Campus listings, claims, and conversations stay inside your university community and are never visible to anonymous visitors.',
  },
  {
    icon: Lock,
    title: 'Private ownership details',
    detail:
      'Serial snippets, hidden markings, and purchase receipts are encrypted for claim review and never printed in listings or match hints.',
  },
  {
    icon: MessageSquare,
    title: 'Controlled communication',
    detail:
      'Coordinate pickup times inside item or claim threads without posting your phone number, room number, or social handle.',
  },
  {
    icon: KeyRound,
    title: 'Safe handovers',
    detail:
      'Meet at staffed security desks or campus offices and close the return with an expiring six-digit handover code.',
  },
];

export default async function HomePage() {
  const multiUniversity = isMultiUniversityEnabled();
  let colleges: PublicCollegeSummary[] = [];
  let totalActiveColleges = 0;
  let primaryInstitution: {
    id: string;
    name: string;
    shortName: string | null;
    slug: string;
    city: string;
    state: string;
    country: string;
  } | null = null;
  let sessionUser: Awaited<ReturnType<typeof getCurrentUser>> = null;

  try {
    const [activeColleges, count, defaultInst, user] = await Promise.all([
      multiUniversity
        ? prisma.college.findMany({
            where: { status: CollegeStatus.ACTIVE, isArchived: false },
            orderBy: { name: 'asc' },
            take: 8,
            select: {
              id: true,
              name: true,
              shortName: true,
              slug: true,
              institutionType: true,
              city: true,
              state: true,
              country: true,
              _count: { select: { campuses: true } },
            },
          })
        : Promise.resolve([]),
      multiUniversity
        ? prisma.college.count({
            where: { status: CollegeStatus.ACTIVE, isArchived: false },
          })
        : Promise.resolve(1),
      getDefaultInstitution(),
      getCurrentUser(),
    ]);
    colleges = activeColleges;
    totalActiveColleges = count;
    primaryInstitution = defaultInst;
    sessionUser = user;
  } catch {
    colleges = [];
    totalActiveColleges = 0;
    primaryInstitution = null;
    sessionUser = null;
  }

  const institutionName = primaryInstitution?.name || 'IILM University, Greater Noida';
  const institutionShortName = primaryInstitution?.shortName || 'IILM University';
  const locationParts = primaryInstitution
    ? [
        primaryInstitution.city &&
        !institutionName.toLowerCase().includes(primaryInstitution.city.toLowerCase())
          ? primaryInstitution.city
          : null,
        primaryInstitution.state,
        primaryInstitution.country,
      ].filter(Boolean)
    : ['Uttar Pradesh', 'India'];
  const institutionPlace = locationParts.join(', ');

  const dashboardHref =
    sessionUser?.role === 'PLATFORM_ADMIN'
      ? '/platform-admin'
      : sessionUser?.role === 'COLLEGE_ADMIN' ||
        sessionUser?.role === 'COLLEGE_MODERATOR' ||
        sessionUser?.role === 'CAMPUS_SECURITY'
      ? '/college-admin'
      : '/dashboard';

  const lostHref = sessionUser ? '/report/lost' : '/register?intent=lost';
  const foundHref = sessionUser ? '/report/found' : '/register?intent=found';

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name: 'LostLink',
    url: 'https://lostlink.cv',
    applicationCategory: 'EducationalApplication',
    operatingSystem: 'Android, iOS, macOS, Windows, Linux (Progressive Web App)',
    description: multiUniversity
      ? 'Campus lost-and-found platform with verified university membership, item matching, private ownership claims, and supervised desk handovers.'
      : `Free campus lost-and-found web app for ${institutionName}, helping verified students report missing and found belongings and arrange safe handovers.`,
    offers: {
      '@type': 'Offer',
      price: '0',
      priceCurrency: 'INR',
    },
  };

  return (
    <div className="bg-[var(--ll-bg)] text-[var(--ll-ink)]">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c'),
        }}
      />

      {/* Hero: Full First-Screen Warm Cream Editorial Split */}
      <section className="border-b border-[var(--ll-border)] lg:min-h-[calc(100vh-4rem)] lg:flex lg:items-center">
        <div className="container mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 lg:py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            <div className="lg:col-span-6 space-y-6">
              <h1 className="font-display text-[36px] sm:text-[52px] lg:text-[64px] font-extrabold tracking-[-0.032em] leading-[1.04] text-[#163D30] dark:text-[#EEF3EC] text-balance">
                Lost doesn&apos;t mean gone.
              </h1>

              <p className="text-[16px] sm:text-[18px] text-[var(--ll-ink-muted)] leading-[1.6] max-w-[48ch]">
                Your campus has your back. Report missing belongings, log what you find, and coordinate verified returns across{' '}
                <span className="text-[var(--ll-ink)] font-medium">{institutionName}</span>.
              </p>

              <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3 pt-1">
                <Link
                  href={lostHref}
                  prefetch={false}
                  className="inline-flex items-center justify-center gap-2 min-h-[48px] px-6 py-3 rounded-xl bg-[#163D30] hover:bg-[#102F25] text-white dark:bg-[#DAF69A] dark:hover:bg-[#E7FCA8] dark:text-[#102F25] text-[15px] font-semibold transition-colors active:translate-y-px"
                >
                  I lost something
                  <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                </Link>

                <Link
                  href={foundHref}
                  prefetch={false}
                  className="inline-flex items-center justify-center gap-2 min-h-[48px] px-6 py-3 rounded-xl border border-[var(--ll-border-strong)] bg-[var(--ll-surface)] hover:bg-[var(--ll-surface-subtle)] text-[var(--ll-ink)] text-[15px] font-semibold transition-colors active:translate-y-px"
                >
                  I found something
                </Link>
              </div>

              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-1 text-[14px]">
                {sessionUser ? (
                  <Link
                    href={dashboardHref}
                    className="inline-flex items-center gap-1.5 font-semibold text-[#163D30] dark:text-[#DAF69A] hover:underline"
                  >
                    Open your dashboard
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </Link>
                ) : (
                  <>
                    <Link
                      href="/login"
                      className="font-semibold text-[#163D30] dark:text-[#DAF69A] hover:underline"
                    >
                      Already registered? Sign in
                    </Link>
                    <Link
                      href="/register"
                      className="text-[var(--ll-ink-muted)] hover:text-[var(--ll-ink)] transition-colors"
                    >
                      Join campus
                    </Link>
                  </>
                )}
              </div>

              <p className="pt-4 border-t border-[var(--ll-border)] text-[13px] text-[var(--ll-ink-subtle)] leading-relaxed max-w-[56ch]">
                Free for {institutionShortName} students ({institutionPlace}). Reports and ownership details stay private to verified campus members. LostLink is an independent student-first service and does not imply official university endorsement unless authorized.
              </p>
            </div>

            <div className="lg:col-span-6">
              <div className="relative aspect-[4/3] w-full rounded-2xl overflow-hidden border border-[var(--ll-border)] bg-[var(--ll-surface-subtle)]">
                <Image
                  src="/images/hero-campus-essentials.webp"
                  alt="Everyday campus belongings on a sunlit wooden table: a forest-green water bottle, wireless earbuds, brass keys, a kraft notebook, a charging cable, and a canvas backpack"
                  fill
                  priority
                  sizes="(min-width: 1024px) 48vw, 100vw"
                  className="object-cover"
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* How It Works: Soft Sage Editorial Band */}
      <section
        id="how-it-works"
        className="border-b border-[var(--ll-border)] bg-[var(--ll-surface-subtle)]"
      >
        <div className="container mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-20 lg:py-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
            <div className="lg:col-span-4 space-y-4">
              <h2 className="font-display text-[28px] sm:text-[36px] font-extrabold tracking-[-0.025em] leading-[1.12] text-[var(--ll-ink)] text-balance">
                Three steps from missing to back in your hands
              </h2>
              <p className="text-[15px] text-[var(--ll-ink-muted)] leading-relaxed max-w-[38ch]">
                One campus-only place to log what went missing and return what you find, replacing buried chat threads and paper notebooks.
              </p>
              <div className="pt-1 flex flex-col items-start gap-2.5">
                <Link
                  href="/how-it-works"
                  className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-[#163D30] dark:text-[#DAF69A] hover:underline"
                >
                  Read the full recovery walkthrough
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </Link>
                <Link
                  href="/help#matching"
                  className="text-[13px] font-medium text-[var(--ll-ink-muted)] hover:text-[var(--ll-ink)] transition-colors"
                >
                  See how matching works
                </Link>
              </div>
            </div>

            <div className="lg:col-span-8">
              <ol className="divide-y divide-[var(--ll-border)] border-t border-b border-[var(--ll-border)]">
                {HOW_IT_WORKS_STEPS.map((step) => (
                  <li
                    key={step.number}
                    className="py-6 sm:py-7 grid grid-cols-1 sm:grid-cols-12 gap-3 sm:gap-6 items-baseline"
                  >
                    <div className="sm:col-span-2">
                      <span className="font-mono text-[13px] font-semibold text-[#163D30] dark:text-[#DAF69A] tabular-nums">
                        {step.number}
                      </span>
                    </div>
                    <div className="sm:col-span-10 space-y-1.5">
                      <h3 className="font-display text-[19px] font-bold text-[var(--ll-ink)] tracking-[-0.015em]">
                        {step.title}
                      </h3>
                      <p className="text-[15px] text-[var(--ll-ink-muted)] leading-relaxed max-w-[60ch]">
                        {step.description}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </div>
      </section>

      {/* Product Preview: Clearly Labeled Illustrative Campus Experience */}
      <section className="border-b border-[var(--ll-border)]">
        <div className="container mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-20 lg:py-24 space-y-10">
          <div className="max-w-[58ch] space-y-3">
            <h2 className="font-display text-[28px] sm:text-[36px] font-extrabold tracking-[-0.025em] leading-[1.12] text-[var(--ll-ink)] text-balance">
              See how a campus match comes together
            </h2>
            <p className="text-[15px] text-[var(--ll-ink-muted)] leading-relaxed">
              This is an illustrative preview of campus discovery, plain-language match alerts, and private verification inside LostLink. Actual student reports appear only after sign-in.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
            {/* Discovery feed preview (single clean container, hairline dividers, zero nested cards) */}
            <div className="lg:col-span-7 rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] overflow-hidden flex flex-col">
              <div className="px-6 py-4 border-b border-[var(--ll-border)] flex flex-wrap items-center justify-between gap-2 bg-[var(--ll-surface-subtle)]/60">
                <div className="flex items-center gap-2 text-[14px] font-semibold text-[var(--ll-ink)]">
                  <MapPin className="w-4 h-4 text-[#163D30] dark:text-[#DAF69A]" aria-hidden="true" />
                  <span>{institutionShortName} feed</span>
                </div>
                <span className="text-[12px] font-medium px-2.5 py-0.5 rounded-full bg-[var(--ll-surface)] border border-[var(--ll-border)] text-[var(--ll-ink-muted)]">
                  Illustrative preview
                </span>
              </div>

              <ul className="divide-y divide-[var(--ll-border)] flex-1">
                {ILLUSTRATIVE_REPORTS.map((item) => (
                  <li
                    key={item.title}
                    className="px-6 py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[12px] font-semibold ${item.typeTone}`}
                        >
                          {item.type}
                        </span>
                        <span className="text-[13px] text-[var(--ll-ink-subtle)]">{item.time}</span>
                      </div>
                      <p className="font-display text-[16px] font-bold text-[var(--ll-ink)]">
                        {item.title}
                      </p>
                      <p className="text-[14px] text-[var(--ll-ink-muted)]">
                        {item.location} · {item.custody}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            </div>

            {/* Forest Green Match & Ownership Verification Panel */}
            <div className="lg:col-span-5 rounded-2xl bg-[#163D30] text-[#EEF3EC] p-7 sm:p-8 flex flex-col justify-between gap-7">
              <div className="space-y-5">
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#DAF69A] text-[#102F25] text-[12px] font-semibold">
                  <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Illustrative match alert</span>
                </div>

                <div className="space-y-2.5">
                  <h3 className="font-display text-[22px] sm:text-[24px] font-bold tracking-[-0.02em] text-white leading-snug">
                    Possible match near the library
                  </h3>
                  <p className="text-[15px] text-[#EEF3EC]/85 leading-relaxed">
                    Both reports describe white wireless earbuds near the library reading room within the same 24-hour window.
                  </p>
                </div>

                <div className="pt-5 border-t border-white/15 space-y-3">
                  <div className="flex items-start gap-2.5 text-[14px] text-[#EEF3EC]/90">
                    <Lock className="w-4 h-4 text-[#DAF69A] shrink-0 mt-1" aria-hidden="true" />
                    <span>
                      Private ownership clues (serial digits, case stickers, or receipts) stay hidden until the owner submits a claim.
                    </span>
                  </div>
                  <div className="flex items-start gap-2.5 text-[14px] text-[#EEF3EC]/90">
                    <CheckCircle2 className="w-4 h-4 text-[#DAF69A] shrink-0 mt-1" aria-hidden="true" />
                    <span>
                      Once verified, LostLink issues a single-use six-digit code for handover at the campus desk.
                    </span>
                  </div>
                </div>
              </div>

              <div>
                <Link
                  href={sessionUser ? dashboardHref : '/register'}
                  className="inline-flex items-center gap-2 text-[14px] font-semibold text-[#DAF69A] hover:underline"
                >
                  {sessionUser ? 'Check your active reports' : 'Verify your campus email to browse listings'}
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Multi-University Directory (only when feature flag is explicitly enabled) */}
      {multiUniversity && (
        <section className="border-b border-[var(--ll-border)] bg-[var(--ll-surface)]">
          <div className="container mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-20 space-y-8">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div className="space-y-2 max-w-2xl">
                <h2 className="font-display text-[28px] sm:text-[34px] font-extrabold tracking-[-0.025em] text-[var(--ll-ink)]">
                  Participating institutions
                </h2>
                <p className="text-[15px] text-[var(--ll-ink-muted)] leading-relaxed">
                  Student reports and custody records stay scoped to verified members of each institution.
                </p>
              </div>
              <Link
                href="/colleges"
                className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-[#163D30] dark:text-[#DAF69A] hover:underline shrink-0"
              >
                {totalActiveColleges > 0
                  ? `View full directory (${totalActiveColleges})`
                  : 'Open college directory'}
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Link>
            </div>

            {colleges.length > 0 && (
              <div className="overflow-hidden rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)]">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[var(--ll-border)] bg-[var(--ll-surface-subtle)] text-[13px] font-semibold text-[var(--ll-ink-muted)]">
                        <th className="py-3.5 px-5">Institution</th>
                        <th className="py-3.5 px-5">Location</th>
                        <th className="py-3.5 px-5">Campuses</th>
                        <th className="py-3.5 px-5 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--ll-border)] text-[14px]">
                      {colleges.map((college) => (
                        <tr
                          key={college.id}
                          className="hover:bg-[var(--ll-surface-subtle)]/50 transition-colors"
                        >
                          <td className="py-4 px-5 font-semibold text-[var(--ll-ink)]">
                            {college.name}
                          </td>
                          <td className="py-4 px-5 text-[var(--ll-ink-muted)]">
                            {[college.city, college.state, college.country].filter(Boolean).join(', ')}
                          </td>
                          <td className="py-4 px-5 font-mono text-[13px] text-[var(--ll-ink-muted)] tabular-nums">
                            {college._count.campuses}{' '}
                            {college._count.campuses === 1 ? 'campus' : 'campuses'}
                          </td>
                          <td className="py-4 px-5 text-right">
                            <Link
                              href={`/register?college=${encodeURIComponent(college.slug)}`}
                              className="text-[13px] font-semibold text-[#163D30] dark:text-[#DAF69A] hover:underline"
                            >
                              Join campus
                            </Link>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Trust & Safety Section (Clean Hairline Grid — Zero Nested Card Clutter) */}
      <section className="bg-[var(--ll-surface)] border-b border-[var(--ll-border)]">
        <div className="container mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-20 lg:py-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
            <div className="lg:col-span-4 space-y-4">
              <h2 className="font-display text-[28px] sm:text-[34px] font-extrabold tracking-[-0.025em] leading-[1.14] text-[var(--ll-ink)] text-balance">
                Built for student privacy and safe handovers
              </h2>
              <p className="text-[15px] text-[var(--ll-ink-muted)] leading-relaxed">
                Getting a notebook, bottle, or laptop back should never mean sharing your personal phone number or hostel room in a public channel.
              </p>
              <div className="pt-2 flex flex-wrap gap-x-5 gap-y-2 text-[14px] font-semibold">
                <Link
                  href="/privacy"
                  className="text-[#163D30] dark:text-[#DAF69A] hover:underline"
                >
                  Privacy policy
                </Link>
                <Link
                  href="/terms"
                  className="text-[var(--ll-ink-muted)] hover:text-[var(--ll-ink)] transition-colors"
                >
                  Terms
                </Link>
                <Link
                  href="/faq"
                  className="text-[var(--ll-ink-muted)] hover:text-[var(--ll-ink)] transition-colors"
                >
                  FAQ
                </Link>
              </div>
            </div>

            <dl className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-x-10 gap-y-8">
              {SAFETY_PRINCIPLES.map((item) => (
                <div
                  key={item.title}
                  className="pt-5 border-t border-[var(--ll-border)] space-y-2"
                >
                  <dt className="flex items-center gap-2.5 font-display text-[17px] font-bold text-[var(--ll-ink)]">
                    <item.icon
                      className="w-4 h-4 text-[#163D30] dark:text-[#DAF69A] shrink-0"
                      aria-hidden="true"
                    />
                    <span>{item.title}</span>
                  </dt>
                  <dd className="text-[14px] text-[var(--ll-ink-muted)] leading-relaxed">
                    {item.detail}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </section>

      {/* Bottom Action Band */}
      <section className="container mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-20">
        <div className="rounded-2xl bg-[#163D30] text-[#EEF3EC] px-6 py-9 sm:px-10 sm:py-12 flex flex-col lg:flex-row lg:items-center justify-between gap-7">
          <div className="space-y-2.5 max-w-xl">
            <h2 className="font-display text-[26px] sm:text-[32px] font-extrabold tracking-[-0.025em] leading-[1.14] text-white">
              Found something? Make someone&apos;s day.
            </h2>
            <p className="text-[15px] text-[#EEF3EC]/80 leading-relaxed">
              Use LostLink in any browser on Android, iPhone, iPad, Mac, or Windows with no app store download. Install it to your home screen for quick reporting on campus.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 shrink-0">
            <Link
              href={sessionUser ? dashboardHref : '/register'}
              className="inline-flex items-center justify-center gap-2 min-h-[48px] px-6 py-3 rounded-xl bg-[#DAF69A] hover:bg-[#E7FCA8] text-[#102F25] text-[15px] font-semibold transition-colors"
            >
              {sessionUser ? 'Open your dashboard' : 'Create student account'}
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Link>
            <Link
              href="/contact"
              className="inline-flex items-center justify-center min-h-[48px] px-5 py-3 rounded-xl border border-white/25 text-white hover:bg-white/10 text-[15px] font-semibold transition-colors"
            >
              Contact support
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
