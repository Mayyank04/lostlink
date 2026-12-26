import fs from 'fs';
import path from 'path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect } from 'vitest';
import { STATUS_CONFIG } from '@/lib/utils';
import { isDesignSystemShowcaseAllowed } from '@/lib/config/devShowcase';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  DataTable,
  Input,
  OtpInput,
  PageContainer,
  PageHeader,
  PasswordInput,
  ProgressBar,
  SearchInput,
  Select,
  StepIndicator,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea,
} from '@/components/ui';
import { EmptyState } from '@/components/common/EmptyState';
import { Pagination } from '@/components/common/Pagination';
import { StatusBadge } from '@/components/common/StatusBadge';
import { InlineNotice } from '@/components/feedback/InlineNotice';

function parseCssVars(block: string): Record<string, string> {
  const vars: Record<string, string> = {};
  const regex = /(--ll-[a-z0-9-]+)\s*:\s*([^;]+);/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(block)) !== null) {
    vars[match[1].trim()] = match[2].trim();
  }
  return vars;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  return [
    parseInt(full.slice(0, 2), 16),
    parseInt(full.slice(2, 4), 16),
    parseInt(full.slice(4, 6), 16),
  ];
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((channel) => {
    const s = channel / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(fgHex: string, bgHex: string): number {
  const l1 = relativeLuminance(fgHex);
  const l2 = relativeLuminance(bgHex);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

describe('Phase 03 LostLink 3.0 Design System, Contrast & Accessibility Contracts', () => {
  it('enforces WCAG 2.2 AA contrast ratios across all light and dark color token pairs', () => {
    const css = fs.readFileSync(
      path.join(process.cwd(), 'src/styles/tokens.css'),
      'utf8'
    );
    const rootMatch = css.match(/:root\s*\{([\s\S]*?)\}/);
    const darkMatch = css.match(/\.dark\s*\{([\s\S]*?)\}/);
    expect(rootMatch).not.toBeNull();
    expect(darkMatch).not.toBeNull();

    const light = parseCssVars(rootMatch![1]);
    const dark = parseCssVars(darkMatch![1]);

    // Verify exact required palette values
    expect(light['--ll-primary'].toLowerCase()).toBe('#163d30');
    expect(light['--ll-accent'].toLowerCase()).toBe('#daf69a');
    expect(light['--ll-bg'].toLowerCase()).toBe('#f5f3eb');
    expect(light['--ll-surface'].toLowerCase()).toBe('#ffffff');
    expect(dark['--ll-bg'].toLowerCase()).toBe('#111713');
    expect(dark['--ll-surface'].toLowerCase()).toBe('#1a231e');

    for (const [modeName, tokens] of [
      ['light', light],
      ['dark', dark],
    ] as const) {
      expect(contrastRatio(tokens['--ll-ink'], tokens['--ll-bg']), `${modeName} ink/bg`).toBeGreaterThanOrEqual(10);
      expect(contrastRatio(tokens['--ll-ink'], tokens['--ll-surface']), `${modeName} ink/surface`).toBeGreaterThanOrEqual(10);
      expect(contrastRatio(tokens['--ll-ink-muted'], tokens['--ll-bg']), `${modeName} muted/bg`).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(tokens['--ll-ink-muted'], tokens['--ll-surface']), `${modeName} muted/surface`).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(tokens['--ll-ink-subtle'], tokens['--ll-bg']), `${modeName} subtle/bg`).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(tokens['--ll-ink-subtle'], tokens['--ll-surface-subtle']), `${modeName} subtle/subtle`).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(tokens['--ll-primary-fg'], tokens['--ll-primary']), `${modeName} primary-fg/primary`).toBeGreaterThanOrEqual(11);
      expect(contrastRatio(tokens['--ll-accent-fg'], tokens['--ll-accent']), `${modeName} accent-fg/accent`).toBeGreaterThanOrEqual(11);
      expect(contrastRatio(tokens['--ll-info'], tokens['--ll-info-bg']), `${modeName} info/info-bg`).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(tokens['--ll-success'], tokens['--ll-success-bg']), `${modeName} success/success-bg`).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(tokens['--ll-warning'], tokens['--ll-warning-bg']), `${modeName} warning/warning-bg`).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(tokens['--ll-danger'], tokens['--ll-danger-bg']), `${modeName} danger/danger-bg`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('defines restrained glassmorphism fallbacks and keeps STATUS_CONFIG free of broken utility classes', () => {
    const globalsCss = fs.readFileSync(
      path.join(process.cwd(), 'src/app/globals.css'),
      'utf8'
    );
    expect(globalsCss).toContain('.ll-glass-nav');
    expect(globalsCss).toContain('.ll-glass-panel');
    expect(globalsCss).toContain('prefers-reduced-transparency: reduce');
    expect(globalsCss).toContain('prefers-reduced-motion: reduce');

    const statusSerialized = JSON.stringify(STATUS_CONFIG);
    expect(statusSerialized).not.toContain('text-lime-accent');
    expect(statusSerialized).not.toContain('bg-surface-muted');
    expect(statusSerialized).not.toContain('"text-muted"');
  });

  it('strictly blocks /dev/design-system in production and on Vercel production even if opt-in flag is set', () => {
    const env = process.env as Record<string, string | undefined>;
    const prevNodeEnv = env.NODE_ENV;
    const prevVercelEnv = env.VERCEL_ENV;
    const prevFlag = env.ENABLE_DEV_DESIGN_SYSTEM;

    try {
      env.NODE_ENV = 'development';
      delete env.VERCEL_ENV;
      delete env.ENABLE_DEV_DESIGN_SYSTEM;
      expect(isDesignSystemShowcaseAllowed()).toBe(true);

      env.NODE_ENV = 'production';
      delete env.VERCEL_ENV;
      delete env.ENABLE_DEV_DESIGN_SYSTEM;
      expect(isDesignSystemShowcaseAllowed()).toBe(false);

      env.NODE_ENV = 'production';
      delete env.VERCEL_ENV;
      env.ENABLE_DEV_DESIGN_SYSTEM = 'true';
      expect(isDesignSystemShowcaseAllowed()).toBe(true);

      env.NODE_ENV = 'production';
      env.VERCEL_ENV = 'production';
      env.ENABLE_DEV_DESIGN_SYSTEM = 'true';
      expect(isDesignSystemShowcaseAllowed()).toBe(false);
    } finally {
      env.NODE_ENV = prevNodeEnv;
      if (prevVercelEnv === undefined) delete env.VERCEL_ENV;
      else env.VERCEL_ENV = prevVercelEnv;
      if (prevFlag === undefined) delete env.ENABLE_DEV_DESIGN_SYSTEM;
      else env.ENABLE_DEV_DESIGN_SYSTEM = prevFlag;
    }
  });

  it('renders accessible semantic markup for core primitives, forms, tabs, progress, table, and pagination', () => {
    const btnHtml = renderToStaticMarkup(
      React.createElement(Button, { isLoading: true }, 'Saving')
    );
    expect(btnHtml).toContain('disabled=""');
    expect(btnHtml).toContain('aria-busy="true"');

    const inputHtml = renderToStaticMarkup(
      React.createElement(Input, { label: 'Campus email', error: 'Email is required' })
    );
    expect(inputHtml).toContain('aria-invalid="true"');
    expect(inputHtml).toContain('role="alert"');
    expect(inputHtml).toContain('aria-describedby=');

    const textareaHtml = renderToStaticMarkup(
      React.createElement(Textarea, { label: 'Identifying clues', helperText: 'Private proof' })
    );
    expect(textareaHtml).toContain('aria-describedby=');

    const pwHtml = renderToStaticMarkup(
      React.createElement(PasswordInput, {
        label: 'Password',
        defaultValue: 'StrongPass123!',
        showStrength: true,
      })
    );
    expect(pwHtml).toContain('aria-pressed="false"');
    expect(pwHtml).toContain('Strong');

    const otpHtml = renderToStaticMarkup(
      React.createElement(OtpInput, { value: '12', onChange: () => {} })
    );
    expect(otpHtml).toContain('autoComplete="one-time-code"');
    expect(otpHtml.match(/inputMode="numeric"/g)?.length).toBe(6);

    const selectHtml = renderToStaticMarkup(
      React.createElement(Select, {
        label: 'Desk',
        placeholder: 'Choose desk',
        options: [{ value: 'lib', label: 'Library Desk' }],
      })
    );
    expect(selectHtml).toContain('Library Desk');

    const searchHtml = renderToStaticMarkup(
      React.createElement(SearchInput, { value: 'backpack', onChange: () => {} })
    );
    expect(searchHtml).toContain('role="searchbox"');
    expect(searchHtml).toContain('aria-label="Clear search"');

    const tabsHtml = renderToStaticMarkup(
      React.createElement(
        Tabs,
        { defaultValue: 'lost' },
        React.createElement(
          TabsList,
          { label: 'Item tabs' },
          React.createElement(TabsTrigger, { value: 'lost', count: 2 }, 'Lost'),
          React.createElement(TabsTrigger, { value: 'found' }, 'Found')
        ),
        React.createElement(TabsContent, { value: 'lost' }, 'Lost panel'),
        React.createElement(TabsContent, { value: 'found' }, 'Found panel')
      )
    );
    expect(tabsHtml).toContain('role="tablist"');
    expect(tabsHtml).toContain('aria-selected="true"');
    expect(tabsHtml).toContain('role="tabpanel"');
    expect(tabsHtml).toContain('Lost panel');
    expect(tabsHtml).not.toContain('Found panel');

    const layoutCardHtml = renderToStaticMarkup(
      React.createElement(
        PageContainer,
        null,
        React.createElement(PageHeader, {
          title: 'Campus Ledger',
          breadcrumbs: [{ label: 'Home', href: '/' }, { label: 'Ledger' }],
        }),
        React.createElement(
          Card,
          { variant: 'interactive' },
          React.createElement(CardHeader, null, React.createElement(CardTitle, null, 'Summary')),
          React.createElement(
            CardContent,
            null,
            React.createElement(Badge, { variant: 'accent', dot: true }, 'Verified'),
            React.createElement(StatusBadge, { status: 'active', type: 'found' })
          )
        )
      )
    );
    expect(layoutCardHtml).toContain('aria-label="Breadcrumb"');
    expect(layoutCardHtml).toContain('Found');

    const alertNoticeHtml = renderToStaticMarkup(
      React.createElement(InlineNotice, { tone: 'danger', title: 'Rejected' }, 'Invalid format')
    );
    expect(alertNoticeHtml).toContain('role="alert"');

    const infoNoticeHtml = renderToStaticMarkup(
      React.createElement(InlineNotice, { tone: 'info', title: 'Note' }, 'Pending review')
    );
    expect(infoNoticeHtml).toContain('role="status"');

    const emptyHtml = renderToStaticMarkup(
      React.createElement(EmptyState, {
        title: 'No items',
        description: 'Check back soon.',
        actionLabel: 'Report item',
        actionHref: '/report/lost',
      })
    );
    expect(emptyHtml).toContain('/report/lost');
    expect(emptyHtml).not.toContain('text-muted');

    const progressHtml = renderToStaticMarkup(
      React.createElement(
        React.Fragment,
        null,
        React.createElement(ProgressBar, { value: 64, label: 'Upload', showValue: true }),
        React.createElement(StepIndicator, {
          currentStep: 1,
          steps: [
            { id: '1', label: 'Details' },
            { id: '2', label: 'Proof' },
            { id: '3', label: 'Handover' },
          ],
        })
      )
    );
    expect(progressHtml).toContain('role="progressbar"');
    expect(progressHtml).toContain('aria-valuenow="64"');
    expect(progressHtml).toContain('aria-current="step"');

    const tableHtml = renderToStaticMarkup(
      React.createElement(DataTable<{ id: string; name: string }>, {
        columns: [
          {
            key: 'name',
            header: 'Item',
            sortable: true,
            render: (r) => r.name,
          },
        ],
        data: [{ id: '1', name: 'Notebook' }],
        keyExtractor: (r) => r.id,
        defaultSortKey: 'name',
      })
    );
    expect(tableHtml).toContain('scope="col"');
    expect(tableHtml).toContain('aria-sort="ascending"');

    const paginationHtml = renderToStaticMarkup(
      React.createElement(Pagination, {
        currentPage: 6,
        totalPages: 12,
        totalItems: 108,
        onPageChange: () => {},
      })
    );
    expect(paginationHtml).toContain('aria-label="Pagination"');
    expect(paginationHtml).toContain('aria-current="page"');
    expect(paginationHtml).toContain('…');
  });
});
