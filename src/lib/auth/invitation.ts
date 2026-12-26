import crypto from 'crypto';

/**
 * Computes a 64-character SHA-256 hex digest for administrator invitation tokens
 * so raw invitation links are never stored in plaintext in PostgreSQL (M-7).
 */
export function hashInvitationToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken.trim()).digest('hex');
}
