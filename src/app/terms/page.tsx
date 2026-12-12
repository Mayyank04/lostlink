import React from 'react';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/Button';

export const metadata = {
  title: 'Terms of Property Custody',
  description:
    'Terms governing student eligibility, found item custody, verification standards, and campus handovers on LostLink.',
};

export default function TermsPage() {
  return (
    <div className="bg-slate-50 dark:bg-slate-950 min-h-screen py-10 sm:py-16">
      <div className="container mx-auto px-4 sm:px-6 max-w-4xl space-y-8">
        <div className="space-y-4">
          <Link href="/">
            <Button variant="ghost" size="sm" className="gap-2 text-xs text-slate-600">
              <ArrowLeft className="w-3.5 h-3.5" /> Back to Home
            </Button>
          </Link>

          <div className="p-6 sm:p-8 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2">
            <h1 className="font-display text-2xl sm:text-4xl font-bold text-slate-900 dark:text-white tracking-tight">
              Terms of Service &amp; Campus Custody Protocol
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
              Last updated: December 2026 · Governing use of LostLink across participating colleges.
            </p>
          </div>
        </div>

        <div className="p-6 sm:p-8 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-8 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
          <section className="space-y-3">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              1. Scope of Platform
            </h2>
            <p>
              LostLink provides reporting, matching, ownership verification, and handover audit tooling for participating universities and colleges. Physical custody of found items remains with the finder or the participating institution&apos;s designated lost-and-found desk once surrendered.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              2. Account Eligibility &amp; Honest Representation
            </h2>
            <p>
              Students must register using an active verified institutional email address or complete administrator-reviewed membership verification through their college. Impersonation, false claims, or misuse of campus messaging results in account suspension and referral to campus administration.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              3. Finder Responsibilities
            </h2>
            <ul className="list-disc pl-5 space-y-1.5 text-slate-600 dark:text-slate-400">
              <li>
                Turn in high-value items (laptops, phones, wallets, keys, ID cards) to your institution&apos;s designated campus security or student affairs desk promptly.
              </li>
              <li>
                Accurately indicate whether a found item is held in person or has been deposited with a campus desk.
              </li>
              <li>
                Do not inspect private files, unlocked messages, or personal accounts on found electronic devices.
              </li>
            </ul>
          </section>

          <section className="space-y-3">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              4. Ownership Claims &amp; Fraud Prevention
            </h2>
            <p>
              Claimants must provide accurate ownership details that only the rightful owner would know. All claim submissions, administrative reviews, and handover confirmations are recorded in institutional audit logs.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              5. Safe Campus Handovers
            </h2>
            <p>
              Approved claims use a single-use, time-limited 6-digit handover verification code. Handovers should occur during operating hours at a staffed campus security desk or supervised public campus building. Never pay money or share private account passwords to retrieve a belonging.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              6. Institutional Custody Policies
            </h2>
            <p>
              Retention periods and disposal rules for unclaimed physical property are governed by each participating institution&apos;s official campus lost-and-found policy. For questions, use the{' '}
              <Link href="/contact" className="text-brandTeal-700 dark:text-brandTeal-400 font-semibold hover:underline">
                Support Contact Form
              </Link>
              .
            </p>
          </section>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 pt-2 text-xs text-slate-500">
          <p>© {new Date().getFullYear()} LostLink</p>
          <div className="flex gap-4">
            <Link href="/privacy" className="text-brandTeal-700 dark:text-brandTeal-400 hover:underline">
              Privacy Policy
            </Link>
            <Link href="/help" className="text-slate-600 dark:text-slate-400 hover:underline">
              Safe Handover Guide
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
