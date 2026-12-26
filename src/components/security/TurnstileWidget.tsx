'use client';

import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle } from 'lucide-react';

declare global {
  interface Window {
    turnstile?: {
      render: (
        container: HTMLElement,
        options: {
          sitekey: string;
          action?: string;
          callback: (token: string) => void;
          'expired-callback'?: () => void;
          'error-callback'?: () => void;
          theme?: 'light' | 'dark' | 'auto';
        }
      ) => string;
      reset: (widgetId?: string) => void;
      remove: (widgetId: string) => void;
    };
  }
}

interface TurnstileWidgetProps {
  onVerify: (token: string) => void;
  onExpire?: () => void;
  action?: string;
  resetNonce?: number;
  className?: string;
}

const TURNSTILE_SCRIPT_ID = 'cf-turnstile-script';

/**
 * Lightweight Cloudflare Turnstile bot-protection widget.
 * Renders nothing when NEXT_PUBLIC_TURNSTILE_SITE_KEY is not configured.
 * Supports explicit action tagging, expired-token notice, and programmatic reset via `resetNonce`.
 */
export const TurnstileWidget: React.FC<TurnstileWidgetProps> = ({
  onVerify,
  onExpire,
  action,
  resetNonce = 0,
  className = '',
}) => {
  const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const widgetIdRef = useRef<string | null>(null);
  const [statusNote, setStatusNote] = useState<string | null>(null);

  useEffect(() => {
    if (!siteKey || !containerRef.current) return;

    let cancelled = false;

    const mountWidget = () => {
      if (cancelled || !containerRef.current || !window.turnstile) return;
      if (widgetIdRef.current) {
        try {
          window.turnstile.remove(widgetIdRef.current);
        } catch {
          // Ignore cleanup errors
        }
      }
      widgetIdRef.current = window.turnstile.render(containerRef.current, {
        sitekey: siteKey,
        ...(action ? { action } : {}),
        theme: 'auto',
        callback: (token) => {
          setStatusNote(null);
          onVerify(token);
        },
        'expired-callback': () => {
          setStatusNote('Verification expired — please complete the check again.');
          onVerify('');
          onExpire?.();
        },
        'error-callback': () => {
          setStatusNote('Human verification widget could not load. Refresh the page and retry.');
          onVerify('');
        },
      });
    };

    if (window.turnstile) {
      mountWidget();
    } else {
      let script = document.getElementById(TURNSTILE_SCRIPT_ID) as HTMLScriptElement | null;
      if (!script) {
        script = document.createElement('script');
        script.id = TURNSTILE_SCRIPT_ID;
        script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
        script.async = true;
        script.defer = true;
        document.head.appendChild(script);
      }
      script.addEventListener('load', mountWidget);
      return () => {
        cancelled = true;
        script?.removeEventListener('load', mountWidget);
      };
    }

    return () => {
      cancelled = true;
      if (widgetIdRef.current && window.turnstile) {
        try {
          window.turnstile.remove(widgetIdRef.current);
        } catch {
          // Ignore unmount cleanup errors
        }
        widgetIdRef.current = null;
      }
    };
  }, [siteKey, action, onVerify, onExpire]);

  useEffect(() => {
    if (resetNonce > 0 && widgetIdRef.current && window.turnstile) {
      try {
        window.turnstile.reset(widgetIdRef.current);
        onVerify('');
      } catch {
        // Ignore reset failure
      }
    }
  }, [resetNonce, onVerify]);

  if (!siteKey) return null;

  return (
    <div className={`space-y-1.5 ${className}`}>
      <div className="flex justify-center py-1">
        <div ref={containerRef} aria-label="Human verification check" />
      </div>
      {statusNote && (
        <p className="flex items-center justify-center gap-1.5 text-[12px] text-[var(--ll-warning)]">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>{statusNote}</span>
        </p>
      )}
    </div>
  );
};
