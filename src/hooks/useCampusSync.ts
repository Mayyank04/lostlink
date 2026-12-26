'use client';

import { useEffect, useRef } from 'react';
import {
  evictSyncTags,
  subscribeSyncEvents,
  type SyncResourceTag,
} from '@/lib/sync/clientSync';

export interface UseCampusSyncOptions {
  tags: SyncResourceTag[];
  onSync: () => void | Promise<void>;
  enabled?: boolean;
  pollIntervalMs?: number;
  pauseWhen?: boolean;
  minFocusGapMs?: number;
}

/**
 * Keeps mounted campus views synchronized across tabs and devices via:
 * 1. Immediate tag-matched invalidation (same-tab & BroadcastChannel cross-tab),
 * 2. Throttled focus / visibilitychange revalidation,
 * 3. Instant network-reconnect revalidation, and
 * 4. Optional visibility-aware background polling (strictly paused while hidden, offline, or modal-open).
 */
export function useCampusSync({
  tags,
  onSync,
  enabled = true,
  pollIntervalMs,
  pauseWhen = false,
  minFocusGapMs = 4000,
}: UseCampusSyncOptions): void {
  const onSyncRef = useRef(onSync);
  onSyncRef.current = onSync;

  const pauseRef = useRef(pauseWhen);
  pauseRef.current = pauseWhen;

  const tagsKey = tags.join(',');
  const lastSyncRef = useRef<number>(Date.now());
  const inFlightRef = useRef<boolean>(false);

  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return;
    const watchedTags = tagsKey.split(',').filter(Boolean) as SyncResourceTag[];
    if (watchedTags.length === 0) return;

    const triggerSync = (options?: { bypassThrottle?: boolean; forceEvict?: boolean }) => {
      if (pauseRef.current || inFlightRef.current) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

      const now = Date.now();
      if (!options?.bypassThrottle && now - lastSyncRef.current < minFocusGapMs) {
        return;
      }

      if (options?.forceEvict) {
        evictSyncTags(watchedTags);
      }

      lastSyncRef.current = now;
      inFlightRef.current = true;
      Promise.resolve(onSyncRef.current()).finally(() => {
        inFlightRef.current = false;
      });
    };

    const unsubscribe = subscribeSyncEvents({
      onInvalidate: (incomingTags) => {
        if (incomingTags.some((tag) => watchedTags.includes(tag))) {
          triggerSync({ bypassThrottle: true, forceEvict: true });
        }
      },
    });

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        triggerSync({ forceEvict: true });
      }
    };

    const handleFocus = () => {
      triggerSync({ forceEvict: true });
    };

    const handleOnline = () => {
      triggerSync({ bypassThrottle: true, forceEvict: true });
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', handleFocus);
    window.addEventListener('online', handleOnline);

    let timer: ReturnType<typeof setInterval> | null = null;
    if (pollIntervalMs && pollIntervalMs >= 5000) {
      timer = setInterval(() => {
        if (document.visibilityState === 'visible') {
          triggerSync({ bypassThrottle: true, forceEvict: true });
        }
      }, pollIntervalMs);
    }

    return () => {
      unsubscribe();
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('online', handleOnline);
      if (timer) clearInterval(timer);
    };
  }, [enabled, tagsKey, pollIntervalMs, minFocusGapMs]);
}
