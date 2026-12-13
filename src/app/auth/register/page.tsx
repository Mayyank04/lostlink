'use client';

import React, { useState, useEffect, useCallback, useMemo, Suspense } from 'react';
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
  RefreshCw,
  Info,
  ShieldAlert,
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

type ConfigLoadStatus =
  | 'loading'
  | 'ready'
  | 'institution_not_initialized'
  | 'database_unavailable'
  | 'schema_not_migrated'
  | 'registration_closed'
  | 'network_error';

interface PublicConfigResponse {
  status?: ConfigLoadStatus;
  statusMessage?: string | null;
  multiUniversityEnabled?: boolean;
  configuredInstitutionSlug?: string;
  registrationOpen?: boolean;
  turnstileEnabled?: boolean;
  turnstileMisconfigured?: boolean;
  defaultInstitution?: {
    id: string;
    name: string;
    shortName: string | null;
    slug: string;
    city: string;
    state: string;
    country: string;
    emailDomains: string[];
    approvedDomainsCount?: number;
  } | null;
}

function evaluatePasswordStrength(pw: string): {
  score: number;
  label: string;
  colorClass: string;
  hint: string;
} {
  if (!pw) {
    return {
      score: 0,
      label: '',
      colorClass: 'bg-slate-200 dark:bg-slate-700',
      hint: 'Minimum 8 characters; combine uppercase, lowercase, and numbers.',
    };
  }
  let score = 0;
  if (pw.length >= 8) score++;
  if (pw.length >= 12) score++;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score++;
  if (/[0-9]/.test(pw) || /[^A-Za-z0-9]/.test(pw)) score++;

  if (pw.length < 8) {
    return {
      score: 1,
      label: 'Too short',
      colorClass: 'bg-rose-500',
      hint: 'Add at least 8 characters.',
    };
  }
  if (score <= 2) {
    return {
      score: 2,
      label: 'Fair',
      colorClass: 'bg-amber-500',
      hint: 'Consider adding uppercase letters, numbers, or a symbol.',
    };
  }
  if (score === 3) {
    return {
      score: 3,
      label: 'Good',
      colorClass: 'bg-brandTeal-600',
      hint: 'Strong password format.',
    };
  }
  return {
    score: 4,
    label: 'Strong',
    colorClass: 'bg-emerald-600',
    hint: 'Strong password.',
  };
}

function RegisterForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const preselectedSlug = searchParams.get('college') || '';
  const isManualQuery = searchParams.get('manual') === 'true';
  const queryNotice = searchParams.get('notice') || '';
  const { register, allColleges } = useAuth();
  const { success, error } = useToast();

  // Authoritative public configuration state (NO silent catch)
  const [configStatus, setConfigStatus] = useState<ConfigLoadStatus>('loading');
  const [configMessage, setConfigMessage] = useState<string | null>(null);
  const [multiUniversityEnabled, setMultiUniversityEnabled] = useState(
    process.env.NEXT_PUBLIC_ENABLE_MULTI_UNIVERSITY === 'true'
  );
  const [turnstileEnabled, setTurnstileEnabled] = useState(
    Boolean(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim())
  );
  const [turnstileMisconfigured, setTurnstileMisconfigured] = useState(false);
  const [defaultInstitution, setDefaultInstitution] =
    useState<PublicConfigResponse['defaultInstitution']>(null);

  const [mode, setMode] = useState<'university_email' | 'manual_review'>(
    isManualQuery ? 'manual_review' : 'university_email'
  );
  const [name, setName] = useState(searchParams.get('name') || '');
  const [email, setEmail] = useState(searchParams.get('email') || '');
  const [studentId, setStudentId] = useState('');
  const [selectedCollegeId, setSelectedCollegeId] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState('');
  const [turnstileResetNonce, setTurnstileResetNonce] = useState(0);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Domain detection state (checked in both modes so Method B can suggest switching to Method A!)
  const [detectedCollege, setDetectedCollege] = useState<DetectedCollege | null>(null);
  const [detectionError, setDetectionError] = useState<string | null>(null);
  const [detectionCode, setDetectionCode] = useState<string | null>(null);
  const [isDetecting, setIsDetecting] = useState(false);

  const loadPublicConfig = useCallback(async () => {
    setConfigStatus('loading');
    setConfigMessage(null);
    try {
      const res = await fetch('/api/config/public', { cache: 'no-store' });
      const data = (await res.json().catch(() => null)) as PublicConfigResponse | null;

      if (!data) {
        setConfigStatus('network_error');
        setConfigMessage(
          'Unable to read campus configuration from the server. Please retry shortly.'
        );
        return;
      }

      const isMulti = Boolean(data.multiUniversityEnabled);
      setMultiUniversityEnabled(isMulti);
      setTurnstileEnabled(Boolean(data.turnstileEnabled));
      setTurnstileMisconfigured(Boolean(data.turnstileMisconfigured));
      setDefaultInstitution(data.defaultInstitution || null);

      if (data.defaultInstitution?.id && !isMulti) {
        setSelectedCollegeId(data.defaultInstitution.id);
      }

      if (!res.ok) {
        setConfigStatus(
          data.status === 'schema_not_migrated'
            ? 'schema_not_migrated'
            : 'database_unavailable'
        );
        setConfigMessage(
          data.statusMessage ||
            'LostLink cannot connect to the university database right now. Please try again.'
        );
        return;
      }

      if (data.status && data.status !== 'ready') {
        setConfigStatus(data.status);
        setConfigMessage(data.statusMessage || null);
        return;
      }

      if (!isMulti && !data.defaultInstitution?.id) {
        setConfigStatus('institution_not_initialized');
        setConfigMessage(
          'IILM University configuration has not been initialized yet. Please contact the platform administrator.'
        );
        return;
      }

      setConfigStatus('ready');
      setConfigMessage(null);
    } catch {
      setConfigStatus('network_error');
      setConfigMessage(
        'Could not reach LostLink servers to load university configuration. Check your connection and retry.'
      );
    }
  }, []);

  useEffect(() => {
    void loadPublicConfig();
  }, [loadPublicConfig]);

  // Preselect college from query parameter ONLY in multi-university mode
  useEffect(() => {
    if (!multiUniversityEnabled) {
      if (defaultInstitution?.id && selectedCollegeId !== defaultInstitution.id) {
        setSelectedCollegeId(defaultInstitution.id);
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

  // Domain check runs in BOTH modes:
  // - In Method A (university_email): confirms approved university domain
  // - In Method B (manual_review): suggests switching to Method A if student typed an approved university email
  useEffect(() => {
    if (configStatus !== 'ready') {
      setDetectedCollege(null);
      setDetectionError(null);
      setDetectionCode(null);
      setIsDetecting(false);
      return;
    }

    const trimmed = email.trim();
    if (!trimmed.includes('@') || !trimmed.split('@')[1]?.includes('.')) {
      setDetectedCollege(null);
      setDetectionError(null);
      setDetectionCode(null);
      setIsDetecting(false);
      return;
    }

    const timer = setTimeout(async () => {
      setIsDetecting(true);
      setDetectionError(null);
      setDetectionCode(null);
      try {
        const res = await fetch(
          `/api/auth/resolve-college?email=${encodeURIComponent(trimmed)}`,
          { cache: 'no-store' }
        );
        const data = await res.json().catch(() => null);
        if (res.ok && data?.success && data.college) {
          if (
            !multiUniversityEnabled &&
            defaultInstitution?.id &&
            data.college.id !== defaultInstitution.id
          ) {
            setDetectedCollege(null);
            setDetectionCode('INSTITUTION_OUT_OF_SCOPE');
            setDetectionError(
              `LostLink is currently open exclusively for ${defaultInstitution.name}.`
            );
          } else {
            setDetectedCollege(data.college);
            setDetectionError(null);
            setDetectionCode(null);
          }
        } else if (res.status >= 500) {
          setDetectedCollege(null);
          setDetectionCode('SERVER_ERROR');
          setDetectionError(
            'Unable to verify institutional domain right now because the database is temporarily unavailable.'
          );
        } else {
          setDetectedCollege(null);
          setDetectionCode(data?.code || 'UNREGISTERED_DOMAIN');
          setDetectionError(
            data?.message || 'This email domain is not an approved university domain.'
          );
        }
      } catch {
        setDetectedCollege(null);
        setDetectionCode('NETWORK_ERROR');
        setDetectionError('Network error while checking your email domain.');
      } finally {
        setIsDetecting(false);
      }
    }, 280);

    return () => clearTimeout(timer);
  }, [email, configStatus, multiUniversityEnabled, defaultInstitution]);

  const passwordStrength = useMemo(() => evaluatePasswordStrength(password), [password]);
  const passwordsMatch = confirmPassword.length > 0 && password === confirmPassword;
  const passwordMismatch = confirmPassword.length > 0 && password !== confirmPassword;

  // Synchronous local hint for Method B when student enters an approved domain of the loaded institution
  const manualModeUniversityMatch = useMemo(() => {
    if (detectedCollege) {
      return { domain: detectedCollege.domain, name: detectedCollege.name };
    }
    const atIndex = email.indexOf('@');
    if (atIndex === -1 || !defaultInstitution) return null;
    const typedDomain = email.slice(atIndex + 1).trim().toLowerCase();
    if (!typedDomain) return null;
    const matched = defaultInstitution.emailDomains.find((d) => d.toLowerCase() === typedDomain);
    return matched ? { domain: matched, name: defaultInstitution.name } : null;
  }, [detectedCollege, email, defaultInstitution]);

  // Authoritative target institution ID (NEVER invented or hardcoded!)
  const resolvedInstitutionId =
    mode === 'university_email'
      ? detectedCollege?.id || ''
      : multiUniversityEnabled
      ? selectedCollegeId
      : defaultInstitution?.id || '';

  // Compute an explicit human-readable reason whenever submission is blocked
  const disabledReason = useMemo<string | null>(() => {
    if (isLoading) return 'Submitting your registration...';
    if (configStatus === 'loading') return 'Loading IILM University configuration...';
    if (configStatus === 'institution_not_initialized') {
      return 'University configuration is not initialized yet — tap Retry above or notify an administrator.';
    }
    if (configStatus === 'database_unavailable' || configStatus === 'schema_not_migrated') {
      return 'Database setup is temporarily unavailable — tap Retry above shortly.';
    }
    if (configStatus === 'registration_closed') {
      return 'Student registration is temporarily paused by the administrator.';
    }
    if (configStatus === 'network_error') {
      return 'Cannot reach LostLink servers — tap Retry above to reconnect.';
    }
    if (turnstileMisconfigured) {
      return 'Human verification is misconfigured on this deployment — please contact campus support.';
    }
    if (name.trim().length < 2) return 'Enter your full name (at least 2 characters).';
    if (!email.trim() || !email.includes('@')) {
      return mode === 'university_email'
        ? 'Enter your university-issued email address.'
        : 'Enter your personal email address.';
    }
    if (mode === 'university_email') {
      if (isDetecting) return 'Checking your university email domain...';
      if (!detectedCollege) {
        return 'Enter an approved university email address, or switch to "No University Email".';
      }
    } else {
      if (detectedCollege) {
        return `Your email belongs to ${detectedCollege.name} — switch to "University Email" above for automatic verification.`;
      }
      if (!resolvedInstitutionId) {
        return multiUniversityEnabled
          ? 'Select your university from the dropdown.'
          : 'University configuration is missing — tap Retry above.';
      }
      if (studentId.trim().length < 2) {
        return 'Enter your Student Enrollment / Roll Number for campus admin review.';
      }
    }
    if (password.length < 8) return 'Create a password with at least 8 characters.';
    if (!confirmPassword) return 'Re-enter your password in the confirmation field.';
    if (password !== confirmPassword) return 'Passwords do not match.';
    if (!acceptedTerms) return 'Accept the Terms of Property Custody and Privacy Policy to continue.';
    if (turnstileEnabled && !turnstileToken) {
      return 'Complete the human verification check below.';
    }
    return null;
  }, [
    isLoading,
    configStatus,
    turnstileMisconfigured,
    name,
    email,
    mode,
    isDetecting,
    detectedCollege,
    resolvedInstitutionId,
    multiUniversityEnabled,
    studentId,
    password,
    confirmPassword,
    acceptedTerms,
    turnstileEnabled,
    turnstileToken,
  ]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (disabledReason) {
      setSubmitError(disabledReason);
      return;
    }

    setSubmitError(null);
    setIsLoading(true);
    try {
      const res = await register({
        name: name.trim(),
        email: email.trim().toLowerCase(),
        password,
        studentId: studentId.trim() || undefined,
        collegeId: resolvedInstitutionId,
        registrationMode: mode,
        manualVerification: mode === 'manual_review',
        acceptedTerms,
        turnstileToken: turnstileToken || undefined,
      });

      if (res.success) {
        if (res.emailDispatched === false) {
          error(
            'Account Created — Email Delayed',
            res.emailError ||
              'Your account was created, but we could not send the code right now. Use Resend Code on the next screen.'
          );
        } else if (res.recovered) {
          success(
            'Pending Registration Found',
            'A fresh 6-digit verification code has been sent to your inbox.'
          );
        } else {
          success(
            'Verification Code Sent',
            `Check ${email.trim()} for your 6-digit verification code.`
          );
        }

        const fallbackTarget = `/auth/verify-college?email=${encodeURIComponent(
          email.trim().toLowerCase()
        )}&college=${encodeURIComponent(resolvedInstitutionId)}${
          mode === 'manual_review' ? '&mode=manual' : ''
        }`;
        router.push(res.redirectTo || fallbackTarget);
      } else {
        setSubmitError(res.error || 'Could not complete registration.');
        error('Registration Failed', res.error || 'Could not complete registration.');
        if (turnstileEnabled) {
          setTurnstileResetNonce((n) => n + 1);
        }
      }
    } catch {
      const msg = 'Could not communicate with the registration server. Please try again.';
      setSubmitError(msg);
      error('Network Error', msg);
    } finally {
      setIsLoading(false);
    }
  };

  const configBlocked = configStatus !== 'ready' && configStatus !== 'loading';

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
      {/* Registration progress strip */}
      <ol className="flex items-center justify-between text-[11px] font-medium text-slate-500 pb-3 border-b border-slate-100 dark:border-slate-800">
        <li className="text-brandTeal-700 dark:text-brandTeal-400 font-semibold">1. Account</li>
        <li aria-hidden="true">→</li>
        <li>2. Email Verification</li>
        <li aria-hidden="true">→</li>
        <li>3. Campus Access</li>
      </ol>

      {/* Configuration loading / error banner with Retry */}
      {configStatus === 'loading' && (
        <div
          role="status"
          className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 flex items-center gap-2.5"
        >
          <div className="w-4 h-4 border-2 border-brandTeal-600 border-t-transparent rounded-full animate-spin shrink-0" />
          <span>Loading university configuration...</span>
        </div>
      )}

      {configBlocked && (
        <div
          role="alert"
          className="p-4 rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 text-xs text-rose-900 dark:text-rose-200 space-y-3"
        >
          <div className="flex items-start gap-2.5">
            <ShieldAlert className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-semibold">
                {configStatus === 'institution_not_initialized'
                  ? 'University Configuration Not Initialized'
                  : configStatus === 'registration_closed'
                  ? 'Registration Temporarily Paused'
                  : configStatus === 'schema_not_migrated'
                  ? 'Database Setup Incomplete'
                  : 'University Service Temporarily Unavailable'}
              </p>
              <p className="leading-relaxed">
                {configMessage ||
                  'Unable to load university configuration. Please retry or contact campus support.'}
              </p>
            </div>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => void loadPublicConfig()}
            className="text-xs border-rose-300 dark:border-rose-700 text-rose-900 dark:text-rose-100 hover:bg-rose-100 dark:hover:bg-rose-900/40"
          >
            <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
            Retry Loading Configuration
          </Button>
        </div>
      )}

      {turnstileMisconfigured && configStatus === 'ready' && (
        <div
          role="alert"
          className="p-3.5 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2.5"
        >
          <AlertCircle className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
          <span>
            Human verification keys are partially configured on the server. Registration is temporarily blocked until both Turnstile keys are configured consistently.
          </span>
        </div>
      )}

      {/* OAuth notice for personal Google accounts */}
      {queryNotice === 'institutional_verification_required' && (
        <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700 dark:text-amber-400" />
          <span>
            Personal Google accounts cannot automatically verify university membership. Enter your Student Enrollment Number below to request administrator-reviewed access for{' '}
            {defaultInstitution?.name || 'IILM University, Greater Noida'}.
          </span>
        </div>
      )}

      {/* Active University Banner (only shown when real DB institution is loaded) */}
      {!multiUniversityEnabled && configStatus === 'ready' && defaultInstitution && (
        <div className="p-3 rounded-xl bg-brandTeal-50/70 dark:bg-brandTeal-950/30 border border-brandTeal-200 dark:border-brandTeal-900 text-xs flex items-center gap-2.5">
          <Building2 className="w-4 h-4 text-brandTeal-700 dark:text-brandTeal-400 shrink-0" />
          <div className="min-w-0">
            <p className="font-semibold text-slate-900 dark:text-white truncate">
              {defaultInstitution.name}
            </p>
            <p className="text-[11px] text-slate-600 dark:text-slate-400">
              {defaultInstitution.emailDomains.length > 0
                ? `Approved domain${defaultInstitution.emailDomains.length > 1 ? 's' : ''}: ${defaultInstitution.emailDomains
                    .map((d) => `@${d}`)
                    .join(', ')}`
                : 'Use "No University Email" for administrator-reviewed Student ID verification.'}
            </p>
          </div>
        </div>
      )}

      {/* Registration Mode Switcher */}
      <div
        role="tablist"
        aria-label="Registration method"
        className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs"
      >
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'university_email'}
          onClick={() => {
            setMode('university_email');
            setSubmitError(null);
          }}
          className={`py-2 px-3 rounded-lg font-semibold transition-colors ${
            mode === 'university_email'
              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          University Email
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'manual_review'}
          onClick={() => {
            setMode('manual_review');
            setSubmitError(null);
          }}
          className={`py-2 px-3 rounded-lg font-semibold transition-colors ${
            mode === 'manual_review'
              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          No University Email
        </button>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4 text-xs" noValidate>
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
                label="Participating University *"
                value={selectedCollegeId}
                onChange={(e) => setSelectedCollegeId(e.target.value)}
                required
              >
                <option value="">Select your university...</option>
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
                Verify your personal email address, then an authorized{' '}
                {defaultInstitution?.shortName || 'campus'} administrator reviews your Student Enrollment Number before activating campus access.
              </span>
            </div>
          </div>
        )}

        <div>
          <Input
            label={
              mode === 'university_email'
                ? 'University-Issued Email *'
                : 'Personal Email Address *'
            }
            type="email"
            placeholder={
              mode === 'university_email'
                ? defaultInstitution?.emailDomains?.[0]
                  ? `yourname@${defaultInstitution.emailDomains[0]}`
                  : 'student@iilm.edu'
                : 'you@gmail.com'
            }
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              setSubmitError(null);
            }}
            required
            autoComplete="email"
          />
          {mode === 'university_email' && (
            <p className="mt-1 text-xs text-slate-500">
              We send a 6-digit verification code to confirm ownership of your university email.
            </p>
          )}
        </div>

        {/* Domain detection states */}
        {configStatus === 'ready' && isDetecting && (
          <div className="flex items-center gap-2 p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 text-xs text-slate-600">
            <div className="w-3.5 h-3.5 border-2 border-brandTeal-600 border-t-transparent rounded-full animate-spin" />
            <span>Checking institutional email domain...</span>
          </div>
        )}

        {/* Method A: Verified domain match */}
        {mode === 'university_email' && detectedCollege && !isDetecting && (
          <div className="flex items-center gap-3 p-3.5 rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/50 dark:bg-emerald-950/20 text-xs">
            <div
              className="w-9 h-9 rounded-lg text-white font-bold flex items-center justify-center text-sm shrink-0"
              style={{ backgroundColor: detectedCollege.primaryColor || '#2563EB' }}
            >
              {detectedCollege.shortName
                ? detectedCollege.shortName.charAt(0)
                : detectedCollege.name.charAt(0)}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white">
                <span className="truncate">{detectedCollege.name}</span>
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              </div>
              <div className="text-xs text-slate-600 dark:text-slate-400">
                Approved domain · @{detectedCollege.domain}
              </div>
            </div>
          </div>
        )}

        {/* Method A: Domain not recognized -> clear guidance + switch button */}
        {mode === 'university_email' && detectionError && !isDetecting && email.includes('@') && (
          <div className="flex items-start gap-2.5 p-3 rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50/50 dark:bg-amber-950/20 text-xs text-amber-900 dark:text-amber-300">
            <AlertCircle className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" />
            <div className="space-y-1.5">
              <p>{detectionError}</p>
              {detectionCode !== 'INSTITUTION_OUT_OF_SCOPE' && (
                <button
                  type="button"
                  onClick={() => {
                    setMode('manual_review');
                    setSubmitError(null);
                  }}
                  className="font-semibold underline text-amber-900 dark:text-amber-200"
                >
                  Switch to &quot;No University Email&quot; (Admin Review) →
                </button>
              )}
            </div>
          </div>
        )}

        {/* Method B: Student typed an approved institutional email -> suggest switching without silently changing mode */}
        {mode === 'manual_review' && manualModeUniversityMatch && (
          <div className="flex items-start gap-2.5 p-3 rounded-xl border border-brandTeal-200 dark:border-brandTeal-800 bg-brandTeal-50/60 dark:bg-brandTeal-950/30 text-xs text-slate-800 dark:text-slate-200">
            <Info className="w-4 h-4 text-brandTeal-600 dark:text-brandTeal-400 mt-0.5 shrink-0" />
            <div className="space-y-1.5">
              <p>
                <strong>@{manualModeUniversityMatch.domain}</strong> is an approved email domain for{' '}
                <strong>{manualModeUniversityMatch.name}</strong>. Use University Email registration for faster automatic verification.
              </p>
              <button
                type="button"
                onClick={() => {
                  setMode('university_email');
                  setSubmitError(null);
                }}
                className="font-semibold underline text-brandTeal-700 dark:text-brandTeal-300"
              >
                Switch to University Email Registration →
              </button>
            </div>
          </div>
        )}

        <div>
          <Input
            label={
              mode === 'manual_review'
                ? 'Student Enrollment Number *'
                : 'Student Enrollment Number (Optional)'
            }
            type="text"
            placeholder="e.g. 23CS1042"
            value={studentId}
            onChange={(e) => setStudentId(e.target.value)}
            required={mode === 'manual_review'}
          />
          <p className="mt-1 text-xs text-slate-500">
            Used solely for campus verification by authorized staff; never displayed publicly.
          </p>
        </div>

        {/* Password with strength meter */}
        <div className="space-y-1.5">
          <label
            htmlFor="register-password"
            className="block text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300"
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
              className="flex h-10 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 pr-10 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-brandTeal-600 focus:border-transparent transition-colors"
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
          {password.length > 0 && (
            <div className="space-y-1 pt-0.5">
              <div className="flex items-center gap-1.5">
                {[1, 2, 3, 4].map((bar) => (
                  <span
                    key={bar}
                    className={`h-1 flex-1 rounded-full transition-colors ${
                      passwordStrength.score >= bar
                        ? passwordStrength.colorClass
                        : 'bg-slate-200 dark:bg-slate-800'
                    }`}
                  />
                ))}
                <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400 ml-1">
                  {passwordStrength.label}
                </span>
              </div>
              <p className="text-[11px] text-slate-500">{passwordStrength.hint}</p>
            </div>
          )}
        </div>

        {/* Confirm password with live match feedback */}
        <div className="space-y-1.5">
          <label
            htmlFor="register-confirm-password"
            className="block text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300"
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
              aria-invalid={passwordMismatch}
              className={`flex h-10 w-full rounded-lg border bg-white dark:bg-slate-900 px-3 pr-10 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:border-transparent transition-colors ${
                passwordMismatch
                  ? 'border-rose-400 focus:ring-rose-500'
                  : 'border-slate-200 dark:border-slate-700 focus:ring-brandTeal-600'
              }`}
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
          {passwordMismatch && (
            <p className="text-[11px] text-rose-600 dark:text-rose-400 font-medium">
              Passwords do not match.
            </p>
          )}
          {passwordsMatch && (
            <p className="text-[11px] text-emerald-700 dark:text-emerald-400 font-medium flex items-center gap-1">
              <CheckCircle2 className="w-3 h-3" /> Passwords match
            </p>
          )}
        </div>

        {/* Terms & Privacy acknowledgement */}
        <label className="flex items-start gap-2.5 cursor-pointer text-xs text-slate-600 dark:text-slate-300 pt-1">
          <input
            type="checkbox"
            checked={acceptedTerms}
            onChange={(e) => setAcceptedTerms(e.target.checked)}
            className="mt-0.5 rounded border-slate-300 dark:border-slate-600 text-brandTeal-600 focus:ring-brandTeal-600"
          />
          <span className="leading-relaxed">
            I agree to the{' '}
            <Link href="/terms" className="text-brandTeal-700 dark:text-brandTeal-400 underline">
              Terms of Property Custody
            </Link>{' '}
            and{' '}
            <Link href="/privacy" className="text-brandTeal-700 dark:text-brandTeal-400 underline">
              Privacy Policy
            </Link>
            , and understand that handovers should take place at supervised campus desks.
          </span>
        </label>

        {turnstileEnabled && (
          <TurnstileWidget
            action="register"
            resetNonce={turnstileResetNonce}
            onVerify={setTurnstileToken}
          />
        )}

        {/* Inline server error display */}
        {submitError && (
          <div
            role="alert"
            className="p-3 rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 text-xs text-rose-800 dark:text-rose-200 flex items-start gap-2"
          >
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <span>{submitError}</span>
          </div>
        )}

        {/* Explicit explanation whenever the submit button is disabled */}
        {disabledReason && !isLoading && (
          <p
            id="register-disabled-reason"
            className="text-[11px] text-slate-600 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 flex items-start gap-2"
          >
            <Info className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
            <span>{disabledReason}</span>
          </p>
        )}

        <Button
          type="submit"
          variant="primary"
          aria-describedby={disabledReason ? 'register-disabled-reason' : undefined}
          className="w-full flex items-center justify-center gap-2 py-2.5 font-semibold text-xs mt-1"
          disabled={Boolean(disabledReason)}
          isLoading={isLoading}
        >
          {mode === 'university_email'
            ? 'Continue to Email Verification'
            : 'Verify Email & Request Admin Review'}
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
              <Link
                href="/colleges"
                className="hover:text-slate-800 dark:hover:text-slate-200 underline"
              >
                College Directory
              </Link>
              <span aria-hidden="true">·</span>
            </>
          )}
          <Link
            href="/college-admin/login"
            className="hover:text-slate-800 dark:hover:text-slate-200 underline"
          >
            University Admin Portal
          </Link>
          <span aria-hidden="true">·</span>
          <Link
            href="/platform-admin/login"
            className="hover:text-slate-800 dark:hover:text-slate-200 underline"
          >
            Platform Admin
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function RegisterPage() {
  return (
    <div className="container mx-auto px-4 sm:px-6 py-10 sm:py-12 max-w-md space-y-6">
      <div className="text-center space-y-2">
        <div className="w-12 h-12 rounded-xl bg-brandTeal-600 text-white flex items-center justify-center mx-auto">
          <UserPlus className="w-6 h-6" />
        </div>
        <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
          Create Student Account
        </h1>
        <p className="text-xs text-slate-600 dark:text-slate-400 max-w-sm mx-auto">
          Register with your IILM University email for instant verification, or submit your enrollment number for administrator review.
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
