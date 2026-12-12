'use client';

import React, { useState, useEffect, useCallback, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { ClaimRequest, ClaimStatus } from '@/types/claim';
import { ItemReport } from '@/types/report';
import { ClaimService, ReportService } from '@/lib/services/api';
import { HandoverModal } from '@/components/claims/HandoverModal';
import { ClaimForm } from '@/components/claims/ClaimForm';
import { Modal } from '@/components/ui/Modal';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/Button';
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
} from 'lucide-react';

function ClaimsContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initiateFoundId = searchParams.get('initiateFoundId');
  const { user, role, activeCollege } = useAuth();

  const [claims, setClaims] = useState<ClaimRequest[]>([]);
  const [activeTab, setActiveTab] = useState<'submitted' | 'received' | 'all_college'>('submitted');
  const [selectedStatus, setSelectedStatus] = useState<'all' | ClaimStatus>('all');
  const [isLoading, setIsLoading] = useState(true);
  const [handoverClaim, setHandoverClaim] = useState<ClaimRequest | null>(null);
  const [initiateFoundReport, setInitiateFoundReport] = useState<ItemReport | null>(null);

  const fetchClaims = useCallback(async () => {
    setIsLoading(true);
    try {
      const all = await ClaimService.getClaims({
        collegeId: role === 'platform_admin' ? undefined : activeCollege.id || undefined,
      });
      setClaims(all);
    } finally {
      setIsLoading(false);
    }
  }, [activeCollege.id, role]);

  useEffect(() => {
    void fetchClaims();
  }, [user?.id, fetchClaims]);

  // Support deep-link from Match Radar (?initiateFoundId=...)
  useEffect(() => {
    if (!initiateFoundId) return;
    ReportService.getReportById(initiateFoundId).then((rep) => {
      if (rep && rep.type === 'found') {
        setInitiateFoundReport(rep);
      }
    });
  }, [initiateFoundId]);

  const mySubmittedClaims = claims.filter((c) => c.claimantId === user?.id);
  const myReceivedClaims = claims.filter((c) => c.finderId === user?.id);
  const allCollegeClaims = claims;

  let currentList =
    activeTab === 'submitted'
      ? mySubmittedClaims
      : activeTab === 'received'
      ? myReceivedClaims
      : allCollegeClaims;

  if (selectedStatus !== 'all') {
    currentList = currentList.filter((c) => c.status === selectedStatus);
  }

  const getStatusBadge = (status: ClaimStatus) => {
    switch (status) {
      case 'pending':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-semibold bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
            <Clock className="w-3 h-3" /> Awaiting Review
          </span>
        );
      case 'under_review':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-semibold bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
            <UserCheck className="w-3 h-3" /> Under Review
          </span>
        );
      case 'approved':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
            <CheckCircle2 className="w-3 h-3" /> Approved — Ready for Handover
          </span>
        );
      case 'completed':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-300 dark:border-slate-700">
            <ShieldCheck className="w-3 h-3 text-emerald-600" /> Handover Completed
          </span>
        );
      case 'rejected':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-semibold bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
            <XCircle className="w-3 h-3" /> Not Approved
          </span>
        );
    }
  };

  return (
    <div className="container mx-auto px-4 sm:px-6 py-8 space-y-6 max-w-5xl">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
            Ownership Claims &amp; Handovers
          </h1>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
            Track submitted proof, review incoming claims on items you found, and complete verified desk exchanges.
          </p>
        </div>

        <Link href="/discover">
          <Button type="button" size="sm" variant="outline" className="text-xs">
            Browse Found Items
          </Button>
        </Link>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setActiveTab('submitted')}
            className={`px-3 py-1.5 rounded-lg transition-colors ${
              activeTab === 'submitted'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            My Claims ({mySubmittedClaims.length})
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('received')}
            className={`px-3 py-1.5 rounded-lg transition-colors ${
              activeTab === 'received'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Claims on My Found Items ({myReceivedClaims.length})
          </button>

          {(role === 'college_admin' || role === 'college_moderator' || role === 'platform_admin') && (
            <button
              type="button"
              onClick={() => setActiveTab('all_college')}
              className={`px-3 py-1.5 rounded-lg transition-colors ${
                activeTab === 'all_college'
                  ? 'bg-brandTeal-700 text-white'
                  : 'text-slate-600 dark:text-slate-400 hover:text-brandTeal-700'
              }`}
            >
              All Campus Claims ({allCollegeClaims.length})
            </button>
          )}
        </div>

        <select
          aria-label="Filter claims by status"
          value={selectedStatus}
          onChange={(e) => setSelectedStatus(e.target.value as 'all' | ClaimStatus)}
          className="h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-700 dark:text-slate-300"
        >
          <option value="all">All Statuses</option>
          <option value="pending">Pending</option>
          <option value="under_review">Under Review</option>
          <option value="approved">Approved / Ready</option>
          <option value="completed">Completed</option>
          <option value="rejected">Rejected</option>
        </select>
      </div>

      {isLoading ? (
        <TableRowSkeleton columns={4} rows={3} />
      ) : currentList.length > 0 ? (
        <div className="space-y-4">
          {currentList.map((claim) => (
            <div
              key={claim.id}
              className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4"
            >
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-semibold text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded">
                    {claim.referenceNumber}
                  </span>
                  {getStatusBadge(claim.status)}
                </div>
                <span className="text-xs text-slate-500">
                  Created {formatDate(claim.createdAt)}
                </span>
              </div>

              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div className="flex items-start gap-3">
                  <div className="w-16 h-16 rounded-xl bg-slate-100 dark:bg-slate-800 overflow-hidden shrink-0">
                    {claim.report?.images[0] ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={claim.report.images[0]}
                        alt={claim.report.title}
                        className="w-full h-full object-cover"
                      />
                    ) : null}
                  </div>

                  <div>
                    <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                      {claim.report?.title}
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Facility:{' '}
                      <span className="text-slate-700 dark:text-slate-300 font-medium">
                        {claim.report?.locationBuilding}
                      </span>
                    </p>
                    <div className="flex flex-wrap items-center gap-2 mt-1.5 text-xs text-slate-500">
                      <span>
                        Claimant:{' '}
                        <strong className="text-slate-800 dark:text-slate-200">
                          {claim.claimantName}
                        </strong>
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        Finder:{' '}
                        <strong className="text-slate-800 dark:text-slate-200">
                          {claim.finderName}
                        </strong>
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 w-full sm:w-auto">
                  {claim.status === 'approved' && (
                    <Button
                      type="button"
                      size="sm"
                      variant="primary"
                      onClick={() => setHandoverClaim(claim)}
                      className="text-xs"
                    >
                      <KeyRound className="w-3.5 h-3.5 mr-1" />
                      Handover Code
                    </Button>
                  )}

                  <Link href={`/claims/${claim.id}`}>
                    <Button type="button" size="sm" variant="outline" className="text-xs">
                      View Details <ArrowRight className="w-3.5 h-3.5 ml-1" />
                    </Button>
                  </Link>
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <EmptyState
          title="No Claims Yet"
          description={
            activeTab === 'submitted'
              ? 'You have not submitted any ownership claims yet.'
              : 'No claims have been submitted for items you reported found.'
          }
          actionLabel="Browse Directory"
          onAction={() => router.push('/discover')}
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
          title="Submit Ownership Claim"
          description={`Found item: "${initiateFoundReport.title}" (${initiateFoundReport.referenceNumber})`}
          maxWidth="lg"
        >
          <ClaimForm
            foundReport={initiateFoundReport}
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
    </div>
  );
}

export default function ClaimsPage() {
  return (
    <Suspense
      fallback={
        <div className="p-12 text-center text-xs text-slate-500">Loading claims ledger...</div>
      }
    >
      <ClaimsContent />
    </Suspense>
  );
}
