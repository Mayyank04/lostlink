'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { ItemReport } from '@/types/report';
import { ReportService, MessageService } from '@/lib/services/api';
import { StatusBadge } from '@/components/common/StatusBadge';
import { ClaimDetailSkeleton } from '@/components/common/LoadingSkeleton';
import { ClaimForm } from '@/components/claims/ClaimForm';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { CATEGORY_LABELS, formatDate } from '@/lib/utils';
import {
  MapPin,
  ShieldCheck,
  Share2,
  Flag,
  ArrowLeft,
  PlusCircle,
  MessageSquare,
  Lock,
  Archive,
} from 'lucide-react';

export default function ItemDetailPage() {
  const params = useParams();
  const router = useRouter();
  const id = params?.id as string;
  const { user, allColleges, activeCollege } = useAuth();
  const { success, error, info } = useToast();

  const [item, setItem] = useState<ItemReport | null>(null);
  const [similarItems, setSimilarItems] = useState<ItemReport[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [claimModalOpen, setClaimModalOpen] = useState(false);
  const [flagModalOpen, setFlagModalOpen] = useState(false);
  const [archiveConfirmOpen, setArchiveConfirmOpen] = useState(false);
  const [flagReason, setFlagReason] = useState('');
  const [isSubmittingFlag, setIsSubmittingFlag] = useState(false);
  const [isStartingChat, setIsStartingChat] = useState(false);
  const [selectedImage, setSelectedImage] = useState<string>('');

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    setIsLoading(true);
    ReportService.getReportById(id)
      .then((found) => {
        if (cancelled) return;
        if (found) {
          setItem(found);
          setSelectedImage(found.images[0] || '');
          ReportService.getReports({ category: found.category, collegeId: found.collegeId }).then(
            (all) => {
              if (!cancelled) {
                setSimilarItems(all.filter((r) => r.id !== found.id).slice(0, 3));
              }
            }
          );
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [id]);

  if (isLoading) {
    return (
      <div className="container mx-auto px-4 sm:px-6 py-8 max-w-5xl">
        <ClaimDetailSkeleton />
      </div>
    );
  }

  if (!item) {
    return (
      <div className="container mx-auto px-4 sm:px-6 py-16 max-w-md text-center space-y-4">
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">Listing Not Found</h1>
        <p className="text-xs text-slate-600 dark:text-slate-400">
          This report may have been archived, returned, or belongs to another institution.
        </p>
        <Link href="/discover">
          <Button type="button" size="sm" variant="primary">
            Return to Catalog
          </Button>
        </Link>
      </div>
    );
  }

  const college =
    allColleges.find((c) => c.id === item.collegeId) ||
    (activeCollege?.id === item.collegeId ? activeCollege : undefined);
  const categoryInfo = CATEGORY_LABELS[item.category] || CATEGORY_LABELS.other;
  const isOwner = Boolean(user?.id && user.id === item.reporterId);

  const handleShare = () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(window.location.href);
      success('Link Copied', 'Direct listing URL copied to clipboard.');
    } else {
      info('URL', window.location.href);
    }
  };

  const handleFlagReport = async () => {
    if (!flagReason.trim() || flagReason.trim().length < 5) {
      error('Reason Required', 'Please provide a brief explanation before flagging.');
      return;
    }
    setIsSubmittingFlag(true);
    try {
      const res = await fetch('/api/support/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: user?.name || 'Verified Campus Member',
          email: user?.email || 'member@lostlink.local',
          subject: `Moderation Flag: ${item.referenceNumber} (${item.title})`,
          category: 'ABUSE_REPORT',
          message: `Item ID: ${item.id}\nReport Number: ${item.referenceNumber}\nReason: ${flagReason.trim()}`,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        error('Unable to Submit Flag', data.error || 'Please try again.');
        return;
      }
      success('Moderation Alert Recorded', 'Campus safety staff will review this report.');
      setFlagModalOpen(false);
      setFlagReason('');
    } catch {
      error('Network Error', 'Unable to submit moderation alert right now.');
    } finally {
      setIsSubmittingFlag(false);
    }
  };

  const handleMessageReporter = async () => {
    if (!user || isOwner || !item.reporterId) {
      router.push('/messages');
      return;
    }
    setIsStartingChat(true);
    try {
      await MessageService.createConversation({
        id: '',
        reportId: item.id,
        itemTitle: item.title,
        itemReference: item.referenceNumber,
        participants: [{ id: item.reporterId, name: item.reporterName, role: 'student' }],
        lastMessage: `Hello, I am reaching out regarding "${item.title}" (${item.referenceNumber}).`,
        lastMessageTimestamp: new Date().toISOString(),
        unreadCount: 0,
      });
      router.push('/messages');
    } catch (err: unknown) {
      error(
        'Cannot Start Conversation',
        err instanceof Error ? err.message : 'Unable to open messaging thread.'
      );
    } finally {
      setIsStartingChat(false);
    }
  };

  const handleArchiveItem = async () => {
    try {
      await ReportService.deleteReport(item.id);
      success('Report Archived', 'Your report has been archived from active listings.');
      setArchiveConfirmOpen(false);
      router.push('/dashboard');
    } catch (err: unknown) {
      error('Archive Failed', err instanceof Error ? err.message : 'Unable to archive report.');
    }
  };

  return (
    <div className="container mx-auto px-4 sm:px-6 py-8 max-w-5xl space-y-6">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => router.back()}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors"
        >
          <ArrowLeft className="w-4 h-4" /> Back to listings
        </button>

        <div className="flex items-center gap-2">
          <Button type="button" size="sm" variant="outline" onClick={handleShare} className="text-xs">
            <Share2 className="w-3.5 h-3.5 mr-1" /> Share
          </Button>
          {isOwner ? (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => setArchiveConfirmOpen(true)}
              className="text-xs text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30"
            >
              <Archive className="w-3.5 h-3.5 mr-1" /> Archive
            </Button>
          ) : (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => setFlagModalOpen(true)}
              className="text-xs text-slate-500 hover:text-rose-600"
            >
              <Flag className="w-3.5 h-3.5 mr-1" /> Flag
            </Button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-7 space-y-4">
          <div className="relative h-80 sm:h-96 w-full rounded-2xl overflow-hidden bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-800">
            {selectedImage ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={selectedImage}
                alt={item.title}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center text-slate-500 text-xs">
                No Public Photograph Attached
              </div>
            )}

            <div className="absolute top-3 left-3 flex items-center gap-2">
              <StatusBadge status={item.status} type={item.type} />
              {item.finderDepositedWithOffice && (
                <span className="px-2.5 py-0.5 rounded-md text-xs font-semibold bg-slate-900/90 text-white flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5 text-teal-400" /> Desk Custody
                </span>
              )}
            </div>

            <div className="absolute bottom-3 right-3 px-2.5 py-1 rounded-md bg-slate-900/85 font-mono text-xs text-white">
              {item.referenceNumber}
            </div>
          </div>

          {item.images && item.images.length > 1 && (
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              {item.images.map((img, idx) => (
                <button
                  type="button"
                  key={idx}
                  onClick={() => setSelectedImage(img)}
                  aria-label={`View photo ${idx + 1}`}
                  className={`w-16 h-16 rounded-xl overflow-hidden border-2 transition-colors shrink-0 ${
                    selectedImage === img
                      ? 'border-brandTeal-600'
                      : 'border-transparent opacity-70 hover:opacity-100'
                  }`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={img} alt={`Photo ${idx + 1}`} className="w-full h-full object-cover" />
                </button>
              ))}
            </div>
          )}

          <div className="p-4 rounded-xl bg-teal-50/50 dark:bg-teal-950/20 border border-teal-200 dark:border-teal-800/60 flex items-start gap-3">
            <Lock className="w-5 h-5 text-brandTeal-700 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <h2 className="text-xs font-bold text-slate-900 dark:text-slate-100">
                Ownership Proof Privacy
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                Private identifying clues, serial numbers, and personal contact numbers remain hidden from public listings to prevent fraudulent claims.
              </p>
            </div>
          </div>
        </div>

        <div className="lg:col-span-5 space-y-6">
          <div className="space-y-2">
            <div className="text-xs font-semibold text-brandTeal-700 dark:text-brandTeal-400">
              {categoryInfo.label}
            </div>

            <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white tracking-tight">
              {item.title}
            </h1>

            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed pt-1">
              {item.publicDescription}
            </p>
          </div>

          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3 text-xs">
            <h2 className="font-bold text-slate-900 dark:text-white">Item Specifications</h2>

            <div className="grid grid-cols-2 gap-3 pt-1">
              <div>
                <span className="text-slate-500">Primary Color</span>
                <p className="font-semibold text-slate-800 dark:text-slate-200">{item.color}</p>
              </div>
              <div>
                <span className="text-slate-500">Brand / Maker</span>
                <p className="font-semibold text-slate-800 dark:text-slate-200">
                  {item.brand || 'Unspecified'}
                </p>
              </div>
              <div>
                <span className="text-slate-500">Date Recorded</span>
                <p className="font-semibold text-slate-800 dark:text-slate-200">
                  {formatDate(item.dateOccurred)}
                </p>
              </div>
              <div>
                <span className="text-slate-500">Approximate Time</span>
                <p className="font-semibold text-slate-800 dark:text-slate-200">
                  {item.timeOccurred || 'Not recorded'}
                </p>
              </div>
            </div>

            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1">
              <span className="text-slate-500">Campus Facility</span>
              <p className="font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-brandTeal-600 shrink-0" />
                <span>
                  {item.locationBuilding}
                  {item.locationRoomOrSpecifics ? ` (${item.locationRoomOrSpecifics})` : ''}
                </span>
              </p>
              {college?.name && <p className="text-xs text-slate-500 pl-5">{college.name}</p>}
            </div>

            {item.finderDepositedWithOffice && (
              <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-300">
                <strong>Campus Desk Custody:</strong>{' '}
                {item.officeLocationNotes || 'Held at the designated campus security desk.'}
              </div>
            )}
          </div>

          <div className="space-y-2.5">
            {item.type === 'found' && !isOwner && (
              <Button
                type="button"
                size="lg"
                variant="primary"
                onClick={() => setClaimModalOpen(true)}
                className="w-full text-sm font-semibold"
                disabled={item.status === 'returned' || item.status === 'closed'}
              >
                <ShieldCheck className="w-4 h-4 mr-2" />
                {item.status === 'returned'
                  ? 'Already Returned'
                  : item.status === 'pending_claim'
                  ? 'Submit Ownership Claim'
                  : 'This is Mine — Claim Item'}
              </Button>
            )}

            {item.type === 'lost' && !isOwner && (
              <Link href="/report/found">
                <Button type="button" size="lg" variant="primary" className="w-full text-sm font-semibold">
                  <PlusCircle className="w-4 h-4 mr-2" />
                  Found This? Report Found Item
                </Button>
              </Link>
            )}

            {!isOwner && (
              <Button
                type="button"
                size="md"
                variant="outline"
                onClick={() => void handleMessageReporter()}
                isLoading={isStartingChat}
                className="w-full text-xs"
              >
                <MessageSquare className="w-4 h-4 mr-2" />
                Message Reporter
              </Button>
            )}
          </div>
        </div>
      </div>

      {similarItems.length > 0 && (
        <div className="pt-8 border-t border-slate-200 dark:border-slate-800 space-y-4">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            Similar Items in {categoryInfo.label}
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {similarItems.map((sim) => (
              <Link
                key={sim.id}
                href={`/items/${sim.id}`}
                className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-700 transition-colors flex items-center gap-3"
              >
                <div className="w-14 h-14 rounded-lg bg-slate-100 dark:bg-slate-800 overflow-hidden shrink-0">
                  {sim.images[0] ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={sim.images[0]} alt={sim.title} className="w-full h-full object-cover" />
                  ) : null}
                </div>
                <div className="min-w-0">
                  <h3 className="text-xs font-bold text-slate-900 dark:text-white truncate">
                    {sim.title}
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5 truncate">{sim.locationBuilding}</p>
                  <StatusBadge status={sim.status} type={sim.type} showDot={false} className="mt-1" />
                </div>
              </Link>
            ))}
          </div>
        </div>
      )}

      <Modal
        isOpen={claimModalOpen}
        onClose={() => setClaimModalOpen(false)}
        title="Submit Ownership Verification Claim"
        description={`Found item: "${item.title}" (${item.referenceNumber})`}
        maxWidth="lg"
      >
        <ClaimForm
          foundReport={item}
          onSuccess={(claim) => {
            setClaimModalOpen(false);
            router.push(`/claims/${claim.id}`);
          }}
          onCancel={() => setClaimModalOpen(false)}
        />
      </Modal>

      <Modal
        isOpen={flagModalOpen}
        onClose={() => setFlagModalOpen(false)}
        title="Report Listing for Moderation"
        description="Notify campus administrators of inaccurate, duplicate, or suspicious posts."
        maxWidth="md"
      >
        <div className="space-y-4 text-xs">
          <div className="space-y-1.5">
            <label htmlFor="flag-reason" className="font-semibold text-slate-700 dark:text-slate-300">
              Reason for Flagging
            </label>
            <textarea
              id="flag-reason"
              rows={3}
              placeholder="Explain why campus safety staff should review this listing..."
              value={flagReason}
              onChange={(e) => setFlagReason(e.target.value)}
              className="w-full p-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
            />
          </div>
          <div className="flex items-center justify-end gap-2">
            <Button type="button" size="sm" variant="outline" onClick={() => setFlagModalOpen(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              variant="destructive"
              onClick={() => void handleFlagReport()}
              isLoading={isSubmittingFlag}
            >
              Submit Report
            </Button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        isOpen={archiveConfirmOpen}
        onClose={() => setArchiveConfirmOpen(false)}
        onConfirm={() => void handleArchiveItem()}
        title="Archive This Listing?"
        message="Archiving removes this report from active campus search while keeping custody records intact."
        confirmLabel="Archive Listing"
        variant="destructive"
      />
    </div>
  );
}
