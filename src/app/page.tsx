import React from 'react';
import Link from 'next/link';
import { prisma } from '@/lib/db';
import { getCurrentUser } from '@/lib/auth/session';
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
  { label: 'Item category alignment', weight: 25 },
  { label: 'Title & keyword overlap', weight: 25 },
  { label: 'Campus & building proximity', weight: 15 },
  { label: 'Color & finish match', weight: 15 },
  { label: 'Brand or manufacturer', weight: 10 },
  { label: 'Lost-to-found time window', weight: 10 },
];

const WORKFLOW_STEPS = [
  {
    step: 'Step 1',
    title: 'Verify campus identity',
    detail:
      'Register with your university email address and a single-use verification code, or request administrator-reviewed membership if your institution does not issue student email addresses.',
    icon: UserCheck,
  },
  {
    step: 'Step 2',
    title: 'Submit a lost or found report',
    detail:
      'Record the item category, campus location, date window, and photos. Keep identifying clues (such as serial endings, lock-screen notes, or contents) in encrypted private escrow.',
    icon: FileSearch,
  },
  {
    step: 'Step 3',
    title: 'Review deterministic match alerts',
    detail:
      'Every new report is scored against complementary reports inside your institution across six weighted criteria. Match alerts explain why items align without revealing private proof.',
    icon: Search,
  },
  {
    step: 'Step 4',
    title: 'Complete a verified desk handover',
    detail:
      'After ownership evidence is reviewed and approved, LostLink issues a single-use six-digit custody code to confirm physical return at a designated campus security desk.',
    icon: KeyRound,
  },
];

export default async function HomePage() {
  let colleges: PublicCollegeSummary[] = [];
  let totalActiveColleges = 0;
  let sessionUser: Awaited<ReturnType<typeof getCurrentUser>> = null;

  try {
    const [activeColleges, count, user] = await Promise.all([
      prisma.college.findMany({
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
      }),
      prisma.college.count({
        where: { status: CollegeStatus.ACTIVE, isArchived: false },
      }),
      getCurrentUser(),
    ]);
    colleges = activeColleges;
    totalActiveColleges = count;
    sessionUser = user;
  } catch {
    // Graceful fallback if database is cold-starting or not yet initialized
    colleges = [];
    totalActiveColleges = 0;
    sessionUser = null;
  }

  const dashboardHref =
    sessionUser?.role === 'PLATFORM_ADMIN'
      ? '/platform-admin'
      : sessionUser?.role === 'COLLEGE_ADMIN' || sessionUser?.role === 'COLLEGE_MODERATOR'
      ? '/college-admin'
      : '/dashboard';

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name: 'LostLink',
    applicationCategory: 'EducationalApplication',
    operatingSystem: 'Any (Web Browser)',
    description:
      'Multi-college campus lost-and-found platform with institutional verification, deterministic item matching, encrypted ownership proof escrow, and verified desk handovers.',
    offers: {
      '@type': 'Offer',
      price: '0',
      priceCurrency: 'USD',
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
              <h1 className="font-display text-4xl sm:text-5xl font-extrabold tracking-[-0.025em] text-slate-900 dark:text-white leading-[1.08] max-w-2xl text-balance">
                Recover lost campus belongings through verified custody.
              </h1>

              <p className="text-base sm:text-lg text-slate-600 dark:text-slate-300 leading-relaxed max-w-[60ch]">
                LostLink gives universities and colleges one structured network for reporting missing and found property. Every campus stays isolated to its verified students and security desks, with private ownership verification and tracked desk handovers.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                {sessionUser ? (
                  <>
                    <Link
                      href={dashboardHref}
                      className="inline-flex items-center justify-center px-5 py-3 rounded-lg bg-brandTeal-700 hover:bg-brandTeal-800 text-white text-sm font-semibold transition-colors"
                    >
                      Open Your Dashboard
                      <ArrowRight className="w-4 h-4 ml-2" />
                    </Link>
                    <Link
                      href="/report/lost"
                      className="inline-flex items-center justify-center px-5 py-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-900 dark:text-slate-100 text-sm font-semibold transition-colors"
                    >
                      Report Lost Item
                    </Link>
                    <Link
                      href="/report/found"
                      className="inline-flex items-center justify-center px-4 py-3 rounded-lg text-sm font-semibold text-brandTeal-700 dark:text-brandTeal-400 hover:underline"
                    >
                      Report Found Item
                    </Link>
                  </>
                ) : (
                  <>
                    <Link
                      href="/register"
                      className="inline-flex items-center justify-center px-5 py-3 rounded-lg bg-brandTeal-700 hover:bg-brandTeal-800 text-white text-sm font-semibold transition-colors"
                    >
                      Register as a Student
                      <ArrowRight className="w-4 h-4 ml-2" />
                    </Link>
                    <Link
                      href="/login"
                      className="inline-flex items-center justify-center px-5 py-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-900 dark:text-slate-100 text-sm font-semibold transition-colors"
                    >
                      Sign In
                    </Link>
                    <Link
                      href="/colleges"
                      className="inline-flex items-center justify-center px-3 py-3 text-sm font-semibold text-brandTeal-700 dark:text-brandTeal-400 hover:underline"
                    >
                      Browse Institutions
                    </Link>
                  </>
                )}
              </div>

              {/* Grounded factual scope line */}
              <dl className="grid grid-cols-1 sm:grid-cols-3 gap-6 pt-6 border-t border-slate-200 dark:border-slate-800 max-w-2xl">
                <div>
                  <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Access model
                  </dt>
                  <dd className="mt-1 text-sm font-semibold text-slate-900 dark:text-white">
                    Web browser, free for students
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Tenant isolation
                  </dt>
                  <dd className="mt-1 text-sm font-semibold text-slate-900 dark:text-white">
                    Scoped strictly per institution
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
                          className="h-full rounded-full bg-brandTeal-700 dark:bg-brandTeal-500"
                          style={{ width: `${factor.weight * 4}%` }}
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

      {/* Participating Institutions Directory Preview */}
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
                className="inline-flex items-center justify-center px-4 py-2.5 rounded-lg bg-brandTeal-700 hover:bg-brandTeal-800 text-white text-sm font-semibold transition-colors shrink-0"
              >
                Request Institution Onboarding
              </Link>
            </div>
          )}
        </div>
      </section>

      {/* Privacy & Institutional Onboarding Split */}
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
                Lost-and-found posts should never expose phone numbers, dorm room details, or student IDs to the open web.
              </p>
              <dl className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800 text-sm">
                <div className="flex flex-col sm:flex-row sm:gap-3">
                  <dt className="font-semibold text-slate-900 dark:text-white sm:w-44 shrink-0">
                    In-platform messaging
                  </dt>
                  <dd className="text-slate-600 dark:text-slate-400">
                    Coordinate returns inside verified conversations without sharing personal phone numbers.
                  </dd>
                </div>
                <div className="flex flex-col sm:flex-row sm:gap-3">
                  <dt className="font-semibold text-slate-900 dark:text-white sm:w-44 shrink-0">
                    Supervised desk custody
                  </dt>
                  <dd className="text-slate-600 dark:text-slate-400">
                    Handovers are designed for staffed campus security desks and student affairs offices.
                  </dd>
                </div>
                <div className="flex flex-col sm:flex-row sm:gap-3">
                  <dt className="font-semibold text-slate-900 dark:text-white sm:w-44 shrink-0">
                    Account & data control
                  </dt>
                  <dd className="text-slate-600 dark:text-slate-400">
                    Manage notification settings or request account deletion directly from your profile.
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
              </div>
            </div>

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
          </div>
        </div>
      </section>
    </div>
  );
}
