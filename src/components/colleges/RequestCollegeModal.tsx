'use client';

import React, { useState } from 'react';
import { Modal } from '@/components/ui/Modal';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/context/ToastContext';
import { useAuth } from '@/context/AuthContext';
import { School, Globe, MapPin, Building, Mail, Send, CheckCircle2 } from 'lucide-react';

interface RequestCollegeModalProps {
  isOpen: boolean;
  onClose: () => void;
  prefillName?: string;
}

export const RequestCollegeModal: React.FC<RequestCollegeModalProps> = ({
  isOpen,
  onClose,
  prefillName = '',
}) => {
  const { user } = useAuth();
  const { success, error } = useToast();

  const [collegeName, setCollegeName] = useState(prefillName);
  const [shortName, setShortName] = useState('');
  const [country, setCountry] = useState('India');
  const [state, setState] = useState('Uttar Pradesh');
  const [city, setCity] = useState('');
  const [website, setWebsite] = useState('');
  const [domain, setDomain] = useState('');
  const [applicantName, setApplicantName] = useState(user?.name || '');
  const [applicantEmail, setApplicantEmail] = useState(user?.email || '');
  const [notes, setNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submittedSuccess, setSubmittedSuccess] = useState(false);

  React.useEffect(() => {
    if (isOpen && prefillName) {
      setCollegeName((prev) => prev || prefillName);
    }
  }, [isOpen, prefillName]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    if (!collegeName.trim() || !country.trim() || !state.trim() || !city.trim() || !applicantEmail.trim() || !applicantName.trim()) {
      error('Validation Error', 'College name, country, state, city, your name and email are required');
      return;
    }

    if (domain && domain.includes('@')) {
      error('Invalid Domain', 'Domain must be without @ (e.g. iilm.edu)');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch('/api/colleges/request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          collegeName: collegeName.trim(),
          shortName: shortName.trim() || undefined,
          country: country.trim(),
          state: state.trim(),
          city: city.trim(),
          website: website.trim() || undefined,
          domain: domain.trim().toLowerCase() || undefined,
          applicantName: applicantName.trim(),
          applicantEmail: applicantEmail.trim().toLowerCase(),
          notes: notes.trim() || undefined,
        }),
      });

      const data = await res.json();
      if (res.status === 201 || data.success) {
        success('College Requested', `Request for "${collegeName}" submitted to platform administrators for verification!`);
        setSubmittedSuccess(true);
        setTimeout(() => {
          handleClose();
        }, 2200);
      } else if (data.alreadyPending) {
        success('Already Under Review', data.message);
        handleClose();
      } else {
        error('Request Failed', data.error || 'Failed to submit college request');
      }
    } catch (err: any) {
      error('Network Error', err.message || 'Could not communicate with server');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleClose = () => {
    setCollegeName('');
    setShortName('');
    setCity('');
    setWebsite('');
    setDomain('');
    setNotes('');
    setSubmittedSuccess(false);
    onClose();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={isSubmitting ? () => {} : handleClose}
      title="Request My College"
      description="Can't find your campus? Submit an institution onboarding request for platform verification."
      maxWidth="md"
    >
      {submittedSuccess ? (
        <div className="py-8 text-center space-y-3">
          <div className="w-12 h-12 rounded-full bg-[var(--ll-success-bg)] text-[var(--ll-success)] mx-auto flex items-center justify-center">
            <CheckCircle2 className="w-7 h-7" aria-hidden="true" />
          </div>
          <h3 className="font-display font-bold text-[16px] text-[var(--ll-ink)]">
            Request received
          </h3>
          <p className="text-[13px] text-[var(--ll-ink-muted)] max-w-sm mx-auto leading-relaxed">
            Our platform administrators verify all institutional requests to maintain a trusted campus lost-and-found directory. You will receive an update at <strong>{applicantEmail}</strong>.
          </p>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4 text-[13px]">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <Input
                label="College / University Name *"
                placeholder="e.g. Bennett University"
                value={collegeName}
                onChange={(e) => setCollegeName(e.target.value)}
                required
              />
            </div>
            <div>
              <Input
                label="Abbr / Short Name"
                placeholder="e.g. BU"
                value={shortName}
                onChange={(e) => setShortName(e.target.value)}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Input
              label="Country *"
              placeholder="e.g. India"
              value={country}
              onChange={(e) => setCountry(e.target.value)}
              required
            />
            <Input
              label="State / Region *"
              placeholder="e.g. Uttar Pradesh"
              value={state}
              onChange={(e) => setState(e.target.value)}
              required
            />
            <Input
              label="City *"
              placeholder="e.g. Greater Noida"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              required
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Official Website"
              placeholder="https://www.institution.edu"
              value={website}
              onChange={(e) => setWebsite(e.target.value)}
            />
            <div>
              <Input
                label="Approved Domain (Optional)"
                placeholder="e.g. institution.edu.in"
                value={domain}
                onChange={(e) => setDomain(e.target.value)}
              />
              <p className="text-[12px] text-[var(--ll-ink-subtle)] mt-1">
                Domain only, without &apos;@&apos;
              </p>
            </div>
          </div>

          <div className="border-t border-[var(--ll-border)] pt-3">
            <p className="font-semibold text-[var(--ll-ink)] mb-2">
              Your contact details (for verification updates)
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input
                label="Your Full Name *"
                placeholder="Full Name"
                value={applicantName}
                onChange={(e) => setApplicantName(e.target.value)}
                required
              />
              <Input
                label="Your University / Personal Email *"
                type="email"
                placeholder="student@institution.edu"
                value={applicantEmail}
                onChange={(e) => setApplicantEmail(e.target.value)}
                required
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="request-college-notes"
              className="block text-[var(--ll-ink)] font-medium mb-1.5"
            >
              Additional notes (optional)
            </label>
            <textarea
              id="request-college-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Knowledge Park campus, lost-and-found desk located in main library."
              rows={2}
              className="w-full py-2 px-3 text-[13px] rounded-xl border border-[var(--ll-border)] bg-[var(--ll-surface)] text-[var(--ll-ink)] focus:outline-none focus:ring-2 focus:ring-[var(--ll-ring)]"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-[var(--ll-border)]">
            <Button size="sm" variant="outline" type="button" onClick={handleClose} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button size="sm" variant="primary" type="submit" disabled={isSubmitting}>
              <Send className="w-3.5 h-3.5 mr-1" />
              {isSubmitting ? 'Submitting Request...' : 'Submit Request'}
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
};

