import { prisma } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { getCustodyCollegeIds } from '@/lib/auth/tenant';
import type { AuthenticatedUser } from '@/lib/auth/session';
import { UserRole } from '@prisma/client';

export interface PlatformSettingsSnapshot {
  maintenanceMode: boolean;
  openRegistration: boolean;
  requireEmailDomainMatch: boolean;
  defaultMatchThreshold: number; // Integer 25..95 percentage scale (A-9)
  maxClaimsPerStudent: number; // Integer 1..25
  notificationRetentionDays: number; // Integer 7..365
  supportEmail: string;
  platformAnnouncement: string;
}

export const PLATFORM_SETTING_DEFAULTS: Record<
  keyof PlatformSettingsSnapshot,
  { value: string; description: string; isPublic: boolean }
> = {
  maintenanceMode: {
    value: 'false',
    description: 'Pause student write operations during scheduled maintenance (administrators retain access).',
    isPublic: true,
  },
  openRegistration: {
    value: 'true',
    description: 'Allow eligible students from active institutions to register.',
    isPublic: true,
  },
  requireEmailDomainMatch: {
    value: 'true',
    description: 'Require verified institutional email domains for automatic campus membership.',
    isPublic: true,
  },
  defaultMatchThreshold: {
    value: '55',
    description: 'Minimum deterministic match score (25–95%) required to persist a potential match.',
    isPublic: false,
  },
  maxClaimsPerStudent: {
    value: '5',
    description: 'Maximum concurrent active claims a student can hold at one time (1–25).',
    isPublic: false,
  },
  notificationRetentionDays: {
    value: '90',
    description: 'Days to retain read in-app notifications before maintenance pruning (7–365).',
    isPublic: false,
  },
  supportEmail: {
    value: 'support@lostlink.cv',
    description: 'Official campus support contact email.',
    isPublic: true,
  },
  platformAnnouncement: {
    value: '',
    description: 'Optional banner announcement shown across student dashboards.',
    isPublic: true,
  },
};

const CACHE_TTL_MS = 5000;
let cachedSettings: { snapshot: PlatformSettingsSnapshot; expiresAt: number } | null = null;

/**
 * Normalizes legacy 0.25–0.95 float thresholds (A-9) and integer 25–95 thresholds into 25..95.
 */
export function normalizeMatchThresholdValue(raw: string | number | undefined, fallback = 55): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return fallback;
  if (num > 0 && num <= 1) {
    return Math.min(95, Math.max(25, Math.round(num * 100)));
  }
  if (num >= 25 && num <= 95) {
    return Math.round(num);
  }
  return fallback;
}

function parseBoundedInt(raw: string | undefined, min: number, max: number, fallback: number): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.round(num)));
}

export function invalidatePlatformSettingsCache(): void {
  cachedSettings = null;
}

export async function getPlatformSettings(options?: {
  bypassCache?: boolean;
}): Promise<PlatformSettingsSnapshot> {
  if (!options?.bypassCache && cachedSettings && cachedSettings.expiresAt > Date.now()) {
    return cachedSettings.snapshot;
  }

  const map: Record<string, string> = {};
  for (const [k, def] of Object.entries(PLATFORM_SETTING_DEFAULTS)) {
    map[k] = def.value;
  }

  try {
    const rows = await prisma.platformSetting.findMany({
      select: { key: true, value: true },
    });
    for (const row of rows) {
      map[row.key] = row.value;
    }
  } catch {
    // Fall back safely to defaults when DB is unavailable; readiness checks report DB health separately.
  }

  const snapshot: PlatformSettingsSnapshot = {
    maintenanceMode: map.maintenanceMode === 'true',
    openRegistration: map.openRegistration !== 'false',
    requireEmailDomainMatch: map.requireEmailDomainMatch !== 'false',
    defaultMatchThreshold: normalizeMatchThresholdValue(map.defaultMatchThreshold, 55),
    maxClaimsPerStudent: parseBoundedInt(map.maxClaimsPerStudent, 1, 25, 5),
    notificationRetentionDays: parseBoundedInt(map.notificationRetentionDays, 7, 365, 90),
    supportEmail: (map.supportEmail || PLATFORM_SETTING_DEFAULTS.supportEmail.value).trim(),
    platformAnnouncement: (map.platformAnnouncement || '').trim(),
  };

  cachedSettings = {
    snapshot,
    expiresAt: Date.now() + CACHE_TTL_MS,
  };

  return snapshot;
}

/**
 * Enforces PlatformSetting.maintenanceMode (L-2) on student state-changing endpoints.
 * Platform admins and active institutional staff always retain access so they can operate
 * custody desks and disable maintenance mode.
 */
export async function assertNotInMaintenanceMode(
  user?: AuthenticatedUser | null
): Promise<void> {
  if (user) {
    if (user.role === UserRole.PLATFORM_ADMIN) return;
    if (getCustodyCollegeIds(user).length > 0) return;
  }

  const settings = await getPlatformSettings();
  if (settings.maintenanceMode) {
    throw new AppError(
      'LostLink is currently undergoing scheduled maintenance. Please try again shortly.',
      503,
      'MAINTENANCE_MODE'
    );
  }
}
