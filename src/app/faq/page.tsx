'use client';

import React, { useState, useMemo } from 'react';
import Link from 'next/link';
import { PageContainer } from '@/components/ui/PageShell';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/Tabs';
import { ChevronDown, ArrowRight } from 'lucide-react';

type FaqCategory = 'all' | 'verification' | 'reporting' | 'claims' | 'privacy';

interface FaqEntry {
  id: string;
  category: Exclude<FaqCategory, 'all'>;
  question: string;
  answer: React.ReactNode;
}

const FAQ_TABS: { id: FaqCategory; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'verification', label: 'Verification' },
  { id: 'reporting', label: 'Reporting' },
  { id: 'claims', label: 'Claims & handovers' },
  { id: 'privacy', label: 'Privacy' },
];

const FAQ_ITEMS: FaqEntry[] = [
  {
    id: 'no-university-email',
    category: 'verification',
    question: 'What if I do not have a university-issued email address yet?',
    answer: (
      <>
        On the{' '}
        <Link href="/register" className="font-semibold text-[#163D30] dark:text-[#DAF69A] underline">
          registration page
        </Link>
        , choose <strong>No University Email</strong>, enter your personal email and official
        Student Enrollment Number, and verify your email with the six-digit code. After you complete
        your student profile, a campus administrator reviews your enrollment number before activating
        campus access.
      </>
    ),
  },
  {
    id: 'otp-expiry',
    category: 'verification',
    question: 'How long is my six-digit email verification code valid?',
    answer:
      'Verification codes expire after 5 minutes and work only once for the exact email and purpose requested. If a code expires or does not arrive, wait for the 60-second cooldown and request a fresh code from the verification screen.',
  },
  {
    id: 'matching-engine',
    category: 'reporting',
    question: 'How does LostLink match lost and found reports?',
    answer: (
      <>
        LostLink scores active lost and found reports inside your university across seven weighted
        criteria (category, item name, description keywords, campus location, date window, brand,
        and color) totaling 100 points. Scoring runs locally without external AI APIs. You can
        inspect the exact weights in the{' '}
        <Link
          href="/help#matching"
          className="font-semibold text-[#163D30] dark:text-[#DAF69A] underline"
        >
          matching transparency guide
        </Link>
        .
      </>
    ),
  },
  {
    id: 'report-without-photo',
    category: 'reporting',
    question: 'Can I report a lost or found item without a photograph?',
    answer:
      'Yes. Photographs are optional for both lost and found reports. Clear details about the item category, color, brand, approximate time, and campus area are enough to create a report and generate match alerts.',
  },
  {
    id: 'private-ownership-proof',
    category: 'claims',
    question: 'How does private ownership verification prevent false claims?',
    answer:
      'Distinctive details such as serial number endings, lock-screen notes, hidden markings, or purchase receipts are stored in encrypted form and excluded from public listings and match summaries. Claimants must supply those identifying clues independently before the finder or campus staff approves release.',
  },
  {
    id: 'handover-pin',
    category: 'claims',
    question: 'How does the six-digit handover code work at pickup?',
    answer:
      'After a claim is approved, the claimant receives a single-use, expiring six-digit handover code. Meet at an approved campus security desk or lost-and-found office, inspect the item first, and share the code with the finder or desk officer to close custody and mark the item returned.',
  },
  {
    id: 'self-approval',
    category: 'claims',
    question: 'Can someone claim their own report or approve their own handover?',
    answer:
      'No. LostLink blocks self-claims, blocks claimants from approving their own claims, and requires the finder or authorized campus staff to verify the six-digit handover code.',
  },
  {
    id: 'campus-isolation',
    category: 'privacy',
    question: 'Can outside visitors or students from other colleges see my reports?',
    answer:
      'No. Public visitors see only the landing page and help guides. All real student reports, claims, and conversations stay private to verified members of your university and are excluded from public search engine indexing.',
  },
  {
    id: 'photo-exif',
    category: 'privacy',
    question: 'Are GPS coordinates removed from uploaded item photos?',
    answer:
      'Yes. Photos uploaded through LostLink are resized and re-encoded before upload, stripping camera EXIF and GPS location metadata. Still, always cover full ID numbers or payment card numbers before photographing a found wallet or card.',
  },
  {
    id: 'free-for-students',
    category: 'privacy',
    question: 'Is LostLink free to use?',
    answer:
      'Yes. LostLink is completely free for students. Never pay money or transfer funds to retrieve a lost item, and report any fee request through the support page immediately.',
  },
];

export default function FAQPage() {
  const [activeCategory, setActiveCategory] = useState<FaqCategory>('all');
  const [openId, setOpenId] = useState<string | null>(FAQ_ITEMS[0].id);

  const visibleFaqs = useMemo(
    () =>
      activeCategory === 'all'
        ? FAQ_ITEMS
        : FAQ_ITEMS.filter((item) => item.category === activeCategory),
    [activeCategory]
  );

  return (
    <div className="bg-[var(--ll-bg)] text-[var(--ll-ink)]">
      <PageContainer size="narrow" className="py-12 sm:py-16 space-y-8">
        <header className="space-y-3">
          <h1 className="font-display text-[32px] sm:text-[42px] font-extrabold text-[var(--ll-ink)] tracking-[-0.028em] leading-[1.1]">
            Frequently asked questions
          </h1>
          <p className="text-[16px] text-[var(--ll-ink-muted)] max-w-[58ch] leading-relaxed">
            Clear answers about campus verification, reporting items, private claims, and supervised desk handovers.
          </p>
        </header>

        <Tabs
          value={activeCategory}
          onValueChange={(nextId) => {
            const nextCat = nextId as FaqCategory;
            setActiveCategory(nextCat);
            const firstMatch =
              nextCat === 'all'
                ? FAQ_ITEMS[0]
                : FAQ_ITEMS.find((item) => item.category === nextCat);
            setOpenId(firstMatch ? firstMatch.id : null);
          }}
          variant="underline"
        >
          <TabsList label="Filter questions by topic">
            {FAQ_TABS.map((tab) => (
              <TabsTrigger key={tab.id} value={tab.id}>
                {tab.label}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>

        <div className="divide-y divide-[var(--ll-border)] border-t border-b border-[var(--ll-border)]">
          {visibleFaqs.map((faq) => {
            const isOpen = openId === faq.id;
            const panelId = `faq-panel-${faq.id}`;
            const buttonId = `faq-trigger-${faq.id}`;
            return (
              <div key={faq.id}>
                <h2 className="m-0">
                  <button
                    id={buttonId}
                    type="button"
                    aria-expanded={isOpen}
                    aria-controls={panelId}
                    onClick={() => setOpenId(isOpen ? null : faq.id)}
                    className="w-full min-h-[54px] py-4 text-left flex items-center justify-between gap-4 text-[15.5px] font-semibold text-[var(--ll-ink)] hover:text-[#163D30] dark:hover:text-[#DAF69A] transition-colors"
                  >
                    <span>{faq.question}</span>
                    <ChevronDown
                      className={`w-4 h-4 text-[var(--ll-ink-subtle)] shrink-0 transition-transform duration-200 ${
                        isOpen ? 'rotate-180 text-[#163D30] dark:text-[#DAF69A]' : ''
                      }`}
                      aria-hidden="true"
                    />
                  </button>
                </h2>

                {isOpen && (
                  <div
                    id={panelId}
                    role="region"
                    aria-labelledby={buttonId}
                    className="pb-5 text-[15px] text-[var(--ll-ink-muted)] leading-[1.65] max-w-[66ch]"
                  >
                    {faq.answer}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="rounded-2xl bg-[var(--ll-surface)] border border-[var(--ll-border)] p-6 sm:p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
          <div className="space-y-1">
            <h2 className="font-display text-[18px] font-bold text-[var(--ll-ink)]">
              Still have a question?
            </h2>
            <p className="text-[14px] text-[var(--ll-ink-muted)] leading-relaxed">
              Send a message to campus support for account verification, claim disputes, or desk guidance.
            </p>
          </div>
          <Link
            href="/contact"
            className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-5 py-2.5 rounded-xl bg-[#163D30] hover:bg-[#102F25] text-white dark:bg-[#DAF69A] dark:hover:bg-[#E7FCA8] dark:text-[#102F25] text-[14px] font-semibold transition-colors shrink-0"
          >
            Contact support
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </Link>
        </div>
      </PageContainer>
    </div>
  );
}
