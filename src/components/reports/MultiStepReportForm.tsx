'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { ReportType, ItemCategory, ItemReport, CustodyStatusType } from '@/types/report';
import { ReportService, MatchingService } from '@/lib/services/api';
import { generateReferenceNumber } from '@/lib/utils';
import {
  ITEM_CATEGORIES,
  ITEM_CATEGORY_MAP,
  CUSTODY_STATUS_OPTIONS,
} from '@/lib/constants/categories';
import { Input } from '@/components/ui/Input';
import { Textarea } from '@/components/ui/Textarea';
import { Select } from '@/components/ui/Select';
import { Button } from '@/components/ui/Button';
import { ProgressBar, StepIndicator } from '@/components/ui/Progress';
import { InlineNotice } from '@/components/feedback/InlineNotice';
import { PhotoUploader } from '@/components/reports/PhotoUploader';
import {
  Check,
  ChevronRight,
  ChevronLeft,
  Building,
  Lock,
  ShieldCheck,
  Sparkles,
  AlertTriangle,
  WifiOff,
  Save,
  Plus,
  Trash2,
  Eye,
  RotateCcw,
} from 'lucide-react';

interface MultiStepReportFormProps {
  reportType: ReportType;
}

interface CampusLocationOption {
  id: string;
  name: string;
  building: string;
  floorLabel?: string | null;
  hasDesk: boolean;
}

const OTHER_LOCATION_VALUE = '__other__';

const STEPS = [
  { id: 'info', label: 'Item info' },
  { id: 'location', label: 'Location & date' },
  { id: 'media', label: 'Description & photos' },
  { id: 'private', label: 'Private details' },
  { id: 'review', label: 'Review & submit' },
];

function getTodayIsoDate(): string {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export const MultiStepReportForm: React.FC<MultiStepReportFormProps> = ({ reportType }) => {
  const router = useRouter();
  const { user, activeCollege, activeCampus, allColleges } = useAuth();
  const { success, error } = useToast();

  const [step, setStep] = useState(1);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [createdReport, setCreatedReport] = useState<ItemReport | null>(null);
  const [potentialMatchesCount, setPotentialMatchesCount] = useState<number>(0);

  // Step 1: Item information
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<ItemCategory>('electronics');
  const [brand, setBrand] = useState('');
  const [color, setColor] = useState('');
  const [secondaryColor, setSecondaryColor] = useState('');

  // Step 2: Campus location, date & custody
  const [collegeId, setCollegeId] = useState(activeCollege.id || '');
  const selectedCollege = allColleges.find((c) => c.id === collegeId) || activeCollege;
  const [campusId, setCampusId] = useState(
    activeCampus?.id || selectedCollege.campuses?.[0]?.id || ''
  );
  const [campusLocations, setCampusLocations] = useState<CampusLocationOption[]>([]);
  const [loadingLocations, setLoadingLocations] = useState(false);
  const [selectedLocationId, setSelectedLocationId] = useState<string>('');
  const [locationBuilding, setLocationBuilding] = useState('');
  const [locationRoomOrSpecifics, setLocationRoomOrSpecifics] = useState('');
  const [dateOccurred, setDateOccurred] = useState('');
  const [timeOccurred, setTimeOccurred] = useState('');
  const [custodyStatus, setCustodyStatus] = useState<CustodyStatusType>('WITH_FINDER');
  const [officeLocationNotes, setOfficeLocationNotes] = useState('');

  // Step 3: Public description & photos
  const [publicDescription, setPublicDescription] = useState('');
  const [images, setImages] = useState<string[]>([]);
  const [imageKeys, setImageKeys] = useState<Record<string, string>>({});

  // Step 4: Private ownership details
  const [uniqueIdentifiers, setUniqueIdentifiers] = useState('');
  const [serialNumberSnippet, setSerialNumberSnippet] = useState('');
  const [privateNotes, setPrivateNotes] = useState('');
  const [privateProofImages, setPrivateProofImages] = useState<string[]>([]);
  const [finderQuestions, setFinderQuestions] = useState<string[]>(['']);

  // Draft & Offline state
  const [draftSavedAt, setDraftSavedAt] = useState<string | null>(null);
  const [draftRestored, setDraftRestored] = useState(false);
  const [isOffline, setIsOffline] = useState(false);
  const [idempotencyKey] = useState(
    () => `ll-${reportType}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
  );
  const [errors, setErrors] = useState<Record<string, string>>({});

  const draftStorageKey = `lostlink_report_draft_v3_${user?.id || 'guest'}_${reportType}`;

  // Synchronize collegeId and campusId once session resolves
  useEffect(() => {
    if (activeCollege?.id && !collegeId) {
      setCollegeId(activeCollege.id);
    }
    if (!campusId) {
      const nextCampus = activeCampus?.id || activeCollege?.campuses?.[0]?.id || '';
      if (nextCampus) setCampusId(nextCampus);
    }
  }, [activeCollege, activeCampus, collegeId, campusId]);

  // Set default date client-side to avoid SSR hydration mismatch
  useEffect(() => {
    if (!dateOccurred) {
      setDateOccurred(getTodayIsoDate());
    }
  }, [dateOccurred]);

  // Fetch database-backed campus locations whenever campusId changes
  useEffect(() => {
    if (!campusId) {
      setCampusLocations([]);
      return;
    }
    let cancelled = false;
    setLoadingLocations(true);
    fetch(`/api/campuses/${encodeURIComponent(campusId)}/locations`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled) {
          const list = Array.isArray(data?.locations) ? (data.locations as CampusLocationOption[]) : [];
          setCampusLocations(list);
        }
      })
      .catch(() => {
        if (!cancelled) setCampusLocations([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingLocations(false);
      });

    return () => {
      cancelled = true;
    };
  }, [campusId]);

  // Track online/offline state and restore user-scoped non-sensitive local draft
  useEffect(() => {
    if (typeof window === 'undefined') return;
    setIsOffline(!navigator.onLine);
    const goOffline = () => setIsOffline(true);
    const goOnline = () => setIsOffline(false);
    window.addEventListener('offline', goOffline);
    window.addEventListener('online', goOnline);

    try {
      const saved = window.localStorage.getItem(draftStorageKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.title) setTitle(parsed.title);
        if (parsed.category) setCategory(parsed.category);
        if (parsed.brand) setBrand(parsed.brand);
        if (parsed.color) setColor(parsed.color);
        if (parsed.secondaryColor) setSecondaryColor(parsed.secondaryColor);
        if (parsed.publicDescription) setPublicDescription(parsed.publicDescription);
        if (parsed.selectedLocationId) setSelectedLocationId(parsed.selectedLocationId);
        if (parsed.locationBuilding) setLocationBuilding(parsed.locationBuilding);
        if (parsed.locationRoomOrSpecifics) setLocationRoomOrSpecifics(parsed.locationRoomOrSpecifics);
        if (parsed.dateOccurred) setDateOccurred(parsed.dateOccurred);
        if (parsed.timeOccurred) setTimeOccurred(parsed.timeOccurred);
        if (parsed.custodyStatus) setCustodyStatus(parsed.custodyStatus);
        if (parsed.officeLocationNotes) setOfficeLocationNotes(parsed.officeLocationNotes);
        if (parsed.savedAt) {
          setDraftSavedAt(parsed.savedAt);
          setDraftRestored(true);
        }
      }
    } catch {
      // Ignore malformed draft
    }

    return () => {
      window.removeEventListener('offline', goOffline);
      window.removeEventListener('online', goOnline);
    };
  }, [draftStorageKey]);

  // Auto-save non-sensitive fields locally (never persists private ownership clues to localStorage)
  useEffect(() => {
    if (typeof window === 'undefined' || createdReport) return;
    if (!title.trim() && !publicDescription.trim() && !locationBuilding.trim()) return;

    const timer = setTimeout(() => {
      try {
        const savedAt = new Date().toLocaleTimeString('en-IN', {
          hour: '2-digit',
          minute: '2-digit',
        });
        window.localStorage.setItem(
          draftStorageKey,
          JSON.stringify({
            title,
            category,
            brand,
            color,
            secondaryColor,
            publicDescription,
            selectedLocationId,
            locationBuilding,
            locationRoomOrSpecifics,
            dateOccurred,
            timeOccurred,
            custodyStatus,
            officeLocationNotes,
            savedAt,
          })
        );
        setDraftSavedAt(savedAt);
      } catch {
        // Ignore storage quota errors
      }
    }, 700);

    return () => clearTimeout(timer);
  }, [
    draftStorageKey,
    createdReport,
    title,
    category,
    brand,
    color,
    secondaryColor,
    publicDescription,
    selectedLocationId,
    locationBuilding,
    locationRoomOrSpecifics,
    dateOccurred,
    timeOccurred,
    custodyStatus,
    officeLocationNotes,
  ]);

  const handleClearDraft = useCallback(() => {
    try {
      window.localStorage.removeItem(draftStorageKey);
    } catch {
      // ignore
    }
    setTitle('');
    setCategory('electronics');
    setBrand('');
    setColor('');
    setSecondaryColor('');
    setSelectedLocationId('');
    setLocationBuilding('');
    setLocationRoomOrSpecifics('');
    setDateOccurred(getTodayIsoDate());
    setTimeOccurred('');
    setCustodyStatus('WITH_FINDER');
    setOfficeLocationNotes('');
    setPublicDescription('');
    setImages([]);
    setImageKeys({});
    setUniqueIdentifiers('');
    setSerialNumberSnippet('');
    setPrivateNotes('');
    setPrivateProofImages([]);
    setFinderQuestions(['']);
    setDraftSavedAt(null);
    setDraftRestored(false);
    setErrors({});
    setStep(1);
  }, [draftStorageKey]);

  const handleSelectCampusLocation = (val: string) => {
    setSelectedLocationId(val);
    if (val === OTHER_LOCATION_VALUE) {
      setLocationBuilding('');
      return;
    }
    const found = campusLocations.find((l) => l.id === val);
    if (found) {
      setLocationBuilding(
        found.building && found.building !== found.name
          ? `${found.name} (${found.building})`
          : found.name
      );
      setErrors((prev) => {
        const next = { ...prev };
        delete next.locationBuilding;
        return next;
      });
    }
  };

  const validateStep = (targetStep: number): boolean => {
    const newErrors: Record<string, string> = {};

    if (targetStep === 1) {
      if (!title.trim() || title.trim().length < 2) {
        newErrors.title = 'Enter a clear item name (at least 2 characters).';
      }
      if (!color.trim()) {
        newErrors.color = 'Primary color helps peers spot the item quickly.';
      }
    } else if (targetStep === 2) {
      if (!locationBuilding.trim() || locationBuilding.trim().length < 2) {
        newErrors.locationBuilding = 'Select a campus location or enter the building/area.';
      }
      if (!dateOccurred) {
        newErrors.dateOccurred = 'Enter the approximate date.';
      } else if (dateOccurred > getTodayIsoDate()) {
        newErrors.dateOccurred = 'Date cannot be in the future.';
      }
    } else if (targetStep === 3) {
      if (!publicDescription.trim() || publicDescription.trim().length < 15) {
        newErrors.publicDescription =
          'Write at least 15 characters describing the exterior appearance.';
      }
    } else if (targetStep === 4) {
      if (reportType === 'found') {
        const nonEmpty = finderQuestions.map((q) => q.trim()).filter(Boolean);
        if (nonEmpty.some((q) => q.length < 3)) {
          newErrors.finderQuestions = 'Each verification question must be at least 3 characters.';
        }
      }
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const nextStep = () => {
    if (validateStep(step)) {
      setStep((prev) => Math.min(5, prev + 1));
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const prevStep = () => {
    setErrors({});
    setStep((prev) => Math.max(1, prev - 1));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmit = async () => {
    if (isSubmitting) return;
    if (!validateStep(1)) {
      setStep(1);
      return;
    }
    if (!validateStep(2)) {
      setStep(2);
      return;
    }
    if (!validateStep(3)) {
      setStep(3);
      return;
    }
    if (!validateStep(4)) {
      setStep(4);
      return;
    }

    const resolvedCollegeId = collegeId || activeCollege.id;
    if (!resolvedCollegeId) {
      error('Institution required', 'No active verified campus was found for your account.');
      return;
    }

    setIsSubmitting(true);
    try {
      const prefix = reportType === 'lost' ? 'LL' : 'FD';
      const referenceNumber = generateReferenceNumber(prefix);
      const validLocationId =
        selectedLocationId && selectedLocationId !== OTHER_LOCATION_VALUE
          ? selectedLocationId
          : undefined;
      const cleanedQuestions =
        reportType === 'found'
          ? finderQuestions.map((q) => q.trim()).filter((q) => q.length >= 3).slice(0, 3)
          : undefined;

      const hasPrivateDetails = Boolean(
        uniqueIdentifiers.trim() ||
          serialNumberSnippet.trim() ||
          privateNotes.trim() ||
          privateProofImages[0]
      );

      const newReport: ItemReport = {
        id: `rep-${Date.now()}`,
        referenceNumber,
        type: reportType,
        title: title.trim(),
        category,
        brand: brand.trim() || undefined,
        color: color.trim(),
        secondaryColor: secondaryColor.trim() || undefined,
        publicDescription: publicDescription.trim(),
        collegeId: resolvedCollegeId,
        campusId: campusId || selectedCollege.campuses?.[0]?.id || '',
        locationId: validLocationId,
        locationBuilding: locationBuilding.trim(),
        locationRoomOrSpecifics: locationRoomOrSpecifics.trim() || undefined,
        dateOccurred,
        timeOccurred: timeOccurred.trim() || undefined,
        images,
        imageKeys,
        custodyStatus: reportType === 'found' ? custodyStatus : 'WITH_FINDER',
        finderDepositedWithOffice:
          reportType === 'found' &&
          (custodyStatus === 'DEPOSITED_SECURITY_DESK' ||
            custodyStatus === 'DEPOSITED_LOST_FOUND_OFFICE'),
        officeLocationNotes: officeLocationNotes.trim() || undefined,
        finderQuestions: cleanedQuestions && cleanedQuestions.length > 0 ? cleanedQuestions : undefined,
        idempotencyKey,
        privateEvidence: hasPrivateDetails
          ? {
              uniqueIdentifiers: uniqueIdentifiers.trim() || undefined,
              serialNumberSnippet: serialNumberSnippet.trim() || undefined,
              privateNotes: privateNotes.trim() || undefined,
              proofOfPurchaseUrl: privateProofImages[0] || undefined,
            }
          : undefined,
        reporterId: user?.id || '',
        reporterName: user?.name || '',
        reporterEmail: user?.email || '',
        reporterPhone: user?.phone,
        status: 'active',
        moderationStatus: 'approved',
        viewsCount: 0,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      const created = await ReportService.createReport(newReport);
      setCreatedReport(created);
      try {
        window.localStorage.removeItem(draftStorageKey);
      } catch {
        // ignore
      }

      try {
        const matches = await MatchingService.findMatchesForReport(created.id);
        setPotentialMatchesCount(matches.length);
      } catch {
        setPotentialMatchesCount(0);
      }

      success(
        `${reportType === 'lost' ? 'Lost item' : 'Found item'} published`,
        `Reference: ${created.referenceNumber}. Your campus report is now live.`
      );
    } catch (e: unknown) {
      error(
        'Submission error',
        e instanceof Error ? e.message : 'Failed to submit report. Please review your details.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  if (createdReport) {
    return (
      <div className="rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] p-7 sm:p-9 text-center space-y-6">
        <div className="w-14 h-14 rounded-2xl bg-[var(--ll-success-bg)] text-[var(--ll-success)] flex items-center justify-center mx-auto">
          <Check className="w-7 h-7 stroke-[2.5]" aria-hidden="true" />
        </div>

        <div className="space-y-2">
          <span className="inline-block font-mono text-[12px] px-3 py-1 rounded-full bg-[var(--ll-surface-subtle)] text-[var(--ll-ink)] font-semibold tabular-nums">
            {createdReport.referenceNumber}
          </span>
          <h2 className="font-display text-[24px] font-extrabold text-[var(--ll-ink)] tracking-[-0.02em]">
            {reportType === 'lost' ? 'Lost report published' : 'Found item listed'}
          </h2>
          <p className="text-[14.5px] text-[var(--ll-ink-muted)] max-w-md mx-auto leading-relaxed">
            Your listing is live in your verified campus directory and has been checked against active reports.
          </p>
        </div>

        {potentialMatchesCount > 0 && (
          <div className="p-4 rounded-xl bg-[var(--ll-info-bg)] border border-[var(--ll-info-border)] text-left flex items-start gap-3">
            <Sparkles className="w-5 h-5 text-[#163D30] dark:text-[#DAF69A] shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <p className="text-[14px] font-bold text-[var(--ll-ink)]">
                {potentialMatchesCount} potential {potentialMatchesCount === 1 ? 'match' : 'matches'} found right away
              </p>
              <p className="text-[13px] text-[var(--ll-ink-muted)] mt-0.5">
                Existing campus reports closely resemble what you just posted.
              </p>
            </div>
          </div>
        )}

        <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-1">
          <Button
            type="button"
            variant="primary"
            onClick={() => router.push(`/items/${createdReport.id}`)}
            className="w-full sm:w-auto"
          >
            View published report
          </Button>
          {potentialMatchesCount > 0 ? (
            <Button
              type="button"
              variant="accent"
              onClick={() => router.push('/matches')}
              className="w-full sm:w-auto"
            >
              Review matches ({potentialMatchesCount})
            </Button>
          ) : (
            <Button
              type="button"
              variant="outline"
              onClick={() => router.push('/discover')}
              className="w-full sm:w-auto"
            >
              Explore campus directory
            </Button>
          )}
        </div>
      </div>
    );
  }

  const showCustomBuildingInput =
    campusLocations.length === 0 || selectedLocationId === OTHER_LOCATION_VALUE;
  const custodyLabel =
    CUSTODY_STATUS_OPTIONS.find((opt) => opt.id === custodyStatus)?.label || custodyStatus;
  const configuredQuestions = finderQuestions.map((q) => q.trim()).filter(Boolean);
  const hasPrivateSummary = Boolean(
    uniqueIdentifiers.trim() ||
      serialNumberSnippet.trim() ||
      privateNotes.trim() ||
      privateProofImages.length > 0 ||
      configuredQuestions.length > 0
  );

  return (
    <div className="space-y-6">
      {/* 5-Step Progress Indicator (compact bar on mobile, full stepper on tablet/desktop) */}
      <div className="rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] p-4 sm:p-5">
        <div className="sm:hidden space-y-2.5">
          <div className="flex items-center justify-between gap-2 text-[13px]">
            <span className="font-semibold text-[var(--ll-ink)]">
              Step {step} of {STEPS.length}: {STEPS[step - 1]?.label}
            </span>
            <span className="font-mono text-[12px] text-[var(--ll-ink-muted)] tabular-nums">
              {Math.round((step / STEPS.length) * 100)}%
            </span>
          </div>
          <ProgressBar
            value={(step / STEPS.length) * 100}
            size="sm"
            label={`Step ${step} of ${STEPS.length}`}
          />
        </div>
        <div className="hidden sm:block">
          <StepIndicator steps={STEPS} currentStep={step - 1} />
        </div>
      </div>

      {/* Main Step Form Surface */}
      <div className="rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] p-6 sm:p-8 space-y-6">
        {(isOffline || draftSavedAt) && (
          <div
            role="status"
            className={`flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl border text-[13px] ${
              isOffline
                ? 'bg-[var(--ll-warning-bg)] border-[var(--ll-warning-border)] text-[var(--ll-ink)]'
                : 'bg-[var(--ll-bg)] border-[var(--ll-border)] text-[var(--ll-ink-muted)]'
            }`}
          >
            <span className="flex items-center gap-2 font-medium">
              {isOffline ? (
                <>
                  <WifiOff className="w-4 h-4 text-[var(--ll-warning)] shrink-0" aria-hidden="true" />
                  Offline — your non-sensitive draft is saved locally until you reconnect.
                </>
              ) : (
                <>
                  <Save className="w-4 h-4 text-[#163D30] dark:text-[#DAF69A] shrink-0" aria-hidden="true" />
                  {draftRestored ? `Draft restored (saved ${draftSavedAt}).` : `Draft saved locally at ${draftSavedAt}.`}
                </>
              )}
            </span>

            {draftSavedAt && (
              <button
                type="button"
                onClick={handleClearDraft}
                className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-[var(--ll-ink)] hover:text-[var(--ll-danger)] transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                Clear draft
              </button>
            )}
          </div>
        )}

        {/* STEP 1: ITEM INFORMATION */}
        {step === 1 && (
          <div className="space-y-5">
            <div className="pb-3 border-b border-[var(--ll-border)]">
              <h2 className="font-display text-[20px] font-bold text-[var(--ll-ink)]">
                1. Item information
              </h2>
              <p className="text-[13.5px] text-[var(--ll-ink-muted)] mt-0.5">
                Start with clear public traits so peers can recognize it right away.
              </p>
            </div>

            {reportType === 'found' && (
              <InlineNotice tone="warning" title="Campus safety reminder">
                Do not touch or move unattended bags, chemical containers, sharp objects, or hazardous items — alert campus security directly. For wallets, ID cards, or laptops, deposit at the approved security desk whenever possible.
              </InlineNotice>
            )}

            <Input
              label="Item name *"
              placeholder="e.g. Black Sony Wireless Earbuds, Casio Scientific Calculator"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              error={errors.title}
              helperText="Include the model or noticeable exterior style."
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Select
                label="Category *"
                value={category}
                onChange={(e) => setCategory(e.target.value as ItemCategory)}
              >
                {ITEM_CATEGORIES.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.label}
                  </option>
                ))}
              </Select>

              <Input
                label="Brand / manufacturer (optional)"
                placeholder="e.g. Apple, Sony, Casio, Milton"
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
              />
            </div>

            {ITEM_CATEGORY_MAP[category]?.privacyWarning && (
              <InlineNotice tone="info" title="Protect sensitive numbers">
                {ITEM_CATEGORY_MAP[category].privacyWarning}
              </InlineNotice>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label="Primary color *"
                placeholder="e.g. Matte Black, Navy Blue, Silver"
                value={color}
                onChange={(e) => setColor(e.target.value)}
                error={errors.color}
              />

              <Input
                label="Secondary or accent color (optional)"
                placeholder="e.g. Lime strap, White logo"
                value={secondaryColor}
                onChange={(e) => setSecondaryColor(e.target.value)}
              />
            </div>
          </div>
        )}

        {/* STEP 2: CAMPUS LOCATION & DATE */}
        {step === 2 && (
          <div className="space-y-5">
            <div className="pb-3 border-b border-[var(--ll-border)]">
              <h2 className="font-display text-[20px] font-bold text-[var(--ll-ink)]">
                2. Campus location &amp; date
              </h2>
              <p className="text-[13.5px] text-[var(--ll-ink-muted)] mt-0.5">
                Where and when was this item {reportType === 'lost' ? 'last seen' : 'found'}?
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <span className="block text-[13px] font-medium text-[var(--ll-ink)] mb-1.5">
                  Verified institution
                </span>
                <div className="min-h-[44px] px-3.5 py-2.5 rounded-xl border border-[var(--ll-border)] bg-[var(--ll-bg)] flex items-center justify-between gap-2 text-[13.5px]">
                  <span className="inline-flex items-center gap-2 font-semibold text-[var(--ll-ink)] truncate">
                    <Building className="w-4 h-4 text-[#163D30] dark:text-[#DAF69A] shrink-0" aria-hidden="true" />
                    <span className="truncate">{activeCollege.name}</span>
                  </span>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[12px] font-semibold bg-[var(--ll-success-bg)] text-[var(--ll-success)] shrink-0">
                    <ShieldCheck className="w-3 h-3" aria-hidden="true" />
                    Verified
                  </span>
                </div>
              </div>

              {selectedCollege.campuses && selectedCollege.campuses.length > 1 ? (
                <Select
                  label="Campus *"
                  value={campusId}
                  onChange={(e) => {
                    setCampusId(e.target.value);
                    setSelectedLocationId('');
                    setLocationBuilding('');
                  }}
                >
                  {selectedCollege.campuses.map((camp) => (
                    <option key={camp.id} value={camp.id}>
                      {camp.name}
                    </option>
                  ))}
                </Select>
              ) : (
                <div>
                  <span className="block text-[13px] font-medium text-[var(--ll-ink)] mb-1.5">
                    Campus
                  </span>
                  <div className="min-h-[44px] px-3.5 py-2.5 rounded-xl border border-[var(--ll-border)] bg-[var(--ll-bg)] flex items-center text-[13.5px] font-medium text-[var(--ll-ink)]">
                    {activeCampus?.name || selectedCollege.campuses?.[0]?.name || 'Main Campus'}
                  </div>
                </div>
              )}
            </div>

            {campusLocations.length > 0 && (
              <Select
                label="Campus location *"
                value={selectedLocationId}
                onChange={(e) => handleSelectCampusLocation(e.target.value)}
                disabled={loadingLocations}
                helperText="Choose an approved campus area or select Other to type a specific spot."
              >
                <option value="">Select a campus area...</option>
                {campusLocations.map((loc) => (
                  <option key={loc.id} value={loc.id}>
                    {loc.name}
                    {loc.building && loc.building !== loc.name ? ` — ${loc.building}` : ''}
                    {loc.floorLabel ? ` (${loc.floorLabel})` : ''}
                  </option>
                ))}
                <option value={OTHER_LOCATION_VALUE}>Other campus area / outdoor spot</option>
              </Select>
            )}

            {showCustomBuildingInput && (
              <Input
                label="Building or campus area *"
                placeholder="e.g. Main Library, Academic Block B, Cafeteria lawn"
                value={locationBuilding}
                onChange={(e) => setLocationBuilding(e.target.value)}
                error={errors.locationBuilding}
              />
            )}

            {!showCustomBuildingInput && errors.locationBuilding && (
              <p className="text-[13px] font-medium text-[var(--ll-danger)]" role="alert">
                {errors.locationBuilding}
              </p>
            )}

            <Input
              label="Specific room, table, or landmark (optional)"
              placeholder="e.g. 2nd floor study desk near power outlets"
              value={locationRoomOrSpecifics}
              onChange={(e) => setLocationRoomOrSpecifics(e.target.value)}
              helperText="Never enter private hostel room numbers or home addresses."
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label={`Date ${reportType === 'lost' ? 'last seen' : 'found'} *`}
                type="date"
                max={getTodayIsoDate()}
                value={dateOccurred}
                onChange={(e) => setDateOccurred(e.target.value)}
                error={errors.dateOccurred}
              />

              <Input
                label="Approximate time (optional)"
                type="time"
                value={timeOccurred}
                onChange={(e) => setTimeOccurred(e.target.value)}
              />
            </div>

            {reportType === 'found' && (
              <div className="p-4 rounded-xl border border-[var(--ll-border)] bg-[var(--ll-bg)] space-y-4">
                <Select
                  label="Current custody status *"
                  value={custodyStatus}
                  onChange={(e) => setCustodyStatus(e.target.value as CustodyStatusType)}
                >
                  {CUSTODY_STATUS_OPTIONS.filter((opt) => opt.id !== 'RETURNED_TO_OWNER').map(
                    (opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    )
                  )}
                </Select>

                {(custodyStatus === 'DEPOSITED_SECURITY_DESK' ||
                  custodyStatus === 'DEPOSITED_LOST_FOUND_OFFICE') && (
                  <Input
                    label="Custody desk handover notes (optional)"
                    placeholder="e.g. Left with front security staff at Main Gate Reception"
                    value={officeLocationNotes}
                    onChange={(e) => setOfficeLocationNotes(e.target.value)}
                  />
                )}
              </div>
            )}
          </div>
        )}

        {/* STEP 3: DESCRIPTION & PHOTOS */}
        {step === 3 && (
          <div className="space-y-5">
            <div className="pb-3 border-b border-[var(--ll-border)]">
              <h2 className="font-display text-[20px] font-bold text-[var(--ll-ink)]">
                3. Description &amp; photos
              </h2>
              <p className="text-[13.5px] text-[var(--ll-ink-muted)] mt-0.5">
                Describe exterior traits visible to verified campus members and optionally attach photos.
              </p>
            </div>

            <Textarea
              label="Public description *"
              placeholder="Describe general appearance, exterior accessories, or visible condition..."
              rows={4}
              value={publicDescription}
              onChange={(e) => setPublicDescription(e.target.value)}
              error={errors.publicDescription}
              helperText="Hold back unique identifying marks, serial numbers, and lock-screen clues for Step 4."
            />

            <PhotoUploader
              images={images}
              onChange={setImages}
              maxImages={3}
              collegeId={collegeId || activeCollege.id || undefined}
              onUploadedMeta={(meta) => {
                setImageKeys((prev) => ({ ...prev, [meta.url]: meta.objectKey }));
              }}
              label="Public item photos (optional — up to 3)"
              helperText="You can submit without a photo. If photographing an ID card or wallet, cover personal numbers or withhold the photo for private verification."
            />
          </div>
        )}

        {/* STEP 4: PRIVATE OWNERSHIP DETAILS */}
        {step === 4 && (
          <div className="space-y-5">
            <div className="pb-3 border-b border-[var(--ll-border)]">
              <h2 className="font-display text-[20px] font-bold text-[var(--ll-ink)]">
                4. Private ownership details
              </h2>
              <p className="text-[13.5px] text-[var(--ll-ink-muted)] mt-0.5">
                {reportType === 'lost'
                  ? 'Encrypted details stored privately so campus staff or a finder can verify true ownership.'
                  : 'Set verification questions or record a withheld detail so only the true owner can claim this item.'}
              </p>
            </div>

            <div className="p-4 rounded-xl bg-[var(--ll-info-bg)] border border-[var(--ll-info-border)] flex items-start gap-3">
              <Lock className="w-4 h-4 text-[#163D30] dark:text-[#DAF69A] shrink-0 mt-0.5" aria-hidden="true" />
              <p className="text-[13px] text-[var(--ll-ink-muted)] leading-relaxed">
                <strong className="text-[var(--ll-ink)]">Never published on listings.</strong>{' '}
                {reportType === 'lost'
                  ? 'Your private ownership markers and proof image are encrypted at rest and never exposed in campus search.'
                  : 'Withheld finder notes are encrypted at rest. Verification questions are shown only when someone initiates an ownership claim.'}
              </p>
            </div>

            {reportType === 'lost' ? (
              <div className="space-y-4">
                <Input
                  label="Unique physical marks, stickers, or wear (optional)"
                  placeholder="e.g. Small scratch near charging port, green laptop sticker on lid"
                  value={uniqueIdentifiers}
                  onChange={(e) => setUniqueIdentifiers(e.target.value)}
                />

                <Input
                  label="Serial number last 4 characters (optional)"
                  placeholder="e.g. Ending in 89F2"
                  value={serialNumberSnippet}
                  onChange={(e) => setSerialNumberSnippet(e.target.value)}
                />

                <Textarea
                  label="Lock-screen wallpaper or interior contents clue (optional)"
                  placeholder="e.g. Mountain wallpaper, specific pen or notebook inside front pocket"
                  rows={2}
                  value={privateNotes}
                  onChange={(e) => setPrivateNotes(e.target.value)}
                />

                <PhotoUploader
                  images={privateProofImages}
                  onChange={setPrivateProofImages}
                  maxImages={1}
                  isPrivate={true}
                  prefix="evidence"
                  collegeId={collegeId || activeCollege.id || undefined}
                  label="Private proof photo (optional — receipt or previous photo of item)"
                  helperText="Saved to private access-controlled storage. Never shown in public search results."
                />
              </div>
            ) : (
              <div className="space-y-5">
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13.5px] font-semibold text-[var(--ll-ink)]">
                      Verification questions for claimants (optional, up to 3)
                    </span>
                    {finderQuestions.length < 3 && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => setFinderQuestions((prev) => [...prev, ''])}
                      >
                        <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                        Add question
                      </Button>
                    )}
                  </div>

                  {finderQuestions.map((question, idx) => (
                    <div key={`fq-${idx}`} className="flex items-start gap-2">
                      <div className="flex-1">
                        <Input
                          label={`Question ${idx + 1}`}
                          placeholder={
                            idx === 0
                              ? 'e.g. What sticker or case is on the back?'
                              : idx === 1
                              ? 'e.g. What items are inside the zippered pocket?'
                              : 'e.g. What initials or engraving appear on it?'
                          }
                          value={question}
                          onChange={(e) => {
                            const next = [...finderQuestions];
                            next[idx] = e.target.value;
                            setFinderQuestions(next);
                          }}
                        />
                      </div>
                      {finderQuestions.length > 1 && (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          aria-label={`Remove question ${idx + 1}`}
                          onClick={() =>
                            setFinderQuestions((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="mt-7 text-[var(--ll-ink-muted)] hover:text-[var(--ll-danger)]"
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </Button>
                      )}
                    </div>
                  ))}

                  {errors.finderQuestions && (
                    <p className="text-[13px] font-medium text-[var(--ll-danger)]" role="alert">
                      {errors.finderQuestions}
                    </p>
                  )}
                </div>

                <Textarea
                  label="Private withheld detail for your own & campus staff reference (optional)"
                  placeholder="Note a secret detail you saw on the item (e.g. lock-screen image or card name) so you can verify claims accurately..."
                  rows={3}
                  value={privateNotes}
                  onChange={(e) => setPrivateNotes(e.target.value)}
                  helperText="Encrypted and visible only to you and authorized campus administrators."
                />
              </div>
            )}
          </div>
        )}

        {/* STEP 5: REVIEW & SUBMISSION */}
        {step === 5 && (
          <div className="space-y-5">
            <div className="pb-3 border-b border-[var(--ll-border)]">
              <h2 className="font-display text-[20px] font-bold text-[var(--ll-ink)]">
                5. Review &amp; submit
              </h2>
              <p className="text-[13.5px] text-[var(--ll-ink-muted)] mt-0.5">
                Confirm what verified campus members will see versus what stays encrypted.
              </p>
            </div>

            {/* Public Preview Block */}
            <div className="rounded-xl border border-[var(--ll-border)] overflow-hidden">
              <div className="px-4 py-3 bg-[var(--ll-surface-subtle)] border-b border-[var(--ll-border)] flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[var(--ll-ink)]">
                  <Eye className="w-4 h-4 text-[#163D30] dark:text-[#DAF69A]" aria-hidden="true" />
                  Visible to verified {selectedCollege.shortName || 'campus'} members
                </span>
              </div>

              <div className="divide-y divide-[var(--ll-border)] text-[13.5px]">
                <div className="p-4 flex items-start justify-between gap-3">
                  <div>
                    <span className="text-[12px] text-[var(--ll-ink-muted)]">Item</span>
                    <p className="font-display font-bold text-[16px] text-[var(--ll-ink)]">
                      {title}
                    </p>
                    <p className="text-[13px] text-[var(--ll-ink-muted)] mt-0.5">
                      {ITEM_CATEGORY_MAP[category]?.label || category} · {color}
                      {secondaryColor ? ` / ${secondaryColor}` : ''}
                      {brand ? ` · ${brand}` : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setStep(1)}
                    className="text-[13px] font-semibold text-[#163D30] dark:text-[#DAF69A] hover:underline shrink-0"
                  >
                    Edit
                  </button>
                </div>

                <div className="p-4 flex items-start justify-between gap-3">
                  <div>
                    <span className="text-[12px] text-[var(--ll-ink-muted)]">Location &amp; time</span>
                    <p className="font-semibold text-[var(--ll-ink)]">
                      {locationBuilding}
                      {locationRoomOrSpecifics ? ` · ${locationRoomOrSpecifics}` : ''}
                    </p>
                    <p className="text-[13px] text-[var(--ll-ink-muted)] tabular-nums mt-0.5">
                      {dateOccurred}
                      {timeOccurred ? ` at ${timeOccurred}` : ''}
                      {reportType === 'found' ? ` · ${custodyLabel}` : ''}
                    </p>
                    {reportType === 'found' && officeLocationNotes.trim() && (
                      <p className="text-[12.5px] text-[var(--ll-ink-muted)] mt-1">
                        Desk note: {officeLocationNotes.trim()}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setStep(2)}
                    className="text-[13px] font-semibold text-[#163D30] dark:text-[#DAF69A] hover:underline shrink-0"
                  >
                    Edit
                  </button>
                </div>

                <div className="p-4 flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <span className="text-[12px] text-[var(--ll-ink-muted)]">
                      Description &amp; photos ({images.length})
                    </span>
                    <p className="text-[var(--ll-ink)] leading-relaxed">{publicDescription}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setStep(3)}
                    className="text-[13px] font-semibold text-[#163D30] dark:text-[#DAF69A] hover:underline shrink-0"
                  >
                    Edit
                  </button>
                </div>
              </div>
            </div>

            {/* Private Verification Block */}
            <div className="rounded-xl border border-[var(--ll-border)] overflow-hidden">
              <div className="px-4 py-3 bg-[var(--ll-info-bg)] border-b border-[var(--ll-border)] flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#163D30] dark:text-[#DAF69A]">
                  <Lock className="w-4 h-4" aria-hidden="true" />
                  Private ownership verification (hidden from listings)
                </span>
                <button
                  type="button"
                  onClick={() => setStep(4)}
                  className="text-[13px] font-semibold text-[#163D30] dark:text-[#DAF69A] hover:underline shrink-0"
                >
                  Edit
                </button>
              </div>
              <div className="p-4 text-[13.5px] text-[var(--ll-ink-muted)] space-y-1.5">
                {!hasPrivateSummary ? (
                  <p>No private verification details added. You can add them now or later by editing the report.</p>
                ) : reportType === 'lost' ? (
                  <>
                    {uniqueIdentifiers.trim() && (
                      <p>
                        <strong className="text-[var(--ll-ink)]">Marks:</strong> {uniqueIdentifiers.trim()}
                      </p>
                    )}
                    {serialNumberSnippet.trim() && (
                      <p>
                        <strong className="text-[var(--ll-ink)]">Serial snippet:</strong>{' '}
                        <span className="font-mono">{serialNumberSnippet.trim()}</span>
                      </p>
                    )}
                    {privateNotes.trim() && (
                      <p>
                        <strong className="text-[var(--ll-ink)]">Clue:</strong> {privateNotes.trim()}
                      </p>
                    )}
                    {privateProofImages.length > 0 && (
                      <p>
                        <strong className="text-[var(--ll-ink)]">Private proof image:</strong> Attached (access-controlled)
                      </p>
                    )}
                  </>
                ) : (
                  <>
                    {configuredQuestions.length > 0 && (
                      <div>
                        <strong className="text-[var(--ll-ink)]">Claimant questions:</strong>
                        <ul className="list-disc pl-5 mt-1 space-y-0.5">
                          {configuredQuestions.map((q, idx) => (
                            <li key={idx}>{q}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {privateNotes.trim() && (
                      <p>
                        <strong className="text-[var(--ll-ink)]">Withheld note:</strong> {privateNotes.trim()}
                      </p>
                    )}
                  </>
                )}
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-[var(--ll-bg)] border border-[var(--ll-border)] text-[13px] text-[var(--ll-ink-muted)] flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-[#163D30] dark:text-[#DAF69A] shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                By publishing, you confirm this report is accurate and follows your campus student conduct and safety guidelines.
              </span>
            </div>
          </div>
        )}

        {/* Step Navigation Footer */}
        <div className="flex items-center justify-between gap-3 pt-4 border-t border-[var(--ll-border)]">
          {step > 1 ? (
            <Button type="button" variant="outline" size="md" onClick={prevStep} disabled={isSubmitting}>
              <ChevronLeft className="w-4 h-4" aria-hidden="true" />
              Back
            </Button>
          ) : (
            <div />
          )}

          {step < 5 ? (
            <Button type="button" variant="primary" size="md" onClick={nextStep}>
              Continue
              <ChevronRight className="w-4 h-4" aria-hidden="true" />
            </Button>
          ) : (
            <Button
              type="button"
              variant="primary"
              size="md"
              onClick={() => void handleSubmit()}
              isLoading={isSubmitting}
              disabled={isSubmitting || isOffline}
            >
              {reportType === 'lost' ? 'Publish lost report' : 'Publish found report'}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
};
