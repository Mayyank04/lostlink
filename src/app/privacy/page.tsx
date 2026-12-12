import React from 'react';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/Button';

export const metadata = {
  title: 'Privacy Policy',
  description:
    'How LostLink protects student identities, isolates college tenants, and secures private ownership evidence.',
};

export default function PrivacyPolicyPage() {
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
              Privacy Policy &amp; Student Data Protection
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
              Last updated: December 2026 · Applies to all participating LostLink institutions.
            </p>
          </div>
        </div>

        <div className="p-6 sm:p-8 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-8 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
          <section className="space-y-3">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              1. Separation of Public Metadata and Private Ownership Proofs
            </h2>
            <p>
              LostLink separates general item descriptions from confidential ownership verification details so students can locate missing belongings without exposing sensitive personal information.
            </p>
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <p className="font-semibold text-emerald-700 dark:text-emerald-400">
                  Visible within your institution
                </p>
                <p className="text-slate-600 dark:text-slate-400 mt-1">
                  Item category, general description, color, brand, campus building, approximate date, and optional public item photo.
                </p>
              </div>
              <div>
                <p className="font-semibold text-rose-700 dark:text-rose-400">
                  Restricted encrypted escrow
                </p>
                <p className="text-slate-600 dark:text-slate-400 mt-1">
                  Serial number snippets, hidden markings, receipt photos, lock-screen notes, student identifiers, and optional phone numbers.
                </p>
              </div>
            </div>
          </section>

          <section className="space-y-3">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              2. Multi-College Tenant Isolation
            </h2>
            <p>
              Every participating university or college operates as an isolated tenant. Student accounts, lost-and-found reports, match suggestions, ownership claims, and direct messages are strictly scoped to the verified institution and never indexed by public search engines.
            </p>
            <p>
              LostLink never sells, rents, or shares student data with advertising brokers or external marketing networks.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              3. Uploaded Images &amp; Metadata Removal
            </h2>
            <ul className="list-disc pl-5 space-y-1.5 text-slate-600 dark:text-slate-400">
              <li>
                Photographs uploaded through the web uploader are resized and re-encoded before upload, removing EXIF camera and GPS geolocation metadata.
              </li>
              <li>
                Private ownership proof files are stored in a separate non-public storage bucket and served exclusively via short-lived signed links after verifying account authorization.
              </li>
              <li>
                Students should obscure payment card numbers and government ID numbers before uploading any image.
              </li>
            </ul>
          </section>

          <section className="space-y-3">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              4. Deterministic Matching Without External AI Sharing
            </h2>
            <p>
              Item matching uses a local deterministic scoring formula across six attributes (category, keywords, color, brand, campus location, and time window). Student reports and private evidence are never transmitted to third-party generative AI APIs.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              5. Retention &amp; Account Deletion
            </h2>
            <p>
              Students can update contact information, adjust notification channels, or deactivate and anonymize their account directly from the{' '}
              <Link href="/profile" className="text-brandTeal-700 dark:text-brandTeal-400 font-semibold hover:underline">
                Profile
              </Link>{' '}
              page. Deactivation revokes all active sessions immediately and scrubs personal contact details while retaining immutable custody handover audit logs required by participating campus security offices.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              6. Privacy Inquiries
            </h2>
            <p>
              For data protection inquiries or campus administrator requests, submit a ticket through the{' '}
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
            <Link href="/terms" className="text-brandTeal-700 dark:text-brandTeal-400 hover:underline">
              Terms of Property Custody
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
