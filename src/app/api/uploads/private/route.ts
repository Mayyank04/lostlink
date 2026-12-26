import { NextRequest, NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import { prisma } from '@/lib/db';
import {
  requireAuth,
  isCollegeAdminFor,
  getVerifiedCollegeIds,
  errorResponse,
} from '@/lib/auth/tenant';
import { createSignedPrivateDownloadUrl } from '@/lib/storage/objectStorage';
import { enforceRateLimit, getClientIp } from '@/lib/auth/rateLimit';
import { UserRole } from '@prisma/client';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * GET /api/uploads/private?key=<objectKey>
 * Strictly verifies caller ownership, claim participation, or institutional admin authority
 * before issuing a short-lived signed download URL (Supabase/S3/R2) or streaming in local dev.
 */
export async function GET(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    const rateLimited = await enforceRateLimit(
      `private-media:${user.id}:${getClientIp(req)}`,
      60,
      5 * 60 * 1000,
      { failClosed: false }
    );
    if (rateLimited) return rateLimited;

    const { searchParams } = new URL(req.url);
    const rawKey = searchParams.get('key')?.trim();

    if (!rawKey) {
      return NextResponse.json({ error: 'Missing file key' }, { status: 400 });
    }

    // Reject obvious path traversal attempts immediately
    if (rawKey.includes('..') || rawKey.startsWith('/') || rawKey.includes('\\') || rawKey.includes('\0')) {
      return NextResponse.json(
        { error: 'Access denied: Invalid file reference.' },
        { status: 403 }
      );
    }

    // 1. Authoritative authorization strictly via StoredFile (PRIVATE_EVIDENCE only).
    // Never fall back to unvalidated ItemImage rows (closes C-1 cross-user exfiltration vector).
    const storedFile = await prisma.storedFile.findUnique({
      where: { objectKey: rawKey },
    });

    if (
      !storedFile ||
      storedFile.status === 'DELETED' ||
      storedFile.visibility !== 'PRIVATE_EVIDENCE'
    ) {
      return NextResponse.json(
        { error: 'Access denied: Private evidence file is unavailable or unauthorized.' },
        { status: 403 }
      );
    }

    let isAuthorized = user.role === UserRole.PLATFORM_ADMIN;

    if (!isAuthorized) {
      if (storedFile.conversationId) {
        // Strict conversation-scoped authorization: active participant in verified college or institutional admin
        const conversation = await prisma.conversation.findUnique({
          where: { id: storedFile.conversationId },
          include: {
            participants: { select: { userId: true } },
            item: { select: { collegeId: true } },
            claim: { include: { item: { select: { collegeId: true } } } },
          },
        });
        if (conversation) {
          const effectiveCollegeId =
            conversation.collegeId ||
            conversation.claim?.item.collegeId ||
            conversation.item?.collegeId ||
            storedFile.collegeId ||
            null;
          const isParticipant = conversation.participants.some((p) => p.userId === user.id);
          const hasActiveTenant =
            !effectiveCollegeId ||
            getVerifiedCollegeIds(user).includes(effectiveCollegeId);

          if (
            (isParticipant && hasActiveTenant) ||
            (Boolean(effectiveCollegeId) && isCollegeAdminFor(user, effectiveCollegeId!))
          ) {
            isAuthorized = true;
          }
        }
      } else if (storedFile.uploaderId === user.id) {
        isAuthorized = true;
      } else if (storedFile.collegeId && isCollegeAdminFor(user, storedFile.collegeId)) {
        isAuthorized = true;
      } else if (storedFile.itemId) {
        const item = await prisma.item.findUnique({
          where: { id: storedFile.itemId },
          select: { reporterId: true, collegeId: true },
        });
        if (item && (item.reporterId === user.id || isCollegeAdminFor(user, item.collegeId))) {
          isAuthorized = true;
        }
      } else if (storedFile.claimId) {
        const claim = await prisma.claim.findUnique({
          where: { id: storedFile.claimId },
          include: { item: { select: { reporterId: true, collegeId: true } } },
        });
        if (
          claim &&
          (claim.claimantId === user.id ||
            claim.item.reporterId === user.id ||
            isCollegeAdminFor(user, claim.item.collegeId))
        ) {
          isAuthorized = true;
        }
      }

      // Allow the finder or institutional admin of an item claimed by storedFile.uploaderId
      // when an older claim referenced the uploader's private file before claimId linkage.
      // Never applies to private chat attachments (storedFile.conversationId != null).
      if (
        !isAuthorized &&
        !storedFile.itemId &&
        !storedFile.claimId &&
        !storedFile.conversationId
      ) {
        const uploaderClaims = await prisma.claim.findMany({
          where: { claimantId: storedFile.uploaderId },
          select: {
            id: true,
            item: { select: { reporterId: true, collegeId: true } },
          },
          take: 25,
        });
        const isAuthorizedClaimReviewer = uploaderClaims.some(
          (c) => c.item.reporterId === user.id || isCollegeAdminFor(user, c.item.collegeId)
        );
        if (isAuthorizedClaimReviewer) {
          isAuthorized = true;
        }
      }
    }

    if (!isAuthorized) {
      return NextResponse.json(
        { error: 'Access denied: You are not authorized to access this private evidence file.' },
        { status: 403 }
      );
    }

    // 2. Generate short-lived signed download URL (Supabase / S3 / R2) or read local dev file
    const download = await createSignedPrivateDownloadUrl(rawKey, 300);

    if (download.type === 'redirect') {
      return NextResponse.redirect(download.url, {
        status: 302,
        headers: {
          'Cache-Control': 'private, no-cache, no-store, must-revalidate',
          'X-Content-Type-Options': 'nosniff',
        },
      });
    }

    // Local development filesystem read (with canonical realpath symlink protection)
    const storageRoot = fs.realpathSync(path.resolve(process.cwd(), 'storage', 'private'));
    if (!fs.existsSync(download.filePath)) {
      return NextResponse.json({ error: 'File not found' }, { status: 404 });
    }

    const realFilePath = fs.realpathSync(download.filePath);
    if (!realFilePath.startsWith(storageRoot + path.sep)) {
      return NextResponse.json(
        { error: 'Access denied: Path traversal attempt detected' },
        { status: 403 }
      );
    }

    const stats = fs.statSync(realFilePath);
    if (!stats.isFile()) {
      return NextResponse.json({ error: 'Invalid file reference' }, { status: 400 });
    }

    const fileBuffer = fs.readFileSync(realFilePath);
    const ext = path.extname(realFilePath).toLowerCase();
    const contentTypeMap: Record<string, string> = {
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.png': 'image/png',
      '.webp': 'image/webp',
    };

    return new NextResponse(fileBuffer, {
      status: 200,
      headers: {
        'Content-Type': contentTypeMap[ext] || 'application/octet-stream',
        'Content-Disposition': 'inline',
        'Cache-Control': 'private, no-cache, no-store, must-revalidate',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
