import argon2 from 'argon2';
import { authConfig } from '@/lib/config/auth';

const MAX_PASSWORD_LENGTH = 128;

/**
 * Hash a plain text password using Argon2id with OWASP-recommended parameters.
 */
export async function hashPassword(password: string): Promise<string> {
  if (!password || password.length > MAX_PASSWORD_LENGTH) {
    throw new Error(`Password must be between 1 and ${MAX_PASSWORD_LENGTH} characters.`);
  }
  return argon2.hash(password, {
    type: argon2.argon2id,
    memoryCost: authConfig.argon2Options.memoryCost,
    timeCost: authConfig.argon2Options.timeCost,
    parallelism: authConfig.argon2Options.parallelism,
  });
}

/**
 * Verify a plain text password against an Argon2id hash.
 */
export async function verifyPassword(hash: string, plainText: string): Promise<boolean> {
  if (!hash || !plainText || plainText.length > MAX_PASSWORD_LENGTH) {
    return false;
  }
  try {
    return await argon2.verify(hash, plainText);
  } catch {
    return false;
  }
}
