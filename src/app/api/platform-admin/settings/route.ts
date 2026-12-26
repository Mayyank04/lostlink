import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { requireAuth, requirePlatformAdmin, errorResponse } from '@/lib/auth/tenant';
import { enforceRateLimit, getClientIp } from '@/lib/auth/rateLimit';
import { requireRecentAdminReauth } from '@/lib/auth/reauth';
import {
  PLATFORM_SETTING_DEFAULTS,
  invalidatePlatformSettingsCache,
  normalizeMatchThresholdValue,
} from '@/lib/config/platformSettings';
import { z } from 'zod';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const updateSettingsSchema = z.object({
  settings: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])),
});

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function GET(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    requirePlatformAdmin(user);

    const dbSettings = await prisma.platformSetting.findMany();
    const settingsMap: Record<string, string> = {};

    for (const [key, def] of Object.entries(PLATFORM_SETTING_DEFAULTS)) {
      settingsMap[key] = def.value;
    }

    for (const s of dbSettings) {
      settingsMap[s.key] = s.value;
    }

    // Normalize legacy 0.65 float scale (A-9) into 25-95 integer percentage scale
    settingsMap.defaultMatchThreshold = String(
      normalizeMatchThresholdValue(settingsMap.defaultMatchThreshold, 55)
    );

    return NextResponse.json({
      success: true,
      settings: settingsMap,
      metadata: PLATFORM_SETTING_DEFAULTS,
    });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    requirePlatformAdmin(user);
    const rateLimited = await enforceRateLimit(
      `admin-mutate:${user.id}:${getClientIp(req)}`,
      60,
      5 * 60 * 1000
    );
    if (rateLimited) return rateLimited;

    const body = await req.json().catch(() => null);
    const parsed = updateSettingsSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid settings payload', details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const { settings } = parsed.data;
    const normalizedEntries: Array<[string, string]> = [];

    for (const [key, rawVal] of Object.entries(settings)) {
      const strVal = String(rawVal).trim();

      if (
        key === 'maintenanceMode' ||
        key === 'openRegistration' ||
        key === 'requireEmailDomainMatch'
      ) {
        if (strVal !== 'true' && strVal !== 'false') {
          return NextResponse.json(
            { error: `Setting "${key}" must be "true" or "false".` },
            { status: 400 }
          );
        }
        if (key === 'maintenanceMode' && strVal === 'true') {
          requireRecentAdminReauth(req, user);
        }
        normalizedEntries.push([key, strVal]);
      } else if (key === 'defaultMatchThreshold') {
        const num = Number(strVal);
        if (!Number.isFinite(num) || num < 25 || num > 95) {
          return NextResponse.json(
            { error: 'Default match threshold must be an integer percentage between 25 and 95.' },
            { status: 400 }
          );
        }
        normalizedEntries.push([key, String(Math.round(num))]);
      } else if (key === 'maxClaimsPerStudent') {
        const num = Number(strVal);
        if (!Number.isFinite(num) || num < 1 || num > 25) {
          return NextResponse.json(
            { error: 'Max active claims per student must be between 1 and 25.' },
            { status: 400 }
          );
        }
        normalizedEntries.push([key, String(Math.round(num))]);
      } else if (key === 'notificationRetentionDays') {
        const num = Number(strVal);
        if (!Number.isFinite(num) || num < 7 || num > 365) {
          return NextResponse.json(
            { error: 'Notification retention days must be between 7 and 365.' },
            { status: 400 }
          );
        }
        normalizedEntries.push([key, String(Math.round(num))]);
      } else if (key === 'supportEmail') {
        if (strVal && !EMAIL_REGEX.test(strVal)) {
          return NextResponse.json(
            { error: 'Support email must be a valid email address.' },
            { status: 400 }
          );
        }
        normalizedEntries.push([key, strVal]);
      } else if (key === 'platformAnnouncement') {
        if (strVal.length > 500) {
          return NextResponse.json(
            { error: 'Platform announcement cannot exceed 500 characters.' },
            { status: 400 }
          );
        }
        normalizedEntries.push([key, strVal]);
      } else {
        normalizedEntries.push([key, strVal.slice(0, 500)]);
      }
    }

    const updatedKeys: string[] = [];

    await prisma.$transaction(async (tx) => {
      for (const [key, stringVal] of normalizedEntries) {
        const meta =
          PLATFORM_SETTING_DEFAULTS[key as keyof typeof PLATFORM_SETTING_DEFAULTS];
        await tx.platformSetting.upsert({
          where: { key },
          update: {
            value: stringVal,
            updatedBy: user.id,
          },
          create: {
            key,
            value: stringVal,
            description: meta?.description || 'Custom configuration key',
            isPublic: meta?.isPublic ?? false,
            updatedBy: user.id,
          },
        });
        updatedKeys.push(key);
      }

      await tx.auditLog.create({
        data: {
          action: 'SETTINGS_UPDATE',
          actorId: user.id,
          resourceType: 'PlatformSetting',
          metadata: JSON.stringify({ updatedKeys, count: updatedKeys.length }),
        },
      });
    });

    invalidatePlatformSettingsCache();

    return NextResponse.json({
      success: true,
      message: `Updated ${updatedKeys.length} platform settings`,
      updatedKeys,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
