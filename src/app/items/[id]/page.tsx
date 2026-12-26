'use client';

import React, { useState, useEffect, useCallback, Suspense } from 'react';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { CustodyStatusType, ItemCategory, ItemReport } from '@/types/report';
import { ReportService, MessageService } from '@/lib/services/api';
import { useCampusSync } from '@/hooks/useCampusSync';
import { StatusBadge } from '@/components/common/StatusBadge';
import { ClaimDetailSkeleton } from '@/components/common/LoadingSkeleton';
import { ClaimForm } from '@/components/claims/ClaimForm';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { CategoryVisualFallback } from '@/components/items/ItemCard';
import { PhotoUploader } from '@/components/reports/PhotoUploader';
import { PageContainer } from '@/components/ui/PageShell';
import { Modal } from '@/components/ui/Modal';
import { Drawer } from '@/components/ui/Drawer';
import { Button, buttonVariants } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Textarea } from '@/components/ui/Textarea';
import { Select } from '@/components/ui/Select';
import { InlineNotice } from '@/components/feedback/InlineNotice';
import { CUSTODY_STATUS_OPTIONS, ITEM_CATEGORIES } from '@/lib/constants/categories';
import { CATEGORY_LABELS, cn, formatDate } from '@/lib/utils';
import {
  MapPin,
  ShieldCheck,
  Share2,
  Flag,
  ArrowLeft,
  Plus,
  MessageSquare,
  Lock,
  Archive,
  Pencil,
  ChevronLeft,
  ChevronRight,
  Maximize2,
  CheckCircle2,
  Trash2,
} from 'lucide-react';

interface CampusLocationOption {
  id: string;
  name: string;
  building: string;
  floorLabel?: string | null;
}

const OTHER_LOCATION_VALUE = '__other__';

function ItemDetailContent() {
  const params = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const id = params?.id as string;
  const { user, allColleges, activeCollege } = useAuth();
  const { success, error, info } = useToast();

  const [item, setItem] = useState<ItemReport | null>(null);
  const [similarItems, setSimilarItems] = useState<ItemReport[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [failedImages, setFailedImages] = useState<Record<number, boolean>>({});
  const [lightboxOpen, setLightboxOpen] = useState(false);

  // Action dialogs
  const [claimModalOpen, setClaimModalOpen] = useState(false);
  const [flagModalOpen, setFlagModalOpen] = useState(false);
  const [flagCategory, setFlagCategory] = useState<
    'INACCURATE' | 'DUPLICATE' | 'SUSPICIOUS' | 'SENSITIVE_DATA' | 'OTHER'
  >('INACCURATE');
  const [flagReason, setFlagReason] = useState('');
  const [isSubmittingFlag, setIsSubmittingFlag] = useState(false);

  const [closeConfirmOpen, setCloseConfirmOpen] = useState(false);
  const [isClosing, setIsClosing] = useState(false);
  const [archiveConfirmOpen, setArchiveConfirmOpen] = useState(false);
  const [isArchiving, setIsArchiving] = useState(false);
  const [isStartingChat, setIsStartingChat] = useState(false);
  const [isUpdatingCustody, setIsUpdatingCustody] = useState(false);

  // Owner edit drawer state
  const [editDrawerOpen, setEditDrawerOpen] = useState(false);
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [campusLocations, setCampusLocations] = useState<CampusLocationOption[]>([]);
  const [editTitle, setEditTitle] = useState('');
  const [editCategory, setEditCategory] = useState<ItemCategory>('electronics');
  const [editBrand, setEditBrand] = useState('');
  const [editColor, setEditColor] = useState('');
  const [editSecondaryColor, setEditSecondaryColor] = useState('');
  const [editLocationId, setEditLocationId] = useState('');
  const [editLocationBuilding, setEditLocationBuilding] = useState('');
  const [editLocationSpecifics, setEditLocationSpecifics] = useState('');
  const [editDateOccurred, setEditDateOccurred] = useState('');
  const [editTimeOccurred, setEditTimeOccurred] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editCustodyStatus, setEditCustodyStatus] = useState<CustodyStatusType>('WITH_FINDER');
  const [editOfficeNotes, setEditOfficeNotes] = useState('');
  const [editFinderQuestions, setEditFinderQuestions] = useState<string[]>(['']);
  const [editImages, setEditImages] = useState<string[]>([]);
  const [editImageKeys, setEditImageKeys] = useState<Record<string, string>>({});
  const [editUniqueMarks, setEditUniqueMarks] = useState('');
  const [editSerialSnippet, setEditSerialSnippet] = useState('');
  const [editPrivateNotes, setEditPrivateNotes] = useState('');

  const populateEditForm = useCallback((loaded: ItemReport) => {
    setEditTitle(loaded.title);
    setEditCategory(loaded.category);
    setEditBrand(loaded.brand || '');
    setEditColor(loaded.color || '');
    setEditSecondaryColor(loaded.secondaryColor || '');
    setEditLocationId(loaded.locationId || OTHER_LOCATION_VALUE);
    setEditLocationBuilding(loaded.locationBuilding || '');
    setEditLocationSpecifics(loaded.locationRoomOrSpecifics || '');
    setEditDateOccurred(loaded.dateOccurred || '');
    setEditTimeOccurred(loaded.timeOccurred || '');
    setEditDescription(loaded.publicDescription || '');
    setEditCustodyStatus(loaded.custodyStatus || 'WITH_FINDER');
    setEditOfficeNotes(loaded.officeLocationNotes || '');
    setEditFinderQuestions(
      loaded.finderQuestions && loaded.finderQuestions.length > 0 ? loaded.finderQuestions : ['']
    );
    setEditImages(loaded.images || []);
    setEditImageKeys(loaded.imageKeys || {});
    setEditUniqueMarks(loaded.privateEvidence?.uniqueIdentifiers || '');
    setEditSerialSnippet(loaded.privateEvidence?.serialNumberSnippet || '');
    setEditPrivateNotes(loaded.privateEvidence?.privateNotes || '');
  }, []);

  const loadItem = useCallback(
    async (options?: { silent?: boolean }) => {
      if (!id) return;
      if (!options?.silent) {
        setIsLoading(true);
      }
      try {
        const found = await ReportService.getReportById(id);
        if (found) {
          setItem(found);
          if (!options?.silent) {
            setActiveImageIdx(0);
            setFailedImages({});
            populateEditForm(found);
          }

          const related = await ReportService.getReports({
            category: found.category,
            collegeId: found.collegeId,
            limit: 6,
          });
          setSimilarItems(related.filter((r) => r.id !== found.id).slice(0, 3));
        } else if (!options?.silent) {
          setItem(null);
        }
      } finally {
        if (!options?.silent) {
          setIsLoading(false);
        }
      }
    },
    [id, populateEditForm]
  );

  useEffect(() => {
    void loadItem();
  }, [loadItem]);

  useCampusSync({
    tags: ['items', 'claims'],
    enabled: Boolean(id),
    pollIntervalMs: 25000,
    pauseWhen: editDrawerOpen || claimModalOpen || flagModalOpen || closeConfirmOpen || archiveConfirmOpen,
    onSync: () => loadItem({ silent: true }),
  });

  const isOwner = Boolean(user?.id && item && user.id === item.reporterId);
  const isAdmin = Boolean(
    user?.role === 'platform_admin' ||
      user?.role === 'college_admin' ||
      user?.role === 'college_moderator'
  );
  const canManage = isOwner || isAdmin;

  // Auto-open Edit Drawer if navigated with ?edit=1 by owner/admin
  useEffect(() => {
    if (searchParams.get('edit') === '1' && item && canManage && item.status !== 'returned') {
      setEditDrawerOpen(true);
    }
  }, [searchParams, item, canManage]);

  // Load campus locations when Edit Drawer opens
  useEffect(() => {
    if (!editDrawerOpen || !item?.campusId) return;
    let cancelled = false;
    fetch(`/api/campuses/${encodeURIComponent(item.campusId)}/locations`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && Array.isArray(data?.locations)) {
          setCampusLocations(data.locations);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [editDrawerOpen, item?.campusId]);

  if (isLoading) {
    return (
      <PageContainer size="default" className="py-8">
        <ClaimDetailSkeleton />
      </PageContainer>
    );
  }

  if (!item) {
    return (
      <PageContainer size="narrow" className="py-16">
        <div className="rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] p-8 text-center space-y-4">
          <h1 className="font-display text-[22px] font-bold text-[var(--ll-ink)]">
            Listing not found
          </h1>
          <p className="text-[14px] text-[var(--ll-ink-muted)] max-w-md mx-auto">
            This report may have been archived, closed, or belongs to a different institution.
          </p>
          <Link
            href="/discover"
            className={buttonVariants({ variant: 'primary', size: 'md' })}
          >
            Return to campus directory
          </Link>
        </div>
      </PageContainer>
    );
  }

  const college =
    allColleges.find((c) => c.id === item.collegeId) ||
    (activeCollege?.id === item.collegeId ? activeCollege : undefined);
  const categoryInfo = CATEGORY_LABELS[item.category] || CATEGORY_LABELS.other;
  const custodyOption = CUSTODY_STATUS_OPTIONS.find((opt) => opt.id === item.custodyStatus);
  const isLockedForStudent = !isAdmin && (item.status === 'pending_claim' || item.status === 'returned');
  const activePhotoUrl = item.images[activeImageIdx] && !failedImages[activeImageIdx]
    ? item.images[activeImageIdx]
    : '';

  const handleShare = () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(window.location.href);
      success('Link copied', 'Direct listing URL copied to clipboard.');
    } else {
      info('Listing link', window.location.href);
    }
  };

  const handleFlagReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!flagReason.trim() || flagReason.trim().length < 5) {
      error('Reason required', 'Provide at least 5 characters explaining why this report needs review.');
      return;
    }
    setIsSubmittingFlag(true);
    try {
      const res = await ReportService.flagReport(item.id, {
        category: flagCategory,
        reason: flagReason.trim(),
      });
      success(
        res.alreadyFlagged ? 'Already flagged' : 'Moderation alert sent',
        res.message
      );
      setFlagModalOpen(false);
      setFlagReason('');
    } catch (err: unknown) {
      error('Unable to flag listing', err instanceof Error ? err.message : 'Please try again.');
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
      const created = await MessageService.createConversation({
        id: '',
        reportId: item.id,
        itemTitle: item.title,
        itemReference: item.referenceNumber,
        participants: [{ id: item.reporterId, name: item.reporterName, role: 'student' }],
        lastMessage: `Hello, I am reaching out regarding "${item.title}" (${item.referenceNumber}).`,
        lastMessageTimestamp: new Date().toISOString(),
        unreadCount: 0,
      });
      router.push(
        created.id ? `/messages?conversationId=${encodeURIComponent(created.id)}` : '/messages'
      );
    } catch (err: unknown) {
      error(
        'Cannot start conversation',
        err instanceof Error ? err.message : 'Unable to open messaging thread.'
      );
    } finally {
      setIsStartingChat(false);
    }
  };

  const handleQuickCustodyChange = async (nextCustody: CustodyStatusType) => {
    if (isUpdatingCustody) return;
    setIsUpdatingCustody(true);
    try {
      await ReportService.updateReport(item.id, {
        custodyStatus: nextCustody,
      });
      success('Custody updated', 'Custody status saved on this listing.');
      await loadItem();
    } catch (err: unknown) {
      error('Custody update failed', err instanceof Error ? err.message : 'Please try again.');
    } finally {
      setIsUpdatingCustody(false);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSavingEdit) return;
    if (!editTitle.trim() || editTitle.trim().length < 2) {
      error('Invalid title', 'Item name must be at least 2 characters.');
      return;
    }
    if (!editDescription.trim() || editDescription.trim().length < 5) {
      error('Invalid description', 'Description must be at least 5 characters.');
      return;
    }
    if (!editLocationBuilding.trim()) {
      error('Location required', 'Specify the campus building or area.');
      return;
    }

    setIsSavingEdit(true);
    try {
      const cleanedQuestions =
        item.type === 'found'
          ? editFinderQuestions.map((q) => q.trim()).filter((q) => q.length >= 3).slice(0, 3)
          : undefined;

      await ReportService.updateReport(item.id, {
        title: editTitle.trim(),
        category: editCategory,
        brand: editBrand.trim() || undefined,
        color: editColor.trim() || 'Unspecified',
        secondaryColor: editSecondaryColor.trim() || undefined,
        locationId:
          editLocationId && editLocationId !== OTHER_LOCATION_VALUE ? editLocationId : undefined,
        locationBuilding: editLocationBuilding.trim(),
        locationRoomOrSpecifics: editLocationSpecifics.trim() || undefined,
        dateOccurred: editDateOccurred,
        timeOccurred: editTimeOccurred.trim() || undefined,
        publicDescription: editDescription.trim(),
        custodyStatus: item.type === 'found' ? editCustodyStatus : undefined,
        officeLocationNotes: editOfficeNotes.trim() || undefined,
        finderQuestions: cleanedQuestions,
        images: editImages,
        imageKeys: editImageKeys,
        privateEvidence: {
          uniqueIdentifiers: editUniqueMarks.trim() || undefined,
          serialNumberSnippet: editSerialSnippet.trim() || undefined,
          privateNotes: editPrivateNotes.trim() || undefined,
          proofOfPurchaseUrl: item.privateEvidence?.proofOfPurchaseUrl,
        },
      });
      success('Report updated', 'Your changes were saved and matching has been refreshed.');
      setEditDrawerOpen(false);
      await loadItem();
    } catch (err: unknown) {
      error('Update failed', err instanceof Error ? err.message : 'Unable to save edits.');
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleCloseReport = async () => {
    setIsClosing(true);
    try {
      await ReportService.updateReport(item.id, { status: 'closed' });
      success('Report closed', 'This report has been marked resolved.');
      setCloseConfirmOpen(false);
      await loadItem();
    } catch (err: unknown) {
      error('Close failed', err instanceof Error ? err.message : 'Unable to close report.');
    } finally {
      setIsClosing(false);
    }
  };

  const handleArchiveItem = async () => {
    setIsArchiving(true);
    try {
      await ReportService.deleteReport(item.id);
      success('Report archived', 'Your report has been removed from active campus search.');
      setArchiveConfirmOpen(false);
      router.push('/dashboard');
    } catch (err: unknown) {
      error('Archive failed', err instanceof Error ? err.message : 'Unable to archive report.');
    } finally {
      setIsArchiving(false);
    }
  };

  const stepPhoto = (delta: number) => {
    if (item.images.length <= 1) return;
    setActiveImageIdx((prev) => (prev + delta + item.images.length) % item.images.length);
  };

  return (
    <PageContainer size="default" className="py-6 sm:py-8 space-y-8">
      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/discover"
          className="inline-flex items-center gap-1.5 text-[13.5px] font-semibold text-[var(--ll-ink-muted)] hover:text-[var(--ll-ink)] transition-colors"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          Back to campus directory
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" size="sm" variant="outline" onClick={handleShare}>
            <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
            Share
          </Button>

          {canManage ? (
            <>
              {item.status !== 'returned' && (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => setEditDrawerOpen(true)}
                >
                  <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                  Edit report
                </Button>
              )}
              {item.status !== 'closed' && item.status !== 'returned' && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={isLockedForStudent}
                  title={
                    isLockedForStudent
                      ? 'Cannot close while a claim is in progress.'
                      : 'Mark this listing resolved'
                  }
                  onClick={() => setCloseConfirmOpen(true)}
                >
                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                  Mark closed
                </Button>
              )}
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={isLockedForStudent}
                title={
                  isLockedForStudent
                    ? 'Cannot archive while a claim is in progress or after return.'
                    : 'Archive listing'
                }
                onClick={() => setArchiveConfirmOpen(true)}
                className="text-[var(--ll-danger)] hover:bg-[var(--ll-danger-bg)]"
              >
                <Archive className="w-3.5 h-3.5" aria-hidden="true" />
                Archive
              </Button>
            </>
          ) : (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => setFlagModalOpen(true)}
              className="text-[var(--ll-ink-muted)] hover:text-[var(--ll-danger)]"
            >
              <Flag className="w-3.5 h-3.5" aria-hidden="true" />
              Flag listing
            </Button>
          )}
        </div>
      </div>

      {/* Main Split Layout: Gallery + Details */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Left: Accessible Multi-Photo Gallery */}
        <div className="lg:col-span-7 space-y-4">
          <div className="relative aspect-[16/10] w-full rounded-2xl overflow-hidden bg-[var(--ll-surface-subtle)] border border-[var(--ll-border)]">
            {activePhotoUrl ? (
              <>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={activePhotoUrl}
                  alt={`${item.title} — photo ${activeImageIdx + 1} of ${item.images.length}`}
                  decoding="async"
                  onError={() =>
                    setFailedImages((prev) => ({ ...prev, [activeImageIdx]: true }))
                  }
                  className="w-full h-full object-cover"
                />
                <button
                  type="button"
                  onClick={() => setLightboxOpen(true)}
                  aria-label="Enlarge photograph"
                  className="absolute bottom-3 left-3 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#111713]/80 text-[#EEF3EC] text-[12px] font-semibold hover:bg-[#111713] transition-colors"
                >
                  <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
                  Zoom
                </button>
              </>
            ) : (
              <CategoryVisualFallback category={item.category} />
            )}

            <div className="absolute top-3 left-3 flex flex-wrap items-center gap-2">
              <StatusBadge status={item.status} type={item.type} />
              {item.finderDepositedWithOffice && (
                <span className="px-2.5 py-0.5 rounded-full text-[12px] font-semibold bg-[#111713]/85 text-[#EEF3EC] inline-flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#DAF69A]" aria-hidden="true" />
                  Desk custody
                </span>
              )}
            </div>

            <div className="absolute bottom-3 right-3 px-2.5 py-1 rounded-lg bg-[#111713]/85 font-mono text-[12px] text-[#EEF3EC] tabular-nums">
              {item.referenceNumber}
            </div>

            {item.images.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={() => stepPhoto(-1)}
                  aria-label="Previous photo"
                  className="absolute left-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-[#111713]/75 text-white hover:bg-[#111713] flex items-center justify-center transition-colors"
                >
                  <ChevronLeft className="w-5 h-5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => stepPhoto(1)}
                  aria-label="Next photo"
                  className="absolute right-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-[#111713]/75 text-white hover:bg-[#111713] flex items-center justify-center transition-colors"
                >
                  <ChevronRight className="w-5 h-5" aria-hidden="true" />
                </button>
              </>
            )}
          </div>

          {item.images.length > 1 && (
            <div className="flex items-center gap-2.5 overflow-x-auto pb-1" role="list" aria-label="Item thumbnails">
              {item.images.map((img, idx) => (
                <button
                  type="button"
                  key={`${img}-${idx}`}
                  onClick={() => setActiveImageIdx(idx)}
                  aria-label={`Show photo ${idx + 1}`}
                  aria-current={activeImageIdx === idx ? 'true' : undefined}
                  className={`w-20 h-16 rounded-xl overflow-hidden border-2 transition-all shrink-0 ${
                    activeImageIdx === idx
                      ? 'border-[#163D30] dark:border-[#DAF69A] opacity-100'
                      : 'border-[var(--ll-border)] opacity-70 hover:opacity-100'
                  }`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={img}
                    alt={`Thumbnail ${idx + 1}`}
                    loading="lazy"
                    decoding="async"
                    className="w-full h-full object-cover"
                  />
                </button>
              ))}
            </div>
          )}

          {/* Privacy Guarantee Notice */}
          <div className="p-4 rounded-2xl bg-[var(--ll-surface)] border border-[var(--ll-border)] flex items-start gap-3">
            <Lock className="w-5 h-5 text-[#163D30] dark:text-[#DAF69A] shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-0.5">
              <h2 className="text-[13.5px] font-bold text-[var(--ll-ink)]">
                Private ownership verification
              </h2>
              <p className="text-[13px] text-[var(--ll-ink-muted)] leading-relaxed">
                Serial snippets, personal marks, and contact phone numbers stay hidden from campus listings to prevent fraudulent claims.
              </p>
            </div>
          </div>

          {/* Owner/Admin Encrypted Private Evidence Card */}
          {canManage && item.privateEvidence && (
            <div className="p-5 rounded-2xl bg-[var(--ll-info-bg)] border border-[var(--ll-info-border)] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-[14px] font-bold text-[#163D30] dark:text-[#DAF69A] flex items-center gap-1.5">
                  <Lock className="w-4 h-4" aria-hidden="true" />
                  Your encrypted private details
                </h2>
                <span className="text-[12px] font-medium text-[var(--ll-ink-muted)]">
                  Hidden from other students
                </span>
              </div>
              <dl className="space-y-1.5 text-[13.5px]">
                {item.privateEvidence.uniqueIdentifiers && (
                  <div>
                    <dt className="text-[12px] text-[var(--ll-ink-muted)]">Physical marks / stickers</dt>
                    <dd className="text-[var(--ll-ink)] font-medium">{item.privateEvidence.uniqueIdentifiers}</dd>
                  </div>
                )}
                {item.privateEvidence.serialNumberSnippet && (
                  <div>
                    <dt className="text-[12px] text-[var(--ll-ink-muted)]">Serial snippet</dt>
                    <dd className="text-[var(--ll-ink)] font-mono font-medium">
                      {item.privateEvidence.serialNumberSnippet}
                    </dd>
                  </div>
                )}
                {item.privateEvidence.privateNotes && (
                  <div>
                    <dt className="text-[12px] text-[var(--ll-ink-muted)]">Private clue / withheld detail</dt>
                    <dd className="text-[var(--ll-ink)]">{item.privateEvidence.privateNotes}</dd>
                  </div>
                )}
                {item.privateEvidence.proofOfPurchaseUrl && (
                  <div className="pt-1">
                    <a
                      href={item.privateEvidence.proofOfPurchaseUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="text-[13px] font-semibold text-[#163D30] dark:text-[#DAF69A] hover:underline"
                    >
                      Open private proof image →
                    </a>
                  </div>
                )}
              </dl>
            </div>
          )}
        </div>

        {/* Right: Item Specs & Authorized Actions */}
        <div className="lg:col-span-5 space-y-5">
          <div className="space-y-2">
            <p className="text-[13px] font-semibold text-[#163D30] dark:text-[#DAF69A]">
              {categoryInfo.label}
            </p>
            <h1 className="font-display text-[26px] sm:text-[30px] font-extrabold text-[var(--ll-ink)] tracking-[-0.025em] leading-tight">
              {item.title}
            </h1>
            <p className="text-[15px] text-[var(--ll-ink-muted)] leading-relaxed pt-1">
              {item.publicDescription}
            </p>
          </div>

          <div className="rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] p-5 space-y-4">
            <h2 className="font-display text-[15px] font-bold text-[var(--ll-ink)]">
              Item specifications
            </h2>

            <dl className="grid grid-cols-2 gap-4 text-[13.5px]">
              <div>
                <dt className="text-[12px] text-[var(--ll-ink-muted)]">Color</dt>
                <dd className="font-semibold text-[var(--ll-ink)] mt-0.5">
                  {item.color}
                  {item.secondaryColor ? ` / ${item.secondaryColor}` : ''}
                </dd>
              </div>
              <div>
                <dt className="text-[12px] text-[var(--ll-ink-muted)]">Brand</dt>
                <dd className="font-semibold text-[var(--ll-ink)] mt-0.5">
                  {item.brand || 'Unspecified'}
                </dd>
              </div>
              <div>
                <dt className="text-[12px] text-[var(--ll-ink-muted)]">Date</dt>
                <dd className="font-semibold text-[var(--ll-ink)] tabular-nums mt-0.5">
                  {formatDate(item.dateOccurred)}
                </dd>
              </div>
              <div>
                <dt className="text-[12px] text-[var(--ll-ink-muted)]">Approximate time</dt>
                <dd className="font-semibold text-[var(--ll-ink)] tabular-nums mt-0.5">
                  {item.timeOccurred || 'Not specified'}
                </dd>
              </div>
            </dl>

            <div className="pt-3 border-t border-[var(--ll-border)] space-y-1">
              <span className="text-[12px] text-[var(--ll-ink-muted)]">Campus location</span>
              <p className="text-[14px] font-semibold text-[var(--ll-ink)] flex items-start gap-2">
                <MapPin className="w-4 h-4 text-[#163D30] dark:text-[#DAF69A] shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  {item.locationBuilding}
                  {item.locationRoomOrSpecifics ? ` · ${item.locationRoomOrSpecifics}` : ''}
                </span>
              </p>
              {college?.name && (
                <p className="text-[12.5px] text-[var(--ll-ink-muted)] pl-6">{college.name}</p>
              )}
            </div>

            {item.type === 'found' && (
              <div className="pt-3 border-t border-[var(--ll-border)] space-y-2">
                <span className="text-[12px] text-[var(--ll-ink-muted)]">Custody status</span>
                <p className="text-[13.5px] font-semibold text-[var(--ll-ink)]">
                  {custodyOption?.label || 'Currently with finder'}
                </p>
                {item.officeLocationNotes && (
                  <p className="text-[13px] text-[var(--ll-ink-muted)] bg-[var(--ll-bg)] rounded-xl p-3 border border-[var(--ll-border)]">
                    {item.officeLocationNotes}
                  </p>
                )}

                {canManage && item.status !== 'returned' && item.status !== 'closed' && (
                  <div className="pt-2">
                    <Select
                      label="Update custody status"
                      value={item.custodyStatus || 'WITH_FINDER'}
                      disabled={isUpdatingCustody}
                      onChange={(e) =>
                        void handleQuickCustodyChange(e.target.value as CustodyStatusType)
                      }
                    >
                      {CUSTODY_STATUS_OPTIONS.filter(
                        (opt) => isAdmin || opt.id !== 'RETURNED_TO_OWNER'
                      ).map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </Select>
                  </div>
                )}
              </div>
            )}
          </div>

          {isLockedForStudent && canManage && (
            <InlineNotice
              tone="info"
              title={
                item.status === 'pending_claim'
                  ? 'Active claim in progress'
                  : 'Item returned'
              }
            >
              {item.status === 'pending_claim'
                ? 'Closing and archiving are paused while an ownership claim is under review.'
                : 'This listing has completed verified handover and is preserved in campus records.'}
            </InlineNotice>
          )}

          {/* Primary Non-Owner Actions */}
          {!isOwner && (
            <div className="space-y-2.5">
              {item.type === 'found' && (
                <Button
                  type="button"
                  size="lg"
                  variant="primary"
                  onClick={() => setClaimModalOpen(true)}
                  className="w-full"
                  disabled={item.status === 'returned' || item.status === 'closed'}
                >
                  <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                  {item.status === 'returned'
                    ? 'Already returned'
                    : item.status === 'closed'
                    ? 'Listing closed'
                    : 'This is mine — claim item'}
                </Button>
              )}

              {item.type === 'lost' && (
                <Link
                  href="/report/found"
                  className={cn(buttonVariants({ variant: 'primary', size: 'lg' }), 'w-full')}
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  Found this? Post found report
                </Link>
              )}

              <Button
                type="button"
                size="md"
                variant="outline"
                onClick={() => void handleMessageReporter()}
                isLoading={isStartingChat}
                className="w-full"
              >
                <MessageSquare className="w-4 h-4" aria-hidden="true" />
                Message reporter
              </Button>
            </div>
          )}
        </div>
      </div>

      {/* Similar Items */}
      {similarItems.length > 0 && (
        <section className="pt-8 border-t border-[var(--ll-border)] space-y-4">
          <h2 className="font-display text-[20px] font-bold text-[var(--ll-ink)]">
            More in {categoryInfo.label.split(' (')[0]}
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {similarItems.map((sim) => (
              <Link
                key={sim.id}
                href={`/items/${sim.id}`}
                className="p-3.5 rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] hover:border-[var(--ll-border-strong)] transition-colors flex items-center gap-3.5"
              >
                <div className="w-16 h-16 rounded-xl bg-[var(--ll-surface-subtle)] overflow-hidden shrink-0">
                  {sim.images[0] ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={sim.images[0]}
                      alt={sim.title}
                      loading="lazy"
                      decoding="async"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <CategoryVisualFallback category={sim.category} compact />
                  )}
                </div>
                <div className="min-w-0 space-y-1">
                  <h3 className="font-display text-[14.5px] font-bold text-[var(--ll-ink)] truncate">
                    {sim.title}
                  </h3>
                  <p className="text-[12.5px] text-[var(--ll-ink-muted)] truncate">
                    {sim.locationBuilding}
                  </p>
                  <StatusBadge status={sim.status} type={sim.type} showDot={false} />
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Fullscreen Photo Lightbox Modal */}
      <Modal
        isOpen={lightboxOpen}
        onClose={() => setLightboxOpen(false)}
        title={item.title}
        description={`Photo ${activeImageIdx + 1} of ${item.images.length}`}
        maxWidth="2xl"
      >
        {activePhotoUrl && (
          <div className="space-y-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={activePhotoUrl}
              alt={item.title}
              decoding="async"
              className="w-full max-h-[70vh] object-contain rounded-xl bg-[var(--ll-bg)]"
            />
            {item.images.length > 1 && (
              <div className="flex items-center justify-between">
                <Button type="button" size="sm" variant="outline" onClick={() => stepPhoto(-1)}>
                  <ChevronLeft className="w-4 h-4" aria-hidden="true" /> Previous
                </Button>
                <span className="font-mono text-[12px] text-[var(--ll-ink-muted)] tabular-nums">
                  {activeImageIdx + 1} / {item.images.length}
                </span>
                <Button type="button" size="sm" variant="outline" onClick={() => stepPhoto(1)}>
                  Next <ChevronRight className="w-4 h-4" aria-hidden="true" />
                </Button>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Ownership Claim Modal */}
      <Modal
        isOpen={claimModalOpen}
        onClose={() => setClaimModalOpen(false)}
        title="Submit ownership verification claim"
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

      {/* Moderation Flag Modal (wired to POST /api/items/[id]/flag) */}
      <Modal
        isOpen={flagModalOpen}
        onClose={() => setFlagModalOpen(false)}
        title="Flag listing for campus review"
        description="Notify your university administrators if a post contains personal data, duplicates, or inaccurate claims."
        maxWidth="md"
      >
        <form onSubmit={handleFlagReport} className="space-y-4">
          <Select
            label="Issue category"
            value={flagCategory}
            onChange={(e) =>
              setFlagCategory(
                e.target.value as
                  | 'INACCURATE'
                  | 'DUPLICATE'
                  | 'SUSPICIOUS'
                  | 'SENSITIVE_DATA'
                  | 'OTHER'
              )
            }
          >
            <option value="INACCURATE">Inaccurate or misleading details</option>
            <option value="DUPLICATE">Duplicate listing</option>
            <option value="SENSITIVE_DATA">Exposes sensitive ID or payment info</option>
            <option value="SUSPICIOUS">Suspicious or spam activity</option>
            <option value="OTHER">Other campus concern</option>
          </Select>

          <Textarea
            label="Details for campus moderators *"
            rows={3}
            placeholder="Briefly explain what campus staff should check..."
            value={flagReason}
            onChange={(e) => setFlagReason(e.target.value)}
            required
          />

          <div className="flex items-center justify-end gap-2 pt-2">
            <Button type="button" size="sm" variant="outline" onClick={() => setFlagModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" size="sm" variant="destructive" isLoading={isSubmittingFlag}>
              Submit flag
            </Button>
          </div>
        </form>
      </Modal>

      {/* Owner Edit Report Drawer */}
      <Drawer
        isOpen={editDrawerOpen}
        onClose={() => setEditDrawerOpen(false)}
        title="Edit campus report"
        description={`Updating ${item.referenceNumber}. Matching refreshes automatically after saving.`}
        size="lg"
      >
        <form onSubmit={handleSaveEdit} className="space-y-5">
          <Input
            label="Item name *"
            value={editTitle}
            onChange={(e) => setEditTitle(e.target.value)}
            required
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Select
              label="Category *"
              value={editCategory}
              onChange={(e) => setEditCategory(e.target.value as ItemCategory)}
            >
              {ITEM_CATEGORIES.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.label}
                </option>
              ))}
            </Select>

            <Input
              label="Brand (optional)"
              value={editBrand}
              onChange={(e) => setEditBrand(e.target.value)}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="Primary color *"
              value={editColor}
              onChange={(e) => setEditColor(e.target.value)}
              required
            />
            <Input
              label="Secondary color (optional)"
              value={editSecondaryColor}
              onChange={(e) => setEditSecondaryColor(e.target.value)}
            />
          </div>

          {campusLocations.length > 0 && (
            <Select
              label="Campus location"
              value={editLocationId}
              onChange={(e) => {
                const val = e.target.value;
                setEditLocationId(val);
                const loc = campusLocations.find((l) => l.id === val);
                if (loc) {
                  setEditLocationBuilding(
                    loc.building && loc.building !== loc.name
                      ? `${loc.name} (${loc.building})`
                      : loc.name
                  );
                }
              }}
            >
              {campusLocations.map((loc) => (
                <option key={loc.id} value={loc.id}>
                  {loc.name}
                  {loc.building && loc.building !== loc.name ? ` — ${loc.building}` : ''}
                </option>
              ))}
              <option value={OTHER_LOCATION_VALUE}>Other campus area</option>
            </Select>
          )}

          <Input
            label="Building or campus area *"
            value={editLocationBuilding}
            onChange={(e) => setEditLocationBuilding(e.target.value)}
            required
          />

          <Input
            label="Specific room or landmark (optional)"
            value={editLocationSpecifics}
            onChange={(e) => setEditLocationSpecifics(e.target.value)}
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="Date *"
              type="date"
              value={editDateOccurred}
              onChange={(e) => setEditDateOccurred(e.target.value)}
              required
            />
            <Input
              label="Approximate time"
              type="time"
              value={editTimeOccurred}
              onChange={(e) => setEditTimeOccurred(e.target.value)}
            />
          </div>

          <Textarea
            label="Public description *"
            rows={4}
            value={editDescription}
            onChange={(e) => setEditDescription(e.target.value)}
            required
          />

          {item.type === 'found' && (
            <div className="space-y-4 p-4 rounded-xl bg-[var(--ll-bg)] border border-[var(--ll-border)]">
              <Select
                label="Custody status"
                value={editCustodyStatus}
                onChange={(e) => setEditCustodyStatus(e.target.value as CustodyStatusType)}
              >
                {CUSTODY_STATUS_OPTIONS.filter(
                  (opt) => isAdmin || opt.id !== 'RETURNED_TO_OWNER'
                ).map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </Select>

              <Input
                label="Custody desk notes (optional)"
                value={editOfficeNotes}
                onChange={(e) => setEditOfficeNotes(e.target.value)}
              />

              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[13px] font-semibold text-[var(--ll-ink)]">
                    Claimant verification questions (up to 3)
                  </span>
                  {editFinderQuestions.length < 3 && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => setEditFinderQuestions((prev) => [...prev, ''])}
                    >
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" /> Add
                    </Button>
                  )}
                </div>
                {editFinderQuestions.map((q, idx) => (
                  <div key={`eq-${idx}`} className="flex items-center gap-2">
                    <div className="flex-1">
                      <Input
                        placeholder={`Question ${idx + 1}`}
                        value={q}
                        onChange={(e) => {
                          const next = [...editFinderQuestions];
                          next[idx] = e.target.value;
                          setEditFinderQuestions(next);
                        }}
                      />
                    </div>
                    {editFinderQuestions.length > 1 && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        aria-label={`Remove question ${idx + 1}`}
                        onClick={() =>
                          setEditFinderQuestions((prev) => prev.filter((_, i) => i !== idx))
                        }
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          <PhotoUploader
            images={editImages}
            onChange={setEditImages}
            maxImages={3}
            collegeId={item.collegeId}
            onUploadedMeta={(meta) => {
              setEditImageKeys((prev) => ({ ...prev, [meta.url]: meta.objectKey }));
            }}
            label="Public item photos"
          />

          <div className="space-y-3 p-4 rounded-xl bg-[var(--ll-info-bg)] border border-[var(--ll-info-border)]">
            <p className="text-[13px] font-semibold text-[#163D30] dark:text-[#DAF69A] flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5" aria-hidden="true" />
              Encrypted private details (hidden from public listings)
            </p>
            {item.type === 'lost' && (
              <>
                <Input
                  label="Unique physical marks or stickers"
                  value={editUniqueMarks}
                  onChange={(e) => setEditUniqueMarks(e.target.value)}
                />
                <Input
                  label="Serial number last 4 characters"
                  value={editSerialSnippet}
                  onChange={(e) => setEditSerialSnippet(e.target.value)}
                />
              </>
            )}
            <Textarea
              label={item.type === 'lost' ? 'Interior or lock-screen clue' : 'Withheld verification note'}
              rows={2}
              value={editPrivateNotes}
              onChange={(e) => setEditPrivateNotes(e.target.value)}
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[var(--ll-border)]">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setEditDrawerOpen(false)}
              disabled={isSavingEdit}
            >
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="sm" isLoading={isSavingEdit}>
              Save changes
            </Button>
          </div>
        </form>
      </Drawer>

      <ConfirmDialog
        isOpen={closeConfirmOpen}
        onClose={() => setCloseConfirmOpen(false)}
        onConfirm={() => void handleCloseReport()}
        title="Close this report?"
        message="Marks this report as resolved and pauses future match alerts. You can still view it from your account history."
        confirmLabel="Mark closed"
        isLoading={isClosing}
      />

      <ConfirmDialog
        isOpen={archiveConfirmOpen}
        onClose={() => setArchiveConfirmOpen(false)}
        onConfirm={() => void handleArchiveItem()}
        title="Archive this listing?"
        message="Archiving removes this report from active campus search while keeping custody records intact."
        confirmLabel="Archive listing"
        variant="destructive"
        isLoading={isArchiving}
      />
    </PageContainer>
  );
}

export default function ItemDetailPage() {
  return (
    <Suspense
      fallback={
        <PageContainer size="default" className="py-8">
          <ClaimDetailSkeleton />
        </PageContainer>
      }
    >
      <ItemDetailContent />
    </Suspense>
  );
}
