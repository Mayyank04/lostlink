#!/usr/bin/env tsx
// ==============================================================================
// LOSTLINK — AUTHORIZED COLLEGE ADMINISTRATOR CLI PROVISIONING & RECOVERY
//
// Safe CLI fallback when email invitation delivery is unavailable or for initial
// authorized IILM University administrator setup (NEVER exposed via HTTP).
//
// Usage:
//   npm run admin:college -- --email coordinator@iilm.edu --college iilm-greater-noida
//   npm run admin:college -- --email coordinator@iilm.edu --college iilm-greater-noida --create --name "Campus Coordinator"
//   npm run admin:college -- --email security@iilm.edu --college iilm-greater-noida --role CAMPUS_SECURITY
// ==============================================================================

import { loadCliEnv, describeDatabaseTarget } from './load-env';
loadCliEnv();

import readline from 'readline';
import {
  PrismaClient,
  CollegeStatus,
  MembershipStatus,
  UserRole,
  UserStatus,
} from '@prisma/client';
import { normalizeDatabaseUrl } from '../src/lib/db';
import { hashPassword } from '../src/lib/auth/password';
import { getInstitutionSlugAliases } from '../src/lib/config/institution';

const normalizedDbUrl = normalizeDatabaseUrl(process.env.DATABASE_URL);
const prisma = new PrismaClient(
  normalizedDbUrl ? { datasources: { db: { url: normalizedDbUrl } } } : undefined
);

function getArgValue(args: string[], flag: string): string | undefined {
  for (let i = 0; i < args.length; i++) {
    if (args[i] === flag && args[i + 1]) return args[i + 1].trim();
    if (args[i].startsWith(`${flag}=`)) return args[i].slice(flag.length + 1).trim();
  }
  return undefined;
}

function promptLine(query: string): Promise<string> {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    rl.question(query, (answer) => {
      rl.close();
      resolve(answer.trim());
    });
  });
}

function promptHiddenPassword(query: string): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!process.stdin.isTTY) {
      resolve('');
      return;
    }
    process.stdout.write(query);
    const stdin = process.stdin;
    const wasRaw = stdin.isRaw;
    stdin.setRawMode(true);
    stdin.resume();

    let value = '';
    const cleanup = () => {
      stdin.removeListener('data', onData);
      stdin.setRawMode(Boolean(wasRaw));
      stdin.pause();
    };
    const onData = (chunk: Buffer) => {
      for (const ch of chunk.toString('utf8')) {
        if (ch === '\u0003') {
          cleanup();
          process.stdout.write('\n');
          reject(new Error('Cancelled by operator.'));
          return;
        }
        if (ch === '\r' || ch === '\n' || ch === '\u0004') {
          cleanup();
          process.stdout.write('\n');
          resolve(value);
          return;
        }
        if (ch === '\u007f' || ch === '\b') {
          if (value.length > 0) {
            value = value.slice(0, -1);
            process.stdout.write('\b \b');
          }
          continue;
        }
        value += ch;
        process.stdout.write('*');
      }
    };
    stdin.on('data', onData);
  });
}

function validateStrongPassword(password: string): string | null {
  if (password.length < 12) return 'Password must be at least 12 characters long.';
  if (!/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/[0-9]/.test(password)) {
    return 'Password must include uppercase, lowercase, and at least one number.';
  }
  return null;
}

async function provisionCollegeAdmin() {
  if (!process.env.DATABASE_URL) {
    console.error('ERROR: DATABASE_URL is not set.');
    process.exit(1);
  }

  const args = process.argv.slice(2);
  let targetEmail = (getArgValue(args, '--email') || process.env.COLLEGE_ADMIN_EMAIL || '')
    .trim()
    .toLowerCase();
  const collegeSlugInput = (
    getArgValue(args, '--college') ||
    process.env.DEFAULT_INSTITUTION_SLUG ||
    'iilm-greater-noida'
  )
    .trim()
    .toLowerCase();
  const requestedRoleRaw = (getArgValue(args, '--role') || 'COLLEGE_ADMIN').toUpperCase();
  const allowedRoles: UserRole[] = [
    UserRole.COLLEGE_ADMIN,
    UserRole.COLLEGE_MODERATOR,
    UserRole.CAMPUS_SECURITY,
  ];
  if (!allowedRoles.includes(requestedRoleRaw as UserRole)) {
    console.error(`ERROR: --role must be one of ${allowedRoles.join(', ')}.`);
    process.exit(1);
  }
  const targetRole = requestedRoleRaw as UserRole;
  let targetName = (getArgValue(args, '--name') || process.env.COLLEGE_ADMIN_NAME || '').trim();
  let targetPassword = process.env.COLLEGE_ADMIN_PASSWORD || '';
  const createFlag = args.includes('--create') || Boolean(process.env.COLLEGE_ADMIN_PASSWORD);
  const skipConfirm = args.includes('--yes') || process.env.BOOTSTRAP_CONFIRM === 'true';

  console.log('\n=====================================================================');
  console.log('   LostLink — Authorized University Administrator Provisioning CLI');
  console.log('=====================================================================\n');
  console.log(`Target database: ${describeDatabaseTarget(process.env.DATABASE_URL)}`);

  if (!skipConfirm && process.stdin.isTTY) {
    const confirm = await promptLine('Confirm this is the intended database? (yes/N): ');
    if (confirm.toLowerCase() !== 'yes' && confirm.toLowerCase() !== 'y') {
      console.log('Aborted by operator.');
      process.exit(0);
    }
  }

  const aliases = getInstitutionSlugAliases(collegeSlugInput);
  const college = await prisma.college.findFirst({
    where: {
      slug: { in: aliases },
      status: CollegeStatus.ACTIVE,
      isArchived: false,
    },
  });

  if (!college) {
    console.error(
      `ERROR: No active institution found for slug "${collegeSlugInput}". Run "INIT_COLLEGES=iilm npm run db:init" first.`
    );
    process.exit(1);
  }

  if (!targetEmail && process.stdin.isTTY) {
    targetEmail = (await promptLine(`Administrator Email for ${college.name}: `)).toLowerCase();
  }
  if (!targetEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(targetEmail)) {
    console.error('ERROR: A valid email address is required.');
    process.exit(1);
  }

  const existingUser = await prisma.user.findUnique({ where: { email: targetEmail } });

  if (existingUser && existingUser.status !== UserStatus.ACTIVE) {
    console.error(
      `ERROR: Account "${targetEmail}" has status "${existingUser.status}" and cannot be assigned institutional privileges.`
    );
    process.exit(1);
  }

  if (!existingUser) {
    if (!createFlag && !process.stdin.isTTY) {
      console.error(
        `ERROR: Account "${targetEmail}" does not exist. Pass --create interactively or COLLEGE_ADMIN_PASSWORD to create it.`
      );
      process.exit(1);
    }
    if (!targetName) {
      targetName = process.stdin.isTTY
        ? await promptLine('Administrator Full Name: ')
        : 'University Administrator';
    }
    if (!targetPassword && process.stdin.isTTY) {
      targetPassword = await promptHiddenPassword(
        'Administrator Password (12+ chars, mixed case + number): '
      );
      const confirmPw = await promptHiddenPassword('Confirm Password: ');
      if (targetPassword !== confirmPw) {
        console.error('ERROR: Passwords do not match.');
        process.exit(1);
      }
    }

    const pwErr = validateStrongPassword(targetPassword);
    if (pwErr) {
      console.error(`ERROR: ${pwErr}`);
      process.exit(1);
    }

    const passwordHash = await hashPassword(targetPassword);
    const created = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          name: targetName,
          email: targetEmail,
          passwordHash,
          role: targetRole,
          status: UserStatus.ACTIVE,
          emailVerified: new Date(),
          isOnboarded: true,
        },
      });
      await tx.collegeMembership.create({
        data: {
          userId: user.id,
          collegeId: college.id,
          role: targetRole,
          status: MembershipStatus.VERIFIED,
          verifiedAt: new Date(),
          verifiedBy: 'CLI_AUTHORIZED_PROVISION',
          verificationMethod: 'CLI_AUTHORIZED_PROVISION',
        },
      });
      await tx.auditLog.create({
        data: {
          actorId: user.id,
          collegeId: college.id,
          action: 'CLI_PROVISION_COLLEGE_ADMIN',
          resourceType: 'USER',
          resourceId: user.id,
          metadata: JSON.stringify({ role: targetRole, collegeSlug: college.slug }),
        },
      });
      return user;
    });

    console.log(`SUCCESS: Provisioned ${created.role} "${created.name}" (${created.email}) for ${college.name}.`);
    console.log('Sign in at /college-admin/login and enable TOTP MFA under /profile.\n');
    return;
  }

  const nextRole =
    existingUser.role === UserRole.PLATFORM_ADMIN ? UserRole.PLATFORM_ADMIN : targetRole;

  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: existingUser.id },
      data: {
        role: nextRole,
        isOnboarded: true,
        emailVerified: existingUser.emailVerified || new Date(),
      },
    });
    await tx.collegeMembership.upsert({
      where: {
        userId_collegeId: { userId: existingUser.id, collegeId: college.id },
      },
      update: {
        role: targetRole,
        status: MembershipStatus.VERIFIED,
        verifiedAt: new Date(),
        verifiedBy: 'CLI_AUTHORIZED_PROVISION',
      },
      create: {
        userId: existingUser.id,
        collegeId: college.id,
        role: targetRole,
        status: MembershipStatus.VERIFIED,
        verifiedAt: new Date(),
        verifiedBy: 'CLI_AUTHORIZED_PROVISION',
        verificationMethod: 'CLI_AUTHORIZED_PROVISION',
      },
    });
    await tx.session.deleteMany({ where: { userId: existingUser.id } });
    await tx.auditLog.create({
      data: {
        actorId: existingUser.id,
        collegeId: college.id,
        action: 'CLI_ASSIGN_COLLEGE_ADMIN',
        resourceType: 'USER',
        resourceId: existingUser.id,
        metadata: JSON.stringify({ role: nextRole, collegeSlug: college.slug, sessionsRevoked: true }),
      },
    });
  });

  console.log(
    `SUCCESS: Assigned ${nextRole} for ${college.name} to ${existingUser.email} (prior sessions revoked).`
  );
  console.log('Sign in at /college-admin/login.\n');
}

provisionCollegeAdmin()
  .catch((err) => {
    console.error('ERROR:', err instanceof Error ? err.message : err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
