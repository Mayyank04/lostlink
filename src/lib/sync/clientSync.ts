'use client';

/**
 * LostLink Client Sync & Privacy-Safe Ephemeral Query Coordinator
 *
 * Security & privacy invariants:
 * - Stores transient GET responses strictly in RAM (never localStorage, sessionStorage,
 *   IndexedDB, or shared Service Worker CacheStorage).
 * - Scopes every cached entry and in-flight request to the active authenticated userId.
 * - Immediately purges all user-scoped memory, sessionStorage, report drafts, and SW caches
 *   on logout or user/account switch, and broadcasts logout across open tabs.
 */

export type SyncResourceTag =
  | 'auth'
  | 'membership'
  | 'items'
  | 'matches'
  | 'claims'
  | 'messages'
  | 'notifications'
  | 'profile';

interface CacheEntry {
  data: unknown;
  expiresAt: number;
  tags: Set<SyncResourceTag>;
  userId: string | null;
}

type SyncChannelPayload =
  | { type: 'INVALIDATE'; tags: SyncResourceTag[]; userId: string | null; ts: number }
  | { type: 'AUTH_LOGOUT'; ts: number };

const BROADCAST_CHANNEL_NAME = 'lostlink_sync_v3';
const SYNC_EVENT_NAME = 'll:sync-invalidate';
const COUNTS_EVENT_NAME = 'll:counts-updated';
const LOGOUT_EVENT_NAME = 'll:auth-logout';
const SESSION_EXPIRED_EVENT_NAME = 'll:session-expired';
const SESSION_UID_KEY = 'lostlink_session_uid';

const PRESERVED_LOCAL_KEYS = new Set([
  'lostlink_theme',
  'lostlink_pwa_prompt_dismissed_v1',
]);

const USER_SCOPED_LOCAL_PREFIXES = [
  'lostlink_report_draft_',
  'lostlink_active_user_id',
  'lostlink_active_college_id',
  'lostlink_reports_',
  'lostlink_claims_',
  'lostlink_conversations_',
  'lostlink_messages_',
  'lostlink_notifications_',
];

let currentScopeUserId: string | null = null;
const memoryCache = new Map<string, CacheEntry>();
const inflightRequests = new Map<string, Promise<unknown>>();
let broadcastChannel: BroadcastChannel | null = null;

function getChannel(): BroadcastChannel | null {
  if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') {
    return null;
  }
  if (!broadcastChannel) {
    try {
      broadcastChannel = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
    } catch {
      return null;
    }
  }
  return broadcastChannel;
}

function scopedKey(key: string): string {
  return `${currentScopeUserId ?? 'anon'}::${key}`;
}

export function getSyncUserScope(): string | null {
  return currentScopeUserId;
}

function purgeSensitiveBrowserStorage(options?: { onlyUserId?: string | null }): void {
  if (typeof window === 'undefined') return;

  const onlyUserId = options?.onlyUserId;
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (!key || PRESERVED_LOCAL_KEYS.has(key)) continue;

      if (onlyUserId) {
        if (key.startsWith(`lostlink_report_draft_`) && key.includes(`_${onlyUserId}_`)) {
          keysToRemove.push(key);
        }
      } else if (USER_SCOPED_LOCAL_PREFIXES.some((prefix) => key.startsWith(prefix))) {
        keysToRemove.push(key);
      }
    }
    for (const key of keysToRemove) {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage access errors in restricted private browsing
  }

  try {
    const sessionKeys: string[] = [];
    for (let i = 0; i < window.sessionStorage.length; i += 1) {
      const key = window.sessionStorage.key(i);
      if (key && key.startsWith('lostlink_')) {
        sessionKeys.push(key);
      }
    }
    for (const key of sessionKeys) {
      window.sessionStorage.removeItem(key);
    }
  } catch {
    // Ignore sessionStorage restrictions
  }
}

function requestServiceWorkerCachePurge(): void {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
  try {
    navigator.serviceWorker.controller?.postMessage({ type: 'CLEAR_USER_CACHE' });
  } catch {
    // Non-blocking
  }
  try {
    void navigator.serviceWorker.ready
      .then((reg) => {
        reg.active?.postMessage({ type: 'CLEAR_USER_CACHE' });
      })
      .catch(() => {});
  } catch {
    // Non-blocking
  }
}

/**
 * Sets the active user scope for the in-memory query cache.
 * Switching from one authenticated user to another automatically purges
 * memory caches, previous-user drafts, and service worker user caches.
 */
export function setSyncUserScope(nextUserId: string | null): void {
  const normalized = nextUserId || null;

  if (typeof window !== 'undefined' && normalized) {
    try {
      const storedUid = window.sessionStorage.getItem(SESSION_UID_KEY);
      if (storedUid && storedUid !== normalized) {
        memoryCache.clear();
        inflightRequests.clear();
        purgeSensitiveBrowserStorage({ onlyUserId: storedUid });
        requestServiceWorkerCachePurge();
      }
      window.sessionStorage.setItem(SESSION_UID_KEY, normalized);
    } catch {
      // Ignore sessionStorage restrictions
    }
  }

  if (normalized !== currentScopeUserId) {
    const previous = currentScopeUserId;
    memoryCache.clear();
    inflightRequests.clear();
    currentScopeUserId = normalized;
    if (previous && previous !== normalized) {
      purgeSensitiveBrowserStorage({ onlyUserId: previous });
      requestServiceWorkerCachePurge();
    }
  }
}

/**
 * Coalesces identical concurrent GET requests and caches non-failed results in RAM
 * for a brief TTL while respecting active user isolation.
 */
export async function dedupedFetch<T>(
  key: string,
  fetcher: () => Promise<T>,
  options?: {
    ttlMs?: number;
    tags?: SyncResourceTag[];
    forceRefresh?: boolean;
  }
): Promise<T> {
  const ttlMs = options?.ttlMs ?? 3000;
  const fullKey = scopedKey(key);
  const scopeAtStart = currentScopeUserId;

  if (!options?.forceRefresh && ttlMs > 0) {
    const cached = memoryCache.get(fullKey);
    if (cached && cached.userId === scopeAtStart && cached.expiresAt > Date.now()) {
      return cached.data as T;
    }
  }

  const existingInflight = inflightRequests.get(fullKey);
  if (existingInflight && !options?.forceRefresh) {
    return existingInflight as Promise<T>;
  }

  const promise = (async () => {
    const data = await fetcher();
    // Only store if scope did not change mid-request (prevents cross-user leakage on fast logout/switch)
    if (ttlMs > 0 && currentScopeUserId === scopeAtStart) {
      memoryCache.set(fullKey, {
        data,
        expiresAt: Date.now() + ttlMs,
        tags: new Set(options?.tags ?? []),
        userId: scopeAtStart,
      });
    }
    return data;
  })();

  inflightRequests.set(fullKey, promise);
  const clearInflight = () => {
    if (inflightRequests.get(fullKey) === promise) {
      inflightRequests.delete(fullKey);
    }
  };
  // Use then(clear, clear) rather than detached finally() so rejections never trigger unhandledrejection
  promise.then(clearInflight, clearInflight);
  return promise;
}

export function evictSyncTags(tags: SyncResourceTag[]): void {
  if (!tags.length) return;
  const tagSet = new Set(tags);
  for (const [key, entry] of memoryCache.entries()) {
    for (const tag of tagSet) {
      if (entry.tags.has(tag)) {
        memoryCache.delete(key);
        break;
      }
    }
  }
}

/**
 * Invalidates matching in-memory cache entries and notifies both this tab and
 * sibling tabs (via BroadcastChannel) so mounted views revalidate silently.
 */
export function invalidateSyncTags(
  tags: SyncResourceTag[],
  options?: { broadcast?: boolean }
): void {
  if (!tags.length) return;
  evictSyncTags(tags);

  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent(SYNC_EVENT_NAME, {
        detail: { tags, ts: Date.now() },
      })
    );
    if (tags.includes('messages') || tags.includes('notifications')) {
      window.dispatchEvent(new CustomEvent(COUNTS_EVENT_NAME));
    }
  }

  if (options?.broadcast !== false) {
    const ch = getChannel();
    if (ch) {
      try {
        const payload: SyncChannelPayload = {
          type: 'INVALIDATE',
          tags,
          userId: currentScopeUserId,
          ts: Date.now(),
        };
        ch.postMessage(payload);
      } catch {
        // Ignore closed channel errors
      }
    }
  }
}

/**
 * Clears every user-scoped cache, draft, session marker, and SW cache on logout.
 * Preserves non-sensitive device display preferences (theme, PWA prompt dismissal).
 */
export function purgeAllClientUserState(options?: { broadcastLogout?: boolean }): void {
  memoryCache.clear();
  inflightRequests.clear();
  currentScopeUserId = null;

  purgeSensitiveBrowserStorage();
  requestServiceWorkerCachePurge();

  if (options?.broadcastLogout) {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(LOGOUT_EVENT_NAME));
    }
    const ch = getChannel();
    if (ch) {
      try {
        const payload: SyncChannelPayload = {
          type: 'AUTH_LOGOUT',
          ts: Date.now(),
        };
        ch.postMessage(payload);
      } catch {
        // Ignore channel errors
      }
    }
  }
}

/**
 * Clears volatile query state after a server session expires or is revoked, while leaving
 * unsaved local form drafts intact so the user can sign back in without data loss.
 */
export function notifySessionExpired(): void {
  memoryCache.clear();
  inflightRequests.clear();
  currentScopeUserId = null;

  if (typeof window !== 'undefined') {
    try {
      window.sessionStorage.removeItem(SESSION_UID_KEY);
    } catch {
      // Ignore sessionStorage restrictions
    }
    requestServiceWorkerCachePurge();
    window.dispatchEvent(new CustomEvent(SESSION_EXPIRED_EVENT_NAME));
  }
}

/**
 * Subscribes to intra-tab and cross-tab sync invalidations and logout broadcasts.
 */
export function subscribeSyncEvents(handlers: {
  onInvalidate?: (tags: SyncResourceTag[]) => void;
  onLogout?: () => void;
  onSessionExpired?: () => void;
}): () => void {
  if (typeof window === 'undefined') {
    return () => {};
  }

  const handleLocalInvalidate = (event: Event) => {
    const detail = (event as CustomEvent<{ tags?: SyncResourceTag[] }>).detail;
    if (Array.isArray(detail?.tags) && detail.tags.length > 0) {
      handlers.onInvalidate?.(detail.tags);
    }
  };

  const handleLocalLogout = () => {
    handlers.onLogout?.();
  };

  const handleSessionExpired = () => {
    handlers.onSessionExpired?.();
  };

  window.addEventListener(SYNC_EVENT_NAME, handleLocalInvalidate);
  window.addEventListener(LOGOUT_EVENT_NAME, handleLocalLogout);
  window.addEventListener(SESSION_EXPIRED_EVENT_NAME, handleSessionExpired);

  let localChannel: BroadcastChannel | null = null;
  const handleChannelMessage = (event: MessageEvent<SyncChannelPayload>) => {
    const msg = event.data;
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'INVALIDATE' && Array.isArray(msg.tags)) {
      evictSyncTags(msg.tags);
      handlers.onInvalidate?.(msg.tags);
      if (msg.tags.includes('messages') || msg.tags.includes('notifications')) {
        window.dispatchEvent(new CustomEvent(COUNTS_EVENT_NAME));
      }
    } else if (msg.type === 'AUTH_LOGOUT') {
      memoryCache.clear();
      inflightRequests.clear();
      currentScopeUserId = null;
      purgeSensitiveBrowserStorage();
      handlers.onLogout?.();
    }
  };

  if (typeof BroadcastChannel !== 'undefined') {
    try {
      localChannel = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
      localChannel.addEventListener('message', handleChannelMessage);
    } catch {
      localChannel = null;
    }
  }

  return () => {
    window.removeEventListener(SYNC_EVENT_NAME, handleLocalInvalidate);
    window.removeEventListener(LOGOUT_EVENT_NAME, handleLocalLogout);
    window.removeEventListener(SESSION_EXPIRED_EVENT_NAME, handleSessionExpired);
    if (localChannel) {
      localChannel.removeEventListener('message', handleChannelMessage);
      try {
        localChannel.close();
      } catch {
        // Ignore close errors
      }
    }
  };
}

/**
 * Test-only inspection helper to verify memory cache counts deterministically.
 */
export function getSyncCacheStats(): { entries: number; inflight: number; userId: string | null } {
  return {
    entries: memoryCache.size,
    inflight: inflightRequests.size,
    userId: currentScopeUserId,
  };
}
