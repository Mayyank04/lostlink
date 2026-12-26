import React from 'react';
import { ClaimTimelineEvent, ClaimStatus } from '@/types/claim';
import { formatDateTime } from '@/lib/utils';
import {
  CheckCircle2,
  Clock,
  ShieldCheck,
  XCircle,
  AlertTriangle,
  KeyRound,
  FileText,
} from 'lucide-react';

interface ClaimStatusTimelineProps {
  timeline: ClaimTimelineEvent[];
  currentStatus: ClaimStatus;
}

function getEventIcon(event: ClaimTimelineEvent, isLatest: boolean, currentStatus: ClaimStatus) {
  const status = String(event.toStatus || '').toUpperCase();
  if (status === 'RETURNED' || status === 'COMPLETED') {
    return {
      icon: ShieldCheck,
      tone: 'bg-[var(--ll-success-bg)] text-[var(--ll-success)] border-[var(--ll-success-border)]',
    };
  }
  if (status === 'DISPUTED') {
    return {
      icon: AlertTriangle,
      tone: 'bg-[var(--ll-warning-bg)] text-[var(--ll-warning)] border-[var(--ll-warning-border)]',
    };
  }
  if (status === 'REJECTED' || status === 'CANCELLED') {
    return {
      icon: XCircle,
      tone: 'bg-[var(--ll-danger-bg)] text-[var(--ll-danger)] border-[var(--ll-danger-border)]',
    };
  }
  if (status === 'HANDOVER_PENDING' || status === 'APPROVED') {
    return {
      icon: KeyRound,
      tone: 'bg-[var(--ll-info-bg)] text-[#163D30] dark:text-[#DAF69A] border-[var(--ll-info-border)]',
    };
  }
  if (status === 'UNDER_REVIEW') {
    return {
      icon: FileText,
      tone: 'bg-[var(--ll-surface-subtle)] text-[var(--ll-ink)] border-[var(--ll-border-strong)]',
    };
  }
  if (isLatest && currentStatus === 'completed') {
    return {
      icon: CheckCircle2,
      tone: 'bg-[var(--ll-success-bg)] text-[var(--ll-success)] border-[var(--ll-success-border)]',
    };
  }
  return {
    icon: Clock,
    tone: 'bg-[var(--ll-surface-subtle)] text-[var(--ll-ink-muted)] border-[var(--ll-border)]',
  };
}

export const ClaimStatusTimeline: React.FC<ClaimStatusTimelineProps> = ({
  timeline,
  currentStatus,
}) => {
  const ordered = [...timeline].sort(
    (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
  );

  return (
    <section aria-label="Verification and custody audit trail" className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-display text-[16px] font-bold text-[var(--ll-ink)]">
          Activity &amp; custody trail
        </h2>
        <span className="text-[12px] text-[var(--ll-ink-subtle)] tabular-nums">
          {ordered.length} {ordered.length === 1 ? 'event' : 'events'}
        </span>
      </div>

      <ol className="relative pl-7 space-y-5 before:absolute before:left-[11px] before:top-2 before:bottom-2 before:w-px before:bg-[var(--ll-border-strong)]">
        {ordered.map((event, idx) => {
          const isLatest = idx === 0;
          const visual = getEventIcon(event, isLatest, currentStatus);
          const Icon = visual.icon;

          return (
            <li key={event.id} className="relative">
              <span
                className={`absolute -left-7 top-0.5 w-6 h-6 rounded-full border flex items-center justify-center ${visual.tone}`}
                aria-hidden="true"
              >
                <Icon className="w-3.5 h-3.5" />
              </span>

              <div className="space-y-1">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                  <p className="text-[13.5px] font-semibold text-[var(--ll-ink)]">
                    {event.action}
                  </p>
                  <time className="text-[12px] text-[var(--ll-ink-subtle)] tabular-nums">
                    {formatDateTime(event.timestamp)}
                  </time>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 text-[12.5px] text-[var(--ll-ink-muted)]">
                  <span className="font-medium text-[var(--ll-ink)]">{event.actorName}</span>
                  <span aria-hidden="true">·</span>
                  <span className="capitalize">
                    {event.actorRole === 'campus_admin'
                      ? 'Campus custodian'
                      : event.actorRole}
                  </span>
                </div>

                {event.notes && (
                  <p className="text-[13px] text-[var(--ll-ink-muted)] bg-[var(--ll-bg)] px-3.5 py-2.5 rounded-xl border border-[var(--ll-border)] mt-1.5 leading-relaxed whitespace-pre-line">
                    {event.notes}
                  </p>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
};
