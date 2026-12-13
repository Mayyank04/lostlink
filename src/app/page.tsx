import React from 'react';
import Link from 'next/link';
import { prisma } from '@/lib/db';
import { getCurrentUser } from '@/lib/auth/session';
import {
  getDefaultInstitution,
  isMultiUniversityEnabled,
} from '@/lib/config/institution';
import { CollegeStatus } from '@prisma/client';
import {
  ArrowRight,
  Building2,
  Lock,
  ShieldCheck,
  Search,
  MapPin,
  FileSearch,
  KeyRound,
  UserCheck,
  Smartphone,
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

const MATCH_WEIGHTS = [
  { label: 'Item category alignment', weight: 20 },
  { label: 'Item name & synonym match', weight: 20 },
  { label: 'Description keyword overlap', weight: 15 },
  { label: 'Campus location proximity', weight: 15 },
  { label: 'Lost-to-found date window', weight: 10 },
  { label: 'Brand or manufacturer', weight: 10 },
  { label: 'Color & finish match', weight: 10 },
];

const WORKFLOW_STEPS = [
  {
    step: 'Step 1',
    title: 'Verify campus membership',
    detail:
      'Register with your institutional email and a single-use code, or request administrator-reviewed membership if you do not have an institutional email address yet.',
    icon: UserCheck,
  },
  {
    step: 'Step 2',
    title: 'Submit a lost or found report',
    detail:
      'Record the item category, campus location, date window, custody status, and optional compressed photos. Private identifying clues remain hidden from public listings.',
    icon: FileSearch,
  },
  {
    step: 'Step 3',
    title: 'Review deterministic match alerts',
    detail:
      'Every new report is scored against complementary reports inside your university across seven tunable criteria, explaining why two reports align without leaking private proof.',
    icon: Search,
  },
  {
    step: 'Step 4',
    title: 'Complete a verified desk handover',
    detail:
      'Once ownership is verified through a structured claim, LostLink generates a single-use expiring six-digit code for physical collection at a supervised campus desk.',
    icon: KeyRound,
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

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name: 'LostLink',
    url: 'https://lostlink.cv',
    applicationCategory: 'EducationalApplication',
    operatingSystem: 'Android, iOS, macOS, Windows, Linux (Progressive Web App)',
    description: multiUniversity
      ? 'Multi-college campus lost-and-found platform with institutional verification, deterministic item matching, encrypted ownership proof escrow, and verified desk handovers.'
      : `Free campus lost-and-found Progressive Web App for ${institutionName}, featuring verified student membership, intelligent matching, private ownership claims, and supervised campus handovers.`,
    offers: {
      '@type': 'Offer',
      price: '0',
      priceCurrency: 'INR',
    },
  };

  return (
    <div className="bg-slate-50 dark:bg-slate-950">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />

      {/* Hero Section: Asymmetric Editorial Split */}
      <section className="border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/40">
        <div className="container mx-auto px-4 sm:px-6 py-12 sm:py-16 lg:py-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
            <div className="lg:col-span-7 space-y-6">
              {!multiUniversity && (
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-brandTeal-50 dark:bg-brandTeal-950/70 border border-brandTeal-200 dark:border-brandTeal-900 text-xs font-semibold text-brandTeal-700 dark:text-brandTeal-300">
                  <MapPin className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {institutionName} · {institutionPlace}
                  </span>
                </div>
              )}

              <h1 className="font-display text-4xl sm:text-5xl font-extrabold tracking-[-0.025em] text-slate-900 dark:text-white leading-[1.08] max-w-2xl text-balance">
                {multiUniversity
                  ? 'Recover lost campus belongings through verified custody.'
                  : `Find and return lost belongings across ${institutionShortName}.`}
              </h1>

              <p className="text-base sm:text-lg text-slate-600 dark:text-slate-300 leading-relaxed max-w-[60ch]">
                {multiUniversity
                  ? 'LostLink gives universities and colleges one structured network for reporting missing and found property. Every campus stays isolated to its verified students and security desks, with private ownership verification and tracked desk handovers.'
                  : `LostLink is a free lost-and-found web app built for ${institutionName} students. Report lost or found items in minutes, receive automatic match alerts, verify ownership privately, and complete safe handovers at approved campus desks.`}
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                {sessionUser ? (
                  <>
                    <Link
                      href={dashboardHref}
                      className="inline-flex items-center justify-center px-5 py-3 rounded-lg bg-brandTeal-600 hover:bg-brandTeal-700 text-white text-sm font-semibold transition-colors"
                    >
                      Open Your Dashboard
                      <ArrowRight className="w-4 h-4 ml-2" />
                    </Link>
                    <Link
                      href="/report/lost"
                      className="inline-flex items-center justify-center px-5 py-3 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-950/60 text-amber-800 dark:text-amber-300 text-sm font-semibold transition-colors"
                    >
                      Report Lost Item
                    </Link>
                    <Link
                      href="/report/found"
                      className="inline-flex items-center justify-center px-5 py-3 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 text-sm font-semibold transition-colors"
                    >
                      Report Found Item
                    </Link>
                  </>
                ) : (
                  <>
                    <Link
                      href="/register"
                      className="inline-flex items-center justify-center px-5 py-3 rounded-lg bg-brandTeal-600 hover:bg-brandTeal-700 text-white text-sm font-semibold transition-colors"
                    >
                      Student Registration
                      <ArrowRight className="w-4 h-4 ml-2" />
                    </Link>
                    <Link
                      href="/login"
                      className="inline-flex items-center justify-center px-5 py-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-900 dark:text-slate-100 text-sm font-semibold transition-colors"
                    >
                      Sign In
                    </Link>
                    <Link
                      href="/report/lost"
                      prefetch={false}
                      className="inline-flex items-center justify-center px-4 py-3 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-950/60 text-amber-800 dark:text-amber-300 text-sm font-semibold transition-colors"
                    >
                      Report Lost
                    </Link>
                    <Link
                      href="/report/found"
                      prefetch={false}
                      className="inline-flex items-center justify-center px-4 py-3 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 text-sm font-semibold transition-colors"
                    >
                      Report Found
                    </Link>
                  </>
                )}
              </div>

              {!multiUniversity && (
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-2xl leading-relaxed">
                  Campus reports, messages, and ownership evidence are restricted to verified campus members and never exposed publicly. LostLink is built as a free student-first campus service and does not claim official university endorsement unless formally approved by {institutionShortName}.
                </p>
              )}

              {/* Grounded factual scope line */}
              <dl className="grid grid-cols-1 sm:grid-cols-3 gap-6 pt-6 border-t border-slate-200 dark:border-slate-800 max-w-2xl">
                <div>
                  <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Access model
                  </dt>
                  <dd className="mt-1 text-sm font-semibold text-slate-900 dark:text-white">
                    Free PWA on mobile &amp; desktop
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Membership scope
                  </dt>
                  <dd className="mt-1 text-sm font-semibold text-slate-900 dark:text-white">
                    Verified campus accounts only
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Ownership proofs
                  </dt>
                  <dd className="mt-1 text-sm font-semibold text-slate-900 dark:text-white">
                    Encrypted private escrow
                  </dd>
                </div>
              </dl>
            </div>

            {/* Right Specification Ledger Panel */}
            <div className="lg:col-span-5">
              <div className="bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-5">
                <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
                  <div>
                    <h2 className="text-base font-bold text-slate-900 dark:text-white">
                      Deterministic matching weights
                    </h2>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                      Transparent rule-based scoring run inside each college tenant.
                    </p>
                  </div>
                  <span className="font-mono text-xs font-semibold px-2.5 py-1 rounded-md bg-brandTeal-50 dark:bg-brandTeal-950 text-brandTeal-700 dark:text-brandTeal-300 border border-brandTeal-200 dark:border-brandTeal-900 tabular-nums whitespace-nowrap shrink-0">
                    100 pts
                  </span>
                </div>

                <div className="space-y-3">
                  {MATCH_WEIGHTS.map((factor) => (
                    <div key={factor.label} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-slate-700 dark:text-slate-300">
                          {factor.label}
                        </span>
                        <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                          {factor.weight}%
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-brandTeal-600 dark:bg-brandTeal-500"
                          style={{ width: `${Math.min(100, factor.weight * 5)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>

                <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex items-start gap-3">
                  <Lock className="w-4 h-4 text-brandTeal-700 dark:text-brandTeal-400 shrink-0 mt-0.5" />
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    Private ownership details (serial numbers, receipts, hidden markings) are never displayed publicly or leaked in match explanations.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* How LostLink Works: Procedural Ledger */}
      <section id="how-it-works" className="container mx-auto px-4 sm:px-6 py-16 lg:py-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
          <div className="lg:col-span-4 space-y-3">
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white text-balance">
              How campus recovery works
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed max-w-md">
              Built to replace scattered chat groups and paper logs with an auditable custody workflow shared by students and campus staff.
            </p>
            <div className="pt-2">
              <Link
                href="/help"
                className="inline-flex items-center text-sm font-semibold text-brandTeal-700 dark:text-brandTeal-400 hover:underline"
              >
                Read the safe handover guide
                <ArrowRight className="w-4 h-4 ml-1.5" />
              </Link>
            </div>
          </div>

          <div className="lg:col-span-8">
            <ol className="divide-y divide-slate-200 dark:divide-slate-800 border-t border-b border-slate-200 dark:border-slate-800">
              {WORKFLOW_STEPS.map((item) => (
                <li
                  key={item.step}
                  className="py-6 grid grid-cols-1 sm:grid-cols-12 gap-3 sm:gap-6 items-start"
                >
                  <div className="sm:col-span-3 flex items-center gap-2.5">
                    <span className="w-8 h-8 rounded-lg bg-brandTeal-50 dark:bg-brandTeal-950 border border-brandTeal-200 dark:border-brandTeal-900 text-brandTeal-700 dark:text-brandTeal-300 flex items-center justify-center shrink-0">
                      <item.icon className="w-4 h-4" />
                    </span>
                    <span className="font-mono text-xs font-semibold text-slate-500 dark:text-slate-400">
                      {item.step}
                    </span>
                  </div>
                  <div className="sm:col-span-9 space-y-1.5">
                    <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                      {item.title}
                    </h3>
                    <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed max-w-[65ch]">
                      {item.detail}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </section>

      {/* Participating Institutions (Multi-University Mode Only) */}
      {multiUniversity && (
        <section className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/40">
          <div className="container mx-auto px-4 sm:px-6 py-16 lg:py-20 space-y-8">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div className="space-y-2 max-w-2xl">
                <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                  Participating institutions
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  Student reports and custody records are visible only to verified members of each active institution.
                </p>
              </div>
              <Link
                href="/colleges"
                className="inline-flex items-center text-sm font-semibold text-brandTeal-700 dark:text-brandTeal-400 hover:underline shrink-0"
              >
                {totalActiveColleges > 0
                  ? `View full directory (${totalActiveColleges})`
                  : 'Open college directory'}
                <ArrowRight className="w-4 h-4 ml-1.5" />
              </Link>
            </div>

            {colleges.length > 0 ? (
              <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-xs font-semibold text-slate-600 dark:text-slate-400">
                        <th className="py-3.5 px-5">Institution</th>
                        <th className="py-3.5 px-5">Location</th>
                        <th className="py-3.5 px-5">Campuses</th>
                        <th className="py-3.5 px-5 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                      {colleges.map((college) => (
                        <tr
                          key={college.id}
                          className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                        >
                          <td className="py-4 px-5">
                            <div className="font-semibold text-slate-900 dark:text-white">
                              {college.name}
                            </div>
                            <div className="text-xs text-slate-500 dark:text-slate-400">
                              {college.institutionType}
                            </div>
                          </td>
                          <td className="py-4 px-5 text-slate-600 dark:text-slate-300">
                            <span className="inline-flex items-center gap-1.5">
                              <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              {[college.city, college.state, college.country].filter(Boolean).join(', ')}
                            </span>
                          </td>
                          <td className="py-4 px-5 font-mono text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                            {college._count.campuses}{' '}
                            {college._count.campuses === 1 ? 'campus' : 'campuses'}
                          </td>
                          <td className="py-4 px-5 text-right">
                            <Link
                              href={`/register?college=${encodeURIComponent(college.slug)}`}
                              className="text-xs font-semibold text-brandTeal-700 dark:text-brandTeal-400 hover:underline"
                            >
                              Register student
                            </Link>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                    Institutions are provisioned through verified onboarding
                  </h3>
                  <p className="text-sm text-slate-600 dark:text-slate-400 max-w-xl">
                    Search the college directory or submit an onboarding application to activate your university domain and campus security desk.
                  </p>
                </div>
                <Link
                  href="/colleges"
                  className="inline-flex items-center justify-center px-4 py-2.5 rounded-lg bg-brandTeal-600 hover:bg-brandTeal-700 text-white text-sm font-semibold transition-colors shrink-0"
                >
                  Request Institution Onboarding
                </Link>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Privacy, Safety & Platform Access Split */}
      <section className="border-t border-slate-200 dark:border-slate-800">
        <div className="container mx-auto px-4 sm:px-6 py-16 lg:py-20">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 space-y-5">
              <div className="w-10 h-10 rounded-xl bg-brandTeal-50 dark:bg-brandTeal-950 border border-brandTeal-200 dark:border-brandTeal-900 text-brandTeal-700 dark:text-brandTeal-300 flex items-center justify-center">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                Built for student privacy and safe handovers
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                Lost-and-found posts should never expose phone numbers, hostel room numbers, or full student ID cards to the public internet.
              </p>
              <dl className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800 text-sm">
                <div className="flex flex-col sm:flex-row sm:gap-3">
                  <dt className="font-semibold text-slate-900 dark:text-white sm:w-44 shrink-0">
                    In-app messaging
                  </dt>
                  <dd className="text-slate-600 dark:text-slate-400">
                    Coordinate returns inside verified item or claim conversations without sharing personal contact numbers.
                  </dd>
                </div>
                <div className="flex flex-col sm:flex-row sm:gap-3">
                  <dt className="font-semibold text-slate-900 dark:text-white sm:w-44 shrink-0">
                    Supervised desk custody
                  </dt>
                  <dd className="text-slate-600 dark:text-slate-400">
                    Handovers are designed for approved campus security desks and public staffed locations — never private residences.
                  </dd>
                </div>
                <div className="flex flex-col sm:flex-row sm:gap-3">
                  <dt className="font-semibold text-slate-900 dark:text-white sm:w-44 shrink-0">
                    Account &amp; data control
                  </dt>
                  <dd className="text-slate-600 dark:text-slate-400">
                    Export your personal records as JSON, manage alerts, or delete your account directly from your profile.
                  </dd>
                </div>
              </dl>
              <div className="pt-2 flex flex-wrap gap-4 text-sm font-semibold">
                <Link
                  href="/privacy"
                  className="text-brandTeal-700 dark:text-brandTeal-400 hover:underline"
                >
                  Privacy policy
                </Link>
                <Link
                  href="/terms"
                  className="text-slate-700 dark:text-slate-300 hover:underline"
                >
                  Custody terms
                </Link>
                <Link
                  href="/faq"
                  className="text-slate-700 dark:text-slate-300 hover:underline"
                >
                  FAQ
                </Link>
              </div>
            </div>

            {multiUniversity ? (
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 space-y-5">
                <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 flex items-center justify-center">
                  <Building2 className="w-5 h-5" />
                </div>
                <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                  Bring LostLink to your college
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  Universities, student affairs teams, and campus security desks can onboard their institution with domain-verified student registration or manual membership approval.
                </p>
                <ol className="space-y-2.5 pt-2 border-t border-slate-200 dark:border-slate-800 text-sm text-slate-600 dark:text-slate-400 list-decimal list-inside">
                  <li>Submit your institution details and official email domains.</li>
                  <li>Platform administrators verify institutional identity and domain ownership.</li>
                  <li>Invited college administrators configure campuses and custody desk locations.</li>
                  <li>Eligible students register and manage reports within their isolated campus space.</li>
                </ol>
                <div className="pt-2 flex flex-wrap items-center gap-3">
                  <Link
                    href="/colleges"
                    className="inline-flex items-center justify-center px-4 py-2.5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-100 text-sm font-semibold transition-colors"
                  >
                    Submit College Application
                  </Link>
                  <Link
                    href="/contact"
                    className="inline-flex items-center justify-center px-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-sm font-semibold transition-colors"
                  >
                    Contact Support
                  </Link>
                </div>
              </div>
            ) : (
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 space-y-5">
                <div className="w-10 h-10 rounded-xl bg-brandTeal-50 dark:bg-brandTeal-950 border border-brandTeal-200 dark:border-brandTeal-900 text-brandTeal-700 dark:text-brandTeal-300 flex items-center justify-center">
                  <Smartphone className="w-5 h-5" />
                </div>
                <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                  Works on every phone and laptop — no app store needed
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  Access LostLink directly in Chrome, Safari, Edge, or Firefox on Android, iPhone, iPad, Windows, macOS, and Linux. Install it to your home screen as a Progressive Web App for fast campus reporting.
                </p>
                <ol className="space-y-2.5 pt-2 border-t border-slate-200 dark:border-slate-800 text-sm text-slate-600 dark:text-slate-400 list-decimal list-inside">
                  <li>Open lostlink.cv in your mobile or desktop browser.</li>
                  <li>Sign in with your verified {institutionShortName} email or request administrator-reviewed membership.</li>
                  <li>Tap Install or Add to Home Screen for instant access to campus reports and match alerts.</li>
                  <li>Need help or want to verify campus administration? Reach our support desk directly.</li>
                </ol>
                <div className="pt-2 flex flex-wrap items-center gap-3">
                  <Link
                    href="/register"
                    className="inline-flex items-center justify-center px-4 py-2.5 rounded-lg bg-brandTeal-600 hover:bg-brandTeal-700 text-white text-sm font-semibold transition-colors"
                  >
                    Create Student Account
                  </Link>
                  <Link
                    href="/contact"
                    className="inline-flex items-center justify-center px-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-sm font-semibold transition-colors"
                  >
                    Contact &amp; Support
                  </Link>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
