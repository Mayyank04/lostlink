-- AlterTable: Add persistent verification attempt lockout fields to HandoverChallenge (Fixes A-2 & H-5)
ALTER TABLE "HandoverChallenge"
  ADD COLUMN IF NOT EXISTS "attempts" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "maxAttempts" INTEGER NOT NULL DEFAULT 5;
