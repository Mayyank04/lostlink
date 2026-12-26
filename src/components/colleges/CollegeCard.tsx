'use client';

import React, { useState } from 'react';
import { MapPin, Building2, CheckCircle2, Users, Package, ArrowRight, Check, AlertCircle, XCircle } from 'lucide-react';
import { Button } from '@/components/ui/Button';

export interface CollegeSearchResult {
  id: string;
  name: string;
  shortName: string | null;
  slug: string;
  logoUrl: string | null;
  city: string;
  state: string;
  country: string;
  primaryColor: string;
  institutionType: string;
  website?: string | null;
  domain?: string;
  emailDomains: string[];
  isVerified: boolean;
  domainVerificationStatus?: string;
  campuses?: Array<{
    id: string;
    name: string;
    code: string;
    addressLabel?: string;
  }>;
  stats?: {
    activeItems: number;
    activeMembers: number;
  };
}

interface CollegeCardProps {
  college: CollegeSearchResult;
  isSelected?: boolean;
  onSelect?: (college: CollegeSearchResult) => void;
  actionLabel?: string;
}

export const CollegeCard: React.FC<CollegeCardProps> = ({
  college,
  isSelected = false,
  onSelect,
  actionLabel = 'Select College',
}) => {
  const campusCount = college.campuses?.length || 1;
  const initial = (college.shortName || college.name || 'C').charAt(0).toUpperCase();
  const [logoFailed, setLogoFailed] = useState(false);

  return (
    <div
      className={`rounded-2xl border p-5 transition-all duration-200 flex flex-col justify-between h-full bg-[var(--ll-surface)] ${
        isSelected
          ? 'border-[#163D30] dark:border-[#DAF69A] ring-2 ring-[var(--ll-ring)]/20'
          : 'border-[var(--ll-border)] hover:border-[var(--ll-border-strong)]'
      }`}
    >
      <div className="space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="w-11 h-11 rounded-xl flex items-center justify-center font-display font-extrabold text-[14px] text-white shrink-0 overflow-hidden"
              style={{ backgroundColor: college.primaryColor || '#163D30' }}
            >
              {college.logoUrl && !logoFailed ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={college.logoUrl}
                  alt={college.name}
                  loading="lazy"
                  decoding="async"
                  onError={() => setLogoFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                initial
              )}
            </div>

            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <h3 className="font-display font-bold text-[15px] text-[var(--ll-ink)] leading-tight truncate">
                  {college.name}
                </h3>
                {college.shortName && (
                  <span className="px-1.5 py-0.5 rounded text-[12px] font-semibold bg-[var(--ll-surface-subtle)] text-[var(--ll-ink-muted)]">
                    {college.shortName}
                  </span>
                )}
              </div>
              <p className="text-[13px] text-[var(--ll-ink-muted)] flex items-center gap-1 mt-0.5">
                <MapPin className="w-3.5 h-3.5 text-[var(--ll-ink-subtle)] shrink-0" aria-hidden="true" />
                <span className="truncate">
                  {college.city}, {college.state} · {college.country}
                </span>
              </p>
            </div>
          </div>

          {college.isVerified ? (
            <span
              className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[12px] font-semibold text-[var(--ll-success)] bg-[var(--ll-success-bg)] border border-[var(--ll-success-border)] shrink-0"
              title="Verified Institutional Partner"
            >
              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Verified</span>
            </span>
          ) : college.domainVerificationStatus === 'REJECTED' ? (
            <span
              className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[12px] font-semibold text-[var(--ll-danger)] bg-[var(--ll-danger-bg)] border border-[var(--ll-danger-border)] shrink-0"
              title="Domain Verification Rejected"
            >
              <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Unavailable</span>
            </span>
          ) : (
            <span
              className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[12px] font-semibold text-[var(--ll-warning)] bg-[var(--ll-warning-bg)] border border-[var(--ll-warning-border)] shrink-0"
              title="Domain Verification Pending Review"
            >
              <AlertCircle className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Pending</span>
            </span>
          )}
        </div>

        <div className="pt-2 border-t border-[var(--ll-border)] flex items-center justify-between text-[12px] text-[var(--ll-ink-muted)]">
          <span className="flex items-center gap-1">
            <Building2 className="w-3.5 h-3.5 text-[var(--ll-ink-subtle)]" aria-hidden="true" />
            {campusCount} {campusCount === 1 ? 'Campus' : 'Campuses'}
          </span>

          {college.emailDomains && college.emailDomains.length > 0 && (
            <span className="ll-mono text-[12px] text-[#163D30] dark:text-[#DAF69A] truncate max-w-[160px]">
              @{college.emailDomains[0]}
            </span>
          )}
        </div>

        {college.stats && (
          <div className="flex items-center gap-3 text-[12px] text-[var(--ll-ink-muted)] bg-[var(--ll-surface-subtle)] p-2.5 rounded-xl">
            <span className="flex items-center gap-1 text-[var(--ll-ink)] tabular-nums">
              <Package className="w-3.5 h-3.5 text-[#163D30] dark:text-[#DAF69A]" aria-hidden="true" />
              <strong>{college.stats.activeItems}</strong> active items
            </span>
            <span aria-hidden="true">·</span>
            <span className="flex items-center gap-1 text-[var(--ll-ink)] tabular-nums">
              <Users className="w-3.5 h-3.5 text-[#163D30] dark:text-[#DAF69A]" aria-hidden="true" />
              <strong>{college.stats.activeMembers}</strong> students
            </span>
          </div>
        )}
      </div>

      <div className="mt-4 pt-3 border-t border-[var(--ll-border)] flex items-center justify-between gap-2">
        <span className="text-[12px] font-semibold text-[var(--ll-ink-subtle)]">
          {college.institutionType || 'University'}
        </span>

        {onSelect && (
          <Button
            type="button"
            size="sm"
            variant={isSelected ? 'primary' : 'outline'}
            onClick={() => onSelect(college)}
          >
            {isSelected ? (
              <>
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                Selected
              </>
            ) : (
              <>
                {actionLabel}
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </>
            )}
          </Button>
        )}
      </div>
    </div>
  );
};

