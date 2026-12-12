'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/Button';
import { ChevronDown, ChevronUp } from 'lucide-react';

export default function FAQPage() {
  const [openIdx, setOpenIdx] = useState<number | null>(0);

  const faqs = [
    {
      q: 'How does LostLink match lost and found reports without paid AI APIs?',
      a: 'LostLink runs a deterministic 100-point scoring engine inside your institution. Candidate pairs are scored across category (25%), title and keyword overlap (25%), color (15%), campus building proximity (15%), brand (10%), and time window (10%). Every score breakdown is explainable and never uses external generative AI services.',
    },
    {
      q: 'How does private ownership proof protect against false claims?',
      a: 'Sensitive details—such as serial number endings, lock-screen notes, engravings, or uploaded purchase receipts—are stored in encrypted escrow and excluded from public listings and match summaries. Claimants must supply those identifying traits independently before the finder or campus staff approves release.',
    },
    {
      q: 'How does the 6-digit handover verification code work?',
      a: 'Once a claim is approved, the verified claimant generates a single-use, time-limited 6-digit code. During physical pickup at a campus security desk, the claimant inspects their item and provides that code to the finder or desk officer to finalize custody and mark the report returned.',
    },
    {
      q: 'Can students from another college view my reports?',
      a: 'No. LostLink enforces strict server-side multi-college tenant isolation. Verified students can only view and claim reports belonging to their own approved institution.',
    },
    {
      q: 'What if my college does not issue student email addresses?',
      a: 'On the Registration page, select "No College Email?" to choose your participating institution and submit your official Student ID. Your college administrator reviews and approves your membership before campus access is enabled.',
    },
    {
      q: 'Can a finder approve their own claim or self-confirm a handover?',
      a: 'No. The platform prevents self-claims, prevents claimants from approving their own claims, and requires the finder or an authorized campus administrator to verify the claimant’s single-use handover code.',
    },
  ];

  return (
    <div className="container mx-auto px-4 sm:px-6 py-12 max-w-3xl space-y-8">
      <div className="space-y-2">
        <h1 className="font-display text-3xl font-bold text-slate-900 dark:text-white tracking-tight">
          Frequently Asked Questions
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Answers about institutional verification, deterministic matching, ownership escrow, and handovers.
        </p>
      </div>

      <div className="divide-y divide-slate-200 dark:divide-slate-800 border-t border-b border-slate-200 dark:border-slate-800">
        {faqs.map((faq, idx) => {
          const isOpen = openIdx === idx;
          return (
            <div key={idx} className="bg-transparent">
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => setOpenIdx(isOpen ? null : idx)}
                className="w-full py-4 text-left flex items-center justify-between gap-4 text-sm font-semibold text-slate-900 dark:text-white hover:text-brandTeal-700 dark:hover:text-brandTeal-400 transition-colors"
              >
                <span>{faq.q}</span>
                {isOpen ? (
                  <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
                )}
              </button>

              {isOpen && (
                <div className="pb-4 text-sm text-slate-600 dark:text-slate-400 leading-relaxed max-w-[68ch]">
                  {faq.a}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            Still have questions?
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Reach out to campus support or submit an institutional onboarding request.
          </p>
        </div>
        <Link href="/contact" className="shrink-0">
          <Button type="button" size="sm" variant="primary" className="text-xs">
            Contact Support
          </Button>
        </Link>
      </div>
    </div>
  );
}
