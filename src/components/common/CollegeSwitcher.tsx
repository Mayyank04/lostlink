'use client';

import React, { useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { School, ChevronDown, Check, Search, ArrowRight } from 'lucide-react';
import Link from 'next/link';

interface CollegeSwitcherProps {
  compact?: boolean;
}

export const CollegeSwitcher: React.FC<CollegeSwitcherProps> = ({ compact = false }) => {
  const { user, activeCollege, allColleges, switchCollege, activeCampus, switchCampus } = useAuth();
  const [isOpen, setIsOpen] = useState(false);
  const [searchFilter, setSearchFilter] = useState('');
  const dropdownRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  if (!user) {
    return (
      <Link
        href="/colleges"
        className="flex items-center gap-2 px-3 py-1.5 rounded-xl border border-[var(--ll-border)] bg-[var(--ll-surface)] hover:bg-[var(--ll-surface-subtle)] transition-colors text-[12px] font-medium text-[var(--ll-ink)]"
        title="Browse Institutional Directory"
      >
        <div className="w-5 h-5 rounded-full bg-[var(--ll-surface-subtle)] flex items-center justify-center text-[var(--ll-ink-muted)] shrink-0">
          <School className="w-3.5 h-3.5" aria-hidden="true" />
        </div>
        <div className="flex flex-col text-left">
          <span className="font-semibold text-[12px] truncate max-w-[150px]">
            Institutional Directory
          </span>
          <span className="text-[12px] text-[var(--ll-ink-muted)] font-normal">
            Participating Campuses
          </span>
        </div>
      </Link>
    );
  }

  if (user && user.role === 'student') {
    return (
      <div
        className="flex items-center gap-2 px-3 py-1.5 rounded-xl border border-[var(--ll-border)] bg-[var(--ll-surface)] text-[12px] font-medium text-[var(--ll-ink)]"
        title="Assigned Verified Campus"
      >
        <div className="w-5 h-5 rounded-full bg-[var(--ll-info-bg)] flex items-center justify-center text-[var(--ll-info)] shrink-0">
          <School className="w-3.5 h-3.5" aria-hidden="true" />
        </div>
        <div className="flex flex-col text-left">
          <span className="font-semibold truncate max-w-[150px]">
            {compact ? (activeCollege.shortName || activeCollege.name) : activeCollege.name}
          </span>
          <span className="text-[12px] text-[var(--ll-success)] font-medium truncate max-w-[150px]">
            Verified Campus
          </span>
        </div>
      </div>
    );
  }

  const filteredColleges = allColleges.filter((c) => {
    if (!searchFilter.trim()) return true;
    const term = searchFilter.toLowerCase();
    return (
      c.name.toLowerCase().includes(term) ||
      (c.shortName && c.shortName.toLowerCase().includes(term)) ||
      (c.city && c.city.toLowerCase().includes(term)) ||
      (c.state && c.state.toLowerCase().includes(term))
    );
  });

  return (
    <div className="relative" ref={dropdownRef}>
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center gap-2 px-3 py-1.5 rounded-xl border border-[var(--ll-border)] bg-[var(--ll-surface)] hover:bg-[var(--ll-surface-subtle)] transition-colors text-left text-[12px] font-medium text-[var(--ll-ink)]"
        aria-expanded={isOpen}
        aria-haspopup="listbox"
        title="Switch Campus/College Scope"
      >
        <div className="w-5 h-5 rounded-full bg-[var(--ll-info-bg)] flex items-center justify-center text-[var(--ll-info)] shrink-0">
          <School className="w-3.5 h-3.5" aria-hidden="true" />
        </div>
        <div className="flex flex-col text-left">
          <span className="font-semibold truncate max-w-[150px]">
            {compact ? (activeCollege.shortName || activeCollege.name) : activeCollege.name}
          </span>
          {activeCampus && (
            <span className="text-[12px] text-[var(--ll-ink-muted)] truncate max-w-[150px]">
              {activeCampus.name?.split('(')[0] || 'Campus'}
            </span>
          )}
        </div>
        <ChevronDown className="w-3.5 h-3.5 text-[var(--ll-ink-muted)] shrink-0 ml-1" aria-hidden="true" />
      </button>

      {isOpen && (
        <div className="absolute left-0 mt-2 w-80 rounded-2xl bg-[var(--ll-surface-elevated)] border border-[var(--ll-border)] shadow-xl z-50 py-2">
          <div className="px-3 pb-2 border-b border-[var(--ll-border)]">
            <div className="flex items-center justify-between pb-1 text-[12px] font-semibold text-[var(--ll-ink-muted)]">
              <span>Switch institution</span>
              <span className="font-normal tabular-nums">{allColleges.length} available</span>
            </div>
            <div className="relative mt-1">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--ll-ink-subtle)]" aria-hidden="true" />
              <input
                type="text"
                aria-label="Filter institutions"
                placeholder="Filter institutions..."
                value={searchFilter}
                onChange={(e) => setSearchFilter(e.target.value)}
                className="w-full pl-8 pr-3 py-1.5 text-[13px] rounded-xl border border-[var(--ll-border)] bg-[var(--ll-bg)] text-[var(--ll-ink)] focus:outline-none focus:ring-2 focus:ring-[var(--ll-ring)]"
                autoFocus
              />
            </div>
          </div>

          <div className="max-h-60 overflow-y-auto">
            {filteredColleges.length > 0 ? (
              filteredColleges.map((college) => {
                const isSelected = college.id === activeCollege.id;
                return (
                  <div key={college.id} className="border-b border-[var(--ll-border)] last:border-0">
                    <button
                      type="button"
                      onClick={() => {
                        switchCollege(college.id);
                        setIsOpen(false);
                      }}
                      className={`w-full flex items-center justify-between px-3 py-2 text-left text-[13px] hover:bg-[var(--ll-surface-subtle)] transition-colors ${
                        isSelected
                          ? 'bg-[var(--ll-info-bg)] font-semibold text-[var(--ll-info)]'
                          : 'text-[var(--ll-ink)]'
                      }`}
                    >
                      <div className="min-w-0 pr-2">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <p className="font-medium truncate">{college.name}</p>
                          {college.shortName && (
                            <span className="text-[12px] font-semibold px-1.5 py-0.5 rounded bg-[var(--ll-surface-subtle)] text-[var(--ll-ink-muted)]">
                              {college.shortName}
                            </span>
                          )}
                        </div>
                        <p className="text-[12px] text-[var(--ll-ink-muted)]">
                          {college.city ? `${college.city}, ` : ''}{college.state || 'Federated'} · {(college.campuses || []).length} {college.campuses?.length === 1 ? 'Campus' : 'Campuses'}
                        </p>
                      </div>
                      {isSelected && <Check className="w-4 h-4 text-[var(--ll-info)] shrink-0" aria-hidden="true" />}
                    </button>

                    {isSelected && (
                      <div className="pl-6 pr-3 py-1.5 bg-[var(--ll-bg)]/60 space-y-1">
                        {college.campuses.map((camp) => (
                          <button
                            type="button"
                            key={camp.id}
                            onClick={() => {
                              switchCampus(camp.id);
                              setIsOpen(false);
                            }}
                            className={`w-full text-left py-1.5 px-2 rounded-lg text-[12px] flex items-center justify-between ${
                              activeCampus?.id === camp.id
                                ? 'text-[var(--ll-info)] font-semibold bg-[var(--ll-surface)] border border-[var(--ll-border)]'
                                : 'text-[var(--ll-ink-muted)] hover:text-[var(--ll-ink)]'
                            }`}
                          >
                            <span className="truncate">{camp.name}</span>
                            {activeCampus?.id === camp.id && <span className="w-1.5 h-1.5 rounded-full bg-[var(--ll-primary)]" />}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })
            ) : (
              <div className="p-4 text-center text-[13px] text-[var(--ll-ink-muted)]">
                No matching institutions
              </div>
            )}
          </div>

          <div className="pt-2 px-3 border-t border-[var(--ll-border)]">
            <Link
              href="/colleges"
              onClick={() => setIsOpen(false)}
              className="text-[13px] font-semibold text-[#163D30] dark:text-[#DAF69A] hover:underline flex items-center justify-between py-1 transition-colors"
            >
              <span>Explore all colleges directory</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>
      )}
    </div>
  );
};

