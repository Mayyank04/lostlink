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
 * Uses a transaction-scoped advisory lock per email+purpose so concurrent requests cannot
 * race cooldown checks or leave multiple active valid challenges.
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

  const rawOtp = crypto.randomInt(100000, 1000000).toString();
  const tokenHash = computeOtpVerifier({
    otp: rawOtp,
    email: normalizedEmail,
    purpose,
    collegeId: collegeId || null,
  });
  const expiresAt = new Date(Date.now() + OTP_EXPIRY_MINUTES * 60 * 1000);
  const lockKey = `otp-create:${normalizedEmail}:${purpose}`;

  // Atomically enforce cooldown, invalidate prior challenges, and create new verifier
  const record = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`;

    if (enforceCooldown) {
      const recentToken = await tx.verificationToken.findFirst({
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

    await tx.verificationToken.deleteMany({
      where: {
        identifier: normalizedEmail,
        purpose,
        ...(collegeId ? { collegeId } : {}),
      },
    });

    return tx.verificationToken.create({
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
  });

  // Deliver email via configured provider (Resend / SMTP / dev test)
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
  /**
   * Expected OTP purpose(s). Always enforced (defaults to 'EMAIL_VERIFICATION' when omitted
   * for direct legacy helper calls; all API routes MUST pass their exact purpose explicitly).
   */
  purpose?: OtpPurpose | OtpPurpose[];
  allowSandbox?: boolean;
}

/**
 * Validates a submitted OTP with strict purpose & college binding, timing-safe keyed HMAC
 * comparison, serialized atomic attempt tracking (preventing parallel brute-force races),
 * expiration enforcement, and atomic single-use consumption.
 */
export async function verifyEmailVerificationOTP(
  email: string,
  candidateOtp: string,
  collegeId?: string,
  options: VerifyOtpOptions = {}
): Promise<{ success: boolean; error?: string; tokenRecord?: any; isSandbox?: boolean }> {
  const normalizedEmail = email.trim().toLowerCase();
  const trimmedOtp = (candidateOtp || '').trim();
  const allowedPurposes: OtpPurpose[] = options.purpose
    ? Array.isArray(options.purpose)
      ? options.purpose
      : [options.purpose]
    : ['EMAIL_VERIFICATION'];
  const allowSandbox = options.allowSandbox ?? true;

  if (!/^\d{6}$/.test(trimmedOtp)) {
    return {
      success: false,
      error: 'Please enter a valid 6-digit verification code.',
    };
  }

  const lockKey = `otp-verify:${normalizedEmail}`;

  // Serialize verification attempts per email inside a PostgreSQL advisory-locked transaction
  // so concurrent guesses cannot bypass maxAttempts or double-consume a token.
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`;

    const whereClause: Record<string, unknown> = {
      identifier: normalizedEmail,
      purpose: allowedPurposes.length === 1 ? allowedPurposes[0] : { in: allowedPurposes },
    };
    if (collegeId) {
      whereClause.collegeId = collegeId;
    }

    const activeRecord = await tx.verificationToken.findFirst({
      where: whereClause,
      orderBy: { createdAt: 'desc' },
    });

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
      await tx.verificationToken.delete({ where: { id: activeRecord.id } }).catch(() => {});
      return {
        success: false,
        error: 'Verification code has expired. Please request a new code.',
      };
    }

    if (activeRecord.attempts >= activeRecord.maxAttempts) {
      return {
        success: false,
        error:
          'Maximum verification attempts exceeded. For security, this challenge has been locked. Please request a new code.',
      };
    }

    if (activeRecord.collegeId && (!collegeId || activeRecord.collegeId !== collegeId)) {
      return {
        success: false,
        error: 'Verification code does not belong to the selected institution.',
      };
    }

    // Local-development-only sandbox check (STRICTLY disabled in production & preview,
    // and now requires an active, unexpired, unconsumed challenge matching the exact purpose).
    if (allowSandbox && isSandboxModeEnabled() && isSandboxOtpValid(trimmedOtp)) {
      const consumed = await tx.verificationToken.updateMany({
        where: {
          id: activeRecord.id,
          consumedAt: null,
          attempts: { lt: activeRecord.maxAttempts },
          expiresAt: { gt: now },
        },
        data: { consumedAt: now },
      });

      if (consumed.count === 0) {
        return {
          success: false,
          error: 'This verification code has already been used or expired. Please request a new code.',
        };
      }

      return {
        success: true,
        isSandbox: true,
        tokenRecord: {
          ...activeRecord,
          consumedAt: now,
          isSandbox: true,
        },
      };
    }

    // Atomically increment attempt counter BEFORE verification completes inside the locked tx
    const incremented = await tx.verificationToken.updateMany({
      where: {
        id: activeRecord.id,
        consumedAt: null,
        attempts: { lt: activeRecord.maxAttempts },
        expiresAt: { gt: now },
      },
      data: { attempts: { increment: 1 } },
    });

    if (incremented.count === 0) {
      return {
        success: false,
        error: 'Maximum verification attempts exceeded or code expired. Please request a new code.',
      };
    }

    const nextAttempts = activeRecord.attempts + 1;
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
      const remainingAttempts = Math.max(0, activeRecord.maxAttempts - nextAttempts);
      return {
        success: false,
        error:
          remainingAttempts > 0
            ? `Incorrect verification code. ${remainingAttempts} attempt(s) remaining.`
            : 'Maximum verification attempts exceeded. Please request a new code.',
      };
    }

    // Atomic single-use consumption preventing replay
    const consumeResult = await tx.verificationToken.updateMany({
      where: {
        id: activeRecord.id,
        consumedAt: null,
        expiresAt: { gt: now },
      },
      data: { consumedAt: now },
    });

    if (consumeResult.count === 0) {
      return {
        success: false,
        error: 'This verification code has already been used or locked. Please request a new code.',
      };
    }

    return { success: true, tokenRecord: { ...activeRecord, consumedAt: now } };
  });
}
