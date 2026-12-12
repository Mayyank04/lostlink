import crypto from 'crypto';
import { prisma } from '@/lib/db';
import { getOtpHmacSecret } from '@/lib/config/env';
import { authConfig } from '@/lib/config/auth';
import { sendVerificationOtpEmail, EmailDeliveryError } from '@/lib/email/provider';
import { isSandboxModeEnabled, isSandboxOtpValid } from './sandbox';

export type OtpPurpose =
  | 'REGISTRATION'
  | 'LOGIN_OTP'
  | 'EMAIL_VERIFICATION'
  | 'COLLEGE_VERIFY';

const OTP_EXPIRY_MINUTES = authConfig.otp.expiryMinutes;
const MAX_VERIFICATION_ATTEMPTS = authConfig.otp.maxAttempts;
const RESEND_COOLDOWN_SECONDS = authConfig.otp.resendCooldownSeconds;

export class OtpCooldownError extends Error {
  public readonly retryAfterSeconds: number;
  constructor(retryAfterSeconds: number) {
    super(`Please wait ${retryAfterSeconds} second(s) before requesting another verification code.`);
    this.name = 'OtpCooldownError';
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

/**
 * Computes a keyed HMAC-SHA256 verifier binding the OTP to its exact purpose,
 * email address, and institution ID. Prevents rainbow-table attacks and global collisions.
 */
export function computeOtpVerifier(params: {
  otp: string;
  email: string;
  purpose: OtpPurpose;
  collegeId?: string | null;
}): string {
  const normalizedEmail = params.email.trim().toLowerCase();
  const scope = `${params.purpose}|${normalizedEmail}|${params.collegeId || ''}|${params.otp.trim()}`;
  return crypto
    .createHmac('sha256', getOtpHmacSecret())
    .update(scope)
    .digest('hex');
}

export interface CreateOtpOptions {
  purpose?: OtpPurpose;
  collegeName?: string;
  enforceCooldown?: boolean;
}

/**
 * Generates, stores (HMAC-SHA256 verifier only), and dispatches a single-use 6-digit OTP.
 * Throws EmailDeliveryError if the configured production email provider fails.
 */
export async function createEmailVerificationOTP(
  email: string,
  collegeId?: string,
  userId?: string,
  options: CreateOtpOptions = {}
): Promise<string> {
  const normalizedEmail = email.trim().toLowerCase();
  const purpose: OtpPurpose = options.purpose || 'EMAIL_VERIFICATION';
  const enforceCooldown = options.enforceCooldown ?? false;

  // Optional per-email resend cooldown guard
  if (enforceCooldown) {
    const recentToken = await prisma.verificationToken.findFirst({
      where: {
        identifier: normalizedEmail,
        purpose,
        consumedAt: null,
      },
      orderBy: { createdAt: 'desc' },
    });

    if (recentToken) {
      const elapsedSeconds = Math.floor((Date.now() - recentToken.createdAt.getTime()) / 1000);
      if (elapsedSeconds < RESEND_COOLDOWN_SECONDS) {
        throw new OtpCooldownError(RESEND_COOLDOWN_SECONDS - elapsedSeconds);
      }
    }
  }

  // 1. Invalidate any prior unconsumed challenges for this email + purpose
  await prisma.verificationToken.deleteMany({
    where: {
      identifier: normalizedEmail,
      purpose,
      ...(collegeId ? { collegeId } : {}),
    },
  });

  // 2. Cryptographically secure 6-digit OTP + keyed HMAC-SHA256 verifier
  const rawOtp = crypto.randomInt(100000, 1000000).toString();
  const tokenHash = computeOtpVerifier({
    otp: rawOtp,
    email: normalizedEmail,
    purpose,
    collegeId: collegeId || null,
  });
  const expiresAt = new Date(Date.now() + OTP_EXPIRY_MINUTES * 60 * 1000);

  // 3. Persist hashed verifier bound to purpose, email, institution, and optional user
  const record = await prisma.verificationToken.create({
    data: {
      identifier: normalizedEmail,
      purpose,
      collegeId: collegeId || null,
      userId: userId || null,
      token: tokenHash,
      attempts: 0,
      maxAttempts: MAX_VERIFICATION_ATTEMPTS,
      expiresAt,
    },
  });

  // 4. Actually deliver email via configured provider (Resend / SMTP / dev test)
  try {
    await sendVerificationOtpEmail({
      to: normalizedEmail,
      otp: rawOtp,
      purpose,
      collegeName: options.collegeName,
      expiryMinutes: OTP_EXPIRY_MINUTES,
    });
  } catch (err) {
    // Roll back persisted challenge if email failed to send so user isn't locked out by cooldown
    await prisma.verificationToken.delete({ where: { id: record.id } }).catch(() => {});
    if (err instanceof EmailDeliveryError) {
      throw err;
    }
    throw new EmailDeliveryError(
      'Unable to deliver verification email. Please try again later.',
      'OTP_EMAIL_FAILED',
      503
    );
  }

  // NEVER log production OTP values
  if (process.env.NODE_ENV === 'development') {
    console.log(
      `[DEV_OTP] Verification code for ${normalizedEmail} (${purpose}): ${rawOtp} (expires in ${OTP_EXPIRY_MINUTES}m)`
    );
  }

  return rawOtp;
}

export interface VerifyOtpOptions {
  purpose?: OtpPurpose;
  allowSandbox?: boolean;
}

/**
 * Validates a submitted OTP with timing-safe keyed HMAC comparison, purpose & college binding,
 * atomic attempt limits, expiration, and atomic single-use consumption.
 */
export async function verifyEmailVerificationOTP(
  email: string,
  candidateOtp: string,
  collegeId?: string,
  options: VerifyOtpOptions = {}
): Promise<{ success: boolean; error?: string; tokenRecord?: any; isSandbox?: boolean }> {
  const normalizedEmail = email.trim().toLowerCase();
  const trimmedOtp = (candidateOtp || '').trim();
  const purpose = options.purpose;
  const allowSandbox = options.allowSandbox ?? true;

  if (!/^\d{6}$/.test(trimmedOtp)) {
    return {
      success: false,
      error: 'Please enter a valid 6-digit verification code.',
    };
  }

  const whereClause: Record<string, unknown> = {
    identifier: normalizedEmail,
  };
  if (purpose) {
    whereClause.purpose = purpose;
  }
  if (collegeId) {
    whereClause.collegeId = collegeId;
  }

  const activeRecord = await prisma.verificationToken.findFirst({
    where: whereClause,
    orderBy: { createdAt: 'desc' },
  });

  // Local-development-only sandbox check (STRICTLY disabled in production & preview)
  if (allowSandbox && isSandboxModeEnabled() && isSandboxOtpValid(trimmedOtp)) {
    if (activeRecord) {
      if (activeRecord.consumedAt) {
        return {
          success: false,
          error: 'This verification code has already been used. Please request a new code.',
        };
      }
      if (activeRecord.expiresAt <= new Date()) {
        await prisma.verificationToken.delete({ where: { id: activeRecord.id } }).catch(() => {});
        return {
          success: false,
          error: 'Verification code has expired. Please request a new code.',
        };
      }
      if (activeRecord.attempts >= activeRecord.maxAttempts) {
        return {
          success: false,
          error: 'Maximum verification attempts exceeded. Please request a new code.',
        };
      }
      if (collegeId && activeRecord.collegeId && activeRecord.collegeId !== collegeId) {
        return {
          success: false,
          error: 'Verification code does not belong to the selected institution.',
        };
      }

      const consumed = await prisma.verificationToken.updateMany({
        where: {
          id: activeRecord.id,
          consumedAt: null,
          attempts: { lt: activeRecord.maxAttempts },
          expiresAt: { gt: new Date() },
        },
        data: { consumedAt: new Date() },
      });

      if (consumed.count === 0) {
        return {
          success: false,
          error: 'This verification code has already been used or expired. Please request a new code.',
        };
      }
    }

    return {
      success: true,
      isSandbox: true,
      tokenRecord: {
        identifier: normalizedEmail,
        collegeId: collegeId || activeRecord?.collegeId || null,
        consumedAt: new Date(),
        isSandbox: true,
      },
    };
  }

  if (!activeRecord) {
    return {
      success: false,
      error: 'Verification code is invalid or has expired. Please request a new code.',
    };
  }

  if (activeRecord.consumedAt) {
    return {
      success: false,
      error: 'This verification code has already been used. Please request a new code.',
    };
  }

  const now = new Date();
  if (activeRecord.expiresAt <= now) {
    await prisma.verificationToken.delete({ where: { id: activeRecord.id } }).catch(() => {});
    return {
      success: false,
      error: 'Verification code has expired. Please request a new code.',
    };
  }

  if (activeRecord.attempts >= activeRecord.maxAttempts) {
    return {
      success: false,
      error: 'Maximum verification attempts exceeded. For security, this challenge has been locked. Please request a new code.',
    };
  }

  if (collegeId && activeRecord.collegeId && activeRecord.collegeId !== collegeId) {
    return {
      success: false,
      error: 'Verification code does not belong to the selected institution.',
    };
  }

  const recordPurpose = (activeRecord.purpose || 'EMAIL_VERIFICATION') as OtpPurpose;
  const candidateHash = computeOtpVerifier({
    otp: trimmedOtp,
    email: normalizedEmail,
    purpose: recordPurpose,
    collegeId: activeRecord.collegeId,
  });

  const candidateBuf = Buffer.from(candidateHash, 'hex');
  const storedBuf = Buffer.from(activeRecord.token, 'hex');

  let isMatch = false;
  if (candidateBuf.length === storedBuf.length) {
    isMatch = crypto.timingSafeEqual(candidateBuf, storedBuf);
  }

  if (!isMatch) {
    // Atomic increment with cap guard so concurrent brute-force requests cannot bypass maxAttempts
    const updated = await prisma.verificationToken.update({
      where: { id: activeRecord.id },
      data: { attempts: { increment: 1 } },
      select: { attempts: true, maxAttempts: true },
    });

    const remainingAttempts = Math.max(0, updated.maxAttempts - updated.attempts);
    return {
      success: false,
      error:
        remainingAttempts > 0
          ? `Incorrect verification code. ${remainingAttempts} attempt(s) remaining.`
          : 'Maximum verification attempts exceeded. Please request a new code.',
    };
  }

  // Atomic single-use consumption preventing concurrent replay
  const consumeResult = await prisma.verificationToken.updateMany({
    where: {
      id: activeRecord.id,
      consumedAt: null,
      attempts: { lt: activeRecord.maxAttempts },
      expiresAt: { gt: new Date() },
    },
    data: { consumedAt: new Date() },
  });

  if (consumeResult.count === 0) {
    return {
      success: false,
      error: 'This verification code has already been used or locked. Please request a new code.',
    };
  }

  return { success: true, tokenRecord: activeRecord };
}
