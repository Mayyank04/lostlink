#!/usr/bin/env tsx
// ==============================================================================
// LOSTLINK — SECURE PLATFORM ADMINISTRATOR BOOTSTRAP & RECOVERY CLI
//
// Strictly CLI-only (NEVER exposed through any public HTTP endpoint).
// Supports:
//   1. Create initial Platform Administrator:
//      npm run admin:bootstrap -- --email admin@example.com --create
//   2. Promote an existing verified active account:
//      npm run admin:bootstrap -- --email admin@example.com
//   3. Authorized password recovery (revokes all existing sessions):
//      npm run admin:bootstrap -- --email admin@example.com --reset-password
//   4. Revoke all active sessions for a privileged account:
//      npm run admin:bootstrap -- --email admin@example.com --revoke-sessions
// ==============================================================================

import { loadCliEnv, describeDatabaseTarget } from './load-env';
loadCliEnv();

import readline from 'readline';
import { PrismaClient, UserRole, UserStatus } from '@prisma/client';
import { normalizeDatabaseUrl } from '../src/lib/db';
import { hashPassword } from '../src/lib/auth/password';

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
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
    });
    rl.question(query, (answer) => {
      rl.close();
      resolve(answer.trim());
    });
  });
}

/**
 * Truly masks password input in raw TTY mode so typed characters are NEVER echoed
 * to stdout or scrollback history. Supports Backspace and Ctrl+C cleanly.
 */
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
      const str = chunk.toString('utf8');
      for (const ch of str) {
        if (ch === '\u0003') {
          // Ctrl+C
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
  if (password.length < 12) {
    return 'Administrator password must be at least 12 characters long.';
  }
  if (!/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/[0-9]/.test(password)) {
    return 'Administrator password must contain uppercase letters, lowercase letters, and at least one number.';
  }
  const weakFragments = ['password123', 'admin123', 'lostlink123', 'changeme', '12345678'];
  if (weakFragments.some((w) => password.toLowerCase().includes(w))) {
    return 'Administrator password must not contain predictable default phrases.';
  }
  return null;
}

async function confirmTargetDatabase(skipConfirm: boolean): Promise<void> {
  const dbSummary = describeDatabaseTarget(process.env.DATABASE_URL);
  console.log(`Target database: ${dbSummary}`);
  if (skipConfirm || !process.stdin.isTTY) return;

  const confirm = await promptLine('Confirm this is the intended database? (yes/N): ');
  if (confirm.toLowerCase() !== 'yes' && confirm.toLowerCase() !== 'y') {
    console.log('Aborted by operator. No database changes were made.');
    process.exit(0);
  }
}

async function bootstrapSuperAdmin() {
  if (!process.env.DATABASE_URL) {
    console.error(
      'ERROR: DATABASE_URL is not set. Export DATABASE_URL or configure .env.local first.'
    );
    process.exit(1);
  }

  const args = process.argv.slice(2);
  let targetEmail = (getArgValue(args, '--email') || process.env.BOOTSTRAP_ADMIN_EMAIL || '')
    .trim()
    .toLowerCase();
  let targetName = (getArgValue(args, '--name') || process.env.BOOTSTRAP_ADMIN_NAME || '').trim();
  let targetPassword = process.env.BOOTSTRAP_ADMIN_PASSWORD || '';
  const createFlag = args.includes('--create') || Boolean(process.env.BOOTSTRAP_ADMIN_PASSWORD);
  const resetPasswordFlag = args.includes('--reset-password');
  const revokeSessionsFlag = args.includes('--revoke-sessions');
  const forceVerify = args.includes('--force-verify');
  const skipConfirm = args.includes('--yes') || process.env.BOOTSTRAP_CONFIRM === 'true';

  console.log('\n=====================================================================');
  console.log('   LostLink — Secure Platform Administrator Bootstrap CLI');
  console.log('=====================================================================\n');

  await confirmTargetDatabase(skipConfirm);

  if (!targetEmail && process.stdin.isTTY) {
    targetEmail = (await promptLine('Platform Administrator Email: ')).toLowerCase();
  }

  if (!targetEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(targetEmail)) {
    console.error('ERROR: A valid email address is required.');
    console.error('\nUsage:');
    console.error('  Promote existing account:  npm run admin:bootstrap -- --email <email>');
    console.error('  Create initial admin:      npm run admin:bootstrap -- --email <email> --create');
    console.error('  Recover admin password:    npm run admin:bootstrap -- --email <email> --reset-password');
    console.error('  Revoke admin sessions:     npm run admin:bootstrap -- --email <email> --revoke-sessions');
    process.exit(1);
  }

  const existingUser = await prisma.user.findUnique({
    where: { email: targetEmail },
  });

  if (revokeSessionsFlag) {
    if (!existingUser) {
      console.error(`ERROR: No account found for "${targetEmail}".`);
      process.exit(1);
    }
    const deleted = await prisma.$transaction(async (tx) => {
      const res = await tx.session.deleteMany({ where: { userId: existingUser.id } });
      await tx.auditLog.create({
        data: {
          actorId: existingUser.id,
          action: 'CLI_ADMIN_SESSIONS_REVOKED',
          resourceType: 'USER',
          resourceId: existingUser.id,
          metadata: JSON.stringify({ revokedCount: res.count }),
        },
      });
      return res.count;
    });
    console.log(`SUCCESS: Revoked ${deleted} active session(s) for ${existingUser.email}.\n`);
    return;
  }

  if (!existingUser) {
    if (!createFlag && !process.stdin.isTTY) {
      console.error(`ERROR: No account found for "${targetEmail}".`);
      console.error(
        'Pass --create (interactively) or BOOTSTRAP_ADMIN_PASSWORD + BOOTSTRAP_ADMIN_NAME to create the initial Platform Administrator.'
      );
      process.exit(1);
    }

    if (!targetName) {
      targetName = process.stdin.isTTY
        ? await promptLine('Administrator Full Name: ')
        : 'Platform Administrator';
    }
    if (!targetName || targetName.length < 2) {
      console.error('ERROR: Administrator full name must be at least 2 characters.');
      process.exit(1);
    }

    if (!targetPassword && process.stdin.isTTY) {
      targetPassword = await promptHiddenPassword(
        'Administrator Password (12+ chars, mixed case + number): '
      );
      const confirmPw = await promptHiddenPassword('Confirm Administrator Password: ');
      if (targetPassword !== confirmPw) {
        console.error('ERROR: Passwords do not match.');
        process.exit(1);
      }
    }

    const passwordError = validateStrongPassword(targetPassword);
    if (passwordError) {
      console.error(`ERROR: ${passwordError}`);
      process.exit(1);
    }

    const passwordHash = await hashPassword(targetPassword);

    const createdAdmin = await prisma.$transaction(async (tx) => {
      const admin = await tx.user.create({
        data: {
          name: targetName,
          email: targetEmail,
          passwordHash,
          role: UserRole.PLATFORM_ADMIN,
          status: UserStatus.ACTIVE,
          emailVerified: new Date(),
          isOnboarded: true,
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: admin.id,
          action: 'BOOTSTRAP_SUPER_ADMIN_CREATED',
          resourceType: 'USER',
          resourceId: admin.id,
          metadata: JSON.stringify({
            targetEmail,
            invokedBy: 'CLI_BOOTSTRAP',
            timestamp: new Date().toISOString(),
          }),
        },
      });

      return admin;
    });

    console.log('SUCCESS: Initial Platform Administrator account created.');
    console.log(`  Name:       ${createdAdmin.name}`);
    console.log(`  Email:      ${createdAdmin.email}`);
    console.log(`  Account ID: ${createdAdmin.id}`);
    console.log(`  Role:       ${createdAdmin.role}`);
    console.log('\nNext steps:');
    console.log('  1. Sign in at /platform-admin/login');
    console.log('  2. Immediately enable Two-Factor Authentication (TOTP MFA) under /profile.\n');
    return;
  }

  // SECURITY: Prevent unintended promotion of suspended or deleted accounts
  if (existingUser.status !== UserStatus.ACTIVE) {
    console.error(
      `ERROR: Account "${targetEmail}" has status "${existingUser.status}". Suspended or inactive accounts cannot be promoted to PLATFORM_ADMIN.`
    );
    process.exit(1);
  }

  if (resetPasswordFlag) {
    if (!targetPassword && process.stdin.isTTY) {
      targetPassword = await promptHiddenPassword(
        'New Administrator Password (12+ chars, mixed case + number): '
      );
      const confirmPw = await promptHiddenPassword('Confirm New Password: ');
      if (targetPassword !== confirmPw) {
        console.error('ERROR: Passwords do not match.');
        process.exit(1);
      }
    }

    const passwordError = validateStrongPassword(targetPassword);
    if (passwordError) {
      console.error(`ERROR: ${passwordError}`);
      process.exit(1);
    }

    const passwordHash = await hashPassword(targetPassword);

    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: existingUser.id },
        data: { passwordHash },
      });
      await tx.session.deleteMany({ where: { userId: existingUser.id } });
      await tx.auditLog.create({
        data: {
          actorId: existingUser.id,
          action: 'CLI_ADMIN_PASSWORD_RESET',
          resourceType: 'USER',
          resourceId: existingUser.id,
          metadata: JSON.stringify({ invokedBy: 'CLI_BOOTSTRAP', sessionsRevoked: true }),
        },
      });
    });

    console.log(`SUCCESS: Password updated and all active sessions revoked for ${existingUser.email}.`);
    console.log('Sign in at /platform-admin/login with the new password.\n');
    return;
  }

  if (!existingUser.emailVerified && !forceVerify) {
    console.error(`ERROR: Account "${targetEmail}" does not have a verified email address.`);
    console.error(
      'Verify the email first, or pass --force-verify for controlled break-glass bootstrap.'
    );
    process.exit(1);
  }

  if (existingUser.role === UserRole.PLATFORM_ADMIN) {
    console.log(
      `User "${existingUser.name}" (${existingUser.email}) is already an active PLATFORM_ADMIN.`
    );
    console.log('No changes required. Pass --reset-password or --revoke-sessions if needed.\n');
    return;
  }

  const previousRole = existingUser.role;
  const updatedUser = await prisma.$transaction(async (tx) => {
    const updated = await tx.user.update({
      where: { id: existingUser.id },
      data: {
        role: UserRole.PLATFORM_ADMIN,
        isOnboarded: true,
        ...(existingUser.emailVerified ? {} : { emailVerified: new Date() }),
      },
    });

    // Revoke pre-existing lower-privilege sessions so fresh privileged JWT is issued
    await tx.session.deleteMany({ where: { userId: existingUser.id } });

    await tx.auditLog.create({
      data: {
        actorId: existingUser.id,
        action: 'BOOTSTRAP_SUPER_ADMIN',
        resourceType: 'USER',
        resourceId: existingUser.id,
        metadata: JSON.stringify({
          targetEmail,
          previousRole,
          newRole: UserRole.PLATFORM_ADMIN,
          invokedBy: 'CLI_BOOTSTRAP',
          sessionsRevoked: true,
          timestamp: new Date().toISOString(),
        }),
      },
    });

    return updated;
  });

  console.log('SUCCESS: Existing active account promoted to PLATFORM_ADMIN (prior sessions revoked).');
  console.log(`  Name:          ${updatedUser.name}`);
  console.log(`  Email:         ${updatedUser.email}`);
  console.log(`  Previous Role: ${previousRole}`);
  console.log(`  New Role:      ${updatedUser.role}`);
  console.log('\nSign in at /platform-admin/login and enable TOTP MFA under /profile.\n');
}

bootstrapSuperAdmin()
  .catch((err) => {
    console.error(
      'Unexpected error during Platform Admin bootstrap:',
      err instanceof Error ? err.message : err
    );
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
