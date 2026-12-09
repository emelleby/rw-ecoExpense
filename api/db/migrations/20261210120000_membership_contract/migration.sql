-- Phase M contract (M3, docs/auth-hardening-plan.md §7b): membership lives in "Membership" only.
-- Nothing has read these columns since M1. Rolling code back past M1 is impossible after this.

-- Refuse to drop data M1 did not copy: every user's old organization must have a membership row.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM "User" u
    WHERE u."organizationId" IS NOT NULL
      AND NOT EXISTS (
        SELECT 1 FROM "Membership" m
        WHERE m."userId" = u.id AND m."organizationId" = u."organizationId"
      )
  ) THEN
    RAISE EXCEPTION 'User rows with an organizationId but no matching Membership; not dropping';
  END IF;
END $$;

-- DropForeignKey
ALTER TABLE "User" DROP CONSTRAINT "User_organizationId_fkey";

-- AlterTable
ALTER TABLE "User" DROP COLUMN "organizationId",
DROP COLUMN "role",
DROP COLUMN "status";
