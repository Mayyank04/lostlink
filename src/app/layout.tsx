import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import './globals.css';
import { ThemeProvider } from '@/context/ThemeContext';
import { ToastProvider } from '@/context/ToastContext';
import { AuthProvider } from '@/context/AuthContext';
import { Navbar } from '@/components/common/Navbar';
import { Footer } from '@/components/common/Footer';
import { MobileBottomNav } from '@/components/common/MobileBottomNav';
import { PwaManager } from '@/components/pwa/PwaManager';

// Self-hosted SIL-OFL variable fonts eliminate build-time Google Fonts fetches
// (preventing Vercel next/font/google loader crashes) and avoid third-party font CDNs at runtime.
const inter = localFont({
  src: './fonts/inter-latin.woff2',
  variable: '--font-sans',
  weight: '100 900',
  display: 'swap',
  fallback: ['system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
});

const plusJakartaSans = localFont({
  src: './fonts/plus-jakarta-sans-latin.woff2',
  variable: '--font-display',
  weight: '200 800',
  display: 'swap',
  fallback: ['system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
});

const jetbrainsMono = localFont({
  src: './fonts/jetbrains-mono-latin.woff2',
  variable: '--font-mono',
  weight: '100 800',
  display: 'swap',
  fallback: ['ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
});

function resolveMetadataBase(): URL {
  const raw =
    process.env.APP_URL ||
    process.env.NEXT_PUBLIC_APP_URL ||
    (process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : undefined) ||
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : undefined) ||
    'https://lostlink.cv';

  try {
    return new URL(raw);
  } catch {
    return new URL('https://lostlink.cv');
  }
}

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#2563EB' },
    { media: '(prefers-color-scheme: dark)', color: '#020617' },
  ],
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export const metadata: Metadata = {
  metadataBase: resolveMetadataBase(),
  title: {
    default: 'LostLink — Campus Lost & Found for IILM University',
    template: '%s | LostLink',
  },
  description:
    'Free university lost-and-found Progressive Web App for IILM University, Greater Noida. Report lost or found campus belongings, discover intelligent matches, verify ownership privately, and complete supervised desk handovers.',
  applicationName: 'LostLink',
  manifest: '/manifest.webmanifest',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'LostLink',
  },
  icons: {
    icon: [
      { url: '/icon.svg', type: 'image/svg+xml' },
      { url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: [{ url: '/icons/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
  keywords: [
    'IILM University lost and found',
    'campus lost and found',
    'university lost and found',
    'Greater Noida campus lost property',
    'student belongings recovery',
    'verified campus handover',
  ],
  openGraph: {
    type: 'website',
    siteName: 'LostLink',
    title: 'LostLink — Campus Lost & Found for IILM University',
    description:
      'Report lost and found campus belongings with institutional verification, encrypted ownership proofs, and supervised desk handovers.',
    url: '/',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'LostLink — Campus Lost & Found',
    description:
      'Privacy-preserving lost-and-found recovery built for university students and campus custody desks.',
  },
  alternates: {
    canonical: '/',
  },
  robots: {
    index: true,
    follow: true,
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${inter.variable} ${plusJakartaSans.variable} ${jetbrainsMono.variable}`}
    >
      <body className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 antialiased">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-4 focus:py-2 focus:rounded-lg focus:bg-brandTeal-700 focus:text-white focus:text-sm focus:font-semibold"
        >
          Skip to main content
        </a>
        <ThemeProvider>
          <ToastProvider>
            <AuthProvider>
              <Navbar />
              <main id="main-content" className="flex-1 pb-20 md:pb-0">
                {children}
              </main>
              <Footer />
              <MobileBottomNav />
              <PwaManager />
            </AuthProvider>
          </ToastProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
