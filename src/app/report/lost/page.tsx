'use client';

import React from 'react';
import Link from 'next/link';
import { MultiStepReportForm } from '@/components/reports/MultiStepReportForm';
import { PageContainer } from '@/components/ui/PageShell';
import { useAuth } from '@/context/AuthContext';
import { ArrowLeft, ShieldCheck } from 'lucide-react';

export default function ReportLostPage() {
  const { activeCollege } = useAuth();

  return (
    <PageContainer size="narrow" className="py-6 sm:py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-1.5 text-[13.5px] font-semibold text-[var(--ll-ink-muted)] hover:text-[var(--ll-ink)] transition-colors"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          Back to dashboard
        </Link>
        <span className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-[#163D30] dark:text-[#DAF69A]">
          <ShieldCheck className="w-4 h-4" aria-hidden="true" />
          {activeCollege.shortName || activeCollege.name || 'Verified Campus'}
        </span>
      </div>

      <div className="space-y-1.5">
        <h1 className="font-display text-[28px] sm:text-[32px] font-extrabold text-[var(--ll-ink)] tracking-[-0.025em]">
          Report a lost item
        </h1>
        <p className="text-[14.5px] text-[var(--ll-ink-muted)] leading-relaxed">
          Share what went missing so verified students on campus can help spot it and LostLink can alert you to matching found reports.
        </p>
      </div>

      <MultiStepReportForm reportType="lost" />
    </PageContainer>
  );
}
