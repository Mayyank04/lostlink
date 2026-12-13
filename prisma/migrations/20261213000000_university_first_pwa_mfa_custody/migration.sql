-- ==============================================================================
-- LOSTLINK — UNIVERSITY-FIRST PWA, MFA, CUSTODY & TRIGRAM SEARCH MIGRATION
-- Strictly additive forward migration preserving all existing data.
-- ==============================================================================

-- 1. Add CAMPUS_SECURITY role to UserRole enum (idempotent guard)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_enum e
    JOIN pg_type t ON e.enumtypid = t.oid
    WHERE t.typname = 'UserRole' AND e.enumlabel = 'CAMPUS_SECURITY'
  ) THEN
    ALTER TYPE "UserRole" ADD VALUE 'CAMPUS_SECURITY';
  END IF;
END $$;

-- 2. Create CustodyStatus enum
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'CustodyStatus') THEN
    CREATE TYPE "CustodyStatus" AS ENUM (
      'WITH_FINDER',
      'DEPOSITED_SECURITY_DESK',
      'DEPOSITED_LOST_FOUND_OFFICE',
      'RETURNED_TO_OWNER'
    );
  END IF;
END $$;

-- 3. Add MFA & Google OAuth columns to User
ALTER TABLE "User"
  ADD COLUMN IF NOT EXISTS "mfaEnabled" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "mfaSecret" TEXT,
  ADD COLUMN IF NOT EXISTS "mfaRecoveryCodes" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN IF NOT EXISTS "googleSub" TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS "User_googleSub_key" ON "User"("googleSub");

-- 4. Add CustodyStatus, finderQuestions, idempotencyKey, and expiresAt to Item
ALTER TABLE "Item"
  ADD COLUMN IF NOT EXISTS "custodyStatus" "CustodyStatus" NOT NULL DEFAULT 'WITH_FINDER',
  ADD COLUMN IF NOT EXISTS "finderQuestions" TEXT,
  ADD COLUMN IF NOT EXISTS "idempotencyKey" TEXT,
  ADD COLUMN IF NOT EXISTS "expiresAt" TIMESTAMP(3);

CREATE UNIQUE INDEX IF NOT EXISTS "Item_idempotencyKey_key" ON "Item"("idempotencyKey");
CREATE INDEX IF NOT EXISTS "Item_custodyStatus_idx" ON "Item"("custodyStatus");
CREATE INDEX IF NOT EXISTS "Item_expiresAt_idx" ON "Item"("expiresAt");

-- Backfill custodyStatus for previously deposited/returned items
UPDATE "Item"
SET "custodyStatus" = 'RETURNED_TO_OWNER'
WHERE "status" = 'RETURNED' AND "custodyStatus" = 'WITH_FINDER';

UPDATE "Item"
SET "custodyStatus" = 'DEPOSITED_LOST_FOUND_OFFICE'
WHERE "depositedWithOffice" = true AND "status" <> 'RETURNED' AND "custodyStatus" = 'WITH_FINDER';

-- 5. Create PushSubscription table for standards-based Web Push notifications
CREATE TABLE IF NOT EXISTS "PushSubscription" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "endpoint" TEXT NOT NULL,
  "p256dh" TEXT NOT NULL,
  "auth" TEXT NOT NULL,
  "userAgent" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PushSubscription_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "PushSubscription_endpoint_key" ON "PushSubscription"("endpoint");
CREATE INDEX IF NOT EXISTS "PushSubscription_userId_idx" ON "PushSubscription"("userId");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'PushSubscription_userId_fkey'
  ) THEN
    ALTER TABLE "PushSubscription"
      ADD CONSTRAINT "PushSubscription_userId_fkey"
      FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- 6. Enable pg_trgm extension (when permitted) and add trigram GIN indexes for typo-tolerant search
DO $$
BEGIN
  CREATE EXTENSION IF NOT EXISTS pg_trgm;
  CREATE INDEX IF NOT EXISTS "Item_name_trgm_idx" ON "Item" USING gin ("name" gin_trgm_ops);
  CREATE INDEX IF NOT EXISTS "Item_description_trgm_idx" ON "Item" USING gin ("description" gin_trgm_ops);
EXCEPTION
  WHEN insufficient_privilege THEN
    RAISE NOTICE 'Skipping pg_trgm extension creation due to insufficient database privileges.';
END $$;
