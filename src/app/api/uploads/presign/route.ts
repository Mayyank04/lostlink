import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireAuth, getVerifiedCollegeIds, errorResponse } from '@/lib/auth/tenant';
import { createSignedUploadGrant } from '@/lib/storage/objectStorage';
import { checkDistributedRateLimit, getClientIp } from '@/lib/auth/rateLimit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const presignSchema = z.object({
  filename: z.string().trim().min(1).max(200),
  contentType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
  fileSize: z.coerce.number().int().min(1).max(5 * 1024 * 1024),
  isPrivate: z.boolean().default(false),
  prefix: z.enum(['items', 'evidence', 'avatars', 'messages']).default('items'),
  collegeId: z.string().trim().optional(),
});

/**
 * POST /api/uploads/presign
 * Issues an authorized, short-lived direct-to-storage upload grant (Supabase Storage / S3 / R2).
 */
export async function POST(req: Request) {
  try {
    const user = await requireAuth(req);
    const ip = getClientIp(req);

    const rate = await checkDistributedRateLimit(`upload-presign:${user.id}:${ip}`, 25, 10 * 60 * 1000);
    if (!rate.allowed) {
      return NextResponse.json(
        {
          error: rate.unavailable
            ? 'Upload service temporarily unavailable. Please try again shortly.'
            : 'Upload rate limit exceeded. Please wait a few minutes.',
        },
        { status: rate.unavailable ? 503 : 429 }
      );
    }

    const verifiedColleges = getVerifiedCollegeIds(user);
    if (user.role !== 'PLATFORM_ADMIN' && verifiedColleges.length === 0) {
      return NextResponse.json(
        { error: 'Active verified campus membership is required before uploading files.' },
        { status: 403 }
      );
    }

    const body = await req.json().catch(() => null);
    const parsed = presignSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid upload request' },
        { status: 400 }
      );
    }

    let scopedCollegeId: string | null = verifiedColleges[0] || null;
    if (parsed.data.collegeId) {
      if (user.role !== 'PLATFORM_ADMIN' && !verifiedColleges.includes(parsed.data.collegeId)) {
        return NextResponse.json(
          { error: 'You are not authorized to upload media for this institution.' },
          { status: 403 }
        );
      }
      scopedCollegeId = parsed.data.collegeId;
    }

    const grant = await createSignedUploadGrant({
      uploaderId: user.id,
      collegeId: scopedCollegeId,
      contentType: parsed.data.contentType,
      fileSize: parsed.data.fileSize,
      isPrivate: parsed.data.isPrivate,
      prefix: parsed.data.prefix,
    });

    return NextResponse.json({
      success: true,
      grant,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
