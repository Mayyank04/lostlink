#!/usr/bin/env tsx
// ==============================================================================
// LOSTLINK — SECURE ONE-TIME PLATFORM ADMINISTRATOR BOOTSTRAP CLI
//
// Two supported modes (never exposed via HTTP):
//   Mode A — Promote an existing verified account:
//     npm run admin:bootstrap -- --email admin@university.edu
//
//   Mode B — Create & authorize the first Platform Administrator from protected env vars
//            or interactive terminal prompt (zero hardcoded credentials):
//     BOOTSTRAP_ADMIN_EMAIL="admin@university.edu" \
//     BOOTSTRAP_ADMIN_NAME="Platform Administrator" \
//     BOOTSTRAP_ADMIN_PASSWORD="<12+ char strong password>" \
//     npm run admin:bootstrap
// ==============================================================================

import readline from 'readline';
import { prisma } from '../src/lib/db';
import { hashPassword } from '../src/lib/auth/password';
import { UserRole, UserStatus } from '@prisma/client';

function getArgValue(args: string[], flag: string): string | undefined {
  for (let i = 0; i < args.length; i++) {
    if (args[i] === flag && args[i + 1]) return args[i + 1].trim();
    if (args[i].startsWith(`${flag}=`)) return args[i].slice(flag.length + 1).trim();
  }
  return undefined;
}

function promptQuestion(query: string, hidden = false): Promise<string> {
  return new Promise((resolve) => {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
    });

    if (hidden && process.stdin.isTTY) {
      const onData = (char: Buffer) => {
        const str = char.toString('utf8');
        if (str === '\n' || str === '\r' || str === '\u0004') {
          process.stdin.removeListener('data', onData);
        } else {
          process.stdout.write('\x1B[2K\x1B[200D' + query + '*'.repeat(rl.line.length));
        }
      };
      process.stdin.on('data', onData);
    }

    rl.question(query, (answer) => {
      rl.close();
      if (hidden) process.stdout.write('\n');
      resolve(answer.trim());
    });
  });
}

function validateStrongPassword(password: string): string | null {
  if (password.length < 12) {
    return 'Administrator password must be at least 12 characters long.';
  }
  if (!/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/[0-9]/.test(password)) {
    return 'Administrator password must contain uppercase letters, lowercase letters, and at least one number.';
  }
  const weakFragments = ['password123', 'admin123', 'lostlink123', 'changeme'];
  if (weakFragments.some((w) => password.toLowerCase().includes(w))) {
    return 'Administrator password must not contain predictable default phrases.';
  }
  return null;
}

async function bootstrapSuperAdmin() {
  const args = process.argv.slice(2);
  let targetEmail = (getArgValue(args, '--email') || process.env.BOOTSTRAP_ADMIN_EMAIL || '')
    .trim()
    .toLowerCase();
  let targetName = (getArgValue(args, '--name') || process.env.BOOTSTRAP_ADMIN_NAME || '').trim();
  let targetPassword = process.env.BOOTSTRAP_ADMIN_PASSWORD || '';
  const createFlag = args.includes('--create') || Boolean(process.env.BOOTSTRAP_ADMIN_PASSWORD);
  const forceVerify = args.includes('--force-verify');

  console.log('\n=====================================================================');
  console.log('   LostLink — Secure Platform Administrator Bootstrap CLI');
  console.log('=====================================================================\n');

  if (!targetEmail && process.stdin.isTTY) {
    targetEmail = (await promptQuestion('Platform Administrator Email: ')).toLowerCase();
  }

  if (!targetEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(targetEmail)) {
    console.error('ERROR: A valid email address is required.');
    console.error('\nUsage:');
    console.error('  Promote existing user:  npm run admin:bootstrap -- --email <email>');
    console.error('  Create initial admin:   BOOTSTRAP_ADMIN_EMAIL=... BOOTSTRAP_ADMIN_NAME=... BOOTSTRAP_ADMIN_PASSWORD=... npm run admin:bootstrap');
    process.exit(1);
  }

  const existingUser = await prisma.user.findUnique({
    where: { email: targetEmail },
  });

  if (!existingUser) {
    if (!createFlag && !process.stdin.isTTY) {
      console.error(`ERROR: No account found for "${targetEmail}".`);
      console.error('Pass BOOTSTRAP_ADMIN_PASSWORD (and BOOTSTRAP_ADMIN_NAME) or run interactively to create the initial Platform Administrator.');
      process.exit(1);
    }

    if (!targetName) {
      targetName = process.stdin.isTTY
        ? await promptQuestion('Administrator Full Name: ')
        : 'Platform Administrator';
    }
    if (!targetName || targetName.length < 2) {
      console.error('ERROR: Administrator full name must be at least 2 characters.');
      process.exit(1);
    }

    if (!targetPassword && process.stdin.isTTY) {
      targetPassword = await promptQuestion('Administrator Password (12+ chars, mixed case + number): ', true);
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
    console.log('\nSign in at /platform-admin/login using these credentials.\n');
    return;
  }

  if (!existingUser.emailVerified && !forceVerify) {
    console.error(`ERROR: Account "${targetEmail}" does not have a verified email address.`);
    console.error('Verify the email first, or pass --force-verify for controlled break-glass bootstrap.');
    process.exit(1);
  }

  if (existingUser.role === UserRole.PLATFORM_ADMIN && existingUser.status === UserStatus.ACTIVE) {
    console.log(`User "${existingUser.name}" (${existingUser.email}) is already an active PLATFORM_ADMIN.`);
    console.log('No changes required.\n');
    return;
  }

  const previousRole = existingUser.role;
  const updatedUser = await prisma.$transaction(async (tx) => {
    const updated = await tx.user.update({
      where: { id: existingUser.id },
      data: {
        role: UserRole.PLATFORM_ADMIN,
        status: UserStatus.ACTIVE,
        isOnboarded: true,
        ...(existingUser.emailVerified ? {} : { emailVerified: new Date() }),
      },
    });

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
          timestamp: new Date().toISOString(),
        }),
      },
    });

    return updated;
  });

  console.log('SUCCESS: Existing account promoted to PLATFORM_ADMIN.');
  console.log(`  Name:          ${updatedUser.name}`);
  console.log(`  Email:         ${updatedUser.email}`);
  console.log(`  Previous Role: ${previousRole}`);
  console.log(`  New Role:      ${updatedUser.role}`);
  console.log('\nSign in at /platform-admin/login.\n');
}

bootstrapSuperAdmin()
  .catch((err) => {
    console.error('Unexpected error during Platform Admin bootstrap:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
