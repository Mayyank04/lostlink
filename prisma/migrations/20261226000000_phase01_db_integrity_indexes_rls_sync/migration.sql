-- ==============================================================================
-- LOSTLINK — PHASE 01 DATABASE INTEGRITY, INDEXES, CONCURRENCY & RLS MIGRATION
-- Strictly additive, idempotent forward migration preserving all existing data.
-- ==============================================================================

-- 1. Align College.domainVerificationStatus default with DomainStatus & init-production.ts (A-16)
ALTER TABLE "College"
  ALTER COLUMN "domainVerificationStatus" SET DEFAULT 'PENDING_VERIFICATION';

-- 2. Missing foreign-key, query & expiration indexes
CREATE INDEX IF NOT EXISTS "Item_locationId_idx" ON "Item"("locationId");
CREATE INDEX IF NOT EXISTS "Claim_linkedLostItemId_idx" ON "Claim"("linkedLostItemId");
CREATE INDEX IF NOT EXISTS "Claim_createdAt_idx" ON "Claim"("createdAt");
CREATE INDEX IF NOT EXISTS "MessageReport_status_createdAt_idx" ON "MessageReport"("status", "createdAt");
CREATE INDEX IF NOT EXISTS "OutboxEvent_status_createdAt_idx" ON "OutboxEvent"("status", "createdAt");
CREATE INDEX IF NOT EXISTS "CollegeAdminInvitation_expiresAt_idx" ON "CollegeAdminInvitation"("expiresAt");

-- 3. Partial unique concurrency indexes on Claim (prevents duplicate concurrent claims & double-approvals — H-5 DB guarantee)
CREATE UNIQUE INDEX IF NOT EXISTS "Claim_one_open_claim_per_user_item_idx"
  ON "Claim" ("itemId", "claimantId")
  WHERE "status" IN ('PENDING', 'UNDER_REVIEW', 'APPROVED', 'HANDOVER_PENDING');

CREATE UNIQUE INDEX IF NOT EXISTS "Claim_one_active_approval_per_item_idx"
  ON "Claim" ("itemId")
  WHERE "status" IN ('APPROVED', 'HANDOVER_PENDING', 'RETURNED', 'COMPLETED');

-- 4. Domain-level CHECK constraints (idempotent, validated safely against existing rows)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'Match_score_bounds_chk') THEN
    ALTER TABLE "Match"
      ADD CONSTRAINT "Match_score_bounds_chk"
      CHECK ("score" >= 0 AND "score" <= 100);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'RateLimitBucket_points_nonneg_chk') THEN
    ALTER TABLE "RateLimitBucket"
      ADD CONSTRAINT "RateLimitBucket_points_nonneg_chk"
      CHECK ("points" >= 0);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'VerificationToken_attempts_nonneg_chk') THEN
    ALTER TABLE "VerificationToken"
      ADD CONSTRAINT "VerificationToken_attempts_nonneg_chk"
      CHECK ("attempts" >= 0 AND "maxAttempts" >= 1);
  END IF;
END $$;

-- 5. Complete Row-Level Security (RLS) lockdown across all 34 Prisma models + _prisma_migrations (Closes C-3)
--    ENABLE ROW LEVEL SECURITY enforces deny-by-default for non-owner roles (Supabase anon/authenticated).
--    FORCE ROW LEVEL SECURITY is applied when current_user has BYPASSRLS/superuser (such as Supabase postgres),
--    preventing accidental self-lockout on non-superuser local/CI owner roles while keeping PostgREST fully sealed.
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
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        EXECUTE format('REVOKE ALL ON TABLE public.%I FROM anon;', tbl);
      END IF;
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
        EXECUTE format('REVOKE ALL ON TABLE public.%I FROM authenticated;', tbl);
      END IF;
    END IF;
  END LOOP;
END $$;
