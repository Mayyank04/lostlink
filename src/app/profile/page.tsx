'use client';

import React, { useState, useEffect, useCallback, Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { useTheme, ThemePreference } from '@/context/ThemeContext';
import { useToast } from '@/context/ToastContext';
import { invalidateSyncTags } from '@/lib/sync/clientSync';
import { useCampusSync } from '@/hooks/useCampusSync';
import { PageContainer } from '@/components/ui/PageShell';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/Tabs';
import { Button, buttonVariants } from '@/components/ui/Button';
import { cn } from '@/lib/utils';
import { Input } from '@/components/ui/Input';
import { PasswordInput } from '@/components/ui/PasswordInput';
import { Select } from '@/components/ui/Select';
import { Modal } from '@/components/ui/Modal';
import { Badge } from '@/components/ui/Badge';
import { InlineNotice } from '@/components/feedback/InlineNotice';
import {
  School,
  ShieldCheck,
  Moon,
  Sun,
  Monitor,
  CheckCircle2,
  Trash2,
  LogOut,
  Download,
  KeyRound,
  Bell,
  Lock,
  User as UserIcon,
} from 'lucide-react';

interface NotificationPreferencesState {
  emailMatches: boolean;
  emailClaims: boolean;
  emailMessages: boolean;
  emailHandovers: boolean;
  emailMembership: boolean;
}

const VALID_TABS = new Set(['profile', 'security', 'settings', 'privacy']);

function ProfileContent() {
  const searchParams = useSearchParams();
  const { user, activeCollege, activeCampus, refreshUser, logout } = useAuth();
  const { preference, setTheme } = useTheme();
  const { success, error } = useToast();

  const passwordChangeRequiredParam = searchParams.get('passwordChangeRequired') === '1';
  const requestedTab = searchParams.get('tab') || '';
  const [activeTab, setActiveTab] = useState<string>(() => {
    if (passwordChangeRequiredParam) return 'security';
    if (VALID_TABS.has(requestedTab)) return requestedTab;
    return 'profile';
  });

  useEffect(() => {
    if (passwordChangeRequiredParam) {
      setActiveTab('security');
    } else if (VALID_TABS.has(requestedTab)) {
      setActiveTab(requestedTab);
    }
  }, [requestedTab, passwordChangeRequiredParam]);

  // Account & Academic Profile State
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [course, setCourse] = useState('');
  const [department, setDepartment] = useState('');
  const [batch, setBatch] = useState('');
  const [currentYear, setCurrentYear] = useState('1');
  const [section, setSection] = useState('');
  const [studentIdNumber, setStudentIdNumber] = useState('');
  const [isSavingProfile, setIsSavingProfile] = useState(false);

  // Account capability flags fetched from GET /api/users/me
  const [hasPassword, setHasPassword] = useState(true);
  const [mustChangePassword, setMustChangePassword] = useState(passwordChangeRequiredParam);
  const [avatarFailed, setAvatarFailed] = useState(false);

  useEffect(() => {
    setAvatarFailed(false);
  }, [user?.avatarUrl]);

  // Password Change State
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [isSavingPassword, setIsSavingPassword] = useState(false);

  // TOTP MFA State
  const [mfaSetupData, setMfaSetupData] = useState<{ secret: string; otpauthUrl: string } | null>(
    null
  );
  const [mfaCode, setMfaCode] = useState('');
  const [mfaRecoveryCodes, setMfaRecoveryCodes] = useState<string[] | null>(null);
  const [mfaDisablePassword, setMfaDisablePassword] = useState('');
  const [mfaDisableCode, setMfaDisableCode] = useState('');
  const [mfaBusy, setMfaBusy] = useState(false);

  // Persisted Notification Preferences State
  const [notifPrefs, setNotifPrefs] = useState<NotificationPreferencesState>({
    emailMatches: true,
    emailClaims: true,
    emailMessages: true,
    emailHandovers: true,
    emailMembership: true,
  });
  const [loadingNotifPrefs, setLoadingNotifPrefs] = useState(true);
  const [savingNotifKey, setSavingNotifKey] = useState<string | null>(null);

  // Optional Browser Web Push State
  const [pushSupported, setPushSupported] = useState(false);
  const [iosNeedsHomeScreenForPush, setIosNeedsHomeScreenForPush] = useState(false);
  const [pushSubscribed, setPushSubscribed] = useState(false);
  const [pushVapidKey, setPushVapidKey] = useState<string | null>(null);
  const [pushBusy, setPushBusy] = useState(false);

  // Data export & Re-authenticated Deletion State
  const [isExporting, setIsExporting] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteConfirmEmail, setDeleteConfirmEmail] = useState('');
  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    if (user) {
      setName(user.name || '');
      setPhone(user.studentProfile?.phoneNumber || user.phone || '');
      setCourse(user.studentProfile?.course || '');
      setDepartment(user.studentProfile?.department || user.department || '');
      setBatch(user.studentProfile?.batch || '');
      setCurrentYear(String(user.studentProfile?.currentYear || 1));
      setSection(user.studentProfile?.section || '');
      setStudentIdNumber(user.studentProfile?.studentIdNumber || user.studentIdNumber || '');
    }
  }, [user]);

  const loadAccountMetadata = useCallback(async (options?: { silent?: boolean }) => {
    try {
      const [meRes, prefRes] = await Promise.all([
        fetch('/api/users/me', { cache: 'no-store' }).catch(() => null),
        fetch('/api/notifications/preferences', { cache: 'no-store' }).catch(() => null),
      ]);

      if (meRes && meRes.ok) {
        const data = await meRes.json().catch(() => null);
        if (data?.user) {
          setHasPassword(Boolean(data.user.hasPassword));
          if (data.user.mustChangePassword) {
            setMustChangePassword(true);
            setActiveTab('security');
          }
        }
      }

      if (prefRes && prefRes.ok) {
        const data = await prefRes.json().catch(() => null);
        if (data?.preferences) {
          setNotifPrefs({
            emailMatches: Boolean(data.preferences.emailMatches),
            emailClaims: Boolean(data.preferences.emailClaims),
            emailMessages: Boolean(data.preferences.emailMessages),
            emailHandovers: Boolean(data.preferences.emailHandovers),
            emailMembership: data.preferences.emailMembership ?? true,
          });
        }
      }
    } finally {
      if (!options?.silent) {
        setLoadingNotifPrefs(false);
      }
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void loadAccountMetadata();

    if (typeof window !== 'undefined') {
      const ua = window.navigator.userAgent;
      const isIos = /iPhone|iPad|iPod/i.test(ua);
      const isStandalone =
        window.matchMedia('(display-mode: standalone)').matches ||
        (window.navigator as Navigator & { standalone?: boolean }).standalone === true;

      if ('Notification' in window && 'serviceWorker' in navigator && 'PushManager' in window) {
        setPushSupported(true);
        setIosNeedsHomeScreenForPush(false);
        fetch('/api/notifications/push', { cache: 'no-store' })
          .then((r) => (r.ok ? r.json() : null))
          .then((data) => {
            if (!cancelled && data) {
              setPushSubscribed(Boolean(data.subscribed));
              setPushVapidKey(typeof data.vapidPublicKey === 'string' ? data.vapidPublicKey : null);
            }
          })
          .catch(() => {});
      } else if (isIos && !isStandalone) {
        setIosNeedsHomeScreenForPush(true);
      }
    }

    return () => {
      cancelled = true;
    };
  }, [loadAccountMetadata]);

  useCampusSync({
    tags: ['profile', 'notifications', 'membership', 'auth'],
    enabled: Boolean(user),
    pauseWhen: isSavingProfile || isSavingPassword || Boolean(savingNotifKey) || mfaBusy || deleteModalOpen,
    onSync: async () => {
      await Promise.all([refreshUser(), loadAccountMetadata({ silent: true })]);
    },
  });

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || name.trim().length < 2) {
      error('Invalid name', 'Full name must be at least 2 characters.');
      return;
    }

    setIsSavingProfile(true);
    try {
      const res = await fetch('/api/users/me', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          phone: phone.trim() || null,
          course: course.trim() || null,
          department: department.trim() || null,
          batch: batch.trim() || null,
          currentYear: Number(currentYear) || 1,
          section: section.trim() || null,
          studentIdNumber: studentIdNumber.trim() || null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        error('Update failed', data.error || 'Could not save profile changes.');
        return;
      }

      invalidateSyncTags(['profile', 'auth']);
      await refreshUser();
      success('Profile saved', 'Your account and academic details have been updated.');
    } catch {
      error('Network error', 'Unable to save profile updates right now.');
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 8) {
      error('Password too short', 'Choose a password with at least 8 characters.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      error('Passwords do not match', 'Re-enter your new password carefully.');
      return;
    }

    setIsSavingPassword(true);
    try {
      const res = await fetch('/api/users/me/password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(hasPassword ? { currentPassword } : {}),
          newPassword,
          confirmPassword: confirmNewPassword,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        error('Password update failed', data.error || 'Please check your current password.');
        return;
      }

      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      setHasPassword(true);
      setMustChangePassword(false);
      await refreshUser();
      success('Password updated', data.message || 'Your password has been updated.');
    } catch {
      error('Network error', 'Unable to update password right now.');
    } finally {
      setIsSavingPassword(false);
    }
  };

  const handleToggleNotifPref = async (key: keyof NotificationPreferencesState) => {
    const nextValue = !notifPrefs[key];
    setSavingNotifKey(key);
    setNotifPrefs((prev) => ({ ...prev, [key]: nextValue }));
    try {
      const res = await fetch('/api/notifications/preferences', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ [key]: nextValue }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setNotifPrefs((prev) => ({ ...prev, [key]: !nextValue }));
        error('Could not save preference', data.error || 'Please try again.');
        return;
      }
      invalidateSyncTags(['notifications']);
      success('Preference saved', 'Notification preference updated.');
    } catch {
      setNotifPrefs((prev) => ({ ...prev, [key]: !nextValue }));
      error('Network error', 'Unable to update notification preferences.');
    } finally {
      setSavingNotifKey(null);
    }
  };

  const handleStartMfaSetup = async () => {
    setMfaBusy(true);
    try {
      const res = await fetch('/api/auth/mfa/setup', { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        error('MFA setup failed', data.error || 'Could not start authenticator setup.');
        return;
      }
      setMfaSetupData({ secret: data.secret, otpauthUrl: data.otpauthUri || data.otpauthUrl || '' });
      setMfaRecoveryCodes(Array.isArray(data.recoveryCodes) ? data.recoveryCodes : null);
    } catch {
      error('Network error', 'Could not reach MFA setup endpoint.');
    } finally {
      setMfaBusy(false);
    }
  };

  const handleVerifyMfaSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mfaCode.trim()) return;
    setMfaBusy(true);
    try {
      const res = await fetch('/api/auth/mfa/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: mfaCode.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        error('Verification failed', data.error || 'Invalid authenticator code.');
        return;
      }
      setMfaSetupData(null);
      setMfaCode('');
      await refreshUser();
      success('Two-factor enabled', 'Authenticator app verification is now active.');
    } catch {
      error('Network error', 'Unable to verify authenticator code.');
    } finally {
      setMfaBusy(false);
    }
  };

  const handleDisableMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mfaDisablePassword || !mfaDisableCode.trim()) return;
    setMfaBusy(true);
    try {
      const res = await fetch('/api/auth/mfa/disable', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          password: mfaDisablePassword,
          code: mfaDisableCode.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        error('Could not disable MFA', data.error || 'Check your password and current code.');
        return;
      }
      setMfaDisablePassword('');
      setMfaDisableCode('');
      setMfaRecoveryCodes(null);
      await refreshUser();
      success('Two-factor disabled', 'Authenticator app verification has been turned off.');
    } catch {
      error('Network error', 'Unable to update MFA settings.');
    } finally {
      setMfaBusy(false);
    }
  };

  const handleToggleWebPush = async () => {
    if (!pushSupported) return;
    setPushBusy(true);
    try {
      const reg = await navigator.serviceWorker.ready;
      if (pushSubscribed) {
        const existing = await reg.pushManager.getSubscription();
        const endpoint = existing?.endpoint;
        if (existing) await existing.unsubscribe();
        await fetch('/api/notifications/push', {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(endpoint ? { endpoint } : {}),
        });
        setPushSubscribed(false);
        success('Browser alerts disabled', 'In-app notifications remain active.');
      } else {
        const perm = await Notification.requestPermission();
        if (perm !== 'granted') {
          error('Permission declined', 'Browser notifications remain turned off.');
          return;
        }
        if (!pushVapidKey) {
          error(
            'Web push not configured',
            'Browser push alerts require server VAPID keys. In-app notifications remain active.'
          );
          return;
        }
        const padding = '='.repeat((4 - (pushVapidKey.length % 4)) % 4);
        const base64 = (pushVapidKey + padding).replace(/-/g, '+').replace(/_/g, '/');
        const rawData = window.atob(base64);
        const applicationServerKey = Uint8Array.from(rawData, (char) => char.charCodeAt(0));

        const subscription = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey,
        });
        const json = subscription.toJSON();
        const res = await fetch('/api/notifications/push', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ endpoint: json.endpoint, keys: json.keys }),
        });
        if (!res.ok) {
          error('Subscription failed', 'Could not save browser push subscription.');
          return;
        }
        setPushSubscribed(true);
        success('Browser alerts enabled', 'You will receive generic match and handover alerts.');
      }
    } catch {
      error('Push unavailable', 'Browser push alerts are unavailable on this device.');
    } finally {
      setPushBusy(false);
    }
  };

  const handleExportData = async () => {
    setIsExporting(true);
    try {
      const res = await fetch('/api/users/me/export', { cache: 'no-store' });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        error('Export failed', errData.error || 'Could not export your account data.');
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `lostlink-data-export-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      success('Data export ready', 'Your LostLink JSON export has been downloaded.');
    } catch {
      error('Network error', 'Unable to download your data export right now.');
    } finally {
      setIsExporting(false);
    }
  };

  const handleDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (deleteConfirmText.trim() !== 'DELETE') {
      error('Confirmation required', 'Type DELETE in capital letters to confirm.');
      return;
    }
    setIsDeleting(true);
    try {
      const res = await fetch('/api/users/me', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          confirm: 'DELETE',
          ...(hasPassword
            ? { currentPassword: deletePassword }
            : { confirmEmail: deleteConfirmEmail.trim() }),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        error('Deletion failed', data.error || 'Could not delete your account.');
        return;
      }

      success('Account deleted', 'Your sessions have been revoked and personal data removed.');
      setDeleteModalOpen(false);
      await logout({ redirectTo: '/' });
    } catch {
      error('Network error', 'Unable to process account deletion right now.');
    } finally {
      setIsDeleting(false);
    }
  };

  const themeOptions: Array<{
    value: ThemePreference;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { value: 'light', label: 'Light', icon: Sun },
    { value: 'dark', label: 'Dark', icon: Moon },
    { value: 'system', label: 'System', icon: Monitor },
  ];

  const notifItems: Array<{
    key: keyof NotificationPreferencesState;
    title: string;
    description: string;
  }> = [
    {
      key: 'emailMatches',
      title: 'Potential match alerts',
      description: 'Email updates when a campus listing aligns closely with your report.',
    },
    {
      key: 'emailClaims',
      title: 'Ownership claim updates',
      description: 'Notifications when a claim is submitted, approved, or declined.',
    },
    {
      key: 'emailMessages',
      title: 'Direct campus messages',
      description: 'Alerts when a verified member sends a message about a listing.',
    },
    {
      key: 'emailHandovers',
      title: 'Handover & pickup updates',
      description: 'Handover verification reminders and completion confirmations.',
    },
    {
      key: 'emailMembership',
      title: 'Membership status updates',
      description: 'Notifications when campus administrators verify or update your membership.',
    },
  ];

  return (
    <PageContainer size="default" className="py-6 sm:py-8 space-y-6">
      {/* Header Card */}
      <div className="rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] p-6 sm:p-7 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-5">
        <div className="flex items-center gap-4 min-w-0">
          <div className="w-16 h-16 rounded-2xl bg-[#163D30] text-[#DAF69A] flex items-center justify-center font-display font-extrabold text-[26px] overflow-hidden shrink-0">
            {user?.avatarUrl && !avatarFailed ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={user.avatarUrl}
                alt={user.name}
                loading="lazy"
                decoding="async"
                onError={() => setAvatarFailed(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              user?.name?.charAt(0).toUpperCase() || 'U'
            )}
          </div>

          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-display text-[24px] font-extrabold text-[var(--ll-ink)] tracking-[-0.02em] truncate">
                {user?.name || 'Account profile'}
              </h1>
              {user?.isVerified && (
                <Badge variant="success">
                  <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                  Verified member
                </Badge>
              )}
            </div>
            <p className="text-[13.5px] text-[var(--ll-ink-muted)] truncate">{user?.email}</p>
            {activeCollege?.name && (
              <p className="text-[13px] font-medium text-[#163D30] dark:text-[#DAF69A] flex items-center gap-1.5">
                <School className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">{activeCollege.name}</span>
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto">
          <Link
            href="/dashboard"
            className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'flex-1 sm:flex-none')}
          >
            Dashboard
          </Link>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => void logout()}
            className="text-[var(--ll-danger)] hover:bg-[var(--ll-danger-bg)]"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            Sign out
          </Button>
        </div>
      </div>

      {mustChangePassword && (
        <InlineNotice tone="warning" title="Password change required">
          Your account requires a new password before continuing normal campus operations. Set a fresh password below.
        </InlineNotice>
      )}

      {/* Tabbed Profile & Settings */}
      <Tabs value={activeTab} onValueChange={setActiveTab} variant="segmented">
        <TabsList aria-label="Account sections">
          <TabsTrigger value="profile">Profile &amp; campus</TabsTrigger>
          <TabsTrigger value="security">Security &amp; sign-in</TabsTrigger>
          <TabsTrigger value="settings">Notifications &amp; appearance</TabsTrigger>
          <TabsTrigger value="privacy">Privacy &amp; data</TabsTrigger>
        </TabsList>

        {/* TAB 1: PROFILE & ACADEMIC INFO */}
        <TabsContent value="profile" className="mt-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <form
              onSubmit={handleSaveProfile}
              className="lg:col-span-7 rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] p-6 space-y-4"
            >
              <div className="flex items-center gap-2 pb-2 border-b border-[var(--ll-border)]">
                <UserIcon className="w-4 h-4 text-[#163D30] dark:text-[#DAF69A]" aria-hidden="true" />
                <h2 className="font-display text-[17px] font-bold text-[var(--ll-ink)]">
                  Student &amp; contact details
                </h2>
              </div>

              <Input
                label="Full name *"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />

              <Input
                label="Verified email address"
                value={user?.email || ''}
                disabled
                helperText="Bound to your verified campus membership."
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Input
                  label="Course / program"
                  placeholder="e.g. B.Tech CSE, MBA, BBA"
                  value={course}
                  onChange={(e) => setCourse(e.target.value)}
                />
                <Input
                  label="Department / school"
                  placeholder="e.g. School of Computer Science"
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <Input
                  label="Batch"
                  placeholder="e.g. 2024-2028"
                  value={batch}
                  onChange={(e) => setBatch(e.target.value)}
                />
                <Select
                  label="Current year"
                  value={currentYear}
                  onChange={(e) => setCurrentYear(e.target.value)}
                >
                  <option value="1">Year 1</option>
                  <option value="2">Year 2</option>
                  <option value="3">Year 3</option>
                  <option value="4">Year 4</option>
                  <option value="5">Year 5</option>
                </Select>
                <Input
                  label="Section (optional)"
                  placeholder="e.g. CSE-A"
                  value={section}
                  onChange={(e) => setSection(e.target.value)}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Input
                  label="Enrollment / Student ID (optional)"
                  placeholder="e.g. IILM24CSE041"
                  value={studentIdNumber}
                  onChange={(e) => setStudentIdNumber(e.target.value)}
                />
                <Input
                  label="Contact phone (campus desk only)"
                  placeholder="Optional phone number"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </div>

              <p className="text-[12.5px] text-[var(--ll-ink-muted)]">
                Your phone number and student ID are never displayed on public lost-and-found listings.
              </p>

              <div className="pt-2">
                <Button type="submit" size="md" variant="primary" isLoading={isSavingProfile}>
                  Save profile changes
                </Button>
              </div>
            </form>

            <div className="lg:col-span-5 space-y-6">
              <div className="rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] p-6 space-y-4">
                <div className="flex items-center gap-2 pb-2 border-b border-[var(--ll-border)]">
                  <School className="w-4 h-4 text-[#163D30] dark:text-[#DAF69A]" aria-hidden="true" />
                  <h2 className="font-display text-[17px] font-bold text-[var(--ll-ink)]">
                    Institutional membership
                  </h2>
                </div>

                <dl className="space-y-3 text-[13.5px]">
                  <div>
                    <dt className="text-[12px] text-[var(--ll-ink-muted)]">Institution</dt>
                    <dd className="font-semibold text-[var(--ll-ink)] mt-0.5">
                      {activeCollege?.name || 'Not assigned'}
                    </dd>
                  </div>
                  {activeCampus?.name && (
                    <div>
                      <dt className="text-[12px] text-[var(--ll-ink-muted)]">Primary campus</dt>
                      <dd className="font-medium text-[var(--ll-ink)] mt-0.5">{activeCampus.name}</dd>
                    </div>
                  )}
                  <div>
                    <dt className="text-[12px] text-[var(--ll-ink-muted)]">Membership status</dt>
                    <dd className="mt-1">
                      <Badge variant={user?.membershipStatus === 'PENDING' ? 'warning' : 'success'}>
                        {user?.membershipStatus || 'VERIFIED'}
                      </Badge>
                    </dd>
                  </div>
                </dl>

                {activeCampus?.lostFoundOffice?.room && (
                  <div className="p-3.5 rounded-xl bg-[var(--ll-bg)] border border-[var(--ll-border)] space-y-1 text-[13px]">
                    <p className="font-semibold text-[var(--ll-ink)]">Campus custody desk</p>
                    <p className="text-[var(--ll-ink-muted)]">{activeCampus.lostFoundOffice.room}</p>
                    {activeCampus.lostFoundOffice.contactEmail && (
                      <p className="font-mono text-[12px] text-[#163D30] dark:text-[#DAF69A]">
                        {activeCampus.lostFoundOffice.contactEmail}
                      </p>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        </TabsContent>

        {/* TAB 2: SECURITY & SIGN-IN */}
        <TabsContent value="security" className="mt-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Password Management */}
            <form
              onSubmit={handleChangePassword}
              className="lg:col-span-6 rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] p-6 space-y-4"
            >
              <div className="flex items-center gap-2 pb-2 border-b border-[var(--ll-border)]">
                <Lock className="w-4 h-4 text-[#163D30] dark:text-[#DAF69A]" aria-hidden="true" />
                <h2 className="font-display text-[17px] font-bold text-[var(--ll-ink)]">
                  {hasPassword ? 'Change password' : 'Set account password'}
                </h2>
              </div>

              <p className="text-[13.5px] text-[var(--ll-ink-muted)] leading-relaxed">
                {hasPassword
                  ? 'Updating your password automatically signs out all other active devices.'
                  : 'Add a password so you can sign in with email and password as well as verification codes.'}
              </p>

              {hasPassword && (
                <PasswordInput
                  label="Current password *"
                  autoComplete="current-password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  required
                />
              )}

              <PasswordInput
                label="New password *"
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                helperText="Minimum 8 characters. Avoid reusing campus portal passwords."
                required
              />

              <PasswordInput
                label="Confirm new password *"
                autoComplete="new-password"
                value={confirmNewPassword}
                onChange={(e) => setConfirmNewPassword(e.target.value)}
                required
              />

              <div className="pt-1">
                <Button type="submit" size="md" variant="primary" isLoading={isSavingPassword}>
                  {hasPassword ? 'Update password' : 'Set password'}
                </Button>
              </div>
            </form>

            {/* TOTP Authenticator App */}
            <div className="lg:col-span-6 rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] p-6 space-y-4">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--ll-border)]">
                <div className="flex items-center gap-2">
                  <KeyRound className="w-4 h-4 text-[#163D30] dark:text-[#DAF69A]" aria-hidden="true" />
                  <h2 className="font-display text-[17px] font-bold text-[var(--ll-ink)]">
                    Authenticator app (2FA)
                  </h2>
                </div>
                <Badge variant={user?.mfaEnabled ? 'success' : 'secondary'}>
                  {user?.mfaEnabled ? 'Enabled' : 'Off'}
                </Badge>
              </div>

              <p className="text-[13.5px] text-[var(--ll-ink-muted)] leading-relaxed">
                Add RFC 6238 TOTP codes from Google Authenticator, Apple Passwords, Authy, or 1Password. Required for campus administrators and moderators.
              </p>

              {mfaRecoveryCodes && mfaRecoveryCodes.length > 0 && (
                <div className="p-4 rounded-xl bg-[var(--ll-warning-bg)] border border-[var(--ll-warning-border)] space-y-2.5">
                  <p className="text-[13px] font-semibold text-[var(--ll-ink)]">
                    Save these single-use recovery codes now (shown only once):
                  </p>
                  <div className="grid grid-cols-2 gap-2 font-mono text-[12px] text-[var(--ll-ink)] tabular-nums">
                    {mfaRecoveryCodes.map((code) => (
                      <span
                        key={code}
                        className="px-2.5 py-1.5 rounded-lg bg-[var(--ll-surface)] border border-[var(--ll-border)] text-center"
                      >
                        {code}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {!user?.mfaEnabled && !mfaSetupData && (
                <Button
                  type="button"
                  size="md"
                  variant="outline"
                  onClick={() => void handleStartMfaSetup()}
                  isLoading={mfaBusy}
                >
                  Set up authenticator app
                </Button>
              )}

              {mfaSetupData && (
                <form onSubmit={handleVerifyMfaSetup} className="space-y-4 pt-2 border-t border-[var(--ll-border)]">
                  <div className="p-3.5 rounded-xl bg-[var(--ll-bg)] border border-[var(--ll-border)] space-y-1.5">
                    <p className="text-[13px] font-semibold text-[var(--ll-ink)]">
                      1. Enter this setup key into your authenticator app
                    </p>
                    <p className="font-mono text-[13px] break-all select-all text-[#163D30] dark:text-[#DAF69A]">
                      {mfaSetupData.secret}
                    </p>
                  </div>
                  <Input
                    label="2. Enter the 6-digit code from your app *"
                    placeholder="123456"
                    inputMode="numeric"
                    value={mfaCode}
                    onChange={(e) => setMfaCode(e.target.value.replace(/[^0-9]/g, '').slice(0, 6))}
                    required
                  />
                  <div className="flex gap-2">
                    <Button type="submit" size="sm" variant="primary" isLoading={mfaBusy}>
                      Verify &amp; enable
                    </Button>
                    <Button type="button" size="sm" variant="ghost" onClick={() => setMfaSetupData(null)}>
                      Cancel
                    </Button>
                  </div>
                </form>
              )}

              {user?.mfaEnabled && (
                <form onSubmit={handleDisableMfa} className="space-y-4 pt-2 border-t border-[var(--ll-border)]">
                  <p className="text-[13.5px] font-semibold text-[var(--ll-ink)]">
                    Turn off two-factor authentication
                  </p>
                  <PasswordInput
                    label="Account password *"
                    value={mfaDisablePassword}
                    onChange={(e) => setMfaDisablePassword(e.target.value)}
                    required
                  />
                  <Input
                    label="Current 6-digit or recovery code *"
                    value={mfaDisableCode}
                    onChange={(e) => setMfaDisableCode(e.target.value)}
                    required
                  />
                  <Button type="submit" size="sm" variant="outline" isLoading={mfaBusy}>
                    Disable authenticator app
                  </Button>
                </form>
              )}
            </div>
          </div>
        </TabsContent>

        {/* TAB 3: NOTIFICATIONS & APPEARANCE (SETTINGS) */}
        <TabsContent value="settings" className="mt-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Persisted Notification Preferences */}
            <div className="lg:col-span-7 rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] p-6 space-y-5">
              <div className="flex items-center gap-2 pb-2 border-b border-[var(--ll-border)]">
                <Bell className="w-4 h-4 text-[#163D30] dark:text-[#DAF69A]" aria-hidden="true" />
                <h2 className="font-display text-[17px] font-bold text-[var(--ll-ink)]">
                  Notification preferences
                </h2>
              </div>

              <div className="divide-y divide-[var(--ll-border)]">
                {notifItems.map((item) => {
                  const enabled = notifPrefs[item.key];
                  return (
                    <div
                      key={item.key}
                      className="py-3.5 first:pt-0 last:pb-0 flex items-center justify-between gap-4"
                    >
                      <div className="min-w-0">
                        <p className="text-[14px] font-semibold text-[var(--ll-ink)]">
                          {item.title}
                        </p>
                        <p className="text-[13px] text-[var(--ll-ink-muted)] mt-0.5">
                          {item.description}
                        </p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={enabled}
                        aria-label={item.title}
                        disabled={loadingNotifPrefs || savingNotifKey === item.key}
                        onClick={() => void handleToggleNotifPref(item.key)}
                        className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors ${
                          enabled
                            ? 'bg-[#163D30] border-[#163D30] dark:bg-[#DAF69A] dark:border-[#DAF69A]'
                            : 'bg-[var(--ll-surface-subtle)] border-[var(--ll-border-strong)]'
                        }`}
                      >
                        <span
                          className={`inline-block h-5 w-5 rounded-full transition-transform ${
                            enabled
                              ? 'translate-x-6 bg-white dark:bg-[#102F25]'
                              : 'translate-x-1 bg-[var(--ll-ink-muted)]'
                          }`}
                        />
                      </button>
                    </div>
                  );
                })}
              </div>

              {pushSupported ? (
                <div className="pt-4 border-t border-[var(--ll-border)] flex items-center justify-between gap-4">
                  <div>
                    <p className="text-[14px] font-semibold text-[var(--ll-ink)]">
                      Browser push alerts (optional)
                    </p>
                    <p className="text-[13px] text-[var(--ll-ink-muted)] mt-0.5">
                      Generic alerts on this device. Private proof details and message text are never shown on lock screens.
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => void handleToggleWebPush()}
                    isLoading={pushBusy}
                    className="shrink-0"
                  >
                    {pushSubscribed ? 'Disable' : 'Enable'}
                  </Button>
                </div>
              ) : iosNeedsHomeScreenForPush ? (
                <div className="pt-4 border-t border-[var(--ll-border)]">
                  <p className="text-[14px] font-semibold text-[var(--ll-ink)]">
                    Browser push alerts on iPhone and iPad
                  </p>
                  <p className="text-[13px] text-[var(--ll-ink-muted)] mt-0.5">
                    Add LostLink to your Home Screen from Safari Share to enable web push notifications on iOS 16.4+. Email and in-app alerts already work in Safari.
                  </p>
                </div>
              ) : null}
            </div>

            {/* Appearance Theme Picker */}
            <div className="lg:col-span-5 space-y-6">
              <div className="rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] p-6 space-y-4">
                <h2 className="font-display text-[17px] font-bold text-[var(--ll-ink)] pb-2 border-b border-[var(--ll-border)]">
                  Appearance
                </h2>
                <p className="text-[13.5px] text-[var(--ll-ink-muted)]">
                  Choose how LostLink looks on this browser. System follows your device theme automatically.
                </p>

                <div className="grid grid-cols-3 gap-2.5" role="radiogroup" aria-label="Color theme">
                  {themeOptions.map((opt) => {
                    const Icon = opt.icon;
                    const active = preference === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => setTheme(opt.value)}
                        className={`min-h-[76px] p-3 rounded-xl border flex flex-col items-center justify-center gap-2 text-[13px] font-semibold transition-colors ${
                          active
                            ? 'border-[#163D30] bg-[#163D30] text-white dark:border-[#DAF69A] dark:bg-[#DAF69A] dark:text-[#102F25]'
                            : 'border-[var(--ll-border)] bg-[var(--ll-bg)] text-[var(--ll-ink)] hover:border-[var(--ll-border-strong)]'
                        }`}
                      >
                        <Icon className="w-4 h-4" aria-hidden="true" />
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </TabsContent>

        {/* TAB 4: PRIVACY & ACCOUNT DATA */}
        <TabsContent value="privacy" className="mt-6">
          <div className="rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] p-6 space-y-5 divide-y divide-[var(--ll-border)]">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="text-[15px] font-bold text-[var(--ll-ink)]">
                  Encrypted ownership evidence
                </h2>
                <p className="text-[13.5px] text-[var(--ll-ink-muted)] mt-0.5">
                  Serial snippets, private clues, and proof images are encrypted at rest and never published in campus search.
                </p>
              </div>
              <Badge variant="success" className="shrink-0 w-fit">
                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                Protected
              </Badge>
            </div>

            <div className="pt-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="text-[15px] font-bold text-[var(--ll-ink)]">
                  Export my personal data (JSON)
                </h2>
                <p className="text-[13.5px] text-[var(--ll-ink-muted)] mt-0.5">
                  Download your profile, reports, claims, notifications, and message history in a portable JSON file.
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => void handleExportData()}
                isLoading={isExporting}
                className="shrink-0 w-fit"
              >
                <Download className="w-4 h-4" aria-hidden="true" />
                Export JSON
              </Button>
            </div>

            <div className="pt-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="text-[15px] font-bold text-[var(--ll-danger)]">
                  Delete account permanently
                </h2>
                <p className="text-[13.5px] text-[var(--ll-ink-muted)] mt-0.5">
                  Revokes all sessions, removes your uploaded media files, and permanently deletes your account after password verification.
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                variant="destructive"
                onClick={() => setDeleteModalOpen(true)}
                className="shrink-0 w-fit"
              >
                <Trash2 className="w-4 h-4" aria-hidden="true" />
                Delete account
              </Button>
            </div>
          </div>
        </TabsContent>
      </Tabs>

      {/* Re-Authenticated Account Deletion Modal (M-12) */}
      <Modal
        isOpen={deleteModalOpen}
        onClose={() => {
          setDeleteModalOpen(false);
          setDeleteConfirmText('');
          setDeletePassword('');
          setDeleteConfirmEmail('');
        }}
        title="Delete your LostLink account?"
        description="This permanently deletes your profile, active sessions, and uploaded media files. This action cannot be undone."
        maxWidth="md"
      >
        <form onSubmit={handleDeleteAccount} className="space-y-4">
          {hasPassword ? (
            <PasswordInput
              label="Current password *"
              autoComplete="current-password"
              value={deletePassword}
              onChange={(e) => setDeletePassword(e.target.value)}
              required
            />
          ) : (
            <Input
              label={`Confirm your registered email (${user?.email || ''}) *`}
              type="email"
              value={deleteConfirmEmail}
              onChange={(e) => setDeleteConfirmEmail(e.target.value)}
              required
            />
          )}

          <Input
            label='Type "DELETE" to confirm *'
            placeholder="DELETE"
            value={deleteConfirmText}
            onChange={(e) => setDeleteConfirmText(e.target.value)}
            required
          />

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setDeleteModalOpen(false)}
              disabled={isDeleting}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              size="sm"
              variant="destructive"
              isLoading={isDeleting}
              disabled={deleteConfirmText.trim() !== 'DELETE'}
            >
              Permanently delete
            </Button>
          </div>
        </form>
      </Modal>
    </PageContainer>
  );
}

export default function ProfilePage() {
  return (
    <Suspense
      fallback={
        <PageContainer size="default" className="py-8">
          <div className="h-44 rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] animate-pulse" />
        </PageContainer>
      }
    >
      <ProfileContent />
    </Suspense>
  );
}
