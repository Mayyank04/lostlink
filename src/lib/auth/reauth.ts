import crypto from 'crypto';
import { getAuthSecret } from '@/lib/config/env';
import { AppError } from '@/lib/errors';
import type { AuthenticatedUser } from './session';

export const SUDO_COOKIE_NAME = 'lostlink_sudo';
export const SUDO_TTL_MS = 15 * 60 * 1000; // 15 minutes after explicit step-up reauth
export const FRESH_LOGIN_SUDO_WINDOW_MS = 10 * 60 * 1000; // 10 minutes after fresh password+MFA login

function signSudoPayload(payload: string): string {
  return crypto
    .createHmac('sha256', getAuthSecret())
    .update(`admin-sudo:${payload}`)
    .digest('hex');
}

export function createSudoToken(userId: string, sessionId: string): {
  token: string;
  expiresAt: Date;
} {
  const expiresAt = new Date(Date.now() + SUDO_TTL_MS);
  const payload = `${userId}|${sessionId}|${expiresAt.getTime()}`;
  const sig = signSudoPayload(payload);
  const token = Buffer.from(`${payload}|${sig}`, 'utf8').toString('base64url');
  return { token, expiresAt };
}

export function verifySudoToken(
  token: string,
  expectedUserId: string,
  expectedSessionId?: string
): { valid: boolean; expiresAt: Date | null } {
  try {
    const decoded = Buffer.from(token, 'base64url').toString('utf8');
    const parts = decoded.split('|');
    if (parts.length !== 4) return { valid: false, expiresAt: null };
    const [userId, sessionId, expStr, sig] = parts;
    const exp = Number(expStr);
    if (!userId || !sessionId || !Number.isFinite(exp) || exp <= Date.now()) {
      return { valid: false, expiresAt: null };
    }
    if (userId !== expectedUserId) return { valid: false, expiresAt: null };
    if (expectedSessionId && sessionId !== expectedSessionId) {
      return { valid: false, expiresAt: null };
    }

    const expectedSig = signSudoPayload(`${userId}|${sessionId}|${expStr}`);
    const sigBuf = Buffer.from(sig, 'hex');
    const expBuf = Buffer.from(expectedSig, 'hex');
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return { valid: false, expiresAt: null };
    }

    return { valid: true, expiresAt: new Date(exp) };
  } catch {
    return { valid: false, expiresAt: null };
  }
}

export function extractSudoTokenFromRequest(req?: Request): string | null {
  if (!req) return null;
  const explicitHeader = req.headers.get('x-admin-reauth-token')?.trim();
  if (explicitHeader) return explicitHeader;

  const cookieHeader = req.headers.get('cookie');
  if (!cookieHeader) return null;

  const match = cookieHeader.match(new RegExp(`(?:^|;\\s*)${SUDO_COOKIE_NAME}=([^;]+)`));
  if (!match || !match[1]) return null;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return match[1];
  }
}

export function getSudoCookieOptions(expiresAt: Date) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax' as const,
    path: '/',
    expires: expiresAt,
    maxAge: Math.floor(SUDO_TTL_MS / 1000),
  };
}

export function getSudoStatus(
  req: Request | undefined,
  user: AuthenticatedUser
): {
  active: boolean;
  expiresAt: string | null;
  viaFreshSession: boolean;
} {
  const token = extractSudoTokenFromRequest(req);
  if (token) {
    const verified = verifySudoToken(token, user.id, user.sessionId);
    if (verified.valid && verified.expiresAt) {
      return {
        active: true,
        expiresAt: verified.expiresAt.toISOString(),
        viaFreshSession: false,
      };
    }
  }

  const forceCheck = req?.headers.get('x-force-reauth-check') === '1';
  if (!forceCheck && user.sessionCreatedAt) {
    const freshUntil = user.sessionCreatedAt.getTime() + FRESH_LOGIN_SUDO_WINDOW_MS;
    if (freshUntil > Date.now()) {
      return {
        active: true,
        expiresAt: new Date(freshUntil).toISOString(),
        viaFreshSession: true,
      };
    }
  }

  return {
    active: false,
    expiresAt: null,
    viaFreshSession: false,
  };
}

/**
 * Enforces recent administrator reauthentication (step-up Sudo Mode) on sensitive
 * privilege, domain-approval, suspension, archival, or maintenance-mode mutations.
 */
export function requireRecentAdminReauth(
  req: Request | undefined,
  user: AuthenticatedUser
): void {
  const status = getSudoStatus(req, user);
  if (!status.active) {
    throw new AppError(
      'Please confirm your administrator password (and authenticator code if MFA is enabled) to complete this sensitive action.',
      403,
      'REAUTH_REQUIRED'
    );
  }
}
