'use client';

import React, { useState, useEffect, useCallback, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { ClaimRequest, ClaimStatus, isHandoverReadyStatus } from '@/types/claim';
import { ItemReport } from '@/types/report';
import { ClaimService, ReportService } from '@/lib/services/api';
import { useCampusSync } from '@/hooks/useCampusSync';
import { HandoverModal } from '@/components/claims/HandoverModal';
import { ClaimForm } from '@/components/claims/ClaimForm';
import { CategoryVisualFallback } from '@/components/items/ItemCard';
import { Modal } from '@/components/ui/Modal';
import { Badge } from '@/components/ui/Badge';
import { Button, buttonVariants } from '@/components/ui/Button';
import { PageContainer, PageHeader } from '@/components/ui/PageShell';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/Tabs';
import { EmptyState } from '@/components/common/EmptyState';
import { TableRowSkeleton } from '@/components/common/LoadingSkeleton';
import { formatDate } from '@/lib/utils';
import {
  ShieldCheck,
  Clock,
  CheckCircle2,
  XCircle,
  ArrowRight,
  UserCheck,
  KeyRound,
  AlertTriangle,
  SlidersHorizontal,
} from 'lucide-react';

function renderClaimStatusBadge(status: ClaimStatus) {
  switch (status) {
    case 'pending':
      return (
        <Badge variant="warning">
          <Clock className="w-3 h-3" aria-hidden="true" />
          Awaiting review
        </Badge>
      );
    case 'under_review':
      return (
        <Badge variant="info">
          <UserCheck className="w-3 h-3" aria-hidden="true" />
          Under review
        </Badge>
      );
    case 'approved':
    case 'handover_pending':
      return (
        <Badge variant="success">
          <KeyRound className="w-3 h-3" aria-hidden="true" />
          Ready for handover
        </Badge>
      );
    case 'disputed':
      return (
        <Badge variant="danger">
          <AlertTriangle className="w-3 h-3" aria-hidden="true" />
          Disputed — admin review
        </Badge>
      );
    case 'completed':
      return (
        <Badge variant="success">
          <ShieldCheck className="w-3 h-3" aria-hidden="true" />
          Returned
        </Badge>
      );
    case 'cancelled':
      return (
        <Badge variant="secondary">
          <XCircle className="w-3 h-3" aria-hidden="true" />
          Withdrawn
        </Badge>
      );
    case 'rejected':
      return (
        <Badge variant="danger">
          <XCircle className="w-3 h-3" aria-hidden="true" />
          Declined
        </Badge>
      );
  }
}

function ClaimsContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initiateFoundId = searchParams.get('initiateFoundId');
  const linkedLostId = searchParams.get('lostId');
  const { user, role, activeCollege } = useAuth();

  const [claims, setClaims] = useState<ClaimRequest[]>([]);
  const [activeTab, setActiveTab] = useState<'submitted' | 'received' | 'all_college'>('submitted');
  const [selectedStatus, setSelectedStatus] = useState<'all' | ClaimStatus | 'handover_ready'>('all');
  const [isLoading, setIsLoading] = useState(true);
  const [handoverClaim, setHandoverClaim] = useState<ClaimRequest | null>(null);
  const [initiateFoundReport, setInitiateFoundReport] = useState<ItemReport | null>(null);

  const fetchClaims = useCallback(
    async (options?: { silent?: boolean }) => {
      if (!options?.silent) {
        setIsLoading(true);
      }
      try {
        const all = await ClaimService.getClaims({
          collegeId: role === 'platform_admin' ? undefined : activeCollege?.id || undefined,
        });
        setClaims(all);
      } finally {
        if (!options?.silent) {
          setIsLoading(false);
        }
      }
    },
    [activeCollege?.id, role]
  );

  useEffect(() => {
    void fetchClaims();
  }, [user?.id, fetchClaims]);

  useCampusSync({
    tags: ['claims', 'items'],
    enabled: Boolean(user?.id),
    pollIntervalMs: 15000,
    pauseWhen: Boolean(handoverClaim || initiateFoundReport),
    onSync: () => fetchClaims({ silent: true }),
  });

  // Support deep-link from Matches (?initiateFoundId=...&lostId=...)
  useEffect(() => {
    if (!initiateFoundId) return;
    let active = true;
    ReportService.getReportById(initiateFoundId).then((rep) => {
      if (active && rep && rep.type === 'found') {
        setInitiateFoundReport(rep);
      }
    });
    return () => {
      active = false;
    };
  }, [initiateFoundId]);

  const mySubmittedClaims = claims.filter((c) => c.claimantId === user?.id);
  const myReceivedClaims = claims.filter((c) => c.finderId === user?.id);
  const allCollegeClaims = claims;
  const isStaff =
    role === 'college_admin' || role === 'college_moderator' || role === 'platform_admin';

  let currentList =
    activeTab === 'submitted'
      ? mySubmittedClaims
      : activeTab === 'received'
      ? myReceivedClaims
      : allCollegeClaims;

  if (selectedStatus === 'handover_ready') {
    currentList = currentList.filter((c) => isHandoverReadyStatus(c.status));
  } else if (selectedStatus !== 'all') {
    currentList = currentList.filter((c) => c.status === selectedStatus);
  }

  return (
    <PageContainer size="default" className="py-8 sm:py-10 space-y-6">
      <PageHeader
        title="Claims & handovers"
        subtitle="Track your ownership claims, review incoming claims on items you found, and finalize verified campus pickups."
        actions={
          <Link href="/discover" className={buttonVariants({ variant: 'outline', size: 'sm' })}>
            Browse found items
          </Link>
        }
      />

      {/* Tabs & Status Filter */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <Tabs
          value={activeTab}
          onValueChange={(val) => setActiveTab(val as 'submitted' | 'received' | 'all_college')}
          variant="segmented"
          className="space-y-0"
        >
          <TabsList label="Claim ledger views">
            <TabsTrigger value="submitted" count={mySubmittedClaims.length}>
              My claims
            </TabsTrigger>
            <TabsTrigger value="received" count={myReceivedClaims.length}>
              On items I found
            </TabsTrigger>
            {isStaff && (
              <TabsTrigger value="all_college" count={allCollegeClaims.length}>
                Campus queue
              </TabsTrigger>
            )}
          </TabsList>
        </Tabs>

        <div className="flex items-center gap-2">
          <SlidersHorizontal className="w-4 h-4 text-[var(--ll-ink-subtle)]" aria-hidden="true" />
          <label htmlFor="claims-status-filter" className="sr-only">
            Filter claims by status
          </label>
          <select
            id="claims-status-filter"
            value={selectedStatus}
            onChange={(e) =>
              setSelectedStatus(e.target.value as 'all' | ClaimStatus | 'handover_ready')
            }
            className="h-10 px-3.5 rounded-xl border border-[var(--ll-border-strong)] bg-[var(--ll-surface)] text-[13px] font-medium text-[var(--ll-ink)] focus:outline-none focus:ring-2 focus:ring-[var(--ll-ring)]"
          >
            <option value="all">All statuses</option>
            <option value="pending">Awaiting review</option>
            <option value="under_review">Under review</option>
            <option value="handover_ready">Ready for handover</option>
            <option value="disputed">Disputed</option>
            <option value="completed">Returned</option>
            <option value="rejected">Declined</option>
            <option value="cancelled">Withdrawn</option>
          </select>
        </div>
      </div>

      {/* Claims Ledger */}
      {isLoading ? (
        <TableRowSkeleton columns={4} rows={3} />
      ) : currentList.length > 0 ? (
        <div className="space-y-4">
          {currentList.map((claim) => {
            const handoverReady = isHandoverReadyStatus(claim.status);
            const isClaimant = user?.id === claim.claimantId;

            return (
              <article
                key={claim.id}
                className="p-5 rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--ll-border)]">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="ll-mono text-[12px] font-semibold text-[var(--ll-ink)] bg-[var(--ll-surface-subtle)] border border-[var(--ll-border)] px-2.5 py-0.5 rounded-md">
                      {claim.referenceNumber}
                    </span>
                    {renderClaimStatusBadge(claim.status)}
                  </div>
                  <time className="text-[12.5px] text-[var(--ll-ink-subtle)] tabular-nums">
                    Submitted {formatDate(claim.createdAt)}
                  </time>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-start gap-3.5 min-w-0">
                    <div className="w-16 h-16 rounded-xl bg-[var(--ll-surface-subtle)] border border-[var(--ll-border)] overflow-hidden shrink-0">
                      {claim.report?.images[0] ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={claim.report.images[0]}
                          alt={claim.report.title}
                          loading="lazy"
                          decoding="async"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <CategoryVisualFallback
                          category={claim.report?.category || 'other'}
                          compact
                        />
                      )}
                    </div>

                    <div className="min-w-0">
                      <h2 className="font-display text-[16px] font-bold text-[var(--ll-ink)] truncate">
                        {claim.report?.title}
                      </h2>
                      <p className="text-[13px] text-[var(--ll-ink-muted)] mt-0.5">
                        Location:{' '}
                        <span className="font-medium text-[var(--ll-ink)]">
                          {claim.report?.locationBuilding}
                        </span>
                      </p>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1.5 text-[12.5px] text-[var(--ll-ink-muted)]">
                        <span>
                          Claimant:{' '}
                          <strong className="font-semibold text-[var(--ll-ink)]">
                            {claim.claimantName}
                          </strong>
                        </span>
                        <span className="hidden sm:inline" aria-hidden="true">
                          ·
                        </span>
                        <span>
                          Finder:{' '}
                          <strong className="font-semibold text-[var(--ll-ink)]">
                            {claim.finderName}
                          </strong>
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
                    {handoverReady && (
                      <Button
                        type="button"
                        size="sm"
                        variant="primary"
                        onClick={() => setHandoverClaim(claim)}
                      >
                        <KeyRound className="w-4 h-4" aria-hidden="true" />
                        {isClaimant ? 'Pickup code' : 'Verify handover'}
                      </Button>
                    )}

                    <Link
                      href={`/claims/${claim.id}`}
                      className={buttonVariants({ variant: 'outline', size: 'sm' })}
                    >
                      Open case
                      <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </Link>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <EmptyState
          title="No matching claims"
          description={
            activeTab === 'submitted'
              ? 'Claims you submit on found belongings appear here with full verification progress.'
              : activeTab === 'received'
              ? 'When a student submits ownership proof for an item you reported found, it will appear here for your review.'
              : 'No campus ownership claims match this status filter.'
          }
          actionLabel="Browse found items"
          onAction={() => router.push('/discover')}
          secondaryActionLabel="Check potential matches"
          onSecondaryAction={() => router.push('/matches')}
        />
      )}

      {handoverClaim && (
        <HandoverModal
          claim={handoverClaim}
          isOpen={true}
          onClose={() => setHandoverClaim(null)}
          onHandoverCompleted={() => void fetchClaims()}
        />
      )}

      {initiateFoundReport && (
        <Modal
          isOpen={true}
          onClose={() => {
            setInitiateFoundReport(null);
            router.replace('/claims');
          }}
          title="Submit ownership claim"
          description={`Found item: "${initiateFoundReport.title}" (${initiateFoundReport.referenceNumber})`}
          maxWidth="lg"
        >
          <ClaimForm
            foundReport={initiateFoundReport}
            linkedLostReportId={linkedLostId}
            onSuccess={(claim) => {
              setInitiateFoundReport(null);
              router.push(`/claims/${claim.id}`);
            }}
            onCancel={() => {
              setInitiateFoundReport(null);
              router.replace('/claims');
            }}
          />
        </Modal>
      )}
    </PageContainer>
  );
}

export default function ClaimsPage() {
  return (
    <Suspense
      fallback={
        <PageContainer size="default" className="py-12">
          <TableRowSkeleton columns={4} rows={3} />
        </PageContainer>
      }
    >
      <ClaimsContent />
    </Suspense>
  );
}
