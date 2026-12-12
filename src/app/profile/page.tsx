'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/context/ThemeContext';
import { useToast } from '@/context/ToastContext';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import {
  School,
  ShieldCheck,
  Moon,
  Sun,
  CheckCircle2,
  Trash2,
  LogOut,
} from 'lucide-react';

export default function ProfilePage() {
  const { user, activeCollege, activeCampus, refreshUser, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { success, error } = useToast();

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [department, setDepartment] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    if (user) {
      setName(user.name || '');
      setPhone(user.phone || '');
      setDepartment(user.department || '');
    }
  }, [user]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || name.trim().length < 2) {
      error('Invalid Name', 'Name must be at least 2 characters.');
      return;
    }

    setIsSaving(true);
    try {
      const res = await fetch('/api/users/me', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          phone: phone.trim() || null,
          department: department.trim() || null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        error('Update Failed', data.error || 'Could not save profile changes.');
        return;
      }

      await refreshUser();
      success('Profile Saved', 'Your account contact details were updated.');
    } catch {
      error('Network Error', 'Unable to save profile updates right now.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteAccount = async () => {
    setIsDeleting(true);
    try {
      const res = await fetch('/api/users/me', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirm: 'DELETE' }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        error('Deletion Failed', data.error || 'Could not deactivate your account.');
        return;
      }

      success('Account Deactivated', 'Your sessions have been revoked and personal identifiers scrubbed.');
      setDeleteDialogOpen(false);
      await logout({ redirectTo: '/' });
    } catch {
      error('Network Error', 'Unable to process account deletion right now.');
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="container mx-auto px-4 sm:px-6 py-8 max-w-4xl space-y-8">
      {/* Profile Header */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 flex flex-col sm:flex-row items-center gap-6">
        <div className="w-20 h-20 rounded-2xl bg-brandTeal-700 text-white flex items-center justify-center font-display font-extrabold text-3xl overflow-hidden shrink-0">
          {user?.avatarUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={user.avatarUrl} alt={user.name} className="w-full h-full object-cover" />
          ) : (
            user?.name?.charAt(0).toUpperCase() || 'U'
          )}
        </div>

        <div className="space-y-1 text-center sm:text-left flex-1 min-w-0">
          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
            <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white truncate">
              {user?.name || 'Account Profile'}
            </h1>
            {user?.isVerified && (
              <span className="px-2.5 py-0.5 rounded-md text-xs font-semibold bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900 inline-flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5" /> Verified
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500">{user?.email}</p>
          <div className="pt-1.5 flex flex-wrap items-center justify-center sm:justify-start gap-2.5 text-xs text-slate-600 dark:text-slate-300">
            {activeCollege?.id && (
              <span className="flex items-center gap-1">
                <School className="w-3.5 h-3.5 text-brandTeal-600" />
                {activeCollege.name}
              </span>
            )}
            {user?.studentIdNumber && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono text-slate-500">ID: {user.studentIdNumber}</span>
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Link href="/dashboard">
            <Button type="button" size="sm" variant="outline" className="text-xs">
              Dashboard
            </Button>
          </Link>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => logout()}
            className="text-xs text-rose-700 dark:text-rose-400"
          >
            <LogOut className="w-3.5 h-3.5 mr-1" /> Sign Out
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-12 gap-8">
        {/* Left Column: Editable Info & Privacy */}
        <div className="md:col-span-7 space-y-6">
          <form
            onSubmit={handleSaveProfile}
            className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
          >
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Account &amp; Contact Information
            </h2>

            <Input
              label="Full Name *"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />

            <Input
              label="Registered Email (Verified)"
              value={user?.email || ''}
              disabled
              helperText="Institutional email is bound to your campus membership."
            />

            <Input
              label="Department (Optional)"
              placeholder="e.g. Computer Science & Engineering"
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
            />

            <Input
              label="Contact Phone (Campus Security Desk Only)"
              placeholder="Optional phone number"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              helperText="Never displayed on public lost-and-found listings."
            />

            <div className="pt-2">
              <Button type="submit" size="sm" variant="primary" isLoading={isSaving} disabled={isSaving}>
                Save Changes
              </Button>
            </div>
          </form>

          {/* Privacy & Account Deletion */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Privacy &amp; Data Retention
            </h2>

            <div className="space-y-3 text-xs divide-y divide-slate-100 dark:divide-slate-800">
              <div className="flex items-center justify-between pt-1">
                <div>
                  <p className="font-semibold text-slate-800 dark:text-slate-200">
                    Encrypted Ownership Evidence
                  </p>
                  <p className="text-slate-500">
                    Private serials, proof notes, and uploaded receipts are encrypted and restricted to claim verification.
                  </p>
                </div>
                <span className="font-semibold text-emerald-700 dark:text-emerald-400 text-xs flex items-center gap-1 shrink-0 ml-3">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Active
                </span>
              </div>

              <div className="flex items-center justify-between pt-3">
                <div>
                  <p className="font-semibold text-slate-800 dark:text-slate-200">
                    Notification Preferences
                  </p>
                  <p className="text-slate-500">
                    Choose which match, claim, and handover alerts you receive.
                  </p>
                </div>
                <Link href="/notifications">
                  <Button type="button" size="sm" variant="outline" className="text-xs shrink-0 ml-3">
                    Manage
                  </Button>
                </Link>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-4">
                <div>
                  <p className="font-semibold text-rose-700 dark:text-rose-400">
                    Deactivate &amp; Anonymize Account
                  </p>
                  <p className="text-slate-500">
                    Revokes all active sessions, removes personal contact details, and archives open drafts while preserving custody audit records.
                  </p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setDeleteDialogOpen(true)}
                  className="border-rose-300 text-rose-700 hover:bg-rose-50 dark:border-rose-900 dark:text-rose-400 text-xs shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5 mr-1" /> Delete Account
                </Button>
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Institutional Scope & Appearance */}
        <div className="md:col-span-5 space-y-6">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-3">
            <div className="flex items-center gap-2 text-brandTeal-700 dark:text-brandTeal-400">
              <School className="w-4 h-4" />
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Institutional Membership
              </h2>
            </div>

            <dl className="space-y-2 text-xs text-slate-600 dark:text-slate-300">
              <div>
                <dt className="text-slate-500">Institution</dt>
                <dd className="font-semibold text-slate-900 dark:text-white">
                  {activeCollege?.id ? activeCollege.name : 'Not yet assigned'}
                </dd>
              </div>
              {activeCampus?.name && (
                <div>
                  <dt className="text-slate-500">Primary Campus</dt>
                  <dd className="font-medium">{activeCampus.name}</dd>
                </div>
              )}
              {user?.department && (
                <div>
                  <dt className="text-slate-500">Department</dt>
                  <dd className="font-medium">{user.department}</dd>
                </div>
              )}
              {user?.graduationYear && (
                <div>
                  <dt className="text-slate-500">Expected Graduation</dt>
                  <dd className="font-mono font-medium">{user.graduationYear}</dd>
                </div>
              )}
            </dl>

            {activeCampus?.lostFoundOffice?.room && (
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400 space-y-1">
                <p className="font-semibold text-slate-800 dark:text-slate-200">
                  Campus Custody Desk
                </p>
                <p>{activeCampus.lostFoundOffice.room}</p>
                {activeCampus.lostFoundOffice.contactEmail && (
                  <p className="text-brandTeal-700 dark:text-brandTeal-400 font-mono text-[11px]">
                    {activeCampus.lostFoundOffice.contactEmail}
                  </p>
                )}
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">Appearance</h2>

            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Color Theme
                </p>
                <p className="text-xs text-slate-500 capitalize">Currently {theme} mode</p>
              </div>
              <Button type="button" size="sm" variant="outline" onClick={toggleTheme} className="text-xs">
                {theme === 'dark' ? (
                  <Sun className="w-3.5 h-3.5 mr-1.5 text-amber-400" />
                ) : (
                  <Moon className="w-3.5 h-3.5 mr-1.5" />
                )}
                Switch Theme
              </Button>
            </div>
          </div>
        </div>
      </div>

      <ConfirmDialog
        isOpen={deleteDialogOpen}
        onClose={() => setDeleteDialogOpen(false)}
        onConfirm={handleDeleteAccount}
        title="Delete Your LostLink Account?"
        message="This will permanently revoke all sessions, anonymize your profile details, and close open draft reports. Historical handover audit entries remain intact for institutional custody compliance."
        confirmLabel="Delete Account"
        variant="destructive"
        isLoading={isDeleting}
      />
    </div>
  );
}
