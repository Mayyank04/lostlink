'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { Settings, Save, RefreshCw, Shield, Bell } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { AdminReauthModal } from '@/components/admin/AdminReauthModal';
import { useToast } from '@/context/ToastContext';

interface SettingsMap {
  maintenanceMode: string;
  openRegistration: string;
  requireEmailDomainMatch: string;
  maxClaimsPerStudent: string;
  defaultMatchThreshold: string;
  supportEmail: string;
  platformAnnouncement: string;
  [key: string]: string;
}

const INITIAL_SETTINGS: SettingsMap = {
  maintenanceMode: 'false',
  openRegistration: 'true',
  requireEmailDomainMatch: 'true',
  maxClaimsPerStudent: '5',
  defaultMatchThreshold: '55',
  supportEmail: 'support@lostlink.cv',
  platformAnnouncement: '',
};

export function SettingsSection({ mfaEnabled = false }: { mfaEnabled?: boolean }) {
  const { success, error } = useToast();
  const [settings, setSettings] = useState<SettingsMap>(INITIAL_SETTINGS);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [reauthOpen, setReauthOpen] = useState(false);

  const loadSettings = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await fetch('/api/platform-admin/settings', { cache: 'no-store' });
      const data = await res.json();
      if (res.ok && data.success && data.settings) {
        setSettings({ ...INITIAL_SETTINGS, ...data.settings });
      } else {
        error('Error loading settings', data.error || 'Request failed');
      }
    } catch (err: unknown) {
      error('Network error', err instanceof Error ? err.message : 'Request failed');
    } finally {
      setIsLoading(false);
    }
  }, [error]);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  const executeSave = async () => {
    const threshold = Number(settings.defaultMatchThreshold);
    if (!Number.isInteger(threshold) || threshold < 25 || threshold > 95) {
      error(
        'Invalid match threshold',
        'Default match confidence threshold must be a whole percentage between 25 and 95.'
      );
      return;
    }

    const maxClaims = Number(settings.maxClaimsPerStudent);
    if (!Number.isInteger(maxClaims) || maxClaims < 1 || maxClaims > 25) {
      error('Invalid claim limit', 'Max active claims per student must be between 1 and 25.');
      return;
    }

    setIsSaving(true);
    try {
      const res = await fetch('/api/platform-admin/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          settings: {
            ...settings,
            defaultMatchThreshold: String(threshold),
            maxClaimsPerStudent: String(maxClaims),
          },
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (res.status === 403 && data.code === 'REAUTH_REQUIRED') {
        setReauthOpen(true);
        return;
      }

      if (res.ok && data.success) {
        success('Platform settings saved', data.message || 'Settings updated.');
        if (data.settings) {
          setSettings({ ...INITIAL_SETTINGS, ...data.settings });
        }
      } else {
        error('Save failed', data.error || 'Could not update platform settings.');
      }
    } catch (err: unknown) {
      error('Network error', err instanceof Error ? err.message : 'Request failed');
    } finally {
      setIsSaving(false);
    }
  };

  const updateKey = (key: keyof SettingsMap, value: string) => {
    setSettings((prev) => ({ ...prev, [key]: value }));
  };

  const renderSwitch = (
    id: string,
    key: 'maintenanceMode' | 'openRegistration' | 'requireEmailDomainMatch',
    label: string,
    description: string
  ) => {
    const checked = settings[key] === 'true';
    return (
      <div className="p-4 rounded-xl bg-[var(--ll-surface-subtle)]/70 border border-[var(--ll-border)] flex items-center justify-between gap-4">
        <div className="min-w-0">
          <label htmlFor={id} className="block text-[14px] font-semibold text-[var(--ll-ink)]">
            {label}
          </label>
          <p className="text-[12.5px] text-[var(--ll-ink-muted)] mt-0.5">{description}</p>
        </div>
        <button
          id={id}
          type="button"
          role="switch"
          aria-checked={checked}
          onClick={() => updateKey(key, checked ? 'false' : 'true')}
          className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ll-ring)] ${
            checked
              ? 'bg-[#163D30] dark:bg-[#DAF69A]'
              : 'bg-[var(--ll-border-strong)]'
          }`}
        >
          <span
            className={`inline-block h-5 w-5 rounded-full transition-transform ${
              checked
                ? 'translate-x-6 bg-white dark:bg-[#102F25]'
                : 'translate-x-1 bg-white dark:bg-[#111713]'
            }`}
          />
        </button>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-[22px] font-extrabold text-[var(--ll-ink)] tracking-[-0.02em] flex items-center gap-2">
            <Settings className="w-5 h-5 text-[#163D30] dark:text-[#DAF69A]" aria-hidden="true" />
            Platform configuration
          </h1>
          <p className="text-[13.5px] text-[var(--ll-ink-muted)] mt-0.5">
            Runtime maintenance mode, registration policies, matching threshold, and student notice banners.
          </p>
        </div>
        <Button type="button" size="sm" variant="outline" onClick={() => void loadSettings()}>
          <RefreshCw className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />
          Reload
        </Button>
      </div>

      {isLoading ? (
        <div className="p-8 text-center text-[13.5px] text-[var(--ll-ink-muted)] rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)]">
          Loading platform settings...
        </div>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void executeSave();
          }}
          className="space-y-6"
        >
          <div className="p-6 rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] space-y-4">
            <h2 className="font-display text-[15.5px] font-bold text-[var(--ll-ink)] flex items-center gap-2 pb-2.5 border-b border-[var(--ll-border)]">
              <Shield className="w-4 h-4 text-[#163D30] dark:text-[#DAF69A]" aria-hidden="true" />
              Access &amp; safety controls
            </h2>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {renderSwitch(
                'setting-maintenance-mode',
                'maintenanceMode',
                'Maintenance mode',
                'Pauses student writes (registrations, reports, claims, messages) while keeping admin consoles active.'
              )}
              {renderSwitch(
                'setting-open-registration',
                'openRegistration',
                'Open student registration',
                'Allows eligible students to submit new accounts across active institutions.'
              )}
              {renderSwitch(
                'setting-domain-match',
                'requireEmailDomainMatch',
                'Enforce domain verification',
                'Requires verified institutional domains for automatic membership approval.'
              )}

              <div className="p-4 rounded-xl bg-[var(--ll-surface-subtle)]/70 border border-[var(--ll-border)] space-y-1.5">
                <Input
                  id="setting-max-claims"
                  type="number"
                  min={1}
                  max={25}
                  label="Max active claims per student (1–25)"
                  value={settings.maxClaimsPerStudent}
                  onChange={(e) => updateKey('maxClaimsPerStudent', e.target.value)}
                />
              </div>
            </div>
          </div>

          <div className="p-6 rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] space-y-4">
            <h2 className="font-display text-[15.5px] font-bold text-[var(--ll-ink)] flex items-center gap-2 pb-2.5 border-b border-[var(--ll-border)]">
              <Bell className="w-4 h-4 text-[#163D30] dark:text-[#DAF69A]" aria-hidden="true" />
              Matching &amp; support configuration
            </h2>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Input
                id="setting-support-email"
                type="email"
                label="Official support email"
                placeholder="support@lostlink.cv"
                value={settings.supportEmail}
                onChange={(e) => updateKey('supportEmail', e.target.value)}
              />

              <Input
                id="setting-match-threshold"
                type="number"
                min={25}
                max={95}
                label="Default match confidence threshold (25–95%)"
                helperText="Minimum deterministic score (percentage) before a lost/found pair is surfaced as a match."
                value={settings.defaultMatchThreshold}
                onChange={(e) => updateKey('defaultMatchThreshold', e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="setting-announcement"
                className="block text-[13px] font-medium text-[var(--ll-ink)]"
              >
                Platform-wide student banner notice
              </label>
              <textarea
                id="setting-announcement"
                rows={3}
                placeholder="Optional calm notice shown at the top of student dashboards (leave blank to hide)..."
                value={settings.platformAnnouncement}
                onChange={(e) => updateKey('platformAnnouncement', e.target.value)}
                className="w-full p-3 text-[13.5px] rounded-xl border border-[var(--ll-border)] bg-[var(--ll-surface)] text-[var(--ll-ink)]"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <Button type="submit" size="md" variant="primary" isLoading={isSaving}>
              <Save className="w-4 h-4 mr-1.5" aria-hidden="true" />
              Save platform settings
            </Button>
          </div>
        </form>
      )}

      <AdminReauthModal
        isOpen={reauthOpen}
        onClose={() => setReauthOpen(false)}
        onVerified={executeSave}
        mfaEnabled={mfaEnabled}
        actionDescription="enable platform-wide maintenance mode"
      />
    </div>
  );
}
