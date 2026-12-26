import { NextResponse } from 'next/server';
import { z } from 'zod';
import { validateCampusWorkerRequest } from '@/lib/hybrid/auth';
import { completeMatchingJob } from '@/lib/hybrid/queue';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const completeJobSchema = z.object({
  matches: z
    .array(
      z.object({
        lostItemId: z.string(),
        foundItemId: z.string(),
        totalScore: z.number().min(0).max(100),
        confidenceTier: z.string(),
        matchingAttributes: z.array(z.string()),
        safeExplanation: z.string(),
        breakdown: z.record(z.string(), z.any()),
      })
    )
    .max(100),
  executionTimeMs: z.number().min(0).max(300000).default(0),
});

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await validateCampusWorkerRequest(req);
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const { id } = await params;
    const body = await req.json().catch(() => null);
    const parsed = completeJobSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid completion payload' },
        { status: 400 }
      );
    }

    const result = await completeMatchingJob(
      id,
      auth.worker.workerId,
      {
        matches: parsed.data.matches,
        executionTimeMs: parsed.data.executionTimeMs,
        workerId: auth.worker.workerId,
      },
      auth.worker.collegeId
    );

    if (!result.success) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }

    return NextResponse.json({
      success: true,
      matchesRecorded: result.matchesRecorded,
    });
  } catch (error) {
    console.error('[HybridComplete] Error:', error);
    return NextResponse.json({ error: 'Failed to complete matching job' }, { status: 500 });
  }
}
