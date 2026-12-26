import type { MetadataRoute } from 'next';

function getBaseUrl(): string {
  const raw =
    process.env.APP_URL ||
    process.env.NEXT_PUBLIC_APP_URL ||
    (process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : undefined) ||
    'https://lostlink.cv';
  return raw.replace(/\/$/, '');
}

export default function robots(): MetadataRoute.Robots {
  const baseUrl = getBaseUrl();

  return {
    rules: [
      {
        userAgent: '*',
        allow: [
          '/',
          '/how-it-works',
          '/colleges',
          '/about',
          '/faq',
          '/help',
          '/contact',
          '/privacy',
          '/terms',
        ],
        disallow: [
          '/api/',
          '/dashboard',
          '/campus/',
          '/discover',
          '/items/',
          '/report/',
          '/matches',
          '/claims',
          '/messages',
          '/notifications',
          '/onboarding',
          '/profile',
          '/settings',
          '/admin',
          '/college-admin',
          '/platform-admin',
          '/auth/',
          '/offline',
        ],
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}
