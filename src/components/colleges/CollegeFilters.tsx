'use client';

import React from 'react';
import { Globe, MapPin, Building, RotateCcw, ArrowUpDown } from 'lucide-react';

interface CollegeFiltersProps {
  country: string;
  state: string;
  city: string;
  sort: string;
  countries: string[];
  states: string[];
  cities: string[];
  onCountryChange: (val: string) => void;
  onStateChange: (val: string) => void;
  onCityChange: (val: string) => void;
  onSortChange: (val: string) => void;
  onReset: () => void;
  isLoadingLocations?: boolean;
}

export const CollegeFilters: React.FC<CollegeFiltersProps> = ({
  country,
  state,
  city,
  sort,
  countries,
  states,
  cities,
  onCountryChange,
  onStateChange,
  onCityChange,
  onSortChange,
  onReset,
  isLoadingLocations = false,
}) => {
  const hasActiveFilters = Boolean(country || state || city || (sort && sort !== 'name_asc'));

  return (
    <div className="rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] p-4 space-y-3">
      <div className="flex items-center justify-between pb-2 border-b border-[var(--ll-border)]">
        <div className="flex items-center gap-2">
          <Globe className="w-4 h-4 text-[#163D30] dark:text-[#DAF69A]" aria-hidden="true" />
          <h4 className="text-[13px] font-semibold text-[var(--ll-ink)]">
            Location filters
          </h4>
        </div>
        {hasActiveFilters && (
          <button
            type="button"
            onClick={onReset}
            className="text-[12px] font-semibold text-[var(--ll-danger)] hover:underline flex items-center gap-1 transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            Clear filters
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 text-[13px]">
        <div>
          <label
            htmlFor="college-filter-country"
            className="text-[var(--ll-ink-muted)] font-medium mb-1.5 flex items-center gap-1"
          >
            <Globe className="w-3.5 h-3.5 text-[var(--ll-ink-subtle)]" aria-hidden="true" />
            Country
          </label>
          <select
            id="college-filter-country"
            value={country}
            onChange={(e) => onCountryChange(e.target.value)}
            disabled={isLoadingLocations}
            className="w-full min-h-[40px] py-2 px-3 rounded-xl border border-[var(--ll-border)] bg-[var(--ll-surface)] text-[var(--ll-ink)] focus:outline-none focus:ring-2 focus:ring-[var(--ll-ring)] disabled:opacity-60 transition-colors text-[13px]"
          >
            <option value="">All Countries</option>
            {countries.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="college-filter-state"
            className="text-[var(--ll-ink-muted)] font-medium mb-1.5 flex items-center gap-1"
          >
            <MapPin className="w-3.5 h-3.5 text-[var(--ll-ink-subtle)]" aria-hidden="true" />
            State / Region
          </label>
          <select
            id="college-filter-state"
            value={state}
            onChange={(e) => onStateChange(e.target.value)}
            disabled={isLoadingLocations || (states.length === 0 && Boolean(country))}
            className="w-full min-h-[40px] py-2 px-3 rounded-xl border border-[var(--ll-border)] bg-[var(--ll-surface)] text-[var(--ll-ink)] focus:outline-none focus:ring-2 focus:ring-[var(--ll-ring)] disabled:opacity-60 transition-colors text-[13px]"
          >
            <option value="">All States / Regions</option>
            {states.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="college-filter-city"
            className="text-[var(--ll-ink-muted)] font-medium mb-1.5 flex items-center gap-1"
          >
            <Building className="w-3.5 h-3.5 text-[var(--ll-ink-subtle)]" aria-hidden="true" />
            City
          </label>
          <select
            id="college-filter-city"
            value={city}
            onChange={(e) => onCityChange(e.target.value)}
            disabled={isLoadingLocations || (cities.length === 0 && Boolean(state))}
            className="w-full min-h-[40px] py-2 px-3 rounded-xl border border-[var(--ll-border)] bg-[var(--ll-surface)] text-[var(--ll-ink)] focus:outline-none focus:ring-2 focus:ring-[var(--ll-ring)] disabled:opacity-60 transition-colors text-[13px]"
          >
            <option value="">All Cities</option>
            {cities.map((ct) => (
              <option key={ct} value={ct}>
                {ct}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="college-filter-sort"
            className="text-[var(--ll-ink-muted)] font-medium mb-1.5 flex items-center gap-1"
          >
            <ArrowUpDown className="w-3.5 h-3.5 text-[var(--ll-ink-subtle)]" aria-hidden="true" />
            Sort by
          </label>
          <select
            id="college-filter-sort"
            value={sort}
            onChange={(e) => onSortChange(e.target.value)}
            className="w-full min-h-[40px] py-2 px-3 rounded-xl border border-[var(--ll-border)] bg-[var(--ll-surface)] text-[var(--ll-ink)] focus:outline-none focus:ring-2 focus:ring-[var(--ll-ring)] transition-colors text-[13px]"
          >
            <option value="name_asc">Alphabetical (A - Z)</option>
            <option value="name_desc">Alphabetical (Z - A)</option>
            <option value="popular">Community Size (Most Active)</option>
            <option value="newest">Recently Added</option>
          </select>
        </div>
      </div>
    </div>
  );
};

