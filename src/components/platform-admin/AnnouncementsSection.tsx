'use client';

import React, { useState, useEffect } from 'react';
import { Megaphone, Send } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { InlineNotice } from '@/components/feedback/InlineNotice';
import { useToast } from '@/context/ToastContext';

export function AnnouncementsSection() {
  const { success, error } = useToast();
  const [announcement, setAnnouncement] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    let active = true;
    fetch('/api/platform-admin/settings', { cache: 'no-store' })
      .then((res) => res.json())
      .then((data) => {
        if (active && typeof data.settings?.platformAnnouncement === 'string') {
          setAnnouncement(data.settings.platformAnnouncement);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      const res = await fetch('/api/platform-admin/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          settings: { platformAnnouncement: announcement.trim() },
        }),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        success(
          announcement.trim() ? 'Announcement published' : 'Announcement cleared',
          announcement.trim()
            ? 'The notice banner is now active across student dashboards.'
            : 'The system banner has been removed.'
        );
      } else {
        error('Publish failed', data.error || 'Could not update announcement.');
      }
    } catch (err: unknown) {
      error('Network error', err instanceof Error ? err.message : 'Request failed');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-[22px] font-extrabold text-[var(--ll-ink)] tracking-[-0.02em] flex items-center gap-2">
          <Megaphone className="w-5 h-5 text-[#163D30] dark:text-[#DAF69A]" aria-hidden="true" />
          Campus notices &amp; announcements
        </h1>
        <p className="text-[13.5px] text-[var(--ll-ink-muted)] mt-0.5">
          Publish calm operational banners (such as modified desk hours or scheduled maintenance) to student dashboards.
        </p>
      </div>

      {announcement.trim() && (
        <div className="space-y-1.5">
          <p className="text-[12.5px] font-semibold text-[var(--ll-ink-muted)]">Live student preview</p>
          <InlineNotice tone="info" title="Campus notice">
            {announcement.trim()}
          </InlineNotice>
        </div>
      )}

      <form
        onSubmit={handleBroadcast}
        className="p-6 rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] space-y-4"
      >
        <div className="space-y-1.5">
          <label
            htmlFor="broadcast-banner-text"
            className="block text-[13.5px] font-semibold text-[var(--ll-ink)]"
          >
            Notice message
          </label>
          <textarea
            id="broadcast-banner-text"
            rows={4}
            disabled={isLoading}
            placeholder="e.g. IILM Greater Noida security desk handover hours are 9:00 AM – 5:30 PM during exam week."
            value={announcement}
            onChange={(e) => setAnnouncement(e.target.value)}
            className="w-full p-3 text-[13.5px] rounded-xl border border-[var(--ll-border)] bg-[var(--ll-surface)] text-[var(--ll-ink)]"
          />
          <p className="text-[12.5px] text-[var(--ll-ink-muted)]">
            Clear the text and save to remove the active banner.
          </p>
        </div>

        <div className="flex items-center justify-end gap-2 pt-3 border-t border-[var(--ll-border)]">
          <Button type="button" size="sm" variant="outline" onClick={() => setAnnouncement('')}>
            Clear text
          </Button>
          <Button type="submit" size="sm" variant="primary" isLoading={isSaving}>
            <Send className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />
            Save announcement
          </Button>
        </div>
      </form>
    </div>
  );
}
