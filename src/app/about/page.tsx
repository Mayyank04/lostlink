import React from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/Button';
import { ArrowRight } from 'lucide-react';

export const metadata = {
  title: 'About LostLink',
  description:
    'Learn how LostLink connects students and campus security desks across multiple colleges with private verification and deterministic matching.',
};

export default function AboutPage() {
  return (
    <div className="container mx-auto px-4 sm:px-6 py-12 max-w-4xl space-y-10">
      <div className="space-y-3">
        <h1 className="font-display text-3xl sm:text-4xl font-bold text-slate-900 dark:text-white tracking-tight">
          Structured lost-and-found recovery built for campuses.
        </h1>
        <p className="text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl">
          LostLink replaces informal group chats and disconnected paper notebooks with one accountable multi-college network shared by verified students and campus custody desks.
        </p>
      </div>

      <dl className="divide-y divide-slate-200 dark:divide-slate-800 border-t border-b border-slate-200 dark:border-slate-800">
        <div className="py-6 grid grid-cols-1 md:grid-cols-12 gap-4">
          <dt className="md:col-span-4 font-semibold text-slate-900 dark:text-white text-sm">
            Encrypted Ownership Escrow
          </dt>
          <dd className="md:col-span-8 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            Owners record private identifying markers—such as serial number endings, lock-screen notes, or hidden markings—which are encrypted at rest and never exposed in public listings or match explanations.
          </dd>
        </div>

        <div className="py-6 grid grid-cols-1 md:grid-cols-12 gap-4">
          <dt className="md:col-span-4 font-semibold text-slate-900 dark:text-white text-sm">
            Deterministic 6-Factor Matching
          </dt>
          <dd className="md:col-span-8 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            Every lost or found submission is evaluated against complementary reports in the same institution across category (25%), title and keyword overlap (25%), color (15%), campus building proximity (15%), brand (10%), and timeline alignment (10%).
          </dd>
        </div>

        <div className="py-6 grid grid-cols-1 md:grid-cols-12 gap-4">
          <dt className="md:col-span-4 font-semibold text-slate-900 dark:text-white text-sm">
            Strict Multi-College Isolation
          </dt>
          <dd className="md:col-span-8 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            Each university or college manages its own verified domains, campuses, desk locations, student memberships, moderation queue, and audit trail independently.
          </dd>
        </div>
      </dl>

      <div className="p-6 sm:p-8 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            Want to onboard your college?
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400 max-w-lg">
            Review participating institutions or submit an institutional onboarding request for your campus security or student affairs team.
          </p>
        </div>
        <Link href="/colleges" className="shrink-0">
          <Button type="button" size="sm" variant="primary" className="text-xs">
            Explore Institutions <ArrowRight className="w-3.5 h-3.5 ml-1.5" />
          </Button>
        </Link>
      </div>
    </div>
  );
}
