'use client';

import React, { useState, useEffect, useRef, useCallback, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { CollegeCard, CollegeSearchResult } from '@/components/colleges/CollegeCard';
import { CollegeFilters } from '@/components/colleges/CollegeFilters';
import { RequestCollegeModal } from '@/components/colleges/RequestCollegeModal';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import {
  Search,
  X,
  School,
  MapPin,
  Building2,
  ChevronLeft,
  ChevronRight,
  Filter,
  CheckCircle2,
  HelpCircle,
  PlusCircle,
} from 'lucide-react';
import { Button, buttonVariants } from '@/components/ui/Button';
import { cn } from '@/lib/utils';
import { Modal } from '@/components/ui/Modal';
import Link from 'next/link';

function SingleUniversityNotice() {
  const { activeCollege } = useAuth();
  return (
    <div className="bg-[var(--ll-bg)] text-[var(--ll-ink)] py-14 sm:py-20 px-4 sm:px-6">
      <div className="mx-auto max-w-2xl rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] p-7 sm:p-9 space-y-5">
        <div className="w-12 h-12 rounded-2xl bg-[var(--ll-surface-subtle)] border border-[var(--ll-border)] text-[#163D30] dark:text-[#DAF69A] flex items-center justify-center">
          <School className="w-5 h-5" aria-hidden="true" />
        </div>
        <div className="space-y-2.5">
          <h1 className="font-display text-[26px] sm:text-[32px] font-extrabold text-[var(--ll-ink)] tracking-[-0.025em] leading-[1.12]">
            {activeCollege?.id ? activeCollege.name : 'IILM University, Greater Noida'}
          </h1>
          <p className="text-[15px] text-[var(--ll-ink-muted)] leading-relaxed">
            LostLink is currently open exclusively for IILM University, Greater Noida. Additional
            universities will join in a future expansion phase without changing how campus privacy
            works.
          </p>
        </div>
        <div className="flex flex-wrap gap-3 pt-2">
          <Link
            href="/register"
            className="inline-flex items-center justify-center min-h-[44px] px-5 py-2.5 rounded-xl bg-[#163D30] hover:bg-[#102F25] text-white dark:bg-[#DAF69A] dark:hover:bg-[#E7FCA8] dark:text-[#102F25] text-[14px] font-semibold transition-colors"
          >
            Create student account
          </Link>
          <Link
            href="/login"
            className="inline-flex items-center justify-center min-h-[44px] px-5 py-2.5 rounded-xl border border-[var(--ll-border-strong)] bg-[var(--ll-surface)] hover:bg-[var(--ll-surface-subtle)] text-[var(--ll-ink)] text-[14px] font-semibold transition-colors"
          >
            Sign in
          </Link>
          <Link
            href="/contact"
            className="inline-flex items-center justify-center min-h-[44px] px-4 py-2.5 rounded-xl text-[14px] font-semibold text-[#163D30] dark:text-[#DAF69A] hover:underline"
          >
            Contact support
          </Link>
        </div>
      </div>
    </div>
  );
}

function CollegesPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, switchCollege, activeCollege } = useAuth();
  const { success, error } = useToast();

  const flowParam = searchParams.get('flow');
  const selectParam = searchParams.get('select');
  const flow = flowParam === 'register' || selectParam === 'true' ? 'register' : 'browse';
  const initialQ = searchParams.get('q') || '';
  const initialCountry = searchParams.get('country') || '';
  const initialState = searchParams.get('state') || '';
  const initialCity = searchParams.get('city') || '';
  const initialSort = searchParams.get('sort') || 'name_asc';
  const initialPage = parseInt(searchParams.get('page') || '1', 10) || 1;

  // Search & Filter State
  const [searchTerm, setSearchTerm] = useState(initialQ);
  const [debouncedQ, setDebouncedQ] = useState(initialQ);
  const [country, setCountry] = useState(initialCountry);
  const [state, setState] = useState(initialState);
  const [city, setCity] = useState(initialCity);
  const [sort, setSort] = useState(initialSort);
  const [page, setPage] = useState(initialPage);

  // Results & Loading State
  const [colleges, setColleges] = useState<CollegeSearchResult[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [isLoading, setIsLoading] = useState(true);
  const [showMobileFilters, setShowMobileFilters] = useState(false);

  // Hierarchical Location Dropdown Data
  const [countriesList, setCountriesList] = useState<string[]>([]);
  const [statesList, setStatesList] = useState<string[]>([]);
  const [citiesList, setCitiesList] = useState<string[]>([]);
  const [isLoadingLocations, setIsLoadingLocations] = useState(false);

  // Modals
  const [requestModalOpen, setRequestModalOpen] = useState(false);
  const [confirmModalCollege, setConfirmModalCollege] = useState<CollegeSearchResult | null>(null);

  // Stale request race protection
  const latestRequestIdRef = useRef(0);

  // Debounce search input (300ms)
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQ(searchTerm);
      setPage(1); // reset to page 1 on keyword change
    }, 300);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  // Load Location Hierarchies
  const loadLocations = useCallback(async (selectedCountry?: string, selectedState?: string) => {
    setIsLoadingLocations(true);
    try {
      const params = new URLSearchParams();
      if (selectedCountry) params.set('country', selectedCountry);
      if (selectedState) params.set('state', selectedState);

      const res = await fetch(`/api/colleges/locations?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        if (data.success) {
          setCountriesList(data.countries || []);
          setStatesList(data.states || []);
          setCitiesList(data.cities || []);
        }
      }
    } catch (e) {
      console.warn('Could not load locations:', e);
    } finally {
      setIsLoadingLocations(false);
    }
  }, []);

  // Initial location load
  useEffect(() => {
    void loadLocations(initialCountry, initialState);
  }, [loadLocations, initialCountry, initialState]);

  // Fetch search results with race-condition protection
  const fetchColleges = useCallback(async () => {
    const requestId = ++latestRequestIdRef.current;
    setIsLoading(true);

    try {
      const params = new URLSearchParams();
      if (debouncedQ.trim()) params.set('q', debouncedQ.trim());
      if (country) params.set('country', country);
      if (state) params.set('state', state);
      if (city) params.set('city', city);
      params.set('sort', sort);
      params.set('page', page.toString());
      params.set('limit', '12');

      // Update URL query string without reloading
      if (typeof window !== 'undefined') {
        const urlParams = new URLSearchParams(params);
        if (flow === 'register') urlParams.set('flow', 'register');
        window.history.replaceState(null, '', `?${urlParams.toString()}`);
      }

      const res = await fetch(`/api/colleges/search?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        // Ignore if a newer request has started
        if (requestId === latestRequestIdRef.current) {
          setColleges(data.colleges || []);
          setTotalCount(data.pagination?.total || 0);
          setTotalPages(data.pagination?.totalPages || 1);
        }
      }
    } catch (e) {
      console.error('Search request failed:', e);
    } finally {
      if (requestId === latestRequestIdRef.current) {
        setIsLoading(false);
      }
    }
  }, [debouncedQ, country, state, city, sort, page, flow]);

  useEffect(() => {
    fetchColleges();
  }, [fetchColleges]);

  // Hierarchical Filter Change Handlers
  const handleCountryChange = (newCountry: string) => {
    setCountry(newCountry);
    setState(''); // Clear dependent state
    setCity(''); // Clear dependent city
    setPage(1);
    loadLocations(newCountry, '');
  };

  const handleStateChange = (newState: string) => {
    setState(newState);
    setCity(''); // Clear dependent city
    setPage(1);
    loadLocations(country, newState);
  };

  const handleCityChange = (newCity: string) => {
    setCity(newCity);
    setPage(1);
  };

  const handleResetFilters = () => {
    setSearchTerm('');
    setDebouncedQ('');
    setCountry('');
    setState('');
    setCity('');
    setSort('name_asc');
    setPage(1);
    loadLocations('', '');
  };

  // College Selection Handler
  const handleSelectCollege = (col: CollegeSearchResult) => {
    if (flow === 'register') {
      // Continue directly to registration with preselected institution
      router.push(`/auth/register?college=${col.id}`);
    } else {
      // Open selection confirmation modal
      setConfirmModalCollege(col);
    }
  };

  const handleConfirmSwitch = (col: CollegeSearchResult) => {
    if (user && user.role === 'student') {
      error(
        'Campus Switching Restricted',
        'Your account is permanently assigned to your verified institutional campus. Students cannot switch campuses.'
      );
      setConfirmModalCollege(null);
      return;
    }

    switchCollege(col.id);
    success('College Selected', `Active campus scope switched to ${col.name}.`);
    setConfirmModalCollege(null);
    router.push('/discover');
  };

  const activeFiltersCount = [country, state, city].filter(Boolean).length;

  return (
    <div className="min-h-screen bg-[var(--ll-bg)] text-[var(--ll-ink)] py-8 px-4 sm:px-6">
      <div className="container mx-auto max-w-7xl space-y-6">
        {/* Top Header */}
        <div className="space-y-2 py-2">
          <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-[var(--ll-ink)] tracking-[-0.025em]">
            Find your college
          </h1>
          <p className="text-[15px] text-[var(--ll-ink-muted)] max-w-2xl">
            Search participating colleges and universities or submit a request to onboard your campus security desk.
          </p>
        </div>

        {/* Registration Flow Banner */}
        {flow === 'register' && (
          <div className="rounded-2xl bg-[#163D30] border border-[#163D30] p-4 text-white flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center font-bold shrink-0">
                <School className="w-5 h-5 text-[#DAF69A]" aria-hidden="true" />
              </div>
              <div>
                <p className="text-[12px] font-semibold text-[#DAF69A]">Student registration · Step 1</p>
                <p className="text-[14px] font-semibold">Select your enrolled college to continue account registration</p>
              </div>
            </div>
            <Link
              href="/auth/register"
              className="text-[13px] font-semibold px-3.5 py-2 rounded-xl bg-[#DAF69A] text-[#102F25] hover:bg-[#C8EC79] transition-colors shrink-0"
            >
              Back to form
            </Link>
          </div>
        )}

        {/* Search Bar & Mobile Filter Trigger */}
        <div className="rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] p-3 flex flex-col sm:flex-row gap-2 items-center">
          <div className="relative flex-1 w-full">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--ll-ink-subtle)]" aria-hidden="true" />
            <input
              type="text"
              aria-label="Search participating colleges"
              placeholder="Search by college name, abbreviation (e.g. 'IILM', 'MIT', 'Sharda'), or city..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full min-h-[44px] pl-10 pr-9 py-2.5 rounded-xl border border-[var(--ll-border)] bg-[var(--ll-bg)] text-[var(--ll-ink)] placeholder:text-[var(--ll-ink-subtle)] text-[14px] focus:outline-none focus:ring-2 focus:ring-[var(--ll-ring)] transition-colors"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--ll-ink-muted)] hover:text-[var(--ll-ink)] p-1"
                aria-label="Clear search input"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
            <button
              type="button"
              onClick={() => setShowMobileFilters(!showMobileFilters)}
              className={`sm:hidden flex items-center gap-1.5 px-3 py-2.5 rounded-xl border text-[13px] font-semibold ${
                activeFiltersCount > 0
                  ? 'border-[#163D30] dark:border-[#DAF69A] bg-[var(--ll-info-bg)] text-[var(--ll-info)]'
                  : 'border-[var(--ll-border)] text-[var(--ll-ink)]'
              }`}
            >
              <Filter className="w-3.5 h-3.5" aria-hidden="true" />
              Filters {activeFiltersCount > 0 ? `(${activeFiltersCount})` : ''}
            </button>

            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setRequestModalOpen(true)}
              className="shrink-0 whitespace-nowrap"
            >
              <PlusCircle className="w-3.5 h-3.5" aria-hidden="true" />
              Request college
            </Button>
          </div>
        </div>

        {/* Hierarchical Location Filters */}
        <div className={`${showMobileFilters ? 'block' : 'hidden'} sm:block`}>
          <CollegeFilters
            country={country}
            state={state}
            city={city}
            sort={sort}
            countries={countriesList}
            states={statesList}
            cities={citiesList}
            onCountryChange={handleCountryChange}
            onStateChange={handleStateChange}
            onCityChange={handleCityChange}
            onSortChange={(s) => {
              setSort(s);
              setPage(1);
            }}
            onReset={handleResetFilters}
            isLoadingLocations={isLoadingLocations}
          />
        </div>

        {/* Active Filter Pills Bar */}
        {(debouncedQ || country || state || city) && (
          <div className="flex items-center gap-2 flex-wrap text-[12px]">
            <span className="text-[var(--ll-ink-subtle)] font-semibold">
              Active filters:
            </span>
            {debouncedQ && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--ll-surface-subtle)] border border-[var(--ll-border)] text-[var(--ll-ink)]">
                Keyword: &ldquo;{debouncedQ}&rdquo;
                <button
                  type="button"
                  aria-label="Clear keyword filter"
                  onClick={() => setSearchTerm('')}
                  className="hover:text-[var(--ll-danger)] ml-1"
                >
                  <X className="w-3 h-3" aria-hidden="true" />
                </button>
              </span>
            )}
            {country && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--ll-info-bg)] border border-[var(--ll-info-border)] text-[var(--ll-info)]">
                Country: {country}
                <button
                  type="button"
                  aria-label="Clear country filter"
                  onClick={() => handleCountryChange('')}
                  className="hover:text-[var(--ll-danger)] ml-1"
                >
                  <X className="w-3 h-3" aria-hidden="true" />
                </button>
              </span>
            )}
            {state && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--ll-surface-subtle)] border border-[var(--ll-border)] text-[var(--ll-ink)]">
                State: {state}
                <button
                  type="button"
                  aria-label="Clear state filter"
                  onClick={() => handleStateChange('')}
                  className="hover:text-[var(--ll-danger)] ml-1"
                >
                  <X className="w-3 h-3" aria-hidden="true" />
                </button>
              </span>
            )}
            {city && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--ll-surface-subtle)] border border-[var(--ll-border)] text-[var(--ll-ink)]">
                City: {city}
                <button
                  type="button"
                  aria-label="Clear city filter"
                  onClick={() => handleCityChange('')}
                  className="hover:text-[var(--ll-danger)] ml-1"
                >
                  <X className="w-3 h-3" aria-hidden="true" />
                </button>
              </span>
            )}
          </div>
        )}

        {/* Results Count & Meta */}
        <div className="flex items-center justify-between text-[13px] text-[var(--ll-ink-muted)] px-1">
          <span>
            {isLoading ? (
              'Searching institutions...'
            ) : (
              <>
                Showing <strong className="text-[var(--ll-ink)]">{colleges.length}</strong> of{' '}
                <strong className="text-[var(--ll-ink)]">{totalCount}</strong> institutions
              </>
            )}
          </span>
          {activeCollege && (
            <span className="hidden md:inline ll-mono text-[12px]">
              Current scope: <strong className="text-[var(--ll-ink)]">{activeCollege.name}</strong>
            </span>
          )}
        </div>

        {/* College Grid / List */}
        {isLoading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div
                key={i}
                className="rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] p-5 space-y-4"
              >
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-xl ll-skeleton shrink-0" />
                  <div className="space-y-2 flex-1">
                    <div className="h-4 ll-skeleton rounded w-3/4" />
                    <div className="h-3 ll-skeleton rounded w-1/2" />
                  </div>
                </div>
                <div className="h-10 ll-skeleton rounded-xl" />
              </div>
            ))}
          </div>
        ) : colleges.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {colleges.map((col) => (
              <CollegeCard
                key={col.id}
                college={col}
                isSelected={col.id === activeCollege?.id}
                onSelect={handleSelectCollege}
                actionLabel={flow === 'register' ? 'Select for Signup' : 'Select College'}
              />
            ))}
          </div>
        ) : (
          /* Empty Search State */
          <div className="rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] p-12 text-center space-y-4">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-[var(--ll-warning-bg)] text-[var(--ll-warning)] flex items-center justify-center">
              <School className="w-7 h-7" aria-hidden="true" />
            </div>
            <h3 className="font-display text-[18px] font-bold text-[var(--ll-ink)]">
              No matching institutions found
            </h3>
            <p className="text-[14px] text-[var(--ll-ink-muted)] max-w-md mx-auto leading-relaxed">
              We couldn&apos;t find an institution matching &ldquo;<strong>{debouncedQ || country || state}</strong>&rdquo;. Check your spelling, try removing location filters, or submit a request to add your campus.
            </p>
            <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-2">
              <Button type="button" size="sm" variant="outline" onClick={handleResetFilters}>
                Clear all filters
              </Button>
              <Button type="button" size="sm" variant="primary" onClick={() => setRequestModalOpen(true)}>
                <PlusCircle className="w-3.5 h-3.5" aria-hidden="true" />
                Request &ldquo;{searchTerm || 'My College'}&rdquo;
              </Button>
            </div>
          </div>
        )}

        {/* Pagination Controls */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between pt-4 border-t border-[var(--ll-border)] text-[13px]">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              <ChevronLeft className="w-4 h-4" aria-hidden="true" />
              Previous
            </Button>

            <span className="text-[var(--ll-ink-muted)] font-medium tabular-nums">
              Page <strong className="text-[var(--ll-ink)]">{page}</strong> of{' '}
              <strong className="text-[var(--ll-ink)]">{totalPages}</strong>
            </span>

            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            >
              Next
              <ChevronRight className="w-4 h-4" aria-hidden="true" />
            </Button>
          </div>
        )}

        {/* "Can't find your college?" Section */}
        <div className="rounded-2xl border border-[var(--ll-border)] bg-[#163D30] text-white p-6 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <HelpCircle className="w-4 h-4 text-[#DAF69A]" aria-hidden="true" />
              <h3 className="font-display font-bold text-[16px]">Can&apos;t find your college?</h3>
            </div>
            <p className="text-[13.5px] text-white/80 max-w-xl leading-relaxed">
              LostLink connects university campuses with verified lost-and-found recovery. Submit an onboarding request so platform administrators can review and provision your campus.
            </p>
          </div>
          <Button
            type="button"
            size="md"
            variant="accent"
            onClick={() => setRequestModalOpen(true)}
            className="shrink-0"
          >
            <PlusCircle className="w-4 h-4" aria-hidden="true" />
            Request my college
          </Button>
        </div>
      </div>

      {/* Confirmation Modal for Browsing Users */}
      {confirmModalCollege && (
        <Modal
          isOpen={Boolean(confirmModalCollege)}
          onClose={() => setConfirmModalCollege(null)}
          title={`Connect with ${confirmModalCollege.name}`}
          description="Choose how you want to participate in this college community."
          maxWidth="md"
        >
          <div className="space-y-4 text-[13px]">
            <div className="p-4 rounded-xl bg-[var(--ll-surface-subtle)] border border-[var(--ll-border)] flex items-center gap-3">
              <div
                className="w-12 h-12 rounded-xl flex items-center justify-center font-display font-bold text-white text-base shrink-0"
                style={{ backgroundColor: confirmModalCollege.primaryColor || '#163D30' }}
              >
                {(confirmModalCollege.shortName || confirmModalCollege.name).charAt(0)}
              </div>
              <div className="min-w-0">
                <p className="font-display font-bold text-[15px] text-[var(--ll-ink)] truncate">
                  {confirmModalCollege.name}
                </p>
                <p className="text-[var(--ll-ink-muted)] text-[13px]">
                  {confirmModalCollege.city}, {confirmModalCollege.state} · {confirmModalCollege.country}
                </p>
                {confirmModalCollege.emailDomains?.[0] && (
                  <p className="text-[#163D30] dark:text-[#DAF69A] ll-mono text-[12px] mt-0.5">
                    Approved domain: @{confirmModalCollege.emailDomains[0]}
                  </p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2">
              <Link
                href={`/auth/register?college=${confirmModalCollege.id}`}
                className={cn(buttonVariants({ variant: 'primary', size: 'md' }), 'w-full')}
              >
                Register as student
              </Link>
              <Button
                type="button"
                size="md"
                variant="outline"
                onClick={() => handleConfirmSwitch(confirmModalCollege)}
                className="w-full"
              >
                Switch active view
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* Request College Modal */}
      <RequestCollegeModal
        isOpen={requestModalOpen}
        onClose={() => setRequestModalOpen(false)}
        prefillName={searchTerm}
      />
    </div>
  );
}

export default function CollegesPage() {
  if (process.env.NEXT_PUBLIC_ENABLE_MULTI_UNIVERSITY !== 'true') {
    return <SingleUniversityNotice />;
  }

  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center text-[13px] text-[var(--ll-ink-muted)]">
          Loading college directory...
        </div>
      }
    >
      <CollegesPageContent />
    </Suspense>
  );
}

