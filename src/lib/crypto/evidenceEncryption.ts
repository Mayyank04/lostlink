import crypto from 'crypto';
import { getEvidenceEncryptionSecret } from '@/lib/config/env';

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12; // 96-bit IV recommended for GCM

function getEncryptionKey(): Buffer {
  const secret = getEvidenceEncryptionSecret();
  return crypto.createHash('sha256').update(secret).digest();
}

export interface EncryptedPayload {
  v: number;
  iv: string; // hex
  tag: string; // hex
  data: string; // hex
}

function isEncryptedEnvelope(value: unknown): value is EncryptedPayload {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Record<string, unknown>;
  return (
    candidate.v === 1 &&
    typeof candidate.iv === 'string' &&
    typeof candidate.tag === 'string' &&
    typeof candidate.data === 'string'
  );
}

/**
 * Encrypts sensitive ownership evidence (serial numbers, proof receipts, notes)
 * using AES-256-GCM authenticated encryption at rest.
 */
export function encryptEvidence(data: unknown): string {
  if (data === null || data === undefined || data === '') return '';
  const plainText = typeof data === 'string' ? data : JSON.stringify(data);
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(IV_LENGTH);

  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  let encrypted = cipher.update(plainText, 'utf8', 'hex');
  encrypted += cipher.final('hex');
  const tag = cipher.getAuthTag().toString('hex');

  const payload: EncryptedPayload = {
    v: 1,
    iv: iv.toString('hex'),
    tag,
    data: encrypted,
  };

  return JSON.stringify(payload);
}

/**
 * Decrypts authenticated AES-256-GCM evidence payloads.
 * - If a v1 authenticated envelope fails GCM tag verification (tampered data or key mismatch),
 *   returns `null` instead of leaking raw `{ v: 1, iv, tag, data }` JSON strings (L-4).
 * - Preserves backward-compatible fallback for legacy unencrypted JSON or plaintext records.
 */
export function decryptEvidence(rawCipher: string): any {
  if (!rawCipher) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawCipher);
  } catch {
    return rawCipher;
  }

  if (isEncryptedEnvelope(parsed)) {
    try {
      const key = getEncryptionKey();
      const iv = Buffer.from(parsed.iv, 'hex');
      const tag = Buffer.from(parsed.tag, 'hex');

      const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
      decipher.setAuthTag(tag);

      let decrypted = decipher.update(parsed.data, 'hex', 'utf8');
      decrypted += decipher.final('utf8');

      try {
        return JSON.parse(decrypted);
      } catch {
        return decrypted;
      }
    } catch {
      return null;
    }
  }

  return parsed;
}

/**
 * Encrypts a 6-digit handover OTP before persisting on Claim.handoverCode (M-11).
 */
export function encryptHandoverCode(rawOtp: string): string {
  return encryptEvidence({ otp: rawOtp.trim() });
}

/**
 * Decrypts Claim.handoverCode for authorized viewers (claimant or campus custodian).
 * Supports legacy 6-digit plaintext rows transparently while decrypting AES-256-GCM records.
 */
export function decryptHandoverCode(stored?: string | null): string | null {
  if (!stored) return null;
  const trimmed = stored.trim();
  if (/^\d{6}$/.test(trimmed)) {
    return trimmed;
  }

  const decrypted = decryptEvidence(trimmed);
  if (decrypted && typeof decrypted === 'object' && typeof decrypted.otp === 'string') {
    const otp = decrypted.otp.trim();
    return /^\d{6}$/.test(otp) ? otp : null;
  }
  if (typeof decrypted === 'string' && /^\d{6}$/.test(decrypted.trim())) {
    return decrypted.trim();
  }
  return null;
}
