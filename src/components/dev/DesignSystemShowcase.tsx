'use client';

import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  Compass,
  Filter,
  Inbox,
  KeyRound,
  Mail,
  MapPin,
  PackageCheck,
  Search,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react';
import {
  Badge,
  BottomSheet,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  CommandMenu,
  type CommandMenuItem,
  DataTable,
  type DataTableColumn,
  Drawer,
  Input,
  Modal,
  OtpInput,
  PageContainer,
  PageHeader,
  PasswordInput,
  ProgressBar,
  SearchInput,
  SectionBlock,
  Select,
  StepIndicator,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea,
  ThemeToggle,
} from '@/components/ui';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { EmptyState } from '@/components/common/EmptyState';
import {
  DashboardStatsSkeleton,
  ItemCardSkeleton,
  TableRowSkeleton,
} from '@/components/common/LoadingSkeleton';
import { Pagination } from '@/components/common/Pagination';
import { StatusBadge } from '@/components/common/StatusBadge';
import { InlineNotice } from '@/components/feedback/InlineNotice';
import { ServiceStatusNotice } from '@/components/feedback/ServiceStatusNotice';
import { ItemCard } from '@/components/items/ItemCard';
import { PhotoUploader } from '@/components/reports/PhotoUploader';
import { useToast } from '@/context/ToastContext';
import type { ItemReport } from '@/types/report';

interface DeskLedgerRow {
  id: string;
  reference: string;
  item: string;
  location: string;
  reportedAt: string;
  daysOpen: number;
  status: 'active' | 'matched' | 'pending_claim' | 'returned';
  type: 'lost' | 'found';
}

const SPECIMEN_ITEMS: ItemReport[] = [
  {
    id: 'specimen-photo-1',
    referenceNumber: 'FD-2026-4108',
    type: 'found',
    title: 'Sony wireless headphones near reading window',
    category: 'earphones',
    publicDescription:
      'Matte charcoal over-ear headphones left beside the second-floor quiet study bench. Handed in to the main desk.',
    color: 'Charcoal',
    brand: 'Sony',
    dateOccurred: '2026-12-24',
    collegeId: 'iilm-specimen',
    campusId: 'gn-campus',
    locationBuilding: 'Central Library, Floor 2',
    images: ['/images/hero-campus-essentials.webp'],
    status: 'active',
    moderationStatus: 'approved',
    reporterId: 'specimen-user',
    reporterName: 'Campus Desk Specimen',
    reporterEmail: 'specimen@example.edu',
    viewsCount: 0,
    finderDepositedWithOffice: true,
    createdAt: '2026-12-24T09:15:00Z',
    updatedAt: '2026-12-24T09:15:00Z',
  },
  {
    id: 'specimen-fallback-2',
    referenceNumber: 'LL-2026-4092',
    type: 'lost',
    title: 'Olive canvas laptop sleeve with charger',
    category: 'bags',
    publicDescription:
      'Zippered 14-inch sleeve containing a USB-C power brick and spiral engineering notebook.',
    color: 'Olive Green',
    brand: 'Herschel',
    dateOccurred: '2026-12-25',
    collegeId: 'iilm-specimen',
    campusId: 'gn-campus',
    locationBuilding: 'Academic Block B, Seminar Hall',
    images: [],
    status: 'matched',
    moderationStatus: 'approved',
    reporterId: 'specimen-user',
    reporterName: 'Student Specimen',
    reporterEmail: 'specimen@example.edu',
    viewsCount: 0,
    finderDepositedWithOffice: false,
    createdAt: '2026-12-25T11:30:00Z',
    updatedAt: '2026-12-25T11:30:00Z',
  },
];

const SPECIMEN_LEDGER: DeskLedgerRow[] = [
  {
    id: 'row-1',
    reference: 'FD-2026-4108',
    item: 'Sony wireless headphones',
    location: 'Central Library',
    reportedAt: 'Dec 24, 2026',
    daysOpen: 2,
    status: 'active',
    type: 'found',
  },
  {
    id: 'row-2',
    reference: 'LL-2026-4092',
    item: 'Olive canvas laptop sleeve',
    location: 'Academic Block B',
    reportedAt: 'Dec 25, 2026',
    daysOpen: 1,
    status: 'matched',
    type: 'lost',
  },
  {
    id: 'row-3',
    reference: 'CLM-2026-3984',
    item: 'Graphite insulated water flask',
    location: 'Cafeteria Courtyard',
    reportedAt: 'Dec 22, 2026',
    daysOpen: 4,
    status: 'pending_claim',
    type: 'found',
  },
  {
    id: 'row-4',
    reference: 'FD-2026-3911',
    item: 'Casio scientific calculator',
    location: 'Computer Lab 3',
    reportedAt: 'Dec 19, 2026',
    daysOpen: 7,
    status: 'returned',
    type: 'found',
  },
];

const COLOR_SWATCHES = [
  { name: 'Adaptive Primary', token: '--ll-primary', hex: '#163D30', darkHex: '#DAF69A', usage: 'Primary CTAs, active nav, focus emphasis' },
  { name: 'Lime Accent', token: '--ll-accent', hex: '#DAF69A', darkHex: '#DAF69A', usage: 'Targeted highlight, dark primary button' },
  { name: 'Warm Cream', token: '--ll-bg', hex: '#F5F3EB', darkHex: '#111713', usage: 'Default editorial page canvas' },
  { name: 'Soft Sage', token: '--ll-surface-subtle', hex: '#E8EDE5', darkHex: '#212D26', usage: 'Secondary panels, tab rails, chips' },
  { name: 'Elevated Surface', token: '--ll-surface', hex: '#FFFFFF', darkHex: '#1A231E', usage: 'Cards, inputs, dialogs, tables' },
  { name: 'Primary Ink', token: '--ll-ink', hex: '#171C19', darkHex: '#EEF3EC', usage: 'Headings and body prose' },
];

const CHAPTER_LINKS = [
  { id: 'tokens', label: 'Tokens & Glass' },
  { id: 'typography', label: 'Typography' },
  { id: 'buttons', label: 'Buttons' },
  { id: 'forms', label: 'Form Controls' },
  { id: 'navigation', label: 'Tabs & Command' },
  { id: 'cards', label: 'Cards & Badges' },
  { id: 'overlays', label: 'Overlays' },
  { id: 'feedback', label: 'Feedback & Tables' },
];

export const DesignSystemShowcase: React.FC = () => {
  const toast = useToast();

  // Interactive states for verification
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [passwordVal, setPasswordVal] = useState('CampusSafe2026!');
  const [otpValue, setOtpValue] = useState('');
  const [otpHasError, setOtpHasError] = useState(false);
  const [activeStep, setActiveStep] = useState(1);
  const [tablePage, setTablePage] = useState(1);
  const [showNotice, setShowNotice] = useState(true);
  const [showSkeletons, setShowSkeletons] = useState(false);
  const [uploadedPhotos, setUploadedPhotos] = useState<string[]>([
    '/images/auth-campus-desk.webp',
  ]);

  // Overlay open states
  const [modalOpen, setModalOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);

  const filteredLedger = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return SPECIMEN_LEDGER.filter((row) => {
      const matchesQuery =
        !q ||
        row.item.toLowerCase().includes(q) ||
        row.location.toLowerCase().includes(q) ||
        row.reference.toLowerCase().includes(q);
      const matchesCat = categoryFilter === 'all' || row.type === categoryFilter;
      return matchesQuery && matchesCat;
    });
  }, [searchQuery, categoryFilter]);

  const tableColumns: DataTableColumn<DeskLedgerRow>[] = [
    {
      key: 'reference',
      header: 'Reference',
      sortable: true,
      sortValue: (row) => row.reference,
      render: (row) => (
        <span className="font-mono text-[13px] text-[var(--ll-ink-muted)]">{row.reference}</span>
      ),
    },
    {
      key: 'item',
      header: 'Belonging',
      sortable: true,
      sortValue: (row) => row.item,
      render: (row) => <span className="font-semibold text-[var(--ll-ink)]">{row.item}</span>,
    },
    {
      key: 'location',
      header: 'Campus area',
      sortable: true,
      sortValue: (row) => row.location,
      render: (row) => (
        <span className="inline-flex items-center gap-1.5 text-[var(--ll-ink-muted)]">
          <MapPin className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          {row.location}
        </span>
      ),
    },
    {
      key: 'daysOpen',
      header: 'Days open',
      sortable: true,
      align: 'right',
      sortValue: (row) => row.daysOpen,
      render: (row) => <span className="font-mono text-[13px]">{row.daysOpen}d</span>,
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => <StatusBadge status={row.status} type={row.type} />,
    },
  ];

  const showcaseCommands: CommandMenuItem[] = [
    {
      id: 'cmd-tokens',
      label: 'Jump to Tokens & Glass',
      description: 'Color system, contrast tokens, and glass fallbacks',
      group: 'Workbook sections',
      icon: <SlidersHorizontal className="w-4 h-4" />,
      onSelect: () => document.getElementById('tokens')?.scrollIntoView({ behavior: 'smooth' }),
    },
    {
      id: 'cmd-forms',
      label: 'Jump to Form Controls',
      description: 'Inputs, password meter, 6-slot OTP, select, search',
      group: 'Workbook sections',
      icon: <KeyRound className="w-4 h-4" />,
      onSelect: () => document.getElementById('forms')?.scrollIntoView({ behavior: 'smooth' }),
    },
    {
      id: 'cmd-drawer',
      label: 'Open Filter Drawer',
      description: 'Inspect slide-over focus trap and Escape dismissal',
      group: 'Interactive actions',
      shortcut: 'D',
      icon: <Filter className="w-4 h-4" />,
      onSelect: () => setDrawerOpen(true),
    },
    {
      id: 'cmd-toast',
      label: 'Trigger Success Toast',
      description: 'Preview live accessible notification banner',
      group: 'Interactive actions',
      icon: <CheckCircle2 className="w-4 h-4" />,
      onSelect: () =>
        toast.success('Handover code verified', 'Desk custody log updated for FD-2026-4108.'),
    },
  ];

  const handleSpecimenUpload = async (file: File, onProgress: (pct: number) => void) => {
    onProgress(35);
    await new Promise((r) => setTimeout(r, 120));
    onProgress(85);
    await new Promise((r) => setTimeout(r, 120));
    onProgress(100);
    return URL.createObjectURL(file);
  };

  return (
    <div className="py-8 sm:py-10 space-y-10">
      <PageContainer size="wide" className="space-y-8">
        <PageHeader
          title="LostLink 3.0 Design System"
          subtitle="Development-only component workbook for IILM University, Greater Noida. Inspect color tokens, restrained glass overlays, keyboard navigation, and responsive states across light, dark, and system themes."
          breadcrumbs={[
            { label: 'lostlink.', href: '/' },
            { label: 'Development Workbook' },
          ]}
          actions={
            <div className="flex flex-wrap items-center gap-3">
              <ThemeToggle variant="segmented" />
              <Button
                type="button"
                variant="outline"
                size="sm"
                leftIcon={<Search className="w-3.5 h-3.5" />}
                onClick={() => setCommandOpen(true)}
              >
                Command menu
              </Button>
            </div>
          }
        />

        {/* Sticky Chapter Jump Bar */}
        <nav
          aria-label="Design system sections"
          className="sticky top-[68px] z-30 -mx-1 px-2 py-2 rounded-2xl border ll-glass-panel flex items-center gap-1.5 overflow-x-auto"
        >
          {CHAPTER_LINKS.map((item) => (
            <a
              key={item.id}
              href={`#${item.id}`}
              className="px-3 py-1.5 rounded-xl text-[13px] font-semibold text-[var(--ll-ink-muted)] hover:text-[var(--ll-ink)] hover:bg-[var(--ll-surface-subtle)] transition-colors whitespace-nowrap"
            >
              {item.label}
            </a>
          ))}
        </nav>

        {/* 1. Tokens & Restrained Glass */}
        <SectionBlock
          id="tokens"
          title="Color Tokens & Restrained Glass"
          description="Warm cream, botanical forest green, soft sage, and targeted lime accents built on CSS custom properties. Translucent glass is limited to navigation bars and focused overlays, with opaque fallbacks when backdrop filters or transparency are unavailable."
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {COLOR_SWATCHES.map((swatch) => (
              <div
                key={swatch.token}
                className="rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] p-4 flex items-center gap-4"
              >
                <div
                  className="w-14 h-14 rounded-xl border border-[var(--ll-border-strong)] shrink-0"
                  style={{ backgroundColor: `var(${swatch.token})` }}
                  aria-hidden="true"
                />
                <div className="min-w-0 space-y-0.5">
                  <p className="font-display text-[15px] font-bold text-[var(--ll-ink)]">
                    {swatch.name}
                  </p>
                  <p className="font-mono text-[12px] text-[var(--ll-ink-muted)] truncate">
                    {swatch.hex} / {swatch.darkHex}
                  </p>
                  <p className="text-[12px] text-[var(--ll-ink-subtle)] line-clamp-1">
                    {swatch.usage}
                  </p>
                </div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
            <div className="lg:col-span-7 relative rounded-2xl overflow-hidden border border-[var(--ll-border)] min-h-[240px] flex items-end p-5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/images/hero-campus-essentials.webp"
                alt="Campus belongings resting on a sunlit desk"
                loading="lazy"
                decoding="async"
                className="absolute inset-0 w-full h-full object-cover"
              />
              <div className="ll-glass-panel relative z-10 w-full rounded-xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <p className="font-display text-[15px] font-bold text-[var(--ll-ink)]">
                    Restrained glass overlay surface
                  </p>
                  <p className="text-[13px] text-[var(--ll-ink-muted)]">
                    Uses 86–90% tinted translucency with 12px blur and solid high-contrast fallback.
                  </p>
                </div>
                <Badge variant="accent">WCAG AA</Badge>
              </div>
            </div>

            <div className="lg:col-span-5 rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] p-5 flex flex-col justify-between gap-4">
              <div className="space-y-1">
                <h3 className="ll-h3 text-[var(--ll-ink)]">Semantic Status Tokens</h3>
                <p className="text-[13px] text-[var(--ll-ink-muted)] leading-relaxed">
                  Every semantic color is paired with an icon or explicit status text so meaning never depends on hue alone.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2.5 text-[13px] font-semibold">
                <div className="rounded-xl border border-[var(--ll-info-border)] bg-[var(--ll-info-bg)] text-[var(--ll-info)] px-3.5 py-2.5">
                  Info / Active
                </div>
                <div className="rounded-xl border border-[var(--ll-success-border)] bg-[var(--ll-success-bg)] text-[var(--ll-success)] px-3.5 py-2.5">
                  Success / Returned
                </div>
                <div className="rounded-xl border border-[var(--ll-warning-border)] bg-[var(--ll-warning-bg)] text-[var(--ll-warning)] px-3.5 py-2.5">
                  Warning / Pending
                </div>
                <div className="rounded-xl border border-[var(--ll-danger-border)] bg-[var(--ll-danger-bg)] text-[var(--ll-danger)] px-3.5 py-2.5">
                  Danger / Rejected
                </div>
              </div>
            </div>
          </div>
        </SectionBlock>

        {/* 2. Typography Scale */}
        <SectionBlock
          id="typography"
          title="Typography Scale"
          description="Self-hosted variable WOFF2 Manrope for display hierarchy, Inter for forms and interface copy, and Geist Mono strictly for reference IDs, handover codes, and tabular counts."
          surface="card"
        >
          <div className="divide-y divide-[var(--ll-border)]">
            <div className="py-4 first:pt-0 grid grid-cols-1 md:grid-cols-12 gap-3 items-baseline">
              <span className="md:col-span-3 font-mono text-[12px] text-[var(--ll-ink-muted)]">
                .ll-display · Manrope 800
              </span>
              <p className="md:col-span-9 ll-display text-[var(--ll-ink)]">
                Lost doesn&apos;t mean gone.
              </p>
            </div>
            <div className="py-4 grid grid-cols-1 md:grid-cols-12 gap-3 items-baseline">
              <span className="md:col-span-3 font-mono text-[12px] text-[var(--ll-ink-muted)]">
                .ll-h1 · Manrope 800
              </span>
              <p className="md:col-span-9 ll-h1 text-[var(--ll-ink)]">
                Your campus has your back.
              </p>
            </div>
            <div className="py-4 grid grid-cols-1 md:grid-cols-12 gap-3 items-baseline">
              <span className="md:col-span-3 font-mono text-[12px] text-[var(--ll-ink-muted)]">
                .ll-h2 · Manrope 700
              </span>
              <p className="md:col-span-9 ll-h2 text-[var(--ll-ink)]">
                Verify ownership before arranging a desk handover
              </p>
            </div>
            <div className="py-4 grid grid-cols-1 md:grid-cols-12 gap-3 items-baseline">
              <span className="md:col-span-3 font-mono text-[12px] text-[var(--ll-ink-muted)]">
                .ll-body · Inter 400
              </span>
              <p className="md:col-span-9 ll-body text-[var(--ll-ink-muted)] max-w-[65ch]">
                Students describe identifying marks privately during claim review, and campus staff confirm handovers using a single-use six-digit exchange code.
              </p>
            </div>
            <div className="py-4 last:pb-0 grid grid-cols-1 md:grid-cols-12 gap-3 items-baseline">
              <span className="md:col-span-3 font-mono text-[12px] text-[var(--ll-ink-muted)]">
                .ll-mono · Geist Mono
              </span>
              <p className="md:col-span-9 ll-mono text-[15px] text-[var(--ll-ink)]">
                REF FD-2026-4108 · HANDOVER 482 910 · IILM GREATER NOIDA
              </p>
            </div>
          </div>
        </SectionBlock>

        {/* 3. Buttons */}
        <SectionBlock
          id="buttons"
          title="Buttons & Tactile States"
          description="Consistent heights, dark-mode focus offsets, loading spinners, and pressed scale feedback."
          surface="card"
        >
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-3">
              <Button variant="primary" rightIcon={<ArrowRight className="w-4 h-4" />}>
                Report lost item
              </Button>
              <Button variant="accent" leftIcon={<PackageCheck className="w-4 h-4" />}>
                Found something
              </Button>
              <Button variant="secondary">Secondary action</Button>
              <Button variant="outline">Outline button</Button>
              <Button variant="ghost">Ghost link</Button>
              <Button variant="success">Approve claim</Button>
              <Button variant="destructive">Revoke access</Button>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-4 border-t border-[var(--ll-border)]">
              <Button size="sm">Small (36px)</Button>
              <Button size="md">Medium (44px)</Button>
              <Button size="lg">Large (48px)</Button>
              <Button size="icon" variant="outline" aria-label="Filter results">
                <SlidersHorizontal className="w-4 h-4" />
              </Button>
              <Button isLoading>Submitting</Button>
              <Button disabled>Disabled</Button>
            </div>
          </div>
        </SectionBlock>

        {/* 4. Form Controls */}
        <SectionBlock
          id="forms"
          title="Form Controls"
          description="Explicit label association, aria-invalid error binding, password strength feedback, 6-slot OTP entry, selects, and search inputs."
          surface="card"
        >
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="space-y-4">
              <Input
                label="Campus email"
                type="email"
                placeholder="name@university.edu"
                leadingIcon={<Mail className="w-4 h-4" />}
                hintRight="Required"
                helperText="Used only for verification and recovery notifications."
              />

              <Input
                label="Validation error state"
                defaultValue="incomplete-address"
                error="Enter a valid email address before requesting a verification code."
              />

              <PasswordInput
                label="Account password"
                value={passwordVal}
                onChange={(e) => setPasswordVal(e.target.value)}
                showStrength
                helperText="Use at least 8 characters combining letters and numbers."
              />

              <Select
                label="Campus handover desk"
                defaultValue="library"
                leadingIcon={<Building2 className="w-4 h-4" />}
                options={[
                  { value: 'library', label: 'Central Library Reception' },
                  { value: 'academic-b', label: 'Academic Block B Security Desk' },
                  { value: 'student-affairs', label: 'Student Affairs Office' },
                ]}
              />
            </div>

            <div className="space-y-5">
              <SearchInput
                label="Filter campus ledger"
                value={searchQuery}
                onChange={setSearchQuery}
                shortcutHint="/"
                enableSlashShortcut
                placeholder="Search headphones, block, or reference..."
              />

              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[13px] font-medium text-[var(--ll-ink)]">
                    6-digit verification code (supports paste &amp; arrow keys)
                  </span>
                  <button
                    type="button"
                    onClick={() => setOtpHasError((v) => !v)}
                    className="text-[12px] font-semibold text-[#163D30] dark:text-[#DAF69A] hover:underline"
                  >
                    {otpHasError ? 'Clear error' : 'Preview error'}
                  </button>
                </div>
                <OtpInput
                  value={otpValue}
                  onChange={(val) => {
                    setOtpValue(val);
                    if (otpHasError) setOtpHasError(false);
                  }}
                  error={otpHasError ? 'That code has expired. Request a fresh code.' : null}
                  helperText="Paste 6 digits or step between boxes with Left, Right, Home, and End."
                />
              </div>

              <Textarea
                label="Private identifying marks"
                placeholder="Describe a sticker, scratch, or lock-screen clue only the owner knows."
                hintRight="Hidden from public feed"
                rows={3}
              />
            </div>
          </div>
        </SectionBlock>

        {/* 5. Navigation, Tabs & Progress Stepper */}
        <SectionBlock
          id="navigation"
          title="Tabs, Stepper & Command Menu"
          description="Roving-tabindex keyboard tabs (Left, Right, Home, End), guided reporting progress steps, and Command K quick navigation."
          surface="card"
        >
          <div className="space-y-6">
            <StepIndicator
              currentStep={activeStep}
              onStepClick={setActiveStep}
              steps={[
                { id: 's1', label: 'Item details', description: 'Category, color, and campus area' },
                { id: 's2', label: 'Private proof', description: 'Hidden clues for safe verification' },
                { id: 's3', label: 'Desk handover', description: 'Confirm return with exchange code' },
              ]}
            />

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 pt-2">
              <Tabs defaultValue="all" variant="segmented">
                <TabsList label="Segmented filter specimen">
                  <TabsTrigger value="all" count={4}>
                    All items
                  </TabsTrigger>
                  <TabsTrigger value="lost" count={1}>
                    Lost
                  </TabsTrigger>
                  <TabsTrigger value="found" count={3}>
                    Found
                  </TabsTrigger>
                </TabsList>
                <TabsContent value="all" className="text-[14px] text-[var(--ll-ink-muted)]">
                  Showing all active lost and found campus reports for Greater Noida.
                </TabsContent>
                <TabsContent value="lost" className="text-[14px] text-[var(--ll-ink-muted)]">
                  Filtered to belongings students are actively looking for.
                </TabsContent>
                <TabsContent value="found" className="text-[14px] text-[var(--ll-ink-muted)]">
                  Filtered to items currently held by finders or campus desks.
                </TabsContent>
              </Tabs>

              <Tabs defaultValue="overview" variant="underline">
                <TabsList label="Underline section tabs">
                  <TabsTrigger value="overview">Overview</TabsTrigger>
                  <TabsTrigger value="claims" count={2}>
                    Claims
                  </TabsTrigger>
                  <TabsTrigger value="custody">Custody log</TabsTrigger>
                </TabsList>
                <TabsContent value="overview" className="text-[14px] text-[var(--ll-ink-muted)]">
                  Underline tabs fit dense campus administration and profile screens cleanly.
                </TabsContent>
                <TabsContent value="claims" className="text-[14px] text-[var(--ll-ink-muted)]">
                  Two ownership claims await private proof review.
                </TabsContent>
                <TabsContent value="custody" className="text-[14px] text-[var(--ll-ink-muted)]">
                  Desk custody events record every transfer and verification timestamp.
                </TabsContent>
              </Tabs>
            </div>
          </div>
        </SectionBlock>

        {/* 6. Cards & Status Badges */}
        <SectionBlock
          id="cards"
          title="Cards & Status Badges"
          description="Editorial surface hierarchy with specimen campus cards (with photography and category-icon fallback) plus paired status labels."
        >
          <div className="flex flex-wrap items-center gap-2 pb-1">
            <StatusBadge status="active" type="lost" />
            <StatusBadge status="active" type="found" />
            <StatusBadge status="matched" />
            <StatusBadge status="pending_claim" />
            <StatusBadge status="returned" />
            <StatusBadge status="verified" />
            <StatusBadge status="pending_review" />
            <StatusBadge status="rejected" />
            <StatusBadge status="closed" />
            <Badge variant="accent" dot>
              Lime highlight
            </Badge>
            <Badge variant="outline">Specimen only</Badge>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {SPECIMEN_ITEMS.map((item) => (
              <ItemCard key={item.id} item={item} layout="grid" />
            ))}
            <Card variant="interactive" className="flex flex-col justify-between">
              <CardHeader>
                <CardTitle>Campus Desk Custody</CardTitle>
                <CardDescription>
                  Interactive card surface with crisp 1px boundary and subtle 2px hover lift.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2 text-[14px] text-[var(--ll-ink-muted)]">
                <p>
                  Sensitive items such as student IDs and wallets go directly to staffed security desks instead of public peer meetups.
                </p>
              </CardContent>
              <CardFooter>
                <span className="text-[13px] font-medium text-[var(--ll-ink-muted)]">
                  No nested cards
                </span>
                <Button size="sm" variant="outline" onClick={() => setModalOpen(true)}>
                  Inspect policy
                </Button>
              </CardFooter>
            </Card>
          </div>
        </SectionBlock>

        {/* 7. Overlays: Modal, Drawer, Bottom Sheet & Confirm Dialog */}
        <SectionBlock
          id="overlays"
          title="Dialogs, Drawers & Bottom Sheets"
          description="Every overlay traps keyboard focus, locks background scroll, dismisses on Escape or scrim click, and restores focus to its trigger."
          surface="card"
        >
          <div className="flex flex-wrap items-center gap-3">
            <Button type="button" variant="primary" onClick={() => setModalOpen(true)}>
              Open modal dialog
            </Button>
            <Button type="button" variant="outline" onClick={() => setDrawerOpen(true)}>
              Open side drawer
            </Button>
            <Button type="button" variant="outline" onClick={() => setSheetOpen(true)}>
              Open bottom sheet
            </Button>
            <Button type="button" variant="destructive" onClick={() => setConfirmOpen(true)}>
              Open confirm dialog
            </Button>
            <Button
              type="button"
              variant="secondary"
              leftIcon={<Compass className="w-4 h-4" />}
              onClick={() => setCommandOpen(true)}
            >
              Open command menu
            </Button>
          </div>
        </SectionBlock>

        {/* 8. Feedback, Progress, Skeletons, Uploads & Data Table */}
        <SectionBlock
          id="feedback"
          title="Feedback, Progress, Uploads & Data Table"
          description="Accessible inline notices, calm service status banners, live toast triggers, shimmer skeletons, keyboard-accessible photo uploads, and sortable tables."
        >
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="space-y-3">
              {showNotice && (
                <InlineNotice
                  tone="info"
                  title="Verification before campus access"
                  actionLabel="Learn how it works"
                  onAction={() => toast.info('Campus verification', 'Domain or Student ID review completes in one step.')}
                  onDismiss={() => setShowNotice(false)}
                >
                  New student accounts confirm email ownership before submitting or claiming campus reports.
                </InlineNotice>
              )}
              <InlineNotice tone="success" title="Handover confirmed">
                Ownership code matched at Central Library desk. Both participants have been notified.
              </InlineNotice>
              <InlineNotice tone="warning" title="Manual review pending">
                Your enrollment number is queued for verification by campus administration.
              </InlineNotice>
              <InlineNotice tone="danger" title="Upload rejected">
                Apple HEIC images must be converted to JPEG, PNG, or WebP before submission.
              </InlineNotice>
            </div>

            <div className="space-y-4">
              <ServiceStatusNotice
                requestId="ll_dev_specimen"
                onRetry={() => toast.info('Retrying status check', 'Public service configuration refreshed.')}
              />

              <div className="rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="ll-h3 text-[var(--ll-ink)]">Toast &amp; Progress States</h3>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        toast.success('Report published', 'Your found item is now visible to verified campus members.')
                      }
                    >
                      Success toast
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        toast.warning('Code expires soon', 'Enter your 6-digit code within 5 minutes.')
                      }
                    >
                      Warning toast
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        toast.error('Could not verify code', 'Check the latest code in your inbox and try again.')
                      }
                    >
                      Error toast
                    </Button>
                  </div>
                </div>
                <ProgressBar label="Claim evidence upload" value={72} showValue />
                <ProgressBar label="Matching candidate check" indeterminate size="sm" />
              </div>
            </div>
          </div>

          {/* Photo Uploader & Empty State */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-7 rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] p-5">
              <PhotoUploader
                images={uploadedPhotos}
                onChange={setUploadedPhotos}
                customUploadHandler={handleSpecimenUpload}
                label="Specimen photo upload (local browser preview only)"
              />
            </div>
            <div className="lg:col-span-5">
              <EmptyState
                icon={Inbox}
                title="No claims waiting for review"
                description="When another student submits ownership proof for one of your found items, it appears here."
                actionLabel="Browse campus items"
                onAction={() => toast.info('Empty state action', 'Navigates to campus discovery feed.')}
                secondaryActionLabel="Clear filters"
                onSecondaryAction={() => {
                  setSearchQuery('');
                  setCategoryFilter('all');
                }}
              />
            </div>
          </div>

          {/* Sortable Data Table + Pagination + Skeleton Toggle */}
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <div className="w-64">
                  <SearchInput
                    value={searchQuery}
                    onChange={setSearchQuery}
                    placeholder="Filter ledger rows..."
                  />
                </div>
                <div className="w-44">
                  <Select
                    aria-label="Filter report type"
                    value={categoryFilter}
                    onChange={(e) => setCategoryFilter(e.target.value)}
                    options={[
                      { value: 'all', label: 'All report types' },
                      { value: 'lost', label: 'Lost items' },
                      { value: 'found', label: 'Found items' },
                    ]}
                  />
                </div>
              </div>

              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setShowSkeletons((v) => !v)}
              >
                {showSkeletons ? 'Show live table' : 'Preview loading skeletons'}
              </Button>
            </div>

            {showSkeletons ? (
              <div className="space-y-4">
                <DashboardStatsSkeleton />
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <ItemCardSkeleton layout="grid" />
                  <ItemCardSkeleton layout="list" />
                </div>
                <TableRowSkeleton columns={5} rows={3} />
              </div>
            ) : (
              <>
                <DataTable
                  columns={tableColumns}
                  data={filteredLedger}
                  keyExtractor={(row) => row.id}
                  caption="Specimen campus desk ledger"
                  defaultSortKey="daysOpen"
                  defaultSortDirection="asc"
                  emptyTitle="No matching ledger entries"
                  emptyDescription="Try clearing the search query or choosing another report type."
                />
                <Pagination
                  currentPage={tablePage}
                  totalPages={12}
                  totalItems={108}
                  itemsPerPage={9}
                  onPageChange={setTablePage}
                />
              </>
            )}
          </div>
        </SectionBlock>
      </PageContainer>

      {/* Overlays */}
      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Desk handover policy"
        description="Handovers for electronics, wallets, and ID cards happen at staffed campus desks."
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setModalOpen(false)}>
              Close
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                setModalOpen(false);
                toast.success('Policy acknowledged', 'Desk handover rules confirmed.');
              }}
            >
              Understood
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-[14px] text-[var(--ll-ink-muted)] leading-relaxed">
          <p>
            Before releasing an item, staff confirm the six-digit handover code shown inside the verified claimant&apos;s LostLink account.
          </p>
          <p>
            Press Tab to verify focus stays trapped inside this modal, or press Escape to close and restore focus to the trigger button.
          </p>
        </div>
      </Modal>

      <Drawer
        isOpen={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title="Filter campus reports"
        description="Narrow down active lost and found items by campus building or custody status."
        footer={
          <>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setCategoryFilter('all');
                setSearchQuery('');
              }}
            >
              Reset
            </Button>
            <Button variant="primary" size="sm" onClick={() => setDrawerOpen(false)}>
              Apply filters
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Select
            label="Report type"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            options={[
              { value: 'all', label: 'All reports' },
              { value: 'lost', label: 'Lost belongings' },
              { value: 'found', label: 'Found belongings' },
            ]}
          />
          <Select
            label="Campus area"
            defaultValue="any"
            options={[
              { value: 'any', label: 'All campus areas' },
              { value: 'library', label: 'Central Library' },
              { value: 'academic-b', label: 'Academic Block B' },
              { value: 'cafeteria', label: 'Cafeteria Courtyard' },
            ]}
          />
          <InlineNotice tone="info" title="Keyboard focus trapped">
            Tab cycling remains within this drawer until closed with Escape or the close button.
          </InlineNotice>
        </div>
      </Drawer>

      <BottomSheet
        isOpen={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title="Quick report options"
        description="Drag downward on the handle or press Escape to dismiss."
      >
        <div className="space-y-3">
          <button
            type="button"
            onClick={() => {
              setSheetOpen(false);
              toast.info('Lost report selected', 'Opens guided lost-item form.');
            }}
            className="w-full flex items-center gap-3.5 p-4 rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-bg)] hover:border-[#163D30] dark:hover:border-[#DAF69A] text-left transition-colors"
          >
            <span className="w-10 h-10 rounded-xl bg-[var(--ll-warning-bg)] text-[var(--ll-warning)] flex items-center justify-center shrink-0">
              <Search className="w-5 h-5" />
            </span>
            <span>
              <span className="block font-display text-[15px] font-bold text-[var(--ll-ink)]">
                I lost something
              </span>
              <span className="block text-[13px] text-[var(--ll-ink-muted)]">
                Share item clues and receive match notifications.
              </span>
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setSheetOpen(false);
              toast.success('Found report selected', 'Opens guided found-item form.');
            }}
            className="w-full flex items-center gap-3.5 p-4 rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-bg)] hover:border-[#163D30] dark:hover:border-[#DAF69A] text-left transition-colors"
          >
            <span className="w-10 h-10 rounded-xl bg-[var(--ll-success-bg)] text-[var(--ll-success)] flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </span>
            <span>
              <span className="block font-display text-[15px] font-bold text-[var(--ll-ink)]">
                I found something
              </span>
              <span className="block text-[13px] text-[var(--ll-ink-muted)]">
                Log custody location and keep unique details private.
              </span>
            </span>
          </button>
        </div>
      </BottomSheet>

      <ConfirmDialog
        isOpen={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={() => {
          setConfirmOpen(false);
          toast.warning('Report archived', 'Specimen report removed from active campus search.');
        }}
        title="Archive this report?"
        message="Archiving removes this listing from active campus search while keeping completed claim history intact."
        confirmLabel="Archive report"
        variant="destructive"
      />

      <CommandMenu
        isOpen={commandOpen}
        onClose={() => setCommandOpen(false)}
        items={showcaseCommands}
      />
    </div>
  );
};
