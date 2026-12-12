import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import { validateCampusWorkerRequest } from '@/lib/hybrid/auth';
import { JobStatus } from '@prisma/client';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const heartbeatSchema = z.object({
  workerId: z.string().max(120).optional(),
  uptime: z.number().min(0).optional(),
  memoryMb: z.number().min(0).optional(),
  jobsCompleted: z.number().int().min(0).optional(),
  timestamp: z.string().max(64).optional(),
});

export async function POST(req: Request) {
  try {
    const auth = await validateCampusWorkerRequest(req);
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const body = await req.json().catch(() => ({}));
    const parsed = heartbeatSchema.safeParse(body);

    if (parsed.success) {
      await prisma.campusWorkerKey.update({
        where: { id: auth.worker.id },
        data: {
          lastHeartbeatAt: new Date(),
          metrics: JSON.stringify(parsed.data),
        },
      });
    }

    const queuedJobs = await prisma.matchingJob.count({
      where: {
        status: JobStatus.QUEUED,
        ...(auth.worker.collegeId ? { collegeId: auth.worker.collegeId } : {}),
      },
    });

    return NextResponse.json({
      status: 'ok',
      workerId: auth.worker.workerId,
      queueStatus: { queuedJobs },
    });
  } catch (error) {
    console.error('[HybridHeartbeat] Error:', error);
    return NextResponse.json({ error: 'Heartbeat processing failed' }, { status: 500 });
  }
}
