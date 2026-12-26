import crypto from 'crypto';
import { importJWK, SignJWT } from 'jose';
import { prisma } from '@/lib/db';
import { validateSafeUrl } from '@/lib/security/ssrf';
import { logger } from '@/lib/logger';

export interface WebPushPayload {
  title: string;
  body: string;
  url: string;
}

export interface WebPushDispatchResult {
  attempted: number;
  delivered: number;
  pruned: number;
  skippedReason?: 'not_configured' | 'no_subscriptions';
}

function getVapidConfig(): {
  publicKey: string;
  privateKey: string;
  subject: string;
} | null {
  const publicKey = (
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ||
    process.env.VAPID_PUBLIC_KEY ||
    ''
  ).trim();
  const privateKey = (process.env.VAPID_PRIVATE_KEY || '').trim();
  if (!publicKey || !privateKey) {
    return null;
  }

  const rawSubject = (process.env.VAPID_SUBJECT || '').trim();
  const subject =
    rawSubject && (rawSubject.startsWith('mailto:') || rawSubject.startsWith('https://'))
      ? rawSubject
      : 'mailto:noreply@mail.lostlink.cv';

  return { publicKey, privateKey, subject };
}

export function isWebPushConfigured(): boolean {
  return Boolean(getVapidConfig());
}

/**
 * Builds an RFC 8292 VAPID Authorization header (`vapid t=<es256-jwt>, k=<base64url-pubkey>`).
 */
export async function buildVapidAuthorizationHeader(params: {
  endpoint: string;
  publicKey: string;
  privateKey: string;
  subject: string;
}): Promise<string> {
  const origin = new URL(params.endpoint).origin;
  const pubBuf = Buffer.from(params.publicKey, 'base64url');
  const privBuf = Buffer.from(params.privateKey, 'base64url');

  if (pubBuf.length !== 65 || pubBuf[0] !== 0x04) {
    throw new Error('VAPID public key must be an uncompressed 65-byte P-256 point (base64url).');
  }
  if (privBuf.length !== 32) {
    throw new Error('VAPID private key must be a 32-byte P-256 scalar (base64url).');
  }

  const jwk = {
    kty: 'EC',
    crv: 'P-256',
    x: pubBuf.subarray(1, 33).toString('base64url'),
    y: pubBuf.subarray(33, 65).toString('base64url'),
    d: privBuf.toString('base64url'),
  };

  const signingKey = await importJWK(jwk, 'ES256');
  const exp = Math.floor(Date.now() / 1000) + 12 * 60 * 60;

  const jwt = await new SignJWT({ aud: origin, sub: params.subject })
    .setProtectedHeader({ typ: 'JWT', alg: 'ES256' })
    .setExpirationTime(exp)
    .sign(signingKey);

  return `vapid t=${jwt}, k=${params.publicKey}`;
}

/**
 * Encrypts a JSON payload according to RFC 8291 + RFC 8188 (`Content-Encoding: aes128gcm`)
 * using Node's native P-256 ECDH, HKDF-SHA256, and AES-128-GCM.
 */
export function encryptWebPushPayload(
  payloadJson: string,
  p256dhBase64Url: string,
  authBase64Url: string
): Buffer {
  const uaPublic = Buffer.from(p256dhBase64Url, 'base64url');
  const authSecret = Buffer.from(authBase64Url, 'base64url');

  if (uaPublic.length !== 65 || uaPublic[0] !== 0x04) {
    throw new Error('Subscriber p256dh key must be a valid 65-byte uncompressed P-256 public key.');
  }
  if (authSecret.length !== 16) {
    throw new Error('Subscriber auth secret must be 16 bytes.');
  }

  const serverEcdh = crypto.createECDH('prime256v1');
  serverEcdh.generateKeys();
  const asPublic = serverEcdh.getPublicKey();
  const sharedSecret = serverEcdh.computeSecret(uaPublic);

  const keyInfo = Buffer.concat([
    Buffer.from('WebPush: info\0', 'utf8'),
    uaPublic,
    asPublic,
  ]);

  const ikm = Buffer.from(crypto.hkdfSync('sha256', sharedSecret, authSecret, keyInfo, 32));
  const salt = crypto.randomBytes(16);

  const cek = Buffer.from(
    crypto.hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: aes128gcm\0', 'utf8'), 16)
  );
  const nonce = Buffer.from(
    crypto.hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: nonce\0', 'utf8'), 12)
  );

  // RFC 8188 final record delimiter 0x02
  const plaintext = Buffer.concat([Buffer.from(payloadJson, 'utf8'), Buffer.from([0x02])]);
  const cipher = crypto.createCipheriv('aes-128-gcm', cek, nonce);
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final(), cipher.getAuthTag()]);

  // 86-byte aes128gcm header: salt (16) || rs (4, BE) || idlen (1) || keyid (65)
  const header = Buffer.alloc(16 + 4 + 1 + asPublic.length);
  salt.copy(header, 0);
  header.writeUInt32BE(4096, 16);
  header.writeUInt8(asPublic.length, 20);
  asPublic.copy(header, 21);

  return Buffer.concat([header, ciphertext]);
}

function sanitizePushPayload(payload: WebPushPayload): WebPushPayload {
  const safeUrl =
    typeof payload.url === 'string' && payload.url.startsWith('/') && !payload.url.startsWith('//')
      ? payload.url.slice(0, 200)
      : '/notifications';

  return {
    title: payload.title.replace(/\s+/g, ' ').trim().slice(0, 80) || 'LostLink Update',
    body:
      payload.body.replace(/\s+/g, ' ').trim().slice(0, 140) ||
      'Open LostLink to view your campus recovery update securely.',
    url: safeUrl,
  };
}

/**
 * Dispatches privacy-safe Web Push notifications to all active browser subscriptions of `userId`.
 * Automatically prunes expired (404 / 410) push subscriptions.
 * Never throws on provider failure so primary database writes remain unaffected.
 */
export async function sendWebPushToUser(
  userId: string,
  payload: WebPushPayload
): Promise<WebPushDispatchResult> {
  const vapid = getVapidConfig();
  if (!vapid) {
    return { attempted: 0, delivered: 0, pruned: 0, skippedReason: 'not_configured' };
  }

  const subscriptions = await prisma.pushSubscription.findMany({
    where: { userId },
    orderBy: { updatedAt: 'desc' },
    take: 10,
  });

  if (subscriptions.length === 0) {
    return { attempted: 0, delivered: 0, pruned: 0, skippedReason: 'no_subscriptions' };
  }

  const safePayload = JSON.stringify(sanitizePushPayload(payload));
  let delivered = 0;
  const staleIds: string[] = [];

  await Promise.all(
    subscriptions.map(async (sub) => {
      const check = validateSafeUrl(sub.endpoint, { allowedProtocols: ['https:'] });
      if (!check.safe) {
        staleIds.push(sub.id);
        return;
      }

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 2000);
      try {
        const authorization = await buildVapidAuthorizationHeader({
          endpoint: sub.endpoint,
          publicKey: vapid.publicKey,
          privateKey: vapid.privateKey,
          subject: vapid.subject,
        });
        const encryptedBody = encryptWebPushPayload(safePayload, sub.p256dh, sub.auth);

        const res = await fetch(sub.endpoint, {
          method: 'POST',
          headers: {
            Authorization: authorization,
            'Content-Encoding': 'aes128gcm',
            'Content-Type': 'application/octet-stream',
            TTL: '86400',
            Urgency: 'normal',
          },
          body: new Uint8Array(encryptedBody),
          signal: controller.signal,
        });

        if (res.status >= 200 && res.status < 300) {
          delivered++;
        } else if (res.status === 404 || res.status === 410) {
          staleIds.push(sub.id);
        } else {
          logger.warn('[WebPush] Non-success push delivery status', {
            status: res.status,
            subscriptionId: sub.id,
          });
        }
      } catch (err) {
        logger.warn('[WebPush] Failed to dispatch browser push notification', {
          subscriptionId: sub.id,
          error: err instanceof Error ? err.message : 'unknown_error',
        });
      } finally {
        clearTimeout(timeout);
      }
    })
  );

  if (staleIds.length > 0) {
    await prisma.pushSubscription
      .deleteMany({
        where: { id: { in: staleIds }, userId },
      })
      .catch(() => {});
  }

  return {
    attempted: subscriptions.length,
    delivered,
    pruned: staleIds.length,
  };
}
