import React from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/Button';
import { AlertTriangle } from 'lucide-react';

export const metadata = {
  title: 'Help & Safe Handover Guide',
  description:
    'Step-by-step guide to filing reports, verifying ownership claims, and completing safe handovers at campus desks.',
};

export default function HelpCenterPage() {
  const steps = [
    {
      step: 'Step 1',
      title: 'Search Campus Listings or Review Match Alerts',
      desc: 'Check your campus directory or Match Radar after filing a lost report. When you spot a found item matching your belonging, open it and select "This is Mine — Claim Item".',
    },
    {
      step: 'Step 2',
      title: 'Submit Private Ownership Proof',
      desc: 'Provide distinguishing marks, serial snippets, contents, or an optional private receipt image. Only the finder or authorized campus staff reviewing your claim can inspect these proofs.',
    },
    {
      step: 'Step 3',
      title: 'Wait for Verification Approval',
      desc: 'Once the finder or campus administrator approves your ownership proof, your claim moves to Approved status and enables single-use handover code generation.',
    },
    {
      step: 'Step 4',
      title: 'Complete Handover at a Campus Desk',
      desc: 'Meet at your institution’s designated security or lost-and-found desk, inspect your item, and present your 6-digit handover code so staff or the finder can close the custody record.',
    },
  ];

  return (
    <div className="container mx-auto px-4 sm:px-6 py-12 max-w-4xl space-y-10">
      <div className="space-y-2">
        <h1 className="font-display text-3xl font-bold text-slate-900 dark:text-white tracking-tight">
          Help Center &amp; Safe Handover Guide
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
          How to recover lost belongings safely while keeping personal information private.
        </p>
      </div>

      <ol className="divide-y divide-slate-200 dark:divide-slate-800 border-t border-b border-slate-200 dark:border-slate-800">
        {steps.map((s) => (
          <li key={s.step} className="py-5 grid grid-cols-1 sm:grid-cols-12 gap-2 sm:gap-6">
            <span className="sm:col-span-2 font-mono text-xs font-semibold text-brandTeal-700 dark:text-brandTeal-400">
              {s.step}
            </span>
            <div className="sm:col-span-10 space-y-1">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">{s.title}</h2>
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">{s.desc}</p>
            </div>
          </li>
        ))}
      </ol>

      <div className="p-6 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 space-y-3">
        <div className="flex items-center gap-2 text-amber-900 dark:text-amber-200 font-bold text-sm">
          <AlertTriangle className="w-5 h-5 text-amber-700 dark:text-amber-400 shrink-0" />
          <span>Campus Safety Rules</span>
        </div>
        <ul className="space-y-2 text-xs text-amber-900/90 dark:text-amber-300 list-disc pl-5 leading-relaxed">
          <li>
            <strong>Always meet at a supervised campus desk:</strong> Complete handovers during daylight hours at your campus security office, library desk, or student center.
          </li>
          <li>
            <strong>Never send money:</strong> LostLink is free for students. Never pay fees or send transfers to recover lost property.
          </li>
          <li>
            <strong>Keep private credentials private:</strong> Never share device passcodes, bank details, or residential addresses in messages.
          </li>
        </ul>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4 pt-4 border-t border-slate-200 dark:border-slate-800">
        <span className="text-xs text-slate-600 dark:text-slate-400">
          Need assistance with a disputed claim or campus account?
        </span>
        <Link href="/contact">
          <Button type="button" size="sm" variant="outline" className="text-xs">
            Contact Support
          </Button>
        </Link>
      </div>
    </div>
  );
}
