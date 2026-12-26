import { NextResponse } from 'next/server';
import { requireAuth, getVerifiedCollegeIds, errorResponse } from '@/lib/auth/tenant';
import { uploadFile } from '@/lib/storage/objectStorage';
import { storageConfig } from '@/lib/config/storage';
import { checkDistributedRateLimit, getClientIp } from '@/lib/auth/rateLimit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  try {
    const user = await requireAuth(req);
    const ip = getClientIp(req);

    // Distributed rate limit: 25 uploads per 10 minutes per user + IP
    const rate = await checkDistributedRateLimit(`upload:${user.id}:${ip}`, 25, 10 * 60 * 1000);
    if (!rate.allowed) {
      return NextResponse.json(
        {
          error: rate.unavailable
            ? 'Upload service temporarily unavailable. Please try again shortly.'
            : 'Upload rate limit exceeded. Please wait a few minutes before uploading more files.',
        },
        { status: rate.unavailable ? 503 : 429 }
      );
    }

    const formData = await req.formData();
    const file = formData.get('file') as File | null;
    const isPrivate = formData.get('isPrivate') === 'true';
    const rawPrefix = (formData.get('prefix') as string) || 'items';
    const requestedCollegeId = (formData.get('collegeId') as string) || undefined;

    if (!file) {
      return NextResponse.json({ error: 'No file provided' }, { status: 400 });
    }

    // Check file size BEFORE buffering into serverless RAM
    if (file.size <= 0 || file.size > storageConfig.maxUploadSizeBytes) {
      return NextResponse.json(
        {
          error: `File size exceeds the ${(storageConfig.maxUploadSizeBytes / (1024 * 1024)).toFixed(0)}MB limit.`,
        },
        { status: 413 }
      );
    }

    const verifiedColleges = getVerifiedCollegeIds(user);
    if (user.role !== 'PLATFORM_ADMIN' && verifiedColleges.length === 0) {
      return NextResponse.json(
        { error: 'Active verified campus membership is required before uploading files.' },
        { status: 403 }
      );
    }
    let scopedCollegeId: string | null = verifiedColleges[0] || null;
    if (requestedCollegeId) {
      if (user.role !== 'PLATFORM_ADMIN' && !verifiedColleges.includes(requestedCollegeId)) {
        return NextResponse.json(
          { error: 'You are not authorized to upload files for this institution.' },
          { status: 403 }
        );
      }
      scopedCollegeId = requestedCollegeId;
    }

    const prefix = rawPrefix.replace(/[^a-zA-Z0-9_-]/g, '') || 'items';
    const bytes = await file.arrayBuffer();
    const buffer = Buffer.from(bytes);

    const result = await uploadFile({
      buffer,
      filename: file.name,
      contentType: file.type,
      isPrivate,
      prefix: isPrivate ? (prefix === 'messages' ? 'messages' : 'evidence') : prefix,
      uploaderId: user.id,
      collegeId: scopedCollegeId,
    });

    return NextResponse.json(
      {
        success: true,
        message: 'File uploaded successfully',
        ...result,
      },
      { status: 201 }
    );
  } catch (error) {
    return errorResponse(error);
  }
}
