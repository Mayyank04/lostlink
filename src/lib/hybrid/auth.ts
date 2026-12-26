import crypto from 'crypto';
import { prisma } from '@/lib/db';
import { checkDistributedRateLimit, getClientIp } from '@/lib/auth/rateLimit';
import { CollegeStatus } from '@prisma/client';

export interface AuthorizedCampusWorker {
  id: string;
  workerId: string;
  collegeId: string | null;
  name: string;
  status: string;
}

export function hashApiKey(key: string): string {
  return crypto.createHash('sha256').update(key.trim()).digest('hex');
}

export function generateCampusApiKey(): { key: string; hash: string; prefix: string } {
  const rawEntropy = crypto.randomBytes(24).toString('hex');
  const key = `ll_camp_live_${rawEntropy}`;
  const hash = hashApiKey(key);
  const prefix = key.substring(0, 18);
  return { key, hash, prefix };
}

export async function validateCampusWorkerRequest(
  request: Request
): Promise<
  | { authorized: true; worker: AuthorizedCampusWorker }
  | { authorized: false; error: string; status: number }
> {
  const clientIp = getClientIp(request);

  // Per-IP burst protection against unauthenticated bearer-token stuffing (S10-04)
  const ipRate = await checkDistributedRateLimit(`hybrid-worker-ip:${clientIp}`, 120, 60 * 1000, {
    failClosed: false,
  });
  if (!ipRate.allowed) {
    return {
      authorized: false,
      error: 'Too many worker requests.',
      status: 429,
    };
  }

  let rawKey: string | null = null;
  const authHeader = request.headers.get('authorization');
  const customHeader = request.headers.get('x-campus-worker-key');

  if (authHeader && authHeader.startsWith('Bearer ')) {
    rawKey = authHeader.substring(7).trim();
  } else if (customHeader) {
    rawKey = customHeader.trim();
  }

  if (!rawKey) {
    return {
      authorized: false,
      error: 'Missing campus worker credentials.',
      status: 401,
    };
  }

  if (rawKey.length > 256) {
    return {
      authorized: false,
      error: 'Invalid or revoked campus worker credentials.',
      status: 403,
    };
  }

  const computedHash = hashApiKey(rawKey);

  const workerKeyRecord = await prisma.campusWorkerKey.findFirst({
    where: {
      apiKeyHash: computedHash,
      status: 'ACTIVE',
    },
    include: {
      college: {
        select: { id: true, name: true, status: true, isArchived: true },
      },
    },
  });

  if (!workerKeyRecord) {
    return {
      authorized: false,
      error: 'Invalid or revoked campus worker credentials.',
      status: 403,
    };
  }

  if (
    workerKeyRecord.college &&
    (workerKeyRecord.college.status !== CollegeStatus.ACTIVE || workerKeyRecord.college.isArchived)
  ) {
    return {
      authorized: false,
      error: 'Associated college is inactive or suspended.',
      status: 403,
    };
  }

  // Awaited update so serverless functions do not terminate mid-query
  await prisma.campusWorkerKey
    .update({
      where: { id: workerKeyRecord.id },
      data: {
        lastHeartbeatAt: new Date(),
        lastIpAddress: clientIp,
      },
    })
    .catch(() => {});

  return {
    authorized: true,
    worker: {
      id: workerKeyRecord.id,
      workerId: workerKeyRecord.workerId,
      collegeId: workerKeyRecord.collegeId,
      name: workerKeyRecord.name,
      status: workerKeyRecord.status,
    },
  };
}
