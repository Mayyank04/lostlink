'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';

export type ThemePreference = 'light' | 'dark' | 'system';
export type ResolvedTheme = 'light' | 'dark';

interface ThemeContextType {
  theme: ResolvedTheme;
  preference: ThemePreference;
  toggleTheme: () => void;
  setTheme: (theme: ThemePreference) => void;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);
const STORAGE_KEY = 'lostlink_theme';
const LIGHT_THEME_COLOR = '#163D30';
const DARK_THEME_COLOR = '#111713';

function resolveSystemTheme(): ResolvedTheme {
  if (typeof window === 'undefined') return 'light';
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function syncThemeColorMeta(resolvedTheme: ResolvedTheme, pref: ThemePreference): void {
  if (typeof document === 'undefined') return;
  const activeColor = resolvedTheme === 'dark' ? DARK_THEME_COLOR : LIGHT_THEME_COLOR;
  const metas = Array.from(document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]'));

  if (metas.length === 0) {
    const meta = document.createElement('meta');
    meta.name = 'theme-color';
    meta.content = activeColor;
    document.head.appendChild(meta);
    return;
  }

  for (const meta of metas) {
    if (pref === 'system') {
      const media = meta.getAttribute('media') || '';
      if (media.includes('dark')) {
        meta.content = DARK_THEME_COLOR;
      } else if (media.includes('light')) {
        meta.content = LIGHT_THEME_COLOR;
      } else {
        meta.content = activeColor;
      }
    } else {
      meta.content = activeColor;
    }
  }
}

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [preference, setPreference] = useState<ThemePreference>('system');
  const [resolved, setResolved] = useState<ResolvedTheme>('light');

  useEffect(() => {
    const saved = window.localStorage.getItem(STORAGE_KEY) as ThemePreference | null;
    const initialPref: ThemePreference =
      saved === 'light' || saved === 'dark' || saved === 'system' ? saved : 'system';
    setPreference(initialPref);

    const apply = (pref: ThemePreference) => {
      const next: ResolvedTheme = pref === 'system' ? resolveSystemTheme() : pref;
      setResolved(next);
      document.documentElement.classList.toggle('dark', next === 'dark');
      syncThemeColorMeta(next, pref);
    };

    apply(initialPref);

    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const onMediaChange = () => {
      const currentSaved = (window.localStorage.getItem(STORAGE_KEY) as ThemePreference | null) || 'system';
      if (currentSaved === 'system') {
        apply('system');
      }
    };
    media.addEventListener('change', onMediaChange);
    return () => media.removeEventListener('change', onMediaChange);
  }, []);

  const setTheme = (nextPref: ThemePreference) => {
    setPreference(nextPref);
    try {
      window.localStorage.setItem(STORAGE_KEY, nextPref);
    } catch {
      // Ignore storage quota errors in restricted private browsing
    }
    const nextResolved: ResolvedTheme = nextPref === 'system' ? resolveSystemTheme() : nextPref;
    setResolved(nextResolved);
    document.documentElement.classList.toggle('dark', nextResolved === 'dark');
    syncThemeColorMeta(nextResolved, nextPref);
  };

  const toggleTheme = () => {
    setTheme(resolved === 'dark' ? 'light' : 'dark');
  };

  return (
    <ThemeContext.Provider value={{ theme: resolved, preference, toggleTheme, setTheme }}>
      {children}
    </ThemeContext.Provider>
  );
};

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
}
