'use client';

import React, { useState, useEffect, useCallback, useMemo, useRef, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { AuthSplitShell } from '@/components/auth/AuthSplitShell';
import { RegistrationStepBar } from '@/components/auth/RegistrationStepBar';
import { ServiceStatusNotice } from '@/components/feedback/ServiceStatusNotice';
import { appendFlowParams } from '@/lib/navigation/safeRedirect';
import { Input } from '@/components/ui/Input';
import { PasswordInput } from '@/components/ui/PasswordInput';
import { Select } from '@/components/ui/Select';
import { Button } from '@/components/ui/Button';
import { TurnstileWidget } from '@/components/security/TurnstileWidget';
import {
  CheckCircle2,
  AlertCircle,
  ArrowRight,
  Building2,
  Info,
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
  | 'verification_unavailable'
  | 'registration_closed'
  | 'network_error';

interface PublicConfigResponse {
  status?: ConfigLoadStatus;
  statusMessage?: string | null;
  userMessage?: string | null;
  requestId?: string | null;
  multiUniversityEnabled?: boolean;
  configuredInstitutionSlug?: string;
  registrationOpen?: boolean;
  registrationReady?: boolean;
  emailConfigured?: boolean;
  verificationAvailable?: boolean;
  googleOAuthEnabled?: boolean;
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
      colorClass: 'bg-[var(--ll-border)]',
      hint: 'At least 8 characters with letters and numbers.',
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
      colorClass: 'bg-[#B91C1C]',
      hint: 'Use at least 8 characters.',
    };
  }
  if (score <= 2) {
    return {
      score: 2,
      label: 'Fair',
      colorClass: 'bg-[#B45309]',
      hint: 'Add uppercase letters, numbers, or a symbol to strengthen it.',
    };
  }
  if (score === 3) {
    return {
      score: 3,
      label: 'Good',
      colorClass: 'bg-[#163D30] dark:bg-[#DAF69A]',
      hint: 'Good password.',
    };
  }
  return {
    score: 4,
    label: 'Strong',
    colorClass: 'bg-[#15803D] dark:bg-[#4ADE80]',
    hint: 'Strong password.',
  };
}

function RegisterForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const preselectedSlug = searchParams.get('college') || '';
  const isManualQuery = searchParams.get('manual') === 'true';
  const queryNotice = searchParams.get('notice') || '';
  const intent = searchParams.get('intent');
  const nextParam = searchParams.get('next');
  const fromParam = searchParams.get('from');
  const { register, allColleges } = useAuth();
  const { success, error } = useToast();

  // Authoritative public configuration state (NO silent catch)
  const [configStatus, setConfigStatus] = useState<ConfigLoadStatus>('loading');
  const [configUserMessage, setConfigUserMessage] = useState<string | null>(null);
  const [configRequestId, setConfigRequestId] = useState<string | null>(null);
  const [multiUniversityEnabled, setMultiUniversityEnabled] = useState(
    process.env.NEXT_PUBLIC_ENABLE_MULTI_UNIVERSITY === 'true'
  );
  const [turnstileEnabled, setTurnstileEnabled] = useState(
    Boolean(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim())
  );
  const [turnstileMisconfigured, setTurnstileMisconfigured] = useState(false);
  const [googleOAuthEnabled, setGoogleOAuthEnabled] = useState(false);
  const [defaultInstitution, setDefaultInstitution] =
    useState<PublicConfigResponse['defaultInstitution']>(null);

  const [mode, setMode] = useState<'university_email' | 'manual_review'>(
    isManualQuery ? 'manual_review' : 'university_email'
  );
  const userPickedModeRef = useRef(Boolean(isManualQuery));
  const [name, setName] = useState(searchParams.get('name') || '');
  const [email, setEmail] = useState(searchParams.get('email') || '');
  const [studentId, setStudentId] = useState('');
  const [selectedCollegeId, setSelectedCollegeId] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState('');
  const [turnstileResetNonce, setTurnstileResetNonce] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Domain detection state (checked in both modes so Method B can suggest switching to Method A)
  const [detectedCollege, setDetectedCollege] = useState<DetectedCollege | null>(null);
  const [detectionError, setDetectionError] = useState<string | null>(null);
  const [detectionCode, setDetectionCode] = useState<string | null>(null);
  const [isDetecting, setIsDetecting] = useState(false);

  const loadPublicConfig = useCallback(async () => {
    setConfigStatus('loading');
    setConfigUserMessage(null);
    setConfigRequestId(null);
    try {
      const res = await fetch('/api/config/public', { cache: 'no-store' });
      const data = (await res.json().catch(() => null)) as PublicConfigResponse | null;

      if (!data) {
        setConfigStatus('network_error');
        setConfigUserMessage('Please try again shortly.');
        return;
      }

      const isMulti = Boolean(data.multiUniversityEnabled);
      setMultiUniversityEnabled(isMulti);
      setTurnstileEnabled(Boolean(data.turnstileEnabled));
      setTurnstileMisconfigured(Boolean(data.turnstileMisconfigured));
      setGoogleOAuthEnabled(Boolean(data.googleOAuthEnabled));
      setDefaultInstitution(data.defaultInstitution || null);
      setConfigRequestId(data.requestId || null);

      if (data.defaultInstitution?.id && !isMulti) {
        setSelectedCollegeId(data.defaultInstitution.id);
        const approvedCount =
          data.defaultInstitution.approvedDomainsCount ??
          data.defaultInstitution.emailDomains?.length ??
          0;
        // Never assume an unconfirmed domain (such as candidate iilm.edu) is approved:
        // default students into admin-reviewed Enrollment Number registration until domains are confirmed.
        if (approvedCount === 0) {
          setMode((current) => (userPickedModeRef.current ? current : 'manual_review'));
        }
      }

      if (!res.ok) {
        setConfigStatus(
          data.status === 'schema_not_migrated'
            ? 'schema_not_migrated'
            : 'database_unavailable'
        );
        setConfigUserMessage(
          data.userMessage || 'Please try again shortly.'
        );
        return;
      }

      if (data.status && data.status !== 'ready') {
        setConfigStatus(data.status);
        setConfigUserMessage(
          data.userMessage || 'Please try again shortly.'
        );
        return;
      }

      if (!isMulti && !data.defaultInstitution?.id) {
        setConfigStatus('institution_not_initialized');
        setConfigUserMessage('Please try again shortly.');
        return;
      }

      setConfigStatus('ready');
      setConfigUserMessage(null);
    } catch {
      setConfigStatus('network_error');
      setConfigUserMessage('Check your internet connection and try again.');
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
              `LostLink is currently open only for ${defaultInstitution.name}.`
            );
          } else {
            setDetectedCollege(data.college);
            setDetectionError(null);
            setDetectionCode(null);
          }
        } else if (res.status >= 500) {
          setDetectedCollege(null);
          setDetectionCode('SERVER_ERROR');
          setDetectionError('Unable to check your email domain right now. Please retry shortly.');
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
    }, 260);

    return () => clearTimeout(timer);
  }, [email, configStatus, multiUniversityEnabled, defaultInstitution]);

  const passwordStrength = useMemo(() => evaluatePasswordStrength(password), [password]);
  const passwordsMatch = confirmPassword.length > 0 && password === confirmPassword;
  const passwordMismatch = confirmPassword.length > 0 && password !== confirmPassword;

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

  const resolvedInstitutionId =
    mode === 'university_email'
      ? detectedCollege?.id || ''
      : multiUniversityEnabled
      ? selectedCollegeId
      : defaultInstitution?.id || '';

  const disabledReason = useMemo<string | null>(() => {
    if (isLoading) return 'Creating your account...';
    if (configStatus === 'loading') return 'Checking campus availability...';
    if (configStatus === 'registration_closed') {
      return 'Student registration is temporarily paused.';
    }
    if (configStatus === 'verification_unavailable') {
      return 'Email verification is temporarily unavailable. Tap Try again above shortly.';
    }
    if (configStatus !== 'ready') {
      return "We're getting things ready. Tap Try again above shortly.";
    }
    if (turnstileMisconfigured) {
      return 'Human verification is temporarily unavailable. Contact campus support.';
    }
    if (name.trim().length < 2) return 'Enter your full name (at least 2 characters).';
    if (!email.trim() || !email.includes('@')) {
      return mode === 'university_email'
        ? 'Enter your university email address.'
        : 'Enter your personal email address.';
    }
    if (mode === 'university_email') {
      if (isDetecting) return 'Checking your university email domain...';
      if (!detectedCollege) {
        return 'Enter an approved university email, or switch to "No University Email".';
      }
    } else {
      if (detectedCollege) {
        return `Your email belongs to ${detectedCollege.name}. Switch to "University Email" above.`;
      }
      if (!resolvedInstitutionId) {
        return multiUniversityEnabled
          ? 'Select your university from the list.'
          : 'Tap Try again above to load campus details.';
      }
      if (studentId.trim().length < 2) {
        return 'Enter your Student Enrollment Number for campus review.';
      }
    }
    if (password.length < 8) return 'Create a password with at least 8 characters.';
    if (!confirmPassword) return 'Confirm your password.';
    if (password !== confirmPassword) return 'Passwords do not match.';
    if (!acceptedTerms) return 'Accept the custody terms and privacy policy to continue.';
    if (turnstileEnabled && !turnstileToken) {
      return 'Complete the verification check below.';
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
            'Account created, email delayed',
            res.emailError ||
              'Your account is saved. Tap Resend code on the next screen shortly.'
          );
        } else if (res.recovered) {
          success('Pending registration found', 'A fresh 6-digit code was sent to your inbox.');
        } else {
          success('Code sent', `Check ${email.trim()} for your 6-digit verification code.`);
        }

        const fallbackTarget = `/auth/verify-college?email=${encodeURIComponent(
          email.trim().toLowerCase()
        )}&college=${encodeURIComponent(resolvedInstitutionId)}${
          mode === 'manual_review' ? '&mode=manual' : ''
        }`;
        const nextDestination = appendFlowParams(res.redirectTo || fallbackTarget, {
          intent,
          next: nextParam,
          from: fromParam,
        });
        router.push(nextDestination);
      } else {
        setSubmitError(res.error || 'Could not complete registration.');
        error('Registration failed', res.error || 'Could not complete registration.');
        if (turnstileEnabled) {
          setTurnstileResetNonce((n) => n + 1);
        }
      }
    } catch {
      const msg = 'Could not reach the registration service. Please try again.';
      setSubmitError(msg);
      error('Network error', msg);
    } finally {
      setIsLoading(false);
    }
  };

  const configBlocked = configStatus !== 'ready' && configStatus !== 'loading';

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <h1 className="font-display text-[30px] sm:text-[34px] font-extrabold tracking-[-0.025em] leading-[1.12] text-[var(--ll-ink)]">
          Create student account
        </h1>
        <p className="text-[15px] text-[var(--ll-ink-muted)] leading-relaxed">
          {intent === 'lost'
            ? 'Verify your campus email once so you can post your lost item and track matches.'
            : intent === 'found'
            ? 'Verify your campus email once so you can list what you found and return it safely.'
            : 'Use your university email for quick verification, or submit your enrollment number for admin review.'}
        </p>
      </div>

      {/* 5-step onboarding progress indicator */}
      <RegistrationStepBar currentStep={1} />

      {/* Calm, Student-Friendly Service Availability Container (Section 14) */}
      {configStatus === 'loading' && (
        <div
          role="status"
          className="flex items-center gap-2.5 p-3.5 rounded-xl bg-[var(--ll-surface-subtle)] border border-[var(--ll-border)] text-[13px] text-[var(--ll-ink-muted)]"
        >
          <div className="w-4 h-4 border-2 border-[#163D30] dark:border-[#DAF69A] border-t-transparent rounded-full animate-spin shrink-0" />
          <span>Loading campus details...</span>
        </div>
      )}

      {configBlocked && (
        <ServiceStatusNotice
          title={
            configStatus === 'registration_closed'
              ? 'Registrations are currently paused.'
              : configStatus === 'verification_unavailable'
              ? 'Email verification is temporarily unavailable.'
              : "We're getting things ready."
          }
          message={
            configStatus === 'registration_closed'
              ? 'New student sign-ups are temporarily paused by campus administrators. Check back soon or reach out to support.'
              : configStatus === 'verification_unavailable' && googleOAuthEnabled
              ? `${configUserMessage || 'Email verification is temporarily unavailable.'} You can still sign in with Google on the Sign in page.`
              : configUserMessage || 'Please try again shortly.'
          }
          requestId={configRequestId}
          onRetry={configStatus === 'registration_closed' ? undefined : () => void loadPublicConfig()}
        />
      )}

      {turnstileMisconfigured && configStatus === 'ready' && (
        <ServiceStatusNotice
          title="Verification check temporarily unavailable."
          message="Please try again shortly or contact campus support if this continues."
          requestId={configRequestId}
        />
      )}

      {queryNotice === 'institutional_verification_required' && (
        <div className="p-3.5 rounded-xl bg-[#FEF3C7]/60 dark:bg-[#451A03]/35 border border-[#F59E0B]/40 text-[13px] text-[#92400E] dark:text-[#FDE68A] flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            Personal Google accounts cannot confirm campus membership automatically. Enter your Student Enrollment Number below for review.
          </span>
        </div>
      )}

      {!multiUniversityEnabled && configStatus === 'ready' && defaultInstitution && (
        <div className="flex items-center gap-3 p-3.5 rounded-xl bg-[var(--ll-surface-subtle)] border border-[var(--ll-border)]">
          <Building2
            className="w-4 h-4 text-[#163D30] dark:text-[#DAF69A] shrink-0"
            aria-hidden="true"
          />
          <div className="min-w-0">
            <p className="text-[14px] font-semibold text-[var(--ll-ink)] truncate">
              {defaultInstitution.name}
            </p>
            <p className="text-[12px] text-[var(--ll-ink-muted)]">
              {defaultInstitution.emailDomains.length > 0
                ? `Approved domain: ${defaultInstitution.emailDomains.map((d) => `@${d}`).join(', ')}`
                : 'Use "No University Email" for admin-reviewed Student ID verification.'}
            </p>
          </div>
        </div>
      )}

      {/* Registration Method Switcher */}
      <div
        role="tablist"
        aria-label="Registration method"
        className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[var(--ll-surface-subtle)] border border-[var(--ll-border)]"
      >
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'university_email'}
          onClick={() => {
            userPickedModeRef.current = true;
            setMode('university_email');
            setSubmitError(null);
          }}
          className={`min-h-[40px] px-3 rounded-lg text-[14px] font-semibold transition-colors ${
            mode === 'university_email'
              ? 'bg-[var(--ll-surface)] text-[var(--ll-ink)] shadow-xs'
              : 'text-[var(--ll-ink-muted)] hover:text-[var(--ll-ink)]'
          }`}
        >
          University Email
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'manual_review'}
          onClick={() => {
            userPickedModeRef.current = true;
            setMode('manual_review');
            setSubmitError(null);
          }}
          className={`min-h-[40px] px-3 rounded-lg text-[14px] font-semibold transition-colors ${
            mode === 'manual_review'
              ? 'bg-[var(--ll-surface)] text-[var(--ll-ink)] shadow-xs'
              : 'text-[var(--ll-ink-muted)] hover:text-[var(--ll-ink)]'
          }`}
        >
          No University Email
        </button>
      </div>

      {!multiUniversityEnabled &&
        configStatus === 'ready' &&
        mode === 'university_email' &&
        defaultInstitution &&
        (defaultInstitution.approvedDomainsCount ?? defaultInstitution.emailDomains.length) === 0 && (
          <div className="p-3.5 rounded-xl bg-[#FEF3C7]/60 dark:bg-[#451A03]/35 border border-[#F59E0B]/40 text-[13px] text-[#92400E] dark:text-[#FDE68A] flex items-start gap-2.5">
            <Info className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-1">
              <p className="leading-relaxed">
                Official student email domains for {defaultInstitution.name} are pending confirmation by campus administration. Use{' '}
                <strong>No University Email</strong> to verify your email and submit your Enrollment Number for admin approval.
              </p>
              <button
                type="button"
                onClick={() => {
                  userPickedModeRef.current = true;
                  setMode('manual_review');
                  setSubmitError(null);
                }}
                className="font-semibold underline"
              >
                Switch to &quot;No University Email&quot;
              </button>
            </div>
          </div>
        )}

      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <Input
          label="Full name *"
          type="text"
          placeholder="Your full name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
          autoComplete="name"
        />

        {mode === 'manual_review' && multiUniversityEnabled && (
          <Select
            label="University *"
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
        )}

        <Input
          label={mode === 'university_email' ? 'University email *' : 'Personal email *'}
          type="email"
          placeholder={
            mode === 'university_email'
              ? defaultInstitution?.emailDomains?.[0]
                ? `name@${defaultInstitution.emailDomains[0]}`
                : 'name@university.edu'
              : 'you@example.com'
          }
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            setSubmitError(null);
          }}
          helperText={
            mode === 'university_email'
              ? 'We will send a 6-digit code to verify ownership.'
              : 'We verify your email first, then a campus administrator reviews your Student Enrollment Number.'
          }
          required
          autoComplete="email"
        />

        {configStatus === 'ready' && isDetecting && (
          <div className="flex items-center gap-2 text-[13px] text-[var(--ll-ink-muted)]">
            <div className="w-3.5 h-3.5 border-2 border-[#163D30] dark:border-[#DAF69A] border-t-transparent rounded-full animate-spin" />
            <span>Checking email domain...</span>
          </div>
        )}

        {mode === 'university_email' && detectedCollege && !isDetecting && (
          <div className="flex items-center gap-2.5 p-3 rounded-xl bg-[var(--ll-surface-subtle)] border border-[var(--ll-border)] text-[13px]">
            <CheckCircle2
              className="w-4 h-4 text-[#15803D] dark:text-[#4ADE80] shrink-0"
              aria-hidden="true"
            />
            <span className="font-medium text-[var(--ll-ink)]">
              Matched {detectedCollege.name} (@{detectedCollege.domain})
            </span>
          </div>
        )}

        {mode === 'university_email' && detectionError && !isDetecting && email.includes('@') && (
          <div className="flex items-start gap-2.5 p-3.5 rounded-xl border border-[#F59E0B]/40 bg-[#FEF3C7]/60 dark:bg-[#451A03]/30 text-[13px] text-[#92400E] dark:text-[#FDE68A]">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-1">
              <p>{detectionError}</p>
              {detectionCode !== 'INSTITUTION_OUT_OF_SCOPE' && (
                <button
                  type="button"
                  onClick={() => {
                    setMode('manual_review');
                    setSubmitError(null);
                  }}
                  className="font-semibold underline"
                >
                  Switch to &quot;No University Email&quot; for admin review
                </button>
              )}
            </div>
          </div>
        )}

        {mode === 'manual_review' && manualModeUniversityMatch && (
          <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-[var(--ll-surface-subtle)] border border-[var(--ll-border)] text-[13px] text-[var(--ll-ink)]">
            <Info
              className="w-4 h-4 text-[#163D30] dark:text-[#DAF69A] shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <div className="space-y-1">
              <p>
                @{manualModeUniversityMatch.domain} is an approved email domain for{' '}
                {manualModeUniversityMatch.name}. Switch to University Email for quicker verification.
              </p>
              <button
                type="button"
                onClick={() => {
                  setMode('university_email');
                  setSubmitError(null);
                }}
                className="font-semibold text-[#163D30] dark:text-[#DAF69A] underline"
              >
                Switch to University Email
              </button>
            </div>
          </div>
        )}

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
          helperText="Used only for campus verification by staff and never shown publicly."
          required={mode === 'manual_review'}
        />

        <div className="space-y-2">
          <PasswordInput
            id="register-password"
            label="Password *"
            placeholder="Minimum 8 characters"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            autoComplete="new-password"
          />
          {password.length > 0 && (
            <div className="space-y-1">
              <div className="flex items-center gap-1.5">
                {[1, 2, 3, 4].map((bar) => (
                  <span
                    key={bar}
                    className={`h-1 flex-1 rounded-full transition-colors ${
                      passwordStrength.score >= bar
                        ? passwordStrength.colorClass
                        : 'bg-[var(--ll-border)]'
                    }`}
                  />
                ))}
                <span className="text-[12px] font-medium text-[var(--ll-ink-muted)] ml-1">
                  {passwordStrength.label}
                </span>
              </div>
              <p className="text-[12px] text-[var(--ll-ink-subtle)]">{passwordStrength.hint}</p>
            </div>
          )}
        </div>

        <div className="space-y-1.5">
          <PasswordInput
            id="register-confirm-password"
            label="Confirm password *"
            placeholder="Repeat password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            error={passwordMismatch ? 'Passwords do not match.' : undefined}
            required
            autoComplete="new-password"
          />
          {passwordsMatch && (
            <p className="text-[13px] text-[#15803D] dark:text-[#4ADE80] font-medium flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
              Passwords match
            </p>
          )}
        </div>

        <label className="flex items-start gap-2.5 cursor-pointer text-[13px] text-[var(--ll-ink-muted)] pt-1">
          <input
            type="checkbox"
            checked={acceptedTerms}
            onChange={(e) => setAcceptedTerms(e.target.checked)}
            className="mt-1 h-4 w-4 rounded border-[var(--ll-border-strong)] accent-[#163D30] shrink-0"
          />
          <span className="leading-relaxed">
            I agree to the{' '}
            <Link href="/terms" className="text-[#163D30] dark:text-[#DAF69A] font-medium underline">
              Terms of Property Custody
            </Link>{' '}
            and{' '}
            <Link href="/privacy" className="text-[#163D30] dark:text-[#DAF69A] font-medium underline">
              Privacy Policy
            </Link>
            , and will complete item handovers at supervised campus desks.
          </span>
        </label>

        {turnstileEnabled && (
          <TurnstileWidget
            action="register"
            resetNonce={turnstileResetNonce}
            onVerify={setTurnstileToken}
          />
        )}

        {submitError && (
          <div
            role="alert"
            className="p-3.5 rounded-xl border border-[#B91C1C]/25 bg-[#FEF2F2] dark:bg-[#450A0A]/40 text-[13px] text-[#991B1B] dark:text-[#FCA5A5] flex items-start gap-2.5"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{submitError}</span>
          </div>
        )}

        {disabledReason && !isLoading && (
          <p
            id="register-disabled-reason"
            className="text-[13px] text-[var(--ll-ink-muted)] bg-[var(--ll-surface-subtle)] border border-[var(--ll-border)] rounded-xl px-3.5 py-2.5 flex items-start gap-2"
          >
            <Info className="w-4 h-4 text-[var(--ll-ink-subtle)] shrink-0 mt-0.5" aria-hidden="true" />
            <span>{disabledReason}</span>
          </p>
        )}

        <Button
          type="submit"
          variant="primary"
          size="lg"
          aria-describedby={disabledReason ? 'register-disabled-reason' : undefined}
          className="w-full"
          disabled={Boolean(disabledReason)}
          isLoading={isLoading}
        >
          {mode === 'university_email'
            ? 'Continue to email verification'
            : 'Verify email and submit request'}
          <ArrowRight className="w-4 h-4" aria-hidden="true" />
        </Button>
      </form>

      <div className="pt-5 border-t border-[var(--ll-border)] space-y-3 text-center">
        <p className="text-[14px] text-[var(--ll-ink-muted)]">
          Already registered?{' '}
          <Link
            href={appendFlowParams('/login', { intent, next: nextParam, from: fromParam })}
            className="font-semibold text-[#163D30] dark:text-[#DAF69A] hover:underline"
          >
            Sign in
          </Link>
        </p>

        <div className="flex items-center justify-center gap-4 text-[13px] text-[var(--ll-ink-subtle)]">
          {multiUniversityEnabled && (
            <>
              <Link href="/colleges" className="hover:text-[var(--ll-ink)] transition-colors">
                College directory
              </Link>
              <span aria-hidden="true">·</span>
            </>
          )}
          <Link href="/college-admin/login" className="hover:text-[var(--ll-ink)] transition-colors">
            University admin
          </Link>
          <span aria-hidden="true">·</span>
          <Link href="/platform-admin/login" className="hover:text-[var(--ll-ink)] transition-colors">
            Platform admin
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function RegisterPage() {
  return (
    <AuthSplitShell
      asideHeading="Join your campus community."
      asideBody="Verify your university email once to report lost or found belongings, discover matches, and coordinate safe handovers at campus desks."
    >
      <Suspense
        fallback={
          <div className="py-12 text-center text-[14px] text-[var(--ll-ink-muted)]">
            Loading registration...
          </div>
        }
      >
        <RegisterForm />
      </Suspense>
    </AuthSplitShell>
  );
}
