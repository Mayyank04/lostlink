'use client';

import React, { useState, useEffect } from 'react';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { Input } from '@/components/ui/Input';
import { Textarea } from '@/components/ui/Textarea';
import { Select } from '@/components/ui/Select';
import { Button } from '@/components/ui/Button';
import { School, MapPin, Mail, Clock, CheckCircle2 } from 'lucide-react';

export default function ContactPage() {
  const { user, activeCollege, activeCampus } = useAuth();
  const { success, error } = useToast();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [category, setCategory] = useState<'GENERAL' | 'CUSTODY_HELP' | 'COLLEGE_ONBOARDING' | 'ABUSE_REPORT'>('GENERAL');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submittedRef, setSubmittedRef] = useState<string | null>(null);

  useEffect(() => {
    if (user) {
      setName((prev) => prev || user.name || '');
      setEmail((prev) => prev || user.email || '');
    }
  }, [user]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !email.trim() || !message.trim() || isSubmitting) return;

    setIsSubmitting(true);
    try {
      const res = await fetch('/api/support/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim().toLowerCase(),
          category,
          subject: subject.trim() || `${category.replace('_', ' ')} Inquiry`,
          message: message.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        error('Submission Failed', data.error || 'Could not send your support request.');
        return;
      }

      setSubmittedRef(data.referenceId || 'Recorded');
      success('Support Request Logged', 'Your inquiry has been recorded for campus support review.');
      setSubject('');
      setMessage('');
    } catch {
      error('Network Error', 'Unable to reach support services right now.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="container mx-auto px-4 sm:px-6 py-12 max-w-4xl space-y-8">
      <div className="space-y-2">
        <h1 className="font-display text-3xl font-bold text-slate-900 dark:text-white tracking-tight">
          Contact Support &amp; Campus Desk
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
          Reach platform support for account help, college onboarding inquiries, or custody escalations.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-12 gap-8">
        <div className="md:col-span-7">
          {submittedRef ? (
            <div className="rounded-2xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50/60 dark:bg-emerald-950/20 p-6 text-center space-y-3">
              <CheckCircle2 className="w-8 h-8 text-emerald-700 dark:text-emerald-400 mx-auto" />
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Inquiry Recorded
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                Your message has been logged in the LostLink support queue. Reference:{' '}
                <span className="font-mono font-semibold">{submittedRef}</span>
              </p>
              <Button type="button" size="sm" variant="outline" onClick={() => setSubmittedRef(null)}>
                Send Another Message
              </Button>
            </div>
          ) : (
            <form
              onSubmit={handleSubmit}
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 text-xs"
            >
              <Input
                label="Your Name *"
                placeholder="Full name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />

              <Input
                label="Email Address *"
                type="email"
                placeholder="you@university.edu"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />

              <Select
                label="Topic *"
                value={category}
                onChange={(e) =>
                  setCategory(
                    e.target.value as
                      | 'GENERAL'
                      | 'CUSTODY_HELP'
                      | 'COLLEGE_ONBOARDING'
                      | 'ABUSE_REPORT'
                  )
                }
              >
                <option value="GENERAL">General Student Support</option>
                <option value="CUSTODY_HELP">Claim or Handover Escalation</option>
                <option value="COLLEGE_ONBOARDING">Institution Onboarding Inquiry</option>
                <option value="ABUSE_REPORT">Report Suspicious Activity</option>
              </Select>

              <Input
                label="Subject / Report Reference"
                placeholder="e.g. Question about report reference LL-2026-1024"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
              />

              <Textarea
                label="Message *"
                placeholder="Describe your question or issue clearly..."
                rows={4}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                required
              />

              <Button
                type="submit"
                variant="primary"
                size="md"
                className="w-full text-xs font-semibold"
                isLoading={isSubmitting}
                disabled={isSubmitting}
              >
                Submit Support Inquiry
              </Button>
            </form>
          )}
        </div>

        <div className="md:col-span-5 space-y-4">
          <div className="p-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4 text-xs">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <School className="w-4 h-4 text-brandTeal-600" />
              {activeCollege?.id ? activeCollege.name : 'Campus Desk Guidance'}
            </h2>

            {activeCollege?.id && activeCampus ? (
              <div className="space-y-3 text-slate-600 dark:text-slate-400">
                <div className="flex items-start gap-2.5">
                  <MapPin className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold text-slate-800 dark:text-slate-200">
                      Custody Desk Location
                    </p>
                    <p>{activeCampus.lostFoundOffice?.room || 'Main Campus Security Desk'}</p>
                    {activeCampus.address && (
                      <p className="text-[11px] text-slate-500">{activeCampus.address}</p>
                    )}
                  </div>
                </div>

                {activeCampus.lostFoundOffice?.contactEmail && (
                  <div className="flex items-start gap-2.5">
                    <Mail className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-semibold text-slate-800 dark:text-slate-200">
                        Institutional Contact
                      </p>
                      <p className="text-brandTeal-700 dark:text-brandTeal-400 font-mono">
                        {activeCampus.lostFoundOffice.contactEmail}
                      </p>
                    </div>
                  </div>
                )}

                {activeCampus.lostFoundOffice?.operatingHours && (
                  <div className="flex items-start gap-2.5">
                    <Clock className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-semibold text-slate-800 dark:text-slate-200">
                        Desk Hours
                      </p>
                      <p>{activeCampus.lostFoundOffice.operatingHours}</p>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                Sign in with your verified university account to view your institution&apos;s designated campus security desk location and hours, or use the form to contact LostLink support directly.
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
