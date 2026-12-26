import { describe, it, expect, afterAll } from 'vitest';
import fs from 'fs';
import path from 'path';
import { GET as cronMaintenanceGET } from '@/app/api/cron/maintenance/route';
import { appConfig } from '@/lib/config/app';

const ROOT = process.cwd();

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

describe('Phase 12 — Release Preparation, CI/CD, Documentation & Cron Readiness', () => {
  const originalCronSecret = process.env.CRON_SECRET;

  afterAll(() => {
    if (originalCronSecret === undefined) {
      delete process.env.CRON_SECRET;
    } else {
      process.env.CRON_SECRET = originalCronSecret;
    }
  });

  it('aligns package.json, appConfig, and all optional Dockerfiles on Node 24 and LostLink 3.0.0', () => {
    const pkg = JSON.parse(readRepoFile('package.json'));
    expect(pkg.version).toBe('3.0.0');
    expect(pkg.engines?.node).toBe('24.x');
    expect(appConfig.version).toBe('3.0.0');

    // Redundant root Dockerfile removed (docker/Dockerfile.web is authoritative)
    expect(fs.existsSync(path.join(ROOT, 'Dockerfile'))).toBe(false);

    for (const dockerfile of [
      'docker/Dockerfile.web',
      'docker/Dockerfile.worker',
      'docker/Dockerfile.campus-worker',
    ]) {
      const content = readRepoFile(dockerfile);
      expect(content).toContain('FROM node:24-slim');
      expect(content).not.toContain('FROM node:20');
    }
  });

  it('repairs all GitHub Actions workflows for Node 24 serverless architecture (closes A-13)', () => {
    const ci = readRepoFile('.github/workflows/ci.yml');
    const staging = readRepoFile('.github/workflows/staging-deploy.yml');
    const production = readRepoFile('.github/workflows/production-deploy.yml');
    const dockerPublish = readRepoFile('.github/workflows/docker-publish.yml');

    // CI triggers on main, final/**, upgrade/** and pull_request, runs npm audit and Node 24
    expect(ci).toContain("'final/**'");
    expect(ci).toContain('pull_request:');
    expect(ci).toContain("node-version: '24'");
    expect(ci).toContain('npm audit --audit-level=moderate');
    expect(ci).toContain('DIRECT_URL:');

    // Staging workflow uses Node 24, PostgreSQL 16 + DIRECT_URL, backup/restore drill, and valid Dockerfiles
    expect(staging).toContain("node-version: '24'");
    expect(staging).toContain('DIRECT_URL:');
    expect(staging).toContain('npm run db:backup');
    expect(staging).toContain('npm run db:restore:verify');
    expect(staging).not.toContain('file: docker/Dockerfile\n');
    expect(staging).not.toContain("if: github.event_name == 'push'");

    // Production workflow removes legacy Node 20, hardcoded Vultr IP, obsolete duckdns domain, and 401 items curl
    expect(production).toContain("node-version: '24'");
    expect(production).not.toMatch(/node-version:\s*['"]?20['"]?/);
    expect(production).toContain('DIRECT_URL');
    expect(production).not.toContain('108.61.202.125');
    expect(production).not.toContain('lostlink-demo.duckdns.org');
    expect(production).not.toContain('/api/items?limit=1');
    expect(production).not.toContain('upload-artifact');
    expect(production).toContain('/api/health/ready');
    expect(production).toContain('/api/config/public');

    // Docker publish normalizes GHCR owner to lowercase for Mayyank04
    expect(dockerPublish).toContain('${GITHUB_REPOSITORY_OWNER,,}');
    expect(dockerPublish).not.toContain('images: ${{ env.REGISTRY }}/${{ github.repository_owner }}');
  });

  it('keeps vercel.json and .env.example aligned with safe Vercel Hobby + IILM production defaults', () => {
    const vercelConfig = JSON.parse(readRepoFile('vercel.json'));
    expect(vercelConfig.framework).toBe('nextjs');
    expect(Array.isArray(vercelConfig.crons)).toBe(true);
    expect(vercelConfig.crons).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          path: '/api/cron/maintenance',
          schedule: '0 3 * * *',
        }),
      ])
    );

    const envExample = readRepoFile('.env.example');
    expect(envExample).toContain('APP_URL="https://lostlink.cv"');
    expect(envExample).toContain('DEFAULT_INSTITUTION_SLUG="iilm-greater-noida"');
    expect(envExample).toContain('ENABLE_MULTI_UNIVERSITY="false"');
    expect(envExample).toContain('REQUIRE_ADMIN_MFA="true"');
    expect(envExample).toContain('STORAGE_PROVIDER="supabase"');
    expect(envExample).toContain('EMAIL_PROVIDER="resend"');
    expect(envExample).toContain('AUTH_SANDBOX_MODE="false"');
    expect(envExample).toContain('NEXT_PUBLIC_DEMO_MODE="false"');
    expect(envExample).not.toMatch(/\bre_[A-Za-z0-9]{15,}\b/);
    expect(envExample).not.toContain('eyJhbGci');
  });

  it('provides all 8 Phase 12 release runbooks and enforces all 7 mandatory fields in OPERATOR_ACTIONS.md', () => {
    const requiredDocs = [
      'docs/release/FINAL_PRODUCTION_READINESS_REPORT.md',
      'docs/release/STUDENT_ONBOARDING_GUIDE.md',
      'docs/release/ADMINISTRATOR_SETUP_GUIDE.md',
      'docs/release/DATABASE_RECOVERY_GUIDE.md',
      'docs/release/INCIDENT_RESPONSE_GUIDE.md',
      'docs/release/DEPLOYMENT_INSTRUCTIONS.md',
      'docs/release/ROLLBACK_GUIDE.md',
      'docs/upgrade/OPERATOR_ACTIONS.md',
    ];

    for (const relPath of requiredDocs) {
      expect(fs.existsSync(path.join(ROOT, relPath))).toBe(true);
      const content = readRepoFile(relPath);
      expect(content.trim().length).toBeGreaterThan(800);
      // Zero leaked live keys or secrets
      expect(content).not.toMatch(/\bre_[A-Za-z0-9]{15,}\b/);
      expect(content).not.toContain('eyJhbGci');
      // Humanizer prose discipline: no em-dashes or en-dashes in operational guides
      expect(content).not.toContain('—');
      expect(content).not.toContain('–');
    }

    const operatorDoc = readRepoFile('docs/upgrade/OPERATOR_ACTIONS.md');
    const actionSections = operatorDoc.split(/^## Action \d+:/m).slice(1);
    expect(actionSections.length).toBeGreaterThanOrEqual(8);

    const requiredFields = [
      '- **Service:**',
      '- **Dashboard location:**',
      '- **Exact configuration required:**',
      '- **Relevant environment variable:**',
      '- **Reason:**',
      '- **Verification method:**',
      '- **Launch-blocking status:**',
    ];

    for (const section of actionSections) {
      for (const field of requiredFields) {
        expect(section).toContain(field);
      }
    }
  });

  it('enforces CRON_SECRET timing-safe auth and completes daily maintenance cleanly', async () => {
    process.env.CRON_SECRET = 'phase12_test_cron_secret_0123456789abcdef';

    const unauthReq = new Request('http://localhost:3000/api/cron/maintenance', {
      method: 'GET',
      headers: { 'x-forwarded-for': '198.51.100.42' },
    });
    const unauthRes = await cronMaintenanceGET(unauthReq);
    expect(unauthRes.status).toBe(401);

    const wrongReq = new Request('http://localhost:3000/api/cron/maintenance', {
      method: 'GET',
      headers: {
        authorization: 'Bearer wrong_secret_value',
        'x-forwarded-for': '198.51.100.43',
      },
    });
    const wrongRes = await cronMaintenanceGET(wrongReq);
    expect(wrongRes.status).toBe(401);

    const authReq = new Request('http://localhost:3000/api/cron/maintenance', {
      method: 'GET',
      headers: {
        authorization: `Bearer ${process.env.CRON_SECRET}`,
      },
    });
    const authRes = await cronMaintenanceGET(authReq);
    expect(authRes.status).toBe(200);
    const body = await authRes.json();
    expect(body.success).toBe(true);
    expect(typeof body.summary.expiredSessionsDeleted).toBe('number');
    expect(typeof body.summary.expiredItemsClosed).toBe('number');
    expect(typeof body.summary.matchingJobsProcessed).toBe('number');
  });
});
