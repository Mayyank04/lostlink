'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { PageContainer } from '@/components/ui/PageShell';
import { Input } from '@/components/ui/Input';
import { Textarea } from '@/components/ui/Textarea';
import { Select } from '@/components/ui/Select';
import { Button } from '@/components/ui/Button';
import { InlineNotice } from '@/components/feedback/InlineNotice';
import { TurnstileWidget } from '@/components/security/TurnstileWidget';
import { School, MapPin, Mail, Clock, CheckCircle2, ShieldAlert } from 'lucide-react';

const TOPIC_OPTIONS = [
  { value: 'ACCOUNT_VERIFICATION', label: 'Account or membership verification' },
  { value: 'CUSTODY_HELP', label: 'Claim or campus handover escalation' },
  { value: 'GENERAL_SUPPORT', label: 'General student support' },
  { value: 'PRIVACY_REQUEST', label: 'Privacy or data deletion inquiry' },
  { value: 'ABUSE_REPORT', label: 'Report suspicious activity or misuse' },
  { value: 'INSTITUTION_INQUIRY', label: 'Campus administration inquiry' },
] as const;

export default function ContactPage() {
  const { user, activeCollege, activeCampus } = useAuth();
  const { success, error } = useToast();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [topic, setTopic] = useState<string>('ACCOUNT_VERIFICATION');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [turnstileToken, setTurnstileToken] = useState('');
  const [turnstileResetNonce, setTurnstileResetNonce] = useState(0);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submittedRef, setSubmittedRef] = useState<string | null>(null);

  const turnstileEnabled = Boolean(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim());
  const institutionName =
    activeCollege?.id && activeCollege.name
      ? activeCollege.name
      : 'IILM University, Greater Noida';

  useEffect(() => {
    if (user) {
      setName((prev) => prev || user.name || '');
      setEmail((prev) => prev || user.email || '');
    }
  }, [user]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (name.trim().length < 2) {
      setFormError('Please enter your full name.');
      return;
    }
    if (!email.trim().includes('@')) {
      setFormError('Please enter a valid email address.');
      return;
    }
    if (message.trim().length < 10) {
      setFormError('Please describe your question in at least 10 characters.');
      return;
    }
    if (turnstileEnabled && !turnstileToken) {
      setFormError('Please complete the human verification check before submitting.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch('/api/support/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim().toLowerCase(),
          topic,
          subject: subject.trim() || undefined,
          collegeName: institutionName,
          message: message.trim(),
          turnstileToken: turnstileToken || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = data.error || 'Could not record your support request right now.';
        setFormError(msg);
        error('Submission failed', msg);
        if (turnstileEnabled) setTurnstileResetNonce((n) => n + 1);
        return;
      }

      const refId = data.ticketId || data.referenceId || 'Logged';
      setSubmittedRef(refId);
      success('Inquiry recorded', 'Your message has been logged for support review.');
      setSubject('');
      setMessage('');
    } catch {
      const msg = 'Unable to reach support services right now. Check your connection and retry.';
      setFormError(msg);
      error('Network error', msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="bg-[var(--ll-bg)] text-[var(--ll-ink)]">
      <PageContainer className="py-12 sm:py-16 space-y-10">
        <header className="space-y-3 max-w-[60ch]">
          <h1 className="font-display text-[32px] sm:text-[42px] font-extrabold text-[var(--ll-ink)] tracking-[-0.028em] leading-[1.1]">
            Contact support and campus desk guidance
          </h1>
          <p className="text-[16px] text-[var(--ll-ink-muted)] leading-relaxed">
            Reach out for student verification help, claim escalations, privacy requests, or campus administration questions.
          </p>
        </header>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
          {/* Left: Real Support Form */}
          <div className="lg:col-span-7">
            {submittedRef ? (
              <div className="rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] p-7 sm:p-9 space-y-5">
                <div className="w-12 h-12 rounded-2xl bg-[var(--ll-success-bg)] text-[var(--ll-success)] flex items-center justify-center">
                  <CheckCircle2 className="w-6 h-6" aria-hidden="true" />
                </div>
                <div className="space-y-2">
                  <h2 className="font-display text-[22px] font-bold text-[var(--ll-ink)]">
                    Support inquiry recorded
                  </h2>
                  <p className="text-[15px] text-[var(--ll-ink-muted)] leading-relaxed">
                    Your message has been saved in the LostLink support queue. Keep the reference
                    number below if you need to follow up with campus staff.
                  </p>
                </div>

                <div className="p-4 rounded-xl bg-[var(--ll-surface-subtle)] border border-[var(--ll-border)] flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[13px] font-medium text-[var(--ll-ink-muted)]">
                    Reference ID
                  </span>
                  <code className="font-mono text-[14px] font-semibold text-[var(--ll-ink)]">
                    {submittedRef}
                  </code>
                </div>

                <div className="flex flex-wrap gap-3 pt-1">
                  <Button
                    type="button"
                    variant="outline"
                    size="md"
                    onClick={() => setSubmittedRef(null)}
                  >
                    Send another message
                  </Button>
                  <Link
                    href="/help"
                    className="inline-flex items-center justify-center min-h-[44px] px-4 py-2 rounded-xl text-[14px] font-semibold text-[#163D30] dark:text-[#DAF69A] hover:underline"
                  >
                    Return to Help Center
                  </Link>
                </div>
              </div>
            ) : (
              <form
                onSubmit={handleSubmit}
                noValidate
                className="rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] p-6 sm:p-8 space-y-5"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <Input
                    label="Full name *"
                    placeholder="Your name"
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                      if (formError) setFormError(null);
                    }}
                    required
                    autoComplete="name"
                  />

                  <Input
                    label="Email address *"
                    type="email"
                    placeholder="you@example.com"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (formError) setFormError(null);
                    }}
                    required
                    autoComplete="email"
                  />
                </div>

                <Select
                  label="Topic *"
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                >
                  {TOPIC_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </Select>

                <Input
                  label="Subject or report reference (Optional)"
                  placeholder="Example: Question about membership review or a found item"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                />

                <Textarea
                  label="Message *"
                  placeholder="Share clear details about your question or issue (at least 10 characters)..."
                  rows={5}
                  value={message}
                  onChange={(e) => {
                    setMessage(e.target.value);
                    if (formError) setFormError(null);
                  }}
                  helperText="Do not include account passwords, full payment card numbers, or OTP codes."
                  required
                />

                {turnstileEnabled && (
                  <TurnstileWidget
                    resetNonce={turnstileResetNonce}
                    onVerify={setTurnstileToken}
                  />
                )}

                {formError && (
                  <InlineNotice tone="danger" title="Could not submit inquiry">
                    {formError}
                  </InlineNotice>
                )}

                <Button
                  type="submit"
                  variant="primary"
                  size="lg"
                  className="w-full"
                  isLoading={isSubmitting}
                  disabled={isSubmitting}
                >
                  Submit support inquiry
                </Button>
              </form>
            )}
          </div>

          {/* Right: Honest Campus Desk & Urgent Guidance */}
          <aside className="lg:col-span-5 space-y-5">
            <div className="rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] p-6 space-y-4">
              <div className="flex items-center gap-2.5 font-display text-[17px] font-bold text-[var(--ll-ink)]">
                <School
                  className="w-5 h-5 text-[#163D30] dark:text-[#DAF69A] shrink-0"
                  aria-hidden="true"
                />
                <h2>{institutionName}</h2>
              </div>

              {activeCollege?.id && activeCampus ? (
                <dl className="space-y-4 text-[14px] text-[var(--ll-ink-muted)]">
                  <div className="flex items-start gap-2.5">
                    <MapPin className="w-4 h-4 text-[var(--ll-ink-subtle)] shrink-0 mt-1" aria-hidden="true" />
                    <div>
                      <dt className="font-semibold text-[var(--ll-ink)]">Designated custody desk</dt>
                      <dd>{activeCampus.lostFoundOffice?.room || 'Configured campus security desk'}</dd>
                      {activeCampus.address && (
                        <dd className="text-[13px] text-[var(--ll-ink-subtle)] mt-0.5">
                          {activeCampus.address}
                        </dd>
                      )}
                    </div>
                  </div>

                  {activeCampus.lostFoundOffice?.contactEmail && (
                    <div className="flex items-start gap-2.5">
                      <Mail className="w-4 h-4 text-[var(--ll-ink-subtle)] shrink-0 mt-1" aria-hidden="true" />
                      <div>
                        <dt className="font-semibold text-[var(--ll-ink)]">Campus contact</dt>
                        <dd className="font-mono text-[13px] text-[#163D30] dark:text-[#DAF69A]">
                          {activeCampus.lostFoundOffice.contactEmail}
                        </dd>
                      </div>
                    </div>
                  )}

                  {activeCampus.lostFoundOffice?.operatingHours && (
                    <div className="flex items-start gap-2.5">
                      <Clock className="w-4 h-4 text-[var(--ll-ink-subtle)] shrink-0 mt-1" aria-hidden="true" />
                      <div>
                        <dt className="font-semibold text-[var(--ll-ink)]">Desk hours</dt>
                        <dd>{activeCampus.lostFoundOffice.operatingHours}</dd>
                      </div>
                    </div>
                  )}
                </dl>
              ) : (
                <p className="text-[14.5px] text-[var(--ll-ink-muted)] leading-relaxed">
                  Sign in with your verified campus account to view your institution&apos;s
                  configured desk locations and hours, or submit the form beside this panel to
                  reach the LostLink support team.
                </p>
              )}
            </div>

            <div className="rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface-subtle)] p-6 space-y-3">
              <div className="flex items-center gap-2 font-display text-[15px] font-bold text-[var(--ll-ink)]">
                <ShieldAlert
                  className="w-4 h-4 text-[var(--ll-warning)] shrink-0"
                  aria-hidden="true"
                />
                <h3>Found an ID card, wallet, phone, or suspicious item?</h3>
              </div>
              <p className="text-[14px] text-[var(--ll-ink-muted)] leading-relaxed">
                For wallets, government or student ID cards, keys, and electronics, hand the item
                directly to a staffed campus security desk right away rather than waiting for an
                online reply. For anything hazardous or unattended in a suspicious way, do not
                touch it and alert campus security immediately.
              </p>
              <div className="pt-1 flex flex-wrap gap-x-4 gap-y-2 text-[13.5px] font-semibold">
                <Link href="/help" className="text-[#163D30] dark:text-[#DAF69A] hover:underline">
                  Safe handover guide
                </Link>
                <Link href="/faq" className="text-[var(--ll-ink-muted)] hover:text-[var(--ll-ink)]">
                  Browse FAQ
                </Link>
              </div>
            </div>
          </aside>
        </div>
      </PageContainer>
    </div>
  );
}
