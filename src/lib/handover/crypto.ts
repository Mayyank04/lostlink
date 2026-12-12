import crypto from 'crypto';
import { getOtpHmacSecret } from '@/lib/config/env';

/**
 * Generates a cryptographically secure 6-digit numeric handover OTP.
 */
export function generateOTP(): string {
  return crypto.randomInt(100000, 1000000).toString();
}

/**
 * Generates a cryptographically secure URL-safe QR token.
 */
export function generateQrToken(): string {
  return crypto.randomBytes(24).toString('hex');
}

/**
 * Computes a keyed HMAC-SHA256 digest of a handover OTP or QR token.
 */
export function hashToken(token: string): string {
  return crypto
    .createHmac('sha256', getOtpHmacSecret())
    .update(`handover:${token.trim()}`)
    .digest('hex');
}

/**
 * Timing-safe comparison of a candidate token against a stored HMAC-SHA256 hash.
 * Also supports legacy unsalted SHA-256 hashes for records created before migration.
 */
export function verifyTokenHash(candidateToken: string, storedHash: string): boolean {
  try {
    const storedBuf = Buffer.from(storedHash, 'hex');

    const hmacHash = hashToken(candidateToken);
    const hmacBuf = Buffer.from(hmacHash, 'hex');
    if (hmacBuf.length === storedBuf.length && crypto.timingSafeEqual(hmacBuf, storedBuf)) {
      return true;
    }

    // Legacy unsalted SHA-256 verification compatibility for pre-existing handover rows
    const legacyHash = crypto.createHash('sha256').update(candidateToken.trim()).digest('hex');
    const legacyBuf = Buffer.from(legacyHash, 'hex');
    if (legacyBuf.length === storedBuf.length && crypto.timingSafeEqual(legacyBuf, storedBuf)) {
      return true;
    }

    return false;
  } catch {
    return false;
  }
}
