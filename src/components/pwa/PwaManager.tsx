'use client';

import React, { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { Download, Share, X, RefreshCw, WifiOff, Wifi } from 'lucide-react';
import { LostLinkLogo } from '@/components/brand/LostLinkLogo';
import { invalidateSyncTags } from '@/lib/sync/clientSync';

const INSTALL_SUPPRESSED_PREFIXES = [
  '/login',
  '/register',
  '/auth/',
  '/onboarding',
  '/report/',
  '/messages',
  '/college-admin',
  '/platform-admin',
];

const NO_BOTTOM_NAV_PREFIXES = [
  '/login',
  '/register',
  '/auth/',
  '/onboarding',
  '/college-admin',
  '/platform-admin',
];

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const DISMISS_KEY = 'lostlink_pwa_prompt_dismissed_v1';

const FORM_ROUTE_PREFIXES = ['/report/', '/register', '/auth/', '/onboarding/'];

/**
 * Returns true when the user is actively editing a form, inside a reporting/auth wizard,
 * or has an open dialog — preventing disruptive mid-form Service Worker reloads.
 */
export function isFormInteractionActive(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;

  const active = document.activeElement as HTMLElement | null;
  if (
    active &&
    (active.tagName === 'INPUT' ||
      active.tagName === 'TEXTAREA' ||
      active.tagName === 'SELECT' ||
      active.isContentEditable)
  ) {
    return true;
  }

  if (document.querySelector('[role="dialog"]')) {
    return true;
  }

  const pathname = window.location.pathname || '';
  if (FORM_ROUTE_PREFIXES.some((prefix) => pathname.startsWith(prefix))) {
    return true;
  }

  const inputs = Array.from(
    document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
      'input:not([type="hidden"]):not([type="search"]):not([type="checkbox"]):not([type="radio"]), textarea'
    )
  );
  return inputs.some((el) => el.value.trim().length > 0);
}

/**
 * Registers the privacy-safe service worker, handles form-safe update prompts,
 * shows offline/reconnect status with automatic server-state sync on reconnect,
 * and surfaces honest Add-to-Home-Screen guidance on supported browsers.
 */
export const PwaManager: React.FC = () => {
  const pathname = usePathname() || '/';
  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [showIosGuide, setShowIosGuide] = useState(false);
  const [dismissed, setDismissed] = useState(true);
  const [updateWaiting, setUpdateWaiting] = useState<ServiceWorker | null>(null);
  const [deferredReloadNotice, setDeferredReloadNotice] = useState(false);
  const [isOffline, setIsOffline] = useState(false);
  const [reconnectedBanner, setReconnectedBanner] = useState(false);

  const userRequestedUpdateRef = useRef(false);
  const wasOfflineRef = useRef(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const alreadyDismissed = window.localStorage.getItem(DISMISS_KEY) === 'true';
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true;

    setDismissed(alreadyDismissed || isStandalone);

    const initialOffline = navigator.onLine === false;
    setIsOffline(initialOffline);
    wasOfflineRef.current = initialOffline;

    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    const handleOffline = () => {
      wasOfflineRef.current = true;
      setIsOffline(true);
      setReconnectedBanner(false);
      if (reconnectTimer) clearTimeout(reconnectTimer);
    };

    const handleOnline = () => {
      setIsOffline(false);
      if (wasOfflineRef.current) {
        wasOfflineRef.current = false;
        setReconnectedBanner(true);
        invalidateSyncTags(
          ['auth', 'membership', 'items', 'matches', 'claims', 'messages', 'notifications', 'profile'],
          { broadcast: false }
        );
        if (reconnectTimer) clearTimeout(reconnectTimer);
        reconnectTimer = setTimeout(() => {
          setReconnectedBanner(false);
        }, 4500);
      }
    };

    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);

    // 1. Register Service Worker safely with form-safe update lifecycle (never reloads mid-form)
    let onControllerChange: (() => void) | null = null;
    if ('serviceWorker' in navigator && process.env.NODE_ENV === 'production') {
      const hadController = Boolean(navigator.serviceWorker.controller);
      let reloading = false;
      onControllerChange = () => {
        if (!hadController || reloading) return;
        if (userRequestedUpdateRef.current) {
          reloading = true;
          window.location.reload();
          return;
        }
        if (isFormInteractionActive()) {
          setDeferredReloadNotice(true);
          return;
        }
        setDeferredReloadNotice(true);
      };
      navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);

      navigator.serviceWorker
        .register('/sw.js', { scope: '/', updateViaCache: 'none' })
        .then((registration) => {
          void registration.update().catch(() => {});
          if (registration.waiting) {
            setUpdateWaiting(registration.waiting);
          }
          registration.addEventListener('updatefound', () => {
            const nextWorker = registration.installing;
            if (!nextWorker) return;
            nextWorker.addEventListener('statechange', () => {
              if (nextWorker.state === 'installed' && navigator.serviceWorker.controller) {
                setUpdateWaiting(nextWorker);
              }
            });
          });
        })
        .catch(() => {
          // Graceful fallback if SW registration is blocked in private mode
        });
    }

    // 2. Capture browser install prompt on supported Chromium browsers
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallEvent(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);

    // 3. Detect iOS/iPadOS Safari when not already launched from Home Screen
    const ua = window.navigator.userAgent;
    const isIos = /iPhone|iPad|iPod/i.test(ua);
    const isSafari = /Safari/i.test(ua) && !/CriOS|FxiOS|EdgiOS/i.test(ua);
    if (isIos && isSafari && !isStandalone && !alreadyDismissed) {
      setShowIosGuide(true);
    }

    return () => {
      if (reconnectTimer) clearTimeout(reconnectTimer);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      if (onControllerChange && 'serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange);
      }
    };
  }, []);

  const handleDismiss = () => {
    setDismissed(true);
    setShowIosGuide(false);
    try {
      window.localStorage.setItem(DISMISS_KEY, 'true');
    } catch {
      // Ignore storage errors
    }
  };

  const handleInstall = async () => {
    if (!installEvent) return;
    await installEvent.prompt();
    const choice = await installEvent.userChoice;
    if (choice.outcome === 'accepted') {
      setInstallEvent(null);
      handleDismiss();
    }
  };

  const handleApplyUpdate = () => {
    userRequestedUpdateRef.current = true;
    if (updateWaiting) {
      updateWaiting.postMessage({ type: 'SKIP_WAITING' });
      setUpdateWaiting(null);
      return;
    }
    window.location.reload();
  };

  const suppressInstallPrompt = INSTALL_SUPPRESSED_PREFIXES.some((p) => pathname.startsWith(p));
  const hasBottomNavOffset =
    pathname !== '/' && !NO_BOTTOM_NAV_PREFIXES.some((p) => pathname.startsWith(p));
  const bottomOffsetClass = hasBottomNavOffset
    ? 'bottom-[calc(5rem+env(safe-area-inset-bottom,0px))] md:bottom-4'
    : 'bottom-[calc(1rem+env(safe-area-inset-bottom,0px))] md:bottom-4';

  if (isOffline) {
    return (
      <div
        role="status"
        aria-live="polite"
        data-testid="pwa-offline-banner"
        className={`fixed ${bottomOffsetClass} left-4 right-4 md:left-auto md:right-4 z-50 md:max-w-sm rounded-2xl border border-[var(--ll-warning-border)] bg-[var(--ll-surface-elevated)] shadow-card px-4 py-3 flex items-center gap-3`}
      >
        <div className="w-9 h-9 rounded-xl bg-[var(--ll-warning-bg)] text-[var(--ll-warning)] flex items-center justify-center shrink-0">
          <WifiOff className="w-4 h-4" aria-hidden="true" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-semibold text-[var(--ll-ink)]">You are offline</p>
          <p className="text-[12.5px] text-[var(--ll-ink-muted)] leading-snug">
            Report drafts stay saved on this device until you reconnect.
          </p>
        </div>
      </div>
    );
  }

  if (reconnectedBanner) {
    return (
      <div
        role="status"
        aria-live="polite"
        data-testid="pwa-online-banner"
        className={`fixed ${bottomOffsetClass} left-4 right-4 md:left-auto md:right-4 z-50 md:max-w-sm rounded-2xl border border-[var(--ll-success-border)] bg-[var(--ll-surface-elevated)] shadow-card px-4 py-3 flex items-center gap-3`}
      >
        <div className="w-9 h-9 rounded-xl bg-[var(--ll-success-bg)] text-[var(--ll-success)] flex items-center justify-center shrink-0">
          <Wifi className="w-4 h-4" aria-hidden="true" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-semibold text-[var(--ll-ink)]">Back online</p>
          <p className="text-[12.5px] text-[var(--ll-ink-muted)] leading-snug">
            Syncing the latest campus reports and messages.
          </p>
        </div>
      </div>
    );
  }

  if (updateWaiting || deferredReloadNotice) {
    const formBusy = isFormInteractionActive();
    return (
      <div
        role="status"
        aria-live="polite"
        data-testid="pwa-update-banner"
        className={`fixed ${bottomOffsetClass} left-4 right-4 md:left-auto md:right-4 z-50 md:max-w-sm rounded-2xl border border-[var(--ll-border-strong)] bg-[var(--ll-surface-elevated)] shadow-card p-3.5 flex items-center gap-3`}
      >
        <div className="w-9 h-9 rounded-xl bg-[var(--ll-info-bg)] text-[#163D30] dark:text-[#DAF69A] flex items-center justify-center shrink-0">
          <RefreshCw className="w-4 h-4" aria-hidden="true" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-semibold text-[var(--ll-ink)]">Update ready</p>
          <p className="text-[12.5px] text-[var(--ll-ink-muted)] leading-snug">
            {formBusy
              ? 'Finish your current form first, then reload whenever ready.'
              : 'A newer version of LostLink is ready to load.'}
          </p>
        </div>
        <button
          type="button"
          onClick={handleApplyUpdate}
          className="min-h-[44px] px-3.5 rounded-xl bg-[#163D30] hover:bg-[#102F25] dark:bg-[#DAF69A] dark:hover:bg-[#C8EC79] text-white dark:text-[#102F25] text-[13px] font-semibold shrink-0 transition-colors"
        >
          Reload
        </button>
      </div>
    );
  }

  if (dismissed || suppressInstallPrompt || (!installEvent && !showIosGuide)) {
    return null;
  }

  return (
    <div
      role="region"
      aria-label="Add LostLink to Home Screen"
      className={`fixed ${bottomOffsetClass} left-4 right-4 md:left-auto md:right-4 z-40 md:max-w-sm rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface-elevated)] shadow-card p-4 flex items-start gap-3`}
    >
      <div className="shrink-0 mt-0.5">
        <LostLinkLogo variant="mark" size="sm" />
      </div>
      <div className="flex-1 min-w-0 space-y-1.5">
        <p className="text-[13.5px] font-bold text-[var(--ll-ink)]">
          Add LostLink to your Home Screen
        </p>
        {installEvent ? (
          <>
            <p className="text-[12.5px] text-[var(--ll-ink-muted)] leading-relaxed">
              Launch the LostLink web app in full screen for faster reporting across campus.
            </p>
            <div className="pt-1 flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleInstall()}
                className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3.5 rounded-xl bg-[#163D30] hover:bg-[#102F25] dark:bg-[#DAF69A] dark:hover:bg-[#C8EC79] text-white dark:text-[#102F25] text-[13px] font-semibold transition-colors"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                Install web app
              </button>
              <button
                type="button"
                onClick={handleDismiss}
                className="min-h-[44px] px-3 rounded-xl text-[13px] font-medium text-[var(--ll-ink-muted)] hover:text-[var(--ll-ink)] hover:bg-[var(--ll-surface-subtle)] transition-colors"
              >
                Not now
              </button>
            </div>
          </>
        ) : (
          <p className="text-[12.5px] text-[var(--ll-ink-muted)] leading-relaxed">
            In Safari, tap <Share className="inline w-3.5 h-3.5 mx-0.5 text-[#163D30] dark:text-[#DAF69A]" aria-hidden="true" />{' '}
            <strong className="text-[var(--ll-ink)]">Share</strong> and choose{' '}
            <strong className="text-[var(--ll-ink)]">Add to Home Screen</strong> for full-screen campus access and iOS web notifications.
          </p>
        )}
      </div>
      <button
        type="button"
        onClick={handleDismiss}
        aria-label="Dismiss home screen guide"
        className="h-11 w-11 -mr-1.5 -mt-1.5 rounded-xl flex items-center justify-center text-[var(--ll-ink-muted)] hover:text-[var(--ll-ink)] hover:bg-[var(--ll-surface-subtle)] transition-colors shrink-0"
      >
        <X className="w-4 h-4" aria-hidden="true" />
      </button>
    </div>
  );
};
