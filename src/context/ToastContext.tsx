'use client';

import React, { createContext, useContext, useState, useCallback, useRef } from 'react';
import { CheckCircle2, AlertCircle, Info, AlertTriangle, X } from 'lucide-react';

export type ToastType = 'success' | 'error' | 'info' | 'warning';

export interface Toast {
  id: string;
  type: ToastType;
  title: string;
  message?: string;
  duration?: number;
}

interface ToastContextType {
  toasts: Toast[];
  showToast: (type: ToastType, title: string, message?: string, duration?: number) => void;
  removeToast: (id: string) => void;
  success: (title: string, message?: string) => void;
  error: (title: string, message?: string) => void;
  info: (title: string, message?: string) => void;
  warning: (title: string, message?: string) => void;
}

const ToastContext = createContext<ToastContextType | undefined>(undefined);

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const recentToastsRef = useRef<Map<string, number>>(new Map());
  const timersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const removeToast = useCallback((id: string) => {
    const existingTimer = timersRef.current.get(id);
    if (existingTimer) {
      clearTimeout(existingTimer);
      timersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const scheduleDismiss = useCallback(
    (id: string, duration: number) => {
      if (duration <= 0) return;
      const existingTimer = timersRef.current.get(id);
      if (existingTimer) clearTimeout(existingTimer);
      const timer = setTimeout(() => {
        removeToast(id);
      }, duration);
      timersRef.current.set(id, timer);
    },
    [removeToast]
  );

  const pauseDismiss = useCallback((id: string) => {
    const existingTimer = timersRef.current.get(id);
    if (existingTimer) {
      clearTimeout(existingTimer);
      timersRef.current.delete(id);
    }
  }, []);

  const showToast = useCallback(
    (type: ToastType, title: string, message?: string, duration = 4500) => {
      const now = Date.now();
      const dedupKey = `${type}:${title}:${message || ''}`;
      const lastShown = recentToastsRef.current.get(dedupKey) || 0;

      // Deduplicate identical toasts within a 2.5-second cooldown window
      if (now - lastShown < 2500) {
        return;
      }
      recentToastsRef.current.set(dedupKey, now);

      if (recentToastsRef.current.size > 50) {
        for (const [key, timestamp] of recentToastsRef.current.entries()) {
          if (now - timestamp > 10000) {
            recentToastsRef.current.delete(key);
          }
        }
      }

      const id = `toast-${now}-${Math.random().toString(36).substring(2, 6)}`;
      const newToast: Toast = { id, type, title, message, duration };

      setToasts((prev) => {
        if (prev.some((t) => t.type === type && t.title === title && t.message === message)) {
          return prev;
        }
        return [...prev.slice(-3), newToast];
      });

      scheduleDismiss(id, duration);
    },
    [scheduleDismiss]
  );

  const success = useCallback(
    (title: string, message?: string) => showToast('success', title, message),
    [showToast]
  );
  const error = useCallback(
    (title: string, message?: string) => showToast('error', title, message),
    [showToast]
  );
  const info = useCallback(
    (title: string, message?: string) => showToast('info', title, message),
    [showToast]
  );
  const warning = useCallback(
    (title: string, message?: string) => showToast('warning', title, message),
    [showToast]
  );

  return (
    <ToastContext.Provider
      value={{ toasts, showToast, removeToast, success, error, info, warning }}
    >
      {children}
      {/* Toast container positioned safely above mobile bottom navigation */}
      <div
        aria-live="polite"
        className="fixed bottom-20 md:bottom-5 right-0 sm:right-5 z-50 flex flex-col gap-2.5 max-w-md w-full pointer-events-none px-4 sm:px-0"
      >
        {toasts.map((toast) => {
          const config = {
            success: {
              icon: <CheckCircle2 className="w-4 h-4 text-[var(--ll-success)] shrink-0" aria-hidden="true" />,
              iconWrap: 'bg-[var(--ll-success-bg)] border-[var(--ll-success-border)]',
            },
            error: {
              icon: <AlertCircle className="w-4 h-4 text-[var(--ll-danger)] shrink-0" aria-hidden="true" />,
              iconWrap: 'bg-[var(--ll-danger-bg)] border-[var(--ll-danger-border)]',
            },
            info: {
              icon: <Info className="w-4 h-4 text-[var(--ll-info)] shrink-0" aria-hidden="true" />,
              iconWrap: 'bg-[var(--ll-info-bg)] border-[var(--ll-info-border)]',
            },
            warning: {
              icon: <AlertTriangle className="w-4 h-4 text-[var(--ll-warning)] shrink-0" aria-hidden="true" />,
              iconWrap: 'bg-[var(--ll-warning-bg)] border-[var(--ll-warning-border)]',
            },
          }[toast.type];

          return (
            <div
              key={toast.id}
              role="alert"
              onMouseEnter={() => pauseDismiss(toast.id)}
              onMouseLeave={() => scheduleDismiss(toast.id, toast.duration ?? 4500)}
              className="pointer-events-auto ll-glass-panel flex items-start gap-3 p-3.5 rounded-2xl border shadow-hover transition-all animate-slide-down"
            >
              <div
                className={`w-8 h-8 rounded-xl border flex items-center justify-center shrink-0 mt-0.5 ${config.iconWrap}`}
              >
                {config.icon}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-[14px] font-semibold text-[var(--ll-ink)] leading-snug">
                  {toast.title}
                </p>
                {toast.message && (
                  <p className="text-[13px] text-[var(--ll-ink-muted)] mt-0.5 leading-relaxed">
                    {toast.message}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => removeToast(toast.id)}
                className="h-8 w-8 rounded-lg flex items-center justify-center text-[var(--ll-ink-muted)] hover:text-[var(--ll-ink)] hover:bg-[var(--ll-surface-subtle)] transition-colors shrink-0"
                aria-label="Close notification"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
};

export function useToast() {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error('useToast must be used within a ToastProvider');
  }
  return context;
}
