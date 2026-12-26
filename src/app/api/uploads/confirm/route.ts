import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireAuth, getVerifiedCollegeIds, errorResponse } from '@/lib/auth/tenant';
import { verifyAndActivateStoredFile } from '@/lib/storage/objectStorage';
import { checkDistributedRateLimit, getClientIp } from '@/lib/auth/rateLimit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const confirmUploadSchema = z.object({
  objectKey: z.string().trim().min(3).max(512),
  isPrivate: z.boolean().default(false),
  collegeId: z.string().trim().optional(),
});

/**
 * POST /api/uploads/confirm
 * Verifies a direct-to-storage presigned upload's magic bytes, size, and ownership
 * before marking the StoredFile ready for report or claim attachment.
 */
export async function POST(req: Request) {
  try {
    const user = await requireAuth(req);
    const ip = getClientIp(req);

    const rate = await checkDistributedRateLimit(`upload-confirm:${user.id}:${ip}`, 40, 10 * 60 * 1000);
    if (!rate.allowed) {
      return NextResponse.json(
        {
          error: rate.unavailable
            ? 'Upload verification temporarily unavailable. Please try again shortly.'
            : 'Too many upload verification requests. Please wait a moment.',
        },
        { status: rate.unavailable ? 503 : 429 }
      );
    }

    const body = await req.json().catch(() => null);
    const parsed = confirmUploadSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid upload confirmation request.' },
        { status: 400 }
      );
    }

    const verifiedColleges = getVerifiedCollegeIds(user);
    if (
      parsed.data.collegeId &&
      user.role !== 'PLATFORM_ADMIN' &&
      !verifiedColleges.includes(parsed.data.collegeId)
    ) {
      return NextResponse.json(
        { error: 'You are not authorized to confirm uploads for this institution.' },
        { status: 403 }
      );
    }

    const verified = await verifyAndActivateStoredFile({
      objectKey: parsed.data.objectKey,
      uploaderId: user.id,
      collegeId: parsed.data.collegeId || verifiedColleges[0] || null,
      expectedVisibility: parsed.data.isPrivate ? 'PRIVATE_EVIDENCE' : 'PUBLIC',
    });

    return NextResponse.json({
      success: true,
      file: {
        objectKey: verified.objectKey,
        status: verified.status,
        visibility: verified.visibility,
        fileSize: verified.fileSize,
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
