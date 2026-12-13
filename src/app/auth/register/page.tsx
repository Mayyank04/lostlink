'use client';

import React, { useState, useEffect, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Button } from '@/components/ui/Button';
import { TurnstileWidget } from '@/components/security/TurnstileWidget';
import {
  CheckCircle2,
  AlertCircle,
  Eye,
  EyeOff,
  ArrowRight,
  UserPlus,
  Building2,
} from 'lucide-react';

interface DetectedCollege {
  id: string;
  name: string;
  shortName: string | null;
  slug: string;
  domain: string;
  campusSlug?: string;
  primaryColor?: string;
  logoUrl?: string | null;
}

function RegisterForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const preselectedSlug = searchParams.get('college') || '';
  const isManualQuery = searchParams.get('manual') === 'true';
  const queryNotice = searchParams.get('notice') || '';
  const { register, allColleges } = useAuth();
  const { success, error } = useToast();

  const [multiUniversityEnabled, setMultiUniversityEnabled] = useState(
    process.env.NEXT_PUBLIC_ENABLE_MULTI_UNIVERSITY === 'true'
  );
  const [defaultInstitution, setDefaultInstitution] = useState<{
    id: string;
    name: string;
    shortName: string | null;
    slug: string;
  } | null>(null);

  const [mode, setMode] = useState<'institutional_email' | 'manual_review'>(
    isManualQuery ? 'manual_review' : 'institutional_email'
  );
  const [name, setName] = useState(searchParams.get('name') || '');
  const [email, setEmail] = useState(searchParams.get('email') || '');
  const [studentId, setStudentId] = useState('');
  const [selectedCollegeId, setSelectedCollegeId] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [turnstileToken, setTurnstileToken] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [manualPendingCollege, setManualPendingCollege] = useState<string | null>(null);

  const [detectedCollege, setDetectedCollege] = useState<DetectedCollege | null>(null);
  const [detectionError, setDetectionError] = useState<string | null>(null);
  const [isDetecting, setIsDetecting] = useState(false);

  // Load university-first public configuration
  useEffect(() => {
    fetch('/api/config/public')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data) return;
        if (typeof data.multiUniversityEnabled === 'boolean') {
          setMultiUniversityEnabled(data.multiUniversityEnabled);
        }
        if (data.defaultInstitution?.id) {
          setDefaultInstitution(data.defaultInstitution);
          if (!data.multiUniversityEnabled) {
            setSelectedCollegeId(data.defaultInstitution.id);
          }
        }
      })
      .catch(() => {});
  }, []);

  // Preselect college from query parameter or active university-first institution
  useEffect(() => {
    if (!multiUniversityEnabled) {
      if (defaultInstitution?.id && selectedCollegeId !== defaultInstitution.id) {
        setSelectedCollegeId(defaultInstitution.id);
      } else if (!selectedCollegeId && allColleges.length > 0) {
        setSelectedCollegeId(allColleges[0].id);
      }
      return;
    }

    if (preselectedSlug && allColleges.length > 0 && !selectedCollegeId) {
      const match = allColleges.find(
        (c) => c.slug === preselectedSlug || c.id === preselectedSlug
      );
      if (match) {
        setSelectedCollegeId(match.id);
      }
    }
  }, [preselectedSlug, allColleges, selectedCollegeId, multiUniversityEnabled, defaultInstitution]);

  useEffect(() => {
    if (mode !== 'institutional_email') {
      setDetectedCollege(null);
      setDetectionError(null);
      setIsDetecting(false);
      return;
    }

    const trimmed = email.trim();
    if (!trimmed.includes('@') || !trimmed.split('@')[1]?.includes('.')) {
      setDetectedCollege(null);
      setDetectionError(null);
      setIsDetecting(false);
      return;
    }

    const timer = setTimeout(async () => {
      setIsDetecting(true);
      setDetectionError(null);
      try {
        const res = await fetch(`/api/auth/resolve-college?email=${encodeURIComponent(trimmed)}`);
        const data = await res.json();
        if (res.ok && data.success && data.college) {
          setDetectedCollege(data.college);
          setDetectionError(null);
        } else {
          setDetectedCollege(null);
          setDetectionError(data.message || 'Institutional email domain not recognized.');
        }
      } catch {
        setDetectedCollege(null);
        setDetectionError('Unable to verify institutional domain.');
      } finally {
        setIsDetecting(false);
      }
    }, 280);

    return () => clearTimeout(timer);
  }, [email, mode]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoading) return;

    if (!name.trim()) {
      error('Name Required', 'Please enter your full name.');
      return;
    }
    if (!email.trim()) {
      error('Email Required', 'Please enter your email address.');
      return;
    }
    if (mode === 'institutional_email' && !detectedCollege) {
      error(
        'Verified Institutional Email Required',
        detectionError || 'Use your college-issued email or switch to Administrator-Reviewed Registration.'
      );
      return;
    }
    if (mode === 'manual_review') {
      const resolvedManualCollegeId =
        selectedCollegeId || defaultInstitution?.id || allColleges[0]?.id || '';
      if (!resolvedManualCollegeId) {
        error('Select Your University', 'Choose the institution you attend.');
        return;
      }
      if (!studentId.trim()) {
        error('Student ID Required', 'Enter your Student ID / Enrollment Number for administrator verification.');
        return;
      }
    }
    if (password.length < 8) {
      error('Password Too Short', 'Password must be at least 8 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      error('Passwords Do Not Match', 'Ensure both password fields match.');
      return;
    }

    setIsLoading(true);
    try {
      const targetCollegeId =
        mode === 'institutional_email'
          ? detectedCollege!.id
          : selectedCollegeId || defaultInstitution?.id || allColleges[0]?.id || '';

      const res = await register({
        name: name.trim(),
        email: email.trim().toLowerCase(),
        password,
        studentId: studentId.trim() || undefined,
        collegeId: targetCollegeId,
        manualVerification: mode === 'manual_review',
        turnstileToken: turnstileToken || undefined,
      });

      if (res.success) {
        if (mode === 'manual_review') {
          const chosen = allColleges.find((c) => c.id === targetCollegeId);
          setManualPendingCollege(chosen?.name || 'your institution');
          success(
            'Membership Request Submitted',
            'Your campus administrator will review and verify your Student ID.'
          );
        } else {
          success(
            'Verification Code Sent',
            `Check ${email.trim()} for your 6-digit verification code.`
          );
          router.push(
            `/auth/verify-college?email=${encodeURIComponent(email.trim().toLowerCase())}&college=${encodeURIComponent(targetCollegeId)}`
          );
        }
      } else {
        error('Registration Failed', res.error || 'Could not complete registration.');
      }
    } catch {
      error('Network Error', 'Could not communicate with the registration server.');
    } finally {
      setIsLoading(false);
    }
  };

  if (manualPendingCollege) {
    return (
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 text-center space-y-4">
        <div className="w-12 h-12 rounded-full bg-teal-50 dark:bg-teal-950 text-brandTeal-700 dark:text-brandTeal-300 flex items-center justify-center mx-auto">
          <CheckCircle2 className="w-6 h-6" />
        </div>
        <h2 className="text-lg font-bold text-slate-900 dark:text-white">
          Pending College Verification
        </h2>
        <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
          Your account has been created and queued for membership verification by an administrator at{' '}
          <strong>{manualPendingCollege}</strong>. Once approved, you will receive an in-app notification and full access to campus lost-and-found reporting.
        </p>
        <div className="pt-2 flex flex-col sm:flex-row gap-2 justify-center">
          <Link href="/login">
            <Button type="button" variant="primary" size="sm">
              Go to Sign In
            </Button>
          </Link>
          <Link href="/">
            <Button type="button" variant="outline" size="sm">
              Back to Home
            </Button>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
      {/* Registration progress strip */}
      <ol className="flex items-center justify-between text-[11px] font-medium text-slate-500 pb-3 border-b border-slate-100 dark:border-slate-800">
        <li className="text-brandTeal-700 dark:text-brandTeal-400 font-semibold">1. Account</li>
        <li aria-hidden="true">→</li>
        <li>2. Campus Verification</li>
        <li aria-hidden="true">→</li>
        <li>3. Profile Setup</li>
      </ol>

      {/* OAuth notice for personal Google accounts */}
      {queryNotice === 'institutional_verification_required' && (
        <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700 dark:text-amber-400" />
          <span>
            Personal Google accounts cannot automatically verify university membership. Enter your Student ID below to request administrator-reviewed access for {defaultInstitution?.name || 'IILM University, Greater Noida'}.
          </span>
        </div>
      )}

      {/* University-first active campus scope banner */}
      {!multiUniversityEnabled && (
        <div className="p-3 rounded-xl bg-brandTeal-50/70 dark:bg-brandTeal-950/30 border border-brandTeal-200 dark:border-brandTeal-900 text-xs flex items-center gap-2.5">
          <Building2 className="w-4 h-4 text-brandTeal-700 dark:text-brandTeal-400 shrink-0" />
          <div className="min-w-0">
            <p className="font-semibold text-slate-900 dark:text-white truncate">
              {defaultInstitution?.name || 'IILM University, Greater Noida'}
            </p>
            <p className="text-[11px] text-slate-600 dark:text-slate-400">
              Verified student membership is scoped directly to this university.
            </p>
          </div>
        </div>
      )}

      {/* Verification Mode Switcher */}
      <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs">
        <button
          type="button"
          onClick={() => setMode('institutional_email')}
          className={`py-2 px-3 rounded-lg font-semibold transition-colors ${
            mode === 'institutional_email'
              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          College Email
        </button>
        <button
          type="button"
          onClick={() => setMode('manual_review')}
          className={`py-2 px-3 rounded-lg font-semibold transition-colors ${
            mode === 'manual_review'
              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          No College Email?
        </button>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4 text-xs">
        <Input
          label="Full Name *"
          type="text"
          placeholder="Your full name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
          autoComplete="name"
        />

        {mode === 'manual_review' && (
          <div className="space-y-3">
            {multiUniversityEnabled ? (
              <Select
                label="Participating Institution *"
                value={selectedCollegeId}
                onChange={(e) => setSelectedCollegeId(e.target.value)}
                required
              >
                <option value="">Select your college or university...</option>
                {allColleges.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} {c.city ? `(${c.city})` : ''}
                  </option>
                ))}
              </Select>
            ) : null}
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 flex items-start gap-2">
              <Building2 className="w-4 h-4 text-brandTeal-600 shrink-0 mt-0.5" />
              <span>
                If you do not have a university-issued email address yet, submit your Student ID / Enrollment Number. A {defaultInstitution?.shortName || 'campus'} administrator will review and activate your membership.
              </span>
            </div>
          </div>
        )}

        <div>
          <Input
            label={mode === 'institutional_email' ? 'Institutional University Email *' : 'Personal Contact Email *'}
            type="email"
            placeholder={mode === 'institutional_email' ? 'student@institution.edu' : 'you@example.com'}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            autoComplete="email"
          />
          {mode === 'institutional_email' && (
            <p className="mt-1 text-xs text-slate-500">
              Use your official college-issued email address. Your campus is matched automatically.
            </p>
          )}
        </div>

        {mode === 'institutional_email' && isDetecting && (
          <div className="flex items-center gap-2 p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 text-xs text-slate-600">
            <div className="w-3.5 h-3.5 border-2 border-brandTeal-600 border-t-transparent rounded-full animate-spin" />
            <span>Checking institutional email domain...</span>
          </div>
        )}

        {mode === 'institutional_email' && detectedCollege && !isDetecting && (
          <div className="flex items-center gap-3 p-3.5 rounded-xl border border-teal-200 dark:border-teal-800/60 bg-teal-50/50 dark:bg-teal-950/20 text-xs">
            <div
              className="w-10 h-10 rounded-xl text-white font-bold flex items-center justify-center text-sm shrink-0"
              style={{ backgroundColor: detectedCollege.primaryColor || '#0F766E' }}
            >
              {detectedCollege.shortName ? detectedCollege.shortName.charAt(0) : detectedCollege.name.charAt(0)}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white">
                <span className="truncate">{detectedCollege.name}</span>
                <CheckCircle2 className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
              </div>
              <div className="text-xs text-slate-600 dark:text-slate-400">
                Verified domain · @{detectedCollege.domain}
              </div>
            </div>
          </div>
        )}

        {mode === 'institutional_email' && detectionError && !isDetecting && email.includes('@') && (
          <div className="flex items-start gap-2.5 p-3 rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50/40 dark:bg-amber-950/20 text-xs text-amber-900 dark:text-amber-300">
            <AlertCircle className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" />
            <div className="space-y-1">
              <p>{detectionError}</p>
              <button
                type="button"
                onClick={() => setMode('manual_review')}
                className="font-semibold underline text-amber-900 dark:text-amber-200"
              >
                Use Administrator-Reviewed Registration instead
              </button>
            </div>
          </div>
        )}

        <div>
          <Input
            label={mode === 'manual_review' ? 'Student ID / Enrollment Number *' : 'Student ID (Optional)'}
            type="text"
            placeholder="e.g. 23CS1042"
            value={studentId}
            onChange={(e) => setStudentId(e.target.value)}
            required={mode === 'manual_review'}
          />
          <p className="mt-1 text-xs text-slate-500">
            Used only for campus verification by staff; never shown publicly.
          </p>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="register-password"
            className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
          >
            Password *
          </label>
          <div className="relative">
            <input
              id="register-password"
              type={showPassword ? 'text' : 'password'}
              placeholder="Minimum 8 characters"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              autoComplete="new-password"
              className="w-full px-3.5 py-2.5 pr-10 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-brandTeal-600/20 focus:border-brandTeal-600"
            />
            <button
              type="button"
              onClick={() => setShowPassword((p) => !p)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-700 dark:hover:text-slate-300"
              aria-label={showPassword ? 'Hide password' : 'Show password'}
            >
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="register-confirm-password"
            className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
          >
            Confirm Password *
          </label>
          <div className="relative">
            <input
              id="register-confirm-password"
              type={showConfirmPassword ? 'text' : 'password'}
              placeholder="Repeat password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
              autoComplete="new-password"
              className="w-full px-3.5 py-2.5 pr-10 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-brandTeal-600/20 focus:border-brandTeal-600"
            />
            <button
              type="button"
              onClick={() => setShowConfirmPassword((p) => !p)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-700 dark:hover:text-slate-300"
              aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
            >
              {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>

        <TurnstileWidget onVerify={setTurnstileToken} />

        <Button
          type="submit"
          variant="primary"
          className="w-full flex items-center justify-center gap-2 py-2.5 font-semibold text-xs mt-2"
          disabled={
            isLoading ||
            (mode === 'institutional_email'
              ? !detectedCollege
              : !(selectedCollegeId || defaultInstitution?.id || allColleges[0]?.id) || !studentId.trim())
          }
          isLoading={isLoading}
        >
          {mode === 'institutional_email'
            ? 'Continue to Email Verification'
            : 'Request Campus Membership Review'}
          <ArrowRight className="w-3.5 h-3.5" />
        </Button>
      </form>

      <div className="pt-3 border-t border-slate-100 dark:border-slate-800 text-center space-y-2">
        <p className="text-xs text-slate-600 dark:text-slate-400">
          Already registered?{' '}
          <Link
            href="/login"
            className="font-semibold text-brandTeal-700 dark:text-brandTeal-400 hover:underline"
          >
            Sign In
          </Link>
        </p>

        <div className="pt-1 flex items-center justify-center gap-4 text-xs text-slate-500">
          {multiUniversityEnabled && (
            <>
              <Link href="/colleges" className="hover:text-slate-800 dark:hover:text-slate-200 underline">
                College Directory
              </Link>
              <span aria-hidden="true">·</span>
            </>
          )}
          <Link href="/college-admin/login" className="hover:text-slate-800 dark:hover:text-slate-200 underline">
            University Admin Portal
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function RegisterPage() {
  return (
    <div className="container mx-auto px-4 sm:px-6 py-12 max-w-md space-y-6">
      <div className="text-center space-y-2">
        <div className="w-12 h-12 rounded-xl bg-brandTeal-700 text-white flex items-center justify-center mx-auto">
          <UserPlus className="w-6 h-6" />
        </div>
        <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
          Create Student Account
        </h1>
        <p className="text-xs text-slate-600 dark:text-slate-400 max-w-sm mx-auto">
          Verify your university email or submit your Student ID for administrator review.
        </p>
      </div>

      <Suspense
        fallback={
          <div className="p-8 text-center text-xs text-slate-500">
            Loading registration form...
          </div>
        }
      >
        <RegisterForm />
      </Suspense>
    </div>
  );
}
