/**
 * LostLink — Sandbox Authentication Mode (Strictly Local Development Only)
 *
 * Security Invariants:
 * 1. ALWAYS disabled when NODE_ENV === 'production'.
 * 2. ALWAYS disabled on Vercel production and preview deployments (VERCEL_ENV === 'production' | 'preview').
 * 3. NEVER grants administrator or moderator privileges.
 */

export const SANDBOX_OTP = '123456';

export function isSandboxModeEnabled(): boolean {
  if (process.env.NODE_ENV === 'production') {
    return false;
  }

  if (process.env.VERCEL_ENV === 'production' || process.env.VERCEL_ENV === 'preview') {
    return false;
  }

  const flag =
    process.env.AUTH_SANDBOX_MODE ||
    process.env.NEXT_PUBLIC_AUTH_SANDBOX_MODE;

  return flag === 'true' || flag === '1';
}

export function isSandboxOtpValid(candidateOtp?: string | null): boolean {
  if (!isSandboxModeEnabled()) {
    return false;
  }

  if (!candidateOtp || typeof candidateOtp !== 'string') {
    return false;
  }

  return candidateOtp.trim() === SANDBOX_OTP;
}

export function getSandboxStatus(): {
  enabled: boolean;
  sandboxOtp: string | null;
  label: string | null;
} {
  const enabled = isSandboxModeEnabled();
  return {
    enabled,
    sandboxOtp: enabled ? SANDBOX_OTP : null,
    label: enabled ? `LOCAL SANDBOX MODE — TEST OTP: ${SANDBOX_OTP}` : null,
  };
}
