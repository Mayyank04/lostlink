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

// Self-hosted SIL-OFL variable fonts eliminate build-time font fetches and third-party CDNs.
const inter = localFont({
  src: './fonts/inter-latin.woff2',
  variable: '--font-sans',
  weight: '100 900',
  display: 'swap',
  fallback: ['system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
});

const manrope = localFont({
  src: './fonts/manrope-latin.woff2',
  variable: '--font-display',
  weight: '200 800',
  display: 'swap',
  fallback: ['system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
});

const geistMono = localFont({
  src: './fonts/geist-mono-latin.woff2',
  variable: '--font-mono',
  weight: '100 900',
  display: 'swap',
  preload: false,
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
    { media: '(prefers-color-scheme: light)', color: '#163D30' },
    { media: '(prefers-color-scheme: dark)', color: '#111713' },
  ],
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export const metadata: Metadata = {
  metadataBase: resolveMetadataBase(),
  title: {
    default: "lostlink. — Lost doesn't mean gone.",
    template: '%s | lostlink.',
  },
  description:
    'Your campus has your back. Report lost or found belongings at IILM University, Greater Noida, verify ownership privately, and arrange safe desk handovers.',
  applicationName: 'lostlink.',
  manifest: '/manifest.webmanifest',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'lostlink.',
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
    'lostlink',
    'IILM University lost and found',
    'campus lost and found',
    'Greater Noida campus lost property',
    'student belongings recovery',
  ],
  openGraph: {
    type: 'website',
    siteName: 'lostlink.',
    title: "lostlink. — Lost doesn't mean gone.",
    description:
      'Your campus has your back. Find lost belongings and help others get theirs back at IILM University.',
    url: '/',
    images: [
      {
        url: '/brand/og-preview.png',
        width: 1200,
        height: 630,
        alt: "lostlink. — Lost doesn't mean gone.",
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: "lostlink. — Lost doesn't mean gone.",
    description: 'Your campus has your back. Find lost belongings and help others get theirs back.',
    images: ['/brand/og-preview.png'],
  },
  alternates: {
    canonical: '/',
  },
  robots: {
    index: true,
    follow: true,
  },
};

const THEME_INIT_SCRIPT = `(function(){try{var p=localStorage.getItem('lostlink_theme')||'system';var d=p==='dark'||(p==='system'&&window.matchMedia('(prefers-color-scheme: dark)').matches);if(d){document.documentElement.classList.add('dark');}else{document.documentElement.classList.remove('dark');}}catch(e){}})();`;

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${inter.variable} ${manrope.variable} ${geistMono.variable}`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-screen flex flex-col bg-[var(--ll-bg)] text-[var(--ll-ink)] antialiased">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-4 focus:py-2.5 focus:rounded-xl focus:bg-[var(--ll-primary)] focus:text-[var(--ll-primary-fg)] focus:ring-2 focus:ring-[var(--ll-ring)] focus:ring-offset-2 focus:ring-offset-[var(--ll-bg)] focus:text-[14px] focus:font-semibold"
        >
          Skip to main content
        </a>
        <ThemeProvider>
          <ToastProvider>
            <AuthProvider>
              <Navbar />
              <main id="main-content" className="flex-1 min-h-[calc(100vh-4rem)]">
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
