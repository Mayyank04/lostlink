import { prisma } from '@/lib/db';
import { verifyRecoveryCode } from '@/lib/auth/mfa';

const TOTP_STEP_KEY_PREFIX = 'totp-last-step:';
const TOTP_STEP_RETENTION_MS = 24 * 60 * 60 * 1000; // 24h retention in RateLimitBucket

/**
 * Atomically records the highest accepted 30-second TOTP time-step for a user's login.
 * Rejects replays of the same step or any older step within the ±30s drift window,
 * even across concurrent serverless invocations (M-10).
 */
export async function consumeLoginTotpStepAtomically(
  userId: string,
  matchedStep: number
): Promise<boolean> {
  if (!Number.isInteger(matchedStep) || matchedStep <= 0) {
    return false;
  }

  const key = `${TOTP_STEP_KEY_PREFIX}${userId}`;
  const expireAt = new Date(Date.now() + TOTP_STEP_RETENTION_MS);

  const rows = await prisma.$queryRaw<Array<{ points: number }>>`
    INSERT INTO "RateLimitBucket" ("key", "points", "expireAt", "updatedAt")
    VALUES (${key}, ${matchedStep}, ${expireAt}, NOW())
    ON CONFLICT ("key") DO UPDATE
    SET
      "points" = EXCLUDED."points",
      "expireAt" = EXCLUDED."expireAt",
      "updatedAt" = NOW()
    WHERE "RateLimitBucket"."points" < EXCLUDED."points"
       OR "RateLimitBucket"."expireAt" <= NOW()
    RETURNING "points"
  `;

  return rows.length > 0;
}

/**
 * Atomically verifies and consumes a single-use MFA recovery code inside an
 * advisory-locked database transaction so parallel requests cannot reuse the same code (M-10).
 */
export async function consumeRecoveryCodeAtomically(
  userId: string,
  inputCode: string
): Promise<boolean> {
  const trimmed = (inputCode || '').trim();
  if (!trimmed) return false;

  const lockKey = `mfa-recovery:${userId}`;

  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`;

    const freshUser = await tx.user.findUnique({
      where: { id: userId },
      select: { mfaRecoveryCodes: true },
    });

    if (!freshUser || freshUser.mfaRecoveryCodes.length === 0) {
      return false;
    }

    const recCheck = verifyRecoveryCode(trimmed, freshUser.mfaRecoveryCodes);
    if (!recCheck.valid || typeof recCheck.matchedIndex !== 'number') {
      return false;
    }

    const remaining = freshUser.mfaRecoveryCodes.filter(
      (_, idx) => idx !== recCheck.matchedIndex
    );

    await tx.user.update({
      where: { id: userId },
      data: { mfaRecoveryCodes: remaining },
    });

    return true;
  });
}

