-- Phase 08: Institution-scoped staff roles on CollegeMembership (C-2)
-- Strictly additive migration preserving 35-table Supabase RLS parity.

ALTER TABLE "CollegeMembership"
ADD COLUMN IF NOT EXISTS "role" "UserRole";

CREATE INDEX IF NOT EXISTS "CollegeMembership_collegeId_role_idx"
ON "CollegeMembership"("collegeId", "role");

-- Safely backfill existing single-institution verified staff memberships
UPDATE "CollegeMembership" cm
SET "role" = u."role"
FROM "User" u
WHERE cm."userId" = u."id"
  AND cm."role" IS NULL
  AND cm."status" = 'VERIFIED'
  AND u."role" IN ('COLLEGE_ADMIN', 'COLLEGE_MODERATOR', 'CAMPUS_SECURITY')
  AND (
    SELECT COUNT(*)
    FROM "CollegeMembership" cm2
    WHERE cm2."userId" = u."id"
  ) = 1;
