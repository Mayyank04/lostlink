import { env, getAuthSecret } from './env';

export const authConfig = {
  cookieName: 'lostlink_session',
  get sessionDurationDays(): number {
    const days = Number(process.env.SESSION_EXPIRY_DAYS || env.SESSION_EXPIRY_DAYS || 7);
    return Number.isFinite(days) && days >= 1 && days <= 30 ? Math.floor(days) : 7;
  },
  get sessionDurationSeconds(): number {
    return this.sessionDurationDays * 24 * 60 * 60;
  },
  getSecretKey(): string {
    return getAuthSecret();
  },
  argon2Options: {
    memoryCost: 19456, // OWASP minimum 19 MiB (fast & memory-safe inside Vercel serverless functions)
    timeCost: 2,
    parallelism: 1,
  },
  otp: {
    expiryMinutes: 10,
    length: 6,
    maxAttempts: 5,
    resendCooldownSeconds: 60,
  },
} as const;
