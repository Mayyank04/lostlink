-- ==============================================================================
-- LOSTLINK — SUPABASE ROW LEVEL SECURITY (RLS) HARDENING SCRIPT
-- ==============================================================================
-- Purpose:
--   When LostLink is hosted on Supabase PostgreSQL, Supabase exposes the `public`
--   schema through PostgREST (`anon` and `authenticated` roles). LostLink routes
--   all database access exclusively through authenticated Next.js Server Route
--   Handlers using Prisma (server-side authorization & strict tenant isolation).
--
--   Enabling RLS with ZERO permissive policies for `anon` and `authenticated`
--   enforces DENY-BY-DEFAULT across PostgREST across all 34 Prisma models and
--   `_prisma_migrations` (35 tables total, including `OutboxEvent` — C-3) so no
--   browser client holding NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY can ever read or
--   mutate any table directly.
--
-- Usage:
--   Run in Supabase SQL Editor after `npx prisma migrate deploy` (also applied
--   automatically by migration 20261226000000_phase01_db_integrity_indexes_rls_sync).
--   Fully idempotent and safe to re-run whenever new tables are added.
-- ==============================================================================

DO $$
DECLARE
  tbl TEXT;
  can_force BOOLEAN := FALSE;
  sensitive_tables TEXT[] := ARRAY[
    'College',
    'CollegeEmailDomain',
    'Campus',
    'CampusLocation',
    'User',
    'CollegeMembership',
    'StudentProfile',
    'Item',
    'ItemImage',
    'PrivateItemEvidence',
    'Match',
    'Claim',
    'ClaimStatusHistory',
    'HandoverChallenge',
    'Conversation',
    'ConversationParticipant',
    'Message',
    'MessageReport',
    'Notification',
    'NotificationPreference',
    'OutboxEvent',
    'PushSubscription',
    'Session',
    'VerificationToken',
    'PasswordResetToken',
    'AuditLog',
    'MatchingJob',
    'CampusWorkerKey',
    'CollegeApplication',
    'CollegeAdminInvitation',
    'PlatformSetting',
    'ModerationAction',
    'RateLimitBucket',
    'StoredFile',
    '_prisma_migrations'
  ];
BEGIN
  SELECT EXISTS (
    SELECT 1 FROM pg_roles
    WHERE rolname = current_user AND (rolsuper OR rolbypassrls)
  ) INTO can_force;

  FOREACH tbl IN ARRAY sensitive_tables LOOP
    IF EXISTS (
      SELECT 1 FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = tbl
    ) THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', tbl);
      IF can_force THEN
        EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY;', tbl);
      END IF;
      -- Revoke direct anonymous/authenticated PostgREST privileges as defense-in-depth
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        EXECUTE format('REVOKE ALL ON TABLE public.%I FROM anon;', tbl);
      END IF;
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
        EXECUTE format('REVOKE ALL ON TABLE public.%I FROM authenticated;', tbl);
      END IF;
    END IF;
  END LOOP;
END $$;
