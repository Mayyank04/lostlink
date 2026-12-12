import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import { requireAuth, errorResponse } from '@/lib/auth/tenant';
import { encryptEvidence, decryptEvidence } from '@/lib/crypto/evidenceEncryption';
import { validateSafeUrl } from '@/lib/security/ssrf';
import { ClaimStatus } from '@prisma/client';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const evidenceSchema = z.object({
  notes: z.string().trim().min(3, 'Please provide ownership evidence details').max(2000),
  fileUrl: z.string().trim().max(1024).optional().nullable(),
  serialSnippet: z.string().trim().max(120).optional().nullable(),
});

const EVIDENCE_ALLOWED_STATUSES = new Set<ClaimStatus>([
  ClaimStatus.PENDING,
  ClaimStatus.UNDER_REVIEW,
]);

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth(req);
    const { id } = await params;

    const claim = await prisma.claim.findUnique({
      where: { id },
      include: { item: true },
    });

    if (!claim) {
      return NextResponse.json({ error: 'Claim not found' }, { status: 404 });
    }

    if (claim.claimantId !== user.id) {
      return NextResponse.json(
        { error: 'Only the claimant can submit supplemental ownership proof.' },
        { status: 403 }
      );
    }

    // Strict state machine guard: never allow resurrecting REJECTED/CANCELLED/RETURNED/HANDOVER_PENDING claims
    if (!EVIDENCE_ALLOWED_STATUSES.has(claim.status)) {
      return NextResponse.json(
        { error: `Cannot submit supplemental evidence for a claim in ${claim.status} status.` },
        { status: 400 }
      );
    }

    const body = await req.json().catch(() => null);
    const parsed = evidenceSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid evidence submission' },
        { status: 400 }
      );
    }

    let safeFileUrl: string | null = null;
    if (parsed.data.fileUrl) {
      const check = validateSafeUrl(parsed.data.fileUrl, {
        allowedProtocols: ['https:', 'http:'],
        allowRelative: true,
      });
      if (!check.safe) {
        return NextResponse.json({ error: 'Invalid evidence file URL.' }, { status: 400 });
      }
      safeFileUrl = check.normalizedUrl || parsed.data.fileUrl;
    }

    const updated = await prisma.$transaction(async (tx) => {
      const current = await tx.claim.findUnique({ where: { id } });
      if (!current || !EVIDENCE_ALLOWED_STATUSES.has(current.status)) {
        throw new Error('Claim is no longer accepting supplemental evidence.');
      }

      const existingDecrypted = current.privateEvidenceReference
        ? decryptEvidence(current.privateEvidenceReference)
        : {};
      const existingObj =
        existingDecrypted && typeof existingDecrypted === 'object' ? existingDecrypted : {};
      const supplementalList = Array.isArray(existingObj.supplementalProofs)
        ? existingObj.supplementalProofs
        : [];

      supplementalList.push({
        notes: parsed.data.notes,
        serialSnippet: parsed.data.serialSnippet || null,
        fileUrl: safeFileUrl,
        submittedAt: new Date().toISOString(),
      });

      const encrypted = encryptEvidence({
        ...existingObj,
        supplementalProofs: supplementalList,
      });

      const updatedClaim = await tx.claim.update({
        where: { id },
        data: {
          privateEvidenceReference: encrypted,
          additionalProofNotes: `${current.additionalProofNotes || ''}\n[Supplemental Proof]: ${parsed.data.notes}`.trim(),
          status: ClaimStatus.UNDER_REVIEW,
        },
      });

      if (safeFileUrl && safeFileUrl.includes('key=')) {
        try {
          const u = new URL(safeFileUrl, 'http://localhost');
          const key = u.searchParams.get('key');
          if (key) {
            await tx.storedFile.updateMany({
              where: { objectKey: key, uploaderId: user.id },
              data: { claimId: claim.id, status: 'ATTACHED' },
            });
          }
        } catch {
          // Non-fatal
        }
      }

      await tx.claimStatusHistory.create({
        data: {
          claimId: claim.id,
          fromStatus: current.status,
          toStatus: ClaimStatus.UNDER_REVIEW,
          actorId: user.id,
          notes: 'Claimant submitted supplemental ownership evidence.',
        },
      });

      await tx.notification.create({
        data: {
          userId: claim.item.reporterId,
          type: 'claim_received',
          title: 'Additional Ownership Proof Submitted',
          message: `The claimant submitted additional verification proof for "${claim.item.name}".`,
          resourceId: claim.id,
          linkUrl: `/claims/${claim.id}`,
        },
      });

      return updatedClaim;
    });

    return NextResponse.json({
      success: true,
      message: 'Supplemental ownership evidence securely recorded.',
      claim: {
        id: updated.id,
        referenceNumber: updated.referenceNumber,
        status: updated.status,
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
