'use client';

import React, { useState, useEffect } from 'react';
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
import { PhotoUploader } from '@/components/reports/PhotoUploader';
import {
  Check,
  ChevronRight,
  ChevronLeft,
  Building,
  Lock,
  ShieldCheck,
  Target,
  AlertTriangle,
  WifiOff,
  Save,
} from 'lucide-react';

interface MultiStepReportFormProps {
  reportType: ReportType;
}

export const MultiStepReportForm: React.FC<MultiStepReportFormProps> = ({ reportType }) => {
  const router = useRouter();
  const { user, activeCollege, allColleges } = useAuth();
  const { success, error } = useToast();

  const [step, setStep] = useState(1);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [createdReport, setCreatedReport] = useState<ItemReport | null>(null);
  const [potentialMatchesCount, setPotentialMatchesCount] = useState<number>(0);

  // Form State
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<ItemCategory>('electronics');
  const [brand, setBrand] = useState('');
  const [color, setColor] = useState('');
  const [secondaryColor, setSecondaryColor] = useState('');
  const [publicDescription, setPublicDescription] = useState('');

  const [collegeId, setCollegeId] = useState(activeCollege.id || '');
  const selectedCollege = allColleges.find((c) => c.id === collegeId) || activeCollege;
  const [campusId, setCampusId] = useState(selectedCollege.campuses?.[0]?.id || '');
  const [locationBuilding, setLocationBuilding] = useState('');
  const [locationRoomOrSpecifics, setLocationRoomOrSpecifics] = useState('');
  const [dateOccurred, setDateOccurred] = useState('');
  const [timeOccurred, setTimeOccurred] = useState('14:00');

  const [images, setImages] = useState<string[]>([]);
  const [custodyStatus, setCustodyStatus] = useState<CustodyStatusType>('WITH_FINDER');
  const [depositedWithOffice, setDepositedWithOffice] = useState(false);
  const [officeLocationNotes, setOfficeLocationNotes] = useState('');
  const [finderQuestion, setFinderQuestion] = useState('');
  const [uniqueIdentifiers, setUniqueIdentifiers] = useState('');
  const [serialNumberSnippet, setSerialNumberSnippet] = useState('');
  const [privateNotes, setPrivateNotes] = useState('');
  const [draftSavedAt, setDraftSavedAt] = useState<string | null>(null);
  const [isOffline, setIsOffline] = useState(false);
  const [idempotencyKey] = useState(
    () => `ll-${reportType}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
  );

  const [errors, setErrors] = useState<Record<string, string>>({});
  const draftStorageKey = `lostlink_report_draft_${reportType}`;

  // Track online/offline connectivity and restore saved local draft on mount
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
        if (parsed.publicDescription) setPublicDescription(parsed.publicDescription);
        if (parsed.locationBuilding) setLocationBuilding(parsed.locationBuilding);
        if (parsed.locationRoomOrSpecifics) setLocationRoomOrSpecifics(parsed.locationRoomOrSpecifics);
        if (parsed.savedAt) setDraftSavedAt(parsed.savedAt);
      }
    } catch {
      // Ignore corrupt draft
    }

    return () => {
      window.removeEventListener('offline', goOffline);
      window.removeEventListener('online', goOnline);
    };
  }, [draftStorageKey]);

  // Persist non-sensitive form fields locally as an offline-resilient draft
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
            publicDescription,
            locationBuilding,
            locationRoomOrSpecifics,
            savedAt,
          })
        );
        setDraftSavedAt(savedAt);
      } catch {
        // Ignore storage quota errors
      }
    }, 800);

    return () => clearTimeout(timer);
  }, [
    draftStorageKey,
    createdReport,
    title,
    category,
    brand,
    color,
    publicDescription,
    locationBuilding,
    locationRoomOrSpecifics,
  ]);

  // Set default date client-side to avoid UTC SSR hydration mismatch
  useEffect(() => {
    if (!dateOccurred) {
      const now = new Date();
      const yyyy = now.getFullYear();
      const mm = String(now.getMonth() + 1).padStart(2, '0');
      const dd = String(now.getDate()).padStart(2, '0');
      setDateOccurred(`${yyyy}-${mm}-${dd}`);
    }
  }, [dateOccurred]);

  // Synchronize collegeId and campusId once activeCollege resolves from session
  useEffect(() => {
    if (activeCollege?.id && !collegeId) {
      setCollegeId(activeCollege.id);
    }
    if (activeCollege?.campuses?.length > 0 && !campusId) {
      setCampusId(activeCollege.campuses[0].id);
    }
  }, [activeCollege, collegeId, campusId]);

  const validateStep = (currentStep: number): boolean => {
    const newErrors: Record<string, string> = {};

    if (currentStep === 1) {
      if (!title.trim()) newErrors.title = 'Item title is required';
      if (!color.trim()) newErrors.color = 'Primary color is required';
      if (!publicDescription.trim() || publicDescription.trim().length < 15) {
        newErrors.publicDescription = 'Please provide at least 15 characters describing the item';
      }
    } else if (currentStep === 2) {
      if (!locationBuilding.trim()) newErrors.locationBuilding = 'Building or campus facility is required';
      if (!dateOccurred) newErrors.dateOccurred = 'Date is required';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const nextStep = () => {
    if (validateStep(step)) {
      setStep((prev) => Math.min(4, prev + 1));
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const prevStep = () => {
    setStep((prev) => Math.max(1, prev - 1));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmit = async () => {
    if (isSubmitting) return;
    if (!validateStep(1) || !validateStep(2)) return;

    const resolvedCollegeId = collegeId || activeCollege.id;
    if (!resolvedCollegeId) {
      error('Institution Required', 'No active verified college was found for your account.');
      return;
    }

    setIsSubmitting(true);
    try {
      const prefix = reportType === 'lost' ? 'LL' : 'FD';
      const referenceNumber = generateReferenceNumber(prefix);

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
        locationBuilding: locationBuilding.trim(),
        locationRoomOrSpecifics: locationRoomOrSpecifics.trim() || undefined,
        dateOccurred,
        timeOccurred: timeOccurred || undefined,
        images,
        custodyStatus: reportType === 'found' ? custodyStatus : 'WITH_FINDER',
        finderDepositedWithOffice:
          custodyStatus === 'DEPOSITED_SECURITY_DESK' ||
          custodyStatus === 'DEPOSITED_LOST_FOUND_OFFICE' ||
          depositedWithOffice,
        officeLocationNotes: officeLocationNotes.trim() || undefined,
        finderQuestions:
          reportType === 'found' && finderQuestion.trim().length >= 5
            ? [finderQuestion.trim()]
            : undefined,
        idempotencyKey,
        privateEvidence: {
          uniqueIdentifiers: uniqueIdentifiers.trim() || undefined,
          serialNumberSnippet: serialNumberSnippet.trim() || undefined,
          privateNotes: privateNotes.trim() || undefined,
        },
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
        // Ignore
      }

      try {
        const matches = await MatchingService.findMatchesForReport(created.id);
        setPotentialMatchesCount(matches.length);
      } catch {
        setPotentialMatchesCount(0);
      }

      success(
        `${reportType === 'lost' ? 'Lost Item' : 'Found Item'} Reported`,
        `Reference: ${created.referenceNumber}. Your report is active.`
      );
    } catch (e: unknown) {
      error(
        'Submission Error',
        e instanceof Error ? e.message : 'Failed to save report. Please verify your inputs.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  if (createdReport) {
    return (
      <div className="max-w-xl mx-auto p-6 sm:p-8 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-center space-y-6">
        <div className="w-14 h-14 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 flex items-center justify-center mx-auto">
          <Check className="w-7 h-7 stroke-[2.5]" />
        </div>

        <div className="space-y-2">
          <span className="font-mono text-xs px-2.5 py-1 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold">
            {createdReport.referenceNumber}
          </span>
          <h2 className="text-2xl font-bold text-slate-900 dark:text-white">
            {reportType === 'lost' ? 'Lost Report Published' : 'Found Property Registered'}
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto leading-relaxed">
            Your listing is recorded within your institution&apos;s campus directory and evaluated for matching reports.
          </p>
        </div>

        {potentialMatchesCount > 0 && (
          <div className="p-4 rounded-xl bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-800 text-left flex items-start gap-3">
            <Target className="w-5 h-5 text-brandTeal-700 shrink-0 mt-0.5" />
            <div>
              <p className="text-xs font-bold text-brandTeal-900 dark:text-brandTeal-200">
                {potentialMatchesCount} potential {potentialMatchesCount === 1 ? 'match' : 'matches'} detected
              </p>
              <p className="text-xs text-brandTeal-800 dark:text-brandTeal-300 mt-0.5">
                Existing campus reports align closely with your submission.
              </p>
            </div>
          </div>
        )}

        <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
          <Button
            type="button"
            variant="primary"
            onClick={() => router.push(`/items/${createdReport.id}`)}
            className="w-full sm:w-auto text-xs"
          >
            View Published Report
          </Button>
          {potentialMatchesCount > 0 ? (
            <Button
              type="button"
              variant="secondary"
              onClick={() => router.push('/matches')}
              className="w-full sm:w-auto text-xs"
            >
              Review Matches ({potentialMatchesCount})
            </Button>
          ) : (
            <Button
              type="button"
              variant="outline"
              onClick={() => router.push('/discover')}
              className="w-full sm:w-auto text-xs"
            >
              Browse Directory
            </Button>
          )}
        </div>
      </div>
    );
  }

  const stepsList = [
    { number: 1, title: 'Item Details' },
    { number: 2, title: 'Location & Time' },
    { number: 3, title: 'Photos & Proof' },
    { number: 4, title: 'Review & Publish' },
  ];

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      {/* Progress Stepper */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4">
        <div className="flex items-center justify-between">
          {stepsList.map((s, idx) => {
            const isCompleted = step > s.number;
            const isCurrent = step === s.number;
            return (
              <React.Fragment key={s.number}>
                <div className="flex items-center gap-2">
                  <div
                    className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold transition-colors ${
                      isCompleted
                        ? 'bg-brandTeal-700 text-white'
                        : isCurrent
                        ? 'bg-brandTeal-100 text-brandTeal-800 border-2 border-brandTeal-700 dark:bg-brandTeal-950 dark:text-brandTeal-300'
                        : 'bg-slate-100 text-slate-500 dark:bg-slate-800'
                    }`}
                  >
                    {isCompleted ? <Check className="w-3.5 h-3.5" /> : s.number}
                  </div>
                  <span
                    className={`hidden sm:inline text-xs font-semibold ${
                      isCurrent
                        ? 'text-slate-900 dark:text-white'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {s.title}
                  </span>
                </div>
                {idx < stepsList.length - 1 && (
                  <div
                    className={`flex-1 h-0.5 mx-2 rounded ${
                      step > s.number ? 'bg-brandTeal-600' : 'bg-slate-200 dark:bg-slate-800'
                    }`}
                  />
                )}
              </React.Fragment>
            );
          })}
        </div>
      </div>

      {/* Step Container */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 sm:p-8 space-y-6">
        {(isOffline || draftSavedAt) && (
          <div
            role="status"
            className={`flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border text-xs ${
              isOffline
                ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200'
                : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
            }`}
          >
            <span className="flex items-center gap-2 font-medium">
              {isOffline ? (
                <>
                  <WifiOff className="w-3.5 h-3.5 shrink-0" />
                  Offline — your draft is saved locally on this device and will not be submitted until you reconnect.
                </>
              ) : (
                <>
                  <Save className="w-3.5 h-3.5 shrink-0" />
                  Draft auto-saved locally at {draftSavedAt} (not submitted yet).
                </>
              )}
            </span>
          </div>
        )}

        {step === 1 && (
          <div className="space-y-4">
            <div className="pb-3 border-b border-slate-100 dark:border-slate-800">
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                Step 1: Item Identification
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Provide clear public details so peers and campus staff can recognize the item.
              </p>
            </div>

            {reportType === 'found' && (
              <div className="p-3.5 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 text-xs text-amber-950 dark:text-amber-200 flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
                <p className="leading-relaxed">
                  <strong>Campus Safety Notice:</strong> Do not touch or move unattended bags, chemical containers, sharp objects, or any potentially hazardous item — notify campus security immediately instead. For wallets, ID cards, or high-value electronics, deposit at the approved security desk whenever possible.
                </p>
              </div>
            )}

            <Input
              label="Item Title / Name *"
              placeholder="e.g. Black Wireless Earbuds, Scientific Calculator, Student ID Card"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              error={errors.title}
              helperText="Include device model or noticeable exterior type."
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Select
                label="Item Category *"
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
                label="Brand / Manufacturer (Optional)"
                placeholder="e.g. Apple, Sony, Casio, Milton"
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
              />
            </div>

            {ITEM_CATEGORY_MAP[category]?.privacyWarning && (
              <div className="p-3.5 rounded-xl border border-blue-200 dark:border-blue-900 bg-blue-50/60 dark:bg-blue-950/30 text-xs text-blue-950 dark:text-blue-200 flex items-start gap-2.5">
                <Lock className="w-4 h-4 text-brandBlue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                <p className="leading-relaxed">{ITEM_CATEGORY_MAP[category].privacyWarning}</p>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label="Primary Color *"
                placeholder="e.g. Space Gray, Navy Blue, Silver"
                value={color}
                onChange={(e) => setColor(e.target.value)}
                error={errors.color}
              />

              <Input
                label="Secondary Accent Color (Optional)"
                placeholder="e.g. Teal Lanyard, Red Zipper"
                value={secondaryColor}
                onChange={(e) => setSecondaryColor(e.target.value)}
              />
            </div>

            <Textarea
              label="Public Description *"
              placeholder="Describe general appearance and non-private exterior traits..."
              rows={4}
              value={publicDescription}
              onChange={(e) => setPublicDescription(e.target.value)}
              error={errors.publicDescription}
              helperText="Do not include unlock passcodes, full phone numbers, or private identifying marks."
            />
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4">
            <div className="pb-3 border-b border-slate-100 dark:border-slate-800">
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                Step 2: Campus Location &amp; Timestamp
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Where and when was this item last seen or found?
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Verified Institution *
                </label>
                <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2 truncate">
                    <Building className="w-4 h-4 text-brandTeal-600 shrink-0" />
                    <span className="font-semibold text-slate-900 dark:text-white truncate">
                      {activeCollege.name}
                    </span>
                  </div>
                  <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 flex items-center gap-0.5 shrink-0">
                    <ShieldCheck className="w-3 h-3" /> Verified
                  </span>
                </div>
              </div>

              <Select
                label="Campus / Branch *"
                value={campusId}
                onChange={(e) => setCampusId(e.target.value)}
              >
                {selectedCollege.campuses?.length > 0 ? (
                  selectedCollege.campuses.map((camp) => (
                    <option key={camp.id} value={camp.id}>
                      {camp.name}
                    </option>
                  ))
                ) : (
                  <option value="">Main Campus</option>
                )}
              </Select>
            </div>

            <Input
              label="Campus Building / Facility *"
              placeholder="e.g. Main Library, Engineering Block, Cafeteria"
              value={locationBuilding}
              onChange={(e) => setLocationBuilding(e.target.value)}
              error={errors.locationBuilding}
            />

            <Input
              label="Specific Room / Area (Optional)"
              placeholder="e.g. 2nd Floor Quiet Study Area, Table near entrance"
              value={locationRoomOrSpecifics}
              onChange={(e) => setLocationRoomOrSpecifics(e.target.value)}
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label="Date Occurred *"
                type="date"
                value={dateOccurred}
                onChange={(e) => setDateOccurred(e.target.value)}
                error={errors.dateOccurred}
              />

              <Input
                label="Approximate Time"
                type="time"
                value={timeOccurred}
                onChange={(e) => setTimeOccurred(e.target.value)}
              />
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-5">
            <div className="pb-3 border-b border-slate-100 dark:border-slate-800">
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                Step 3: Photographs &amp; Private Verification Clues
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Upload optional photos and confidential details used strictly to confirm true ownership.
              </p>
            </div>

            <PhotoUploader images={images} onChange={setImages} />

            {reportType === 'found' ? (
              <div className="p-4 rounded-xl border border-blue-200 dark:border-blue-900 bg-blue-50/40 dark:bg-blue-950/30 space-y-4">
                <Select
                  label="Current Custody Status *"
                  value={custodyStatus}
                  onChange={(e) => {
                    const next = e.target.value as CustodyStatusType;
                    setCustodyStatus(next);
                    setDepositedWithOffice(
                      next === 'DEPOSITED_SECURITY_DESK' || next === 'DEPOSITED_LOST_FOUND_OFFICE'
                    );
                  }}
                >
                  {CUSTODY_STATUS_OPTIONS.filter((o) => o.id !== 'RETURNED_TO_OWNER').map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </Select>

                {(custodyStatus === 'DEPOSITED_SECURITY_DESK' ||
                  custodyStatus === 'DEPOSITED_LOST_FOUND_OFFICE') && (
                  <Input
                    label="Approved Custody Desk Notes (Optional)"
                    placeholder="e.g. Left with Security Desk staff at Main Reception"
                    value={officeLocationNotes}
                    onChange={(e) => setOfficeLocationNotes(e.target.value)}
                  />
                )}

                <Input
                  label="Optional Verification Question for Claimants"
                  placeholder="e.g. What sticker or wallpaper is on the device?"
                  value={finderQuestion}
                  onChange={(e) => setFinderQuestion(e.target.value)}
                  helperText="Withhold at least one unique detail so only the true owner can answer."
                />
              </div>
            ) : (
              <div className="p-4 rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50/40 dark:bg-amber-950/30 space-y-3">
                <div className="flex items-center gap-2 text-xs font-bold text-amber-900 dark:text-amber-200">
                  <Lock className="w-4 h-4 text-amber-700" />
                  <span>Private Ownership Evidence (Encrypted Escrow)</span>
                </div>
                <p className="text-xs text-amber-900/80 dark:text-amber-300 leading-relaxed">
                  These details are encrypted at rest and never shown publicly or included in match explanations.
                </p>

                <Input
                  label="Unique Physical Marks / Stickers"
                  placeholder="e.g. Small engraving on back, scratch near charging port"
                  value={uniqueIdentifiers}
                  onChange={(e) => setUniqueIdentifiers(e.target.value)}
                />

                <Input
                  label="Serial Number Last 4 Characters"
                  placeholder="e.g. Ending in 89F2"
                  value={serialNumberSnippet}
                  onChange={(e) => setSerialNumberSnippet(e.target.value)}
                />

                <Textarea
                  label="Lock Screen or Interior Contents Clue"
                  placeholder="e.g. Wallpaper description or distinct item inside front pocket"
                  rows={2}
                  value={privateNotes}
                  onChange={(e) => setPrivateNotes(e.target.value)}
                />
              </div>
            )}
          </div>
        )}

        {step === 4 && (
          <div className="space-y-5">
            <div className="pb-3 border-b border-slate-100 dark:border-slate-800">
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                Step 4: Review Your Report
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Confirm details before publishing to your campus directory.
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              <div className="p-3.5 flex items-start justify-between gap-2">
                <div>
                  <span className="text-slate-500">Item Title</span>
                  <p className="font-bold text-slate-900 dark:text-white text-sm">{title}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="text-brandTeal-700 dark:text-brandTeal-400 font-semibold hover:underline"
                >
                  Edit
                </button>
              </div>

              <div className="p-3.5 grid grid-cols-2 gap-3">
                <div>
                  <span className="text-slate-500">Category</span>
                  <p className="font-semibold text-slate-800 dark:text-slate-200">
                    {ITEM_CATEGORY_MAP[category]?.label || category}
                  </p>
                </div>
                <div>
                  <span className="text-slate-500">Color &amp; Brand</span>
                  <p className="font-semibold text-slate-800 dark:text-slate-200">
                    {color} {brand ? `· ${brand}` : ''}
                  </p>
                </div>
              </div>

              <div className="p-3.5 flex items-start justify-between gap-2">
                <div>
                  <span className="text-slate-500">Campus Facility</span>
                  <p className="font-semibold text-slate-800 dark:text-slate-200">
                    {locationBuilding}
                  </p>
                  <p className="text-xs text-slate-500">
                    {selectedCollege.shortName || selectedCollege.name} · {dateOccurred}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="text-brandTeal-700 dark:text-brandTeal-400 font-semibold hover:underline"
                >
                  Edit
                </button>
              </div>

              <div className="p-3.5">
                <span className="text-slate-500">Public Description</span>
                <p className="text-slate-700 dark:text-slate-300 mt-0.5 leading-relaxed">
                  {publicDescription}
                </p>
              </div>

              <div className="p-3.5 flex items-start justify-between gap-2">
                <div>
                  <span className="text-slate-500">Attached Photographs</span>
                  <p className="font-semibold text-slate-800 dark:text-slate-200">
                    {images.length} {images.length === 1 ? 'photo' : 'photos'} uploaded
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setStep(3)}
                  className="text-brandTeal-700 dark:text-brandTeal-400 font-semibold hover:underline"
                >
                  Edit
                </button>
              </div>
            </div>

            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-400 flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 text-brandTeal-700 shrink-0 mt-0.5" />
              <span>
                By submitting this report, you confirm the details are accurate under your institution&apos;s student conduct standards.
              </span>
            </div>
          </div>
        )}

        {/* Navigation Buttons */}
        <div className="flex items-center justify-between pt-4 border-t border-slate-100 dark:border-slate-800">
          {step > 1 ? (
            <Button type="button" variant="outline" size="sm" onClick={prevStep} disabled={isSubmitting}>
              <ChevronLeft className="w-4 h-4 mr-1" /> Back
            </Button>
          ) : (
            <div />
          )}

          {step < 4 ? (
            <Button type="button" variant="primary" size="sm" onClick={nextStep}>
              Next Step <ChevronRight className="w-4 h-4 ml-1" />
            </Button>
          ) : (
            <Button
              type="button"
              variant="primary"
              size="md"
              onClick={handleSubmit}
              isLoading={isSubmitting}
              disabled={isSubmitting}
            >
              Publish {reportType === 'lost' ? 'Lost Report' : 'Found Property'}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
};
