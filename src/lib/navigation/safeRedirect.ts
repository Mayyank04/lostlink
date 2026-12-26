/**
 * Safe internal redirect and intended-workflow resolution helpers.
 * Prevents open redirects across public CTAs, middleware, login, registration,
 * email verification, and student onboarding.
 */

export type StudentIntent = 'lost' | 'found';

const BLOCKED_STUDENT_DEST_PREFIXES = [
  '/login',
  '/register',
  '/auth/',
  '/auth',
  '/onboarding',
  '/api/',
  '/api',
  '/college-admin',
  '/platform-admin',
  '/admin',
];

export function normalizeIntent(raw?: string | null): StudentIntent | null {
  if (!raw) return null;
  const trimmed = raw.trim().toLowerCase();
  if (trimmed === 'lost' || trimmed === 'found') {
    return trimmed;
  }
  return null;
}

/**
 * Accepts only safe single-slash internal relative paths and rejects protocol-relative,
 * backslash, control-character, or auth-loop destinations.
 */
export function sanitizeInternalPath(raw?: string | null): string | null {
  if (!raw) return null;
  const candidate = raw.trim();
  if (!candidate.startsWith('/')) return null;
  if (candidate.startsWith('//') || candidate.startsWith('/\\')) return null;
  if (/[\u0000-\u001F\u007F]/.test(candidate)) return null;
  // Reject schemes smuggled after a slash or whitespace
  if (/^\/\s*[a-zA-Z][a-zA-Z0-9+.-]*:/.test(candidate)) return null;

  const pathnameOnly = candidate.split(/[?#]/)[0].toLowerCase();
  for (const prefix of BLOCKED_STUDENT_DEST_PREFIXES) {
    if (pathnameOnly === prefix || pathnameOnly.startsWith(`${prefix}/`)) {
      return null;
    }
  }

  return candidate;
}

export interface ResolvedDestination {
  href: string;
  label: string;
  isCustomWorkflow: boolean;
}

export function resolveStudentDestination(options: {
  intent?: string | null;
  next?: string | null;
  from?: string | null;
  fallback?: string;
}): ResolvedDestination {
  const intent = normalizeIntent(options.intent);
  if (intent === 'lost') {
    return {
      href: '/report/lost',
      label: 'Report your lost item',
      isCustomWorkflow: true,
    };
  }
  if (intent === 'found') {
    return {
      href: '/report/found',
      label: 'Report the item you found',
      isCustomWorkflow: true,
    };
  }

  const safeNext = sanitizeInternalPath(options.next) || sanitizeInternalPath(options.from);
  if (safeNext) {
    const basePath = safeNext.split(/[?#]/)[0];
    if (basePath === '/report/lost') {
      return { href: safeNext, label: 'Report your lost item', isCustomWorkflow: true };
    }
    if (basePath === '/report/found') {
      return { href: safeNext, label: 'Report the item you found', isCustomWorkflow: true };
    }
    if (basePath === '/discover') {
      return { href: safeNext, label: 'Browse campus reports', isCustomWorkflow: true };
    }
    if (basePath === '/dashboard' || basePath.endsWith('/dashboard')) {
      return { href: safeNext, label: 'Open campus dashboard', isCustomWorkflow: false };
    }
    return {
      href: safeNext,
      label: 'Continue to your requested page',
      isCustomWorkflow: true,
    };
  }

  const fallbackHref = sanitizeInternalPath(options.fallback) || '/dashboard';
  return {
    href: fallbackHref,
    label: 'Open campus dashboard',
    isCustomWorkflow: false,
  };
}

export function appendFlowParams(
  baseHref: string,
  params: { intent?: string | null; next?: string | null; from?: string | null }
): string {
  const intent = normalizeIntent(params.intent);
  const safeNext = sanitizeInternalPath(params.next) || sanitizeInternalPath(params.from);

  if (!intent && !safeNext) {
    return baseHref;
  }

  const [pathname, existingQuery] = baseHref.split('?');
  const search = new URLSearchParams(existingQuery || '');

  if (intent) {
    search.set('intent', intent);
  }
  if (safeNext && !intent) {
    search.set('next', safeNext);
  } else if (safeNext && !search.has('next')) {
    search.set('next', safeNext);
  }

  const qs = search.toString();
  return qs ? `${pathname}?${qs}` : pathname;
}
