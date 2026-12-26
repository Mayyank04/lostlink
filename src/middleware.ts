import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { jwtVerify } from 'jose';
import { validateCsrfOrigin } from '@/lib/auth/csrf';
import { appendFlowParams, resolveStudentDestination } from '@/lib/navigation/safeRedirect';

const SESSION_COOKIE_NAME = 'lostlink_session';

const PLACEHOLDER_FRAGMENTS = [
  'dev_secret',
  'dev_evidence',
  'generate_a_random',
  'change_me',
  'replace_with',
  'your_',
  'example',
  'lostlink_default',
];

function getMiddlewareSecretKey(): Uint8Array | null {
  const secret =
    process.env.AUTH_SECRET ||
    process.env.SESSION_SECRET ||
    process.env.NEXTAUTH_SECRET;

  if (process.env.NODE_ENV === 'production') {
    if (
      !secret ||
      secret.trim().length < 32 ||
      PLACEHOLDER_FRAGMENTS.some((frag) => secret.toLowerCase().includes(frag))
    ) {
      // Fail closed in production — NEVER use a development fallback secret
      return null;
    }
    return new TextEncoder().encode(secret.trim());
  }

  const effectiveSecret =
    secret && secret.trim().length >= 32
      ? secret.trim()
      : 'dev_only_local_auth_secret_key_not_for_production_use_32bytes';

  return new TextEncoder().encode(effectiveSecret);
}

function getAuthenticatedRedirectUrl(
  req: NextRequest,
  user: { role?: string; isOnboarded?: boolean }
): URL {
  const role = (user.role || '').toUpperCase();
  if (role === 'PLATFORM_ADMIN') {
    return new URL('/platform-admin', req.url);
  }
  if (
    role === 'COLLEGE_ADMIN' ||
    role === 'COLLEGE_MODERATOR' ||
    role === 'CAMPUS_SECURITY'
  ) {
    return new URL('/college-admin', req.url);
  }

  const intent = req.nextUrl.searchParams.get('intent');
  const next = req.nextUrl.searchParams.get('next');
  const from = req.nextUrl.searchParams.get('from');

  if (user.isOnboarded === false) {
    const onboardingTarget = appendFlowParams('/onboarding/student', { intent, next, from });
    return new URL(onboardingTarget, req.url);
  }

  const resolved = resolveStudentDestination({ intent, next, from, fallback: '/dashboard' });
  return new URL(resolved.href, req.url);
}

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  // 1. Skip static assets, PWA assets, and Next.js internals
  if (
    pathname.startsWith('/_next') ||
    pathname.startsWith('/static') ||
    pathname.startsWith('/icons/') ||
    pathname === '/favicon.ico' ||
    pathname === '/robots.txt' ||
    pathname === '/sitemap.xml' ||
    pathname === '/manifest.webmanifest' ||
    pathname === '/sw.js' ||
    pathname === '/offline'
  ) {
    return NextResponse.next();
  }

  // 2. Enforce CSRF origin validation on state-changing API requests
  if (pathname.startsWith('/api')) {
    const isMachineRoute =
      pathname.startsWith('/api/hybrid/') ||
      pathname.startsWith('/api/cron/');

    if (!isMachineRoute) {
      const csrfCheck = validateCsrfOrigin(req);
      if (!csrfCheck.valid) {
        return NextResponse.json(
          { error: 'Cross-origin request rejected by security policy.' },
          { status: 403 }
        );
      }
    }
    return NextResponse.next();
  }

  // Skip public files with extensions
  if (pathname.includes('.')) {
    return NextResponse.next();
  }

  const token = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  let sessionUser: { role?: string; userId?: string; isOnboarded?: boolean } | null = null;

  if (token) {
    const secret = getMiddlewareSecretKey();
    if (secret) {
      try {
        const { payload } = await jwtVerify(token, secret, { algorithms: ['HS256'] });
        sessionUser = payload as { role?: string; userId?: string; isOnboarded?: boolean };
      } catch {
        sessionUser = null;
      }
    }
  }

  // 3. Public landing page "/" renders for all visitors (authenticated users get direct dashboard CTAs)
  if (pathname === '/') {
    return NextResponse.next();
  }

  // 4. Protected application routes require authentication
  const isAdminLoginPath =
    pathname === '/college-admin/login' || pathname === '/platform-admin/login';

  const isProtectedPath =
    !isAdminLoginPath &&
    (pathname.startsWith('/dashboard') ||
      pathname.startsWith('/campus/') ||
      pathname.startsWith('/discover') ||
      pathname.startsWith('/items/') ||
      pathname.startsWith('/report/') ||
      pathname.startsWith('/matches') ||
      pathname.startsWith('/claims') ||
      pathname.startsWith('/messages') ||
      pathname.startsWith('/notifications') ||
      pathname.startsWith('/onboarding') ||
      pathname.startsWith('/profile') ||
      pathname.startsWith('/settings') ||
      pathname.startsWith('/admin') ||
      pathname.startsWith('/college-admin') ||
      pathname.startsWith('/platform-admin'));

  if (isProtectedPath && !sessionUser) {
    if (pathname.startsWith('/platform-admin')) {
      return NextResponse.redirect(new URL('/platform-admin/login', req.url));
    }
    if (pathname.startsWith('/college-admin') || pathname.startsWith('/admin')) {
      return NextResponse.redirect(new URL('/college-admin/login', req.url));
    }
    const loginUrl = new URL('/login', req.url);
    if (pathname.startsWith('/') && !pathname.startsWith('//') && !pathname.startsWith('/\\')) {
      loginUrl.searchParams.set('from', pathname);
    }
    return NextResponse.redirect(loginUrl);
  }

  // 5. Role guards on admin consoles
  if (sessionUser) {
    const role = (sessionUser.role || '').toUpperCase();
    if (pathname.startsWith('/platform-admin') && !isAdminLoginPath && role !== 'PLATFORM_ADMIN') {
      return NextResponse.redirect(getAuthenticatedRedirectUrl(req, sessionUser));
    }
    if (
      (pathname.startsWith('/college-admin') || pathname.startsWith('/admin')) &&
      !isAdminLoginPath &&
      role !== 'COLLEGE_ADMIN' &&
      role !== 'COLLEGE_MODERATOR' &&
      role !== 'CAMPUS_SECURITY' &&
      role !== 'PLATFORM_ADMIN'
    ) {
      return NextResponse.redirect(getAuthenticatedRedirectUrl(req, sessionUser));
    }
  }

  // 6. Authenticated users visiting login/register entry points redirect to their portal
  const isAuthEntryPoint =
    pathname === '/login' ||
    pathname === '/auth/login' ||
    pathname === '/register' ||
    pathname === '/auth/register';

  if (isAuthEntryPoint && sessionUser) {
    return NextResponse.redirect(getAuthenticatedRedirectUrl(req, sessionUser));
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|uploads/).*)',
  ],
};
