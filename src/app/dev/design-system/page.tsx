import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { DesignSystemShowcase } from '@/components/dev/DesignSystemShowcase';
import { isDesignSystemShowcaseAllowed } from '@/lib/config/devShowcase';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Design System Workbook (Development Only)',
  description: 'Internal LostLink 3.0 component library, tokens, and accessibility workbench.',
  robots: {
    index: false,
    follow: false,
  },
};

export default function DevDesignSystemPage() {
  if (!isDesignSystemShowcaseAllowed()) {
    notFound();
  }

  return <DesignSystemShowcase />;
}
