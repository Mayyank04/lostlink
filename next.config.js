/** @type {import('next').NextConfig} */

function extractHostname(urlString) {
  if (!urlString) return null;
  try {
    return new URL(urlString).hostname;
  } catch {
    return null;
  }
}

const isProduction = process.env.NODE_ENV === 'production';
const isLocalHttp =
  (process.env.APP_URL || '').startsWith('http://localhost') ||
  (process.env.APP_URL || '').startsWith('http://127.0.0.1');
const enforceHttpsHeaders = isProduction && !isLocalHttp;
const supabaseHost = extractHostname(process.env.SUPABASE_URL);
const storagePublicHost = extractHostname(process.env.STORAGE_PUBLIC_URL);
const storageEndpointHost = extractHostname(process.env.STORAGE_ENDPOINT);

const remotePatterns = [
  { protocol: 'https', hostname: '*.supabase.co' },
  { protocol: 'https', hostname: '*.r2.dev' },
  { protocol: 'https', hostname: '*.r2.cloudflarestorage.com' },
  { protocol: 'https', hostname: '*.amazonaws.com' },
];

for (const host of [supabaseHost, storagePublicHost, storageEndpointHost]) {
  if (host && !remotePatterns.some((p) => p.hostname === host)) {
    remotePatterns.push({ protocol: 'https', hostname: host });
  }
}

const imgSources = [
  "'self'",
  'data:',
  'blob:',
  'https://*.supabase.co',
  'https://*.r2.dev',
  'https://*.r2.cloudflarestorage.com',
  'https://*.amazonaws.com',
];

const connectSources = [
  "'self'",
  'https://*.supabase.co',
  'wss://*.supabase.co',
  'https://*.r2.cloudflarestorage.com',
  'https://*.amazonaws.com',
  'https://challenges.cloudflare.com',
];

for (const host of [supabaseHost, storagePublicHost, storageEndpointHost]) {
  if (host) {
    const origin = `https://${host}`;
    if (!imgSources.includes(origin)) imgSources.push(origin);
    if (!connectSources.includes(origin)) connectSources.push(origin);
  }
}

const cspDirectives = [
  "default-src 'self'",
  isProduction
    ? "script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com"
    : "script-src 'self' 'unsafe-eval' 'unsafe-inline' https://challenges.cloudflare.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com data:",
  `img-src ${imgSources.join(' ')}`,
  `connect-src ${connectSources.join(' ')}`,
  "frame-src 'self' https://challenges.cloudflare.com",
  "worker-src 'self'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  ...(enforceHttpsHeaders ? ['upgrade-insecure-requests'] : []),
];

const nextConfig = {
  ...(process.env.NEXT_STANDALONE === 'true' ? { output: 'standalone' } : {}),
  reactStrictMode: true,
  poweredByHeader: false,
  productionBrowserSourceMaps: false,
  images: {
    remotePatterns,
  },
  serverExternalPackages: ['@prisma/client', 'argon2', '@aws-sdk/client-s3'],
  webpack: (config, { isServer }) => {
    if (!isServer) {
      config.resolve.fallback = {
        ...config.resolve.fallback,
        fs: false,
        net: false,
        tls: false,
        crypto: false,
      };
    }
    return config;
  },
  // NOTE: Do NOT add a host-based www <-> apex redirect here.
  // Canonical domain redirects (e.g. www.lostlink.cv -> lostlink.cv) MUST be
  // configured exclusively in Vercel Project Settings -> Domains to prevent
  // infinite 308 redirect loops between Vercel edge routing and Next.js.
  async headers() {
    return [
      {
        source: '/sw.js',
        headers: [
          {
            key: 'Cache-Control',
            value: 'no-cache, no-store, must-revalidate',
          },
          {
            key: 'Service-Worker-Allowed',
            value: '/',
          },
        ],
      },
      {
        source: '/api/:path*',
        headers: [
          {
            key: 'Cache-Control',
            value: 'no-store, no-cache, must-revalidate, private',
          },
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff',
          },
        ],
      },
      {
        source: '/:path*',
        headers: [
          {
            key: 'X-DNS-Prefetch-Control',
            value: 'on',
          },
          ...(enforceHttpsHeaders
            ? [
                {
                  key: 'Strict-Transport-Security',
                  value: 'max-age=63072000; includeSubDomains; preload',
                },
              ]
            : []),
          {
            key: 'X-Frame-Options',
            value: 'DENY',
          },
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff',
          },
          {
            key: 'Referrer-Policy',
            value: 'strict-origin-when-cross-origin',
          },
          {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(), geolocation=(), browsing-topics=()',
          },
          {
            key: 'Content-Security-Policy',
            value: cspDirectives.join('; '),
          },
        ],
      },
    ];
  },
};

module.exports = nextConfig;
