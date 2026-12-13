'use client';

import React, { useEffect, useState } from 'react';
import { Download, Share, X, RefreshCw } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const DISMISS_KEY = 'lostlink_pwa_prompt_dismissed_v1';

/**
 * Registers the privacy-safe service worker, surfaces update notifications,
 * and shows install prompts ONLY on supported browsers (Android/Desktop Chrome/Edge
 * via beforeinstallprompt, or iOS Safari Add-to-Home-Screen guidance).
 */
export const PwaManager: React.FC = () => {
  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [showIosGuide, setShowIosGuide] = useState(false);
  const [dismissed, setDismissed] = useState(true);
  const [updateWaiting, setUpdateWaiting] = useState<ServiceWorker | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const alreadyDismissed = window.localStorage.getItem(DISMISS_KEY) === 'true';
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true;

    setDismissed(alreadyDismissed || isStandalone);

    // 1. Register Service Worker safely with feature detection & active update check.
    // Only reload on controllerchange when upgrading from a previous active controller —
    // never reload on initial first-visit service worker claim (which would interrupt navigation or forms).
    let onControllerChange: (() => void) | null = null;
    if ('serviceWorker' in navigator && process.env.NODE_ENV === 'production') {
      const hadController = Boolean(navigator.serviceWorker.controller);
      let reloading = false;
      onControllerChange = () => {
        if (!hadController || reloading) return;
        reloading = true;
        window.location.reload();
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

    // 2. Capture native install prompt on supported Chromium browsers
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallEvent(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);

    // 3. Detect iOS Safari (iPhone/iPad) when not already installed
    const ua = window.navigator.userAgent;
    const isIos = /iPhone|iPad|iPod/i.test(ua);
    const isSafari = /Safari/i.test(ua) && !/CriOS|FxiOS|EdgiOS/i.test(ua);
    if (isIos && isSafari && !isStandalone && !alreadyDismissed) {
      setShowIosGuide(true);
    }

    return () => {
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
    if (!updateWaiting) return;
    updateWaiting.postMessage({ type: 'SKIP_WAITING' });
    window.location.reload();
  };

  if (updateWaiting) {
    return (
      <div
        role="status"
        className="fixed bottom-20 md:bottom-4 right-4 z-50 max-w-sm rounded-xl border border-brandBlue-200 dark:border-brandBlue-800 bg-white dark:bg-slate-900 shadow-md p-3.5 flex items-center gap-3"
      >
        <RefreshCw className="w-4 h-4 text-brandBlue-600 shrink-0" />
        <p className="text-xs text-slate-700 dark:text-slate-200 flex-1">
          A newer version of LostLink is ready.
        </p>
        <button
          type="button"
          onClick={handleApplyUpdate}
          className="px-3 py-1.5 rounded-lg bg-brandBlue-600 hover:bg-brandBlue-700 text-white text-xs font-semibold shrink-0"
        >
          Refresh
        </button>
      </div>
    );
  }

  if (dismissed || (!installEvent && !showIosGuide)) {
    return null;
  }

  return (
    <div
      role="region"
      aria-label="Install LostLink app"
      className="fixed bottom-20 md:bottom-4 right-4 left-4 md:left-auto z-40 max-w-sm rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-md p-4 flex items-start gap-3"
    >
      <div className="w-9 h-9 rounded-lg bg-brandBlue-600 text-white flex items-center justify-center font-display font-bold text-sm shrink-0">
        L
      </div>
      <div className="flex-1 min-w-0 space-y-1.5">
        <p className="text-xs font-semibold text-slate-900 dark:text-white">
          Install LostLink on your device
        </p>
        {installEvent ? (
          <>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Add LostLink to your home screen for quick one-tap access on campus.
            </p>
            <div className="pt-1 flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleInstall()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-brandBlue-600 hover:bg-brandBlue-700 text-white text-xs font-semibold"
              >
                <Download className="w-3.5 h-3.5" />
                Install App
              </button>
              <button
                type="button"
                onClick={handleDismiss}
                className="px-2.5 py-1.5 rounded-lg text-xs text-slate-500 hover:text-slate-700 dark:hover:text-slate-300"
              >
                Not now
              </button>
            </div>
          </>
        ) : (
          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            In Safari, tap the <Share className="inline w-3.5 h-3.5 mx-0.5 text-brandBlue-600" />{' '}
            <strong>Share</strong> button and choose <strong>Add to Home Screen</strong>.
          </p>
        )}
      </div>
      <button
        type="button"
        onClick={handleDismiss}
        aria-label="Dismiss install guide"
        className="p-1 rounded-md text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
};
