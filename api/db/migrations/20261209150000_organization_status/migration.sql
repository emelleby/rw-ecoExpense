-- An admin deactivates their organization; a superuser purges it later.

-- CreateEnum
CREATE TYPE "ORGANIZATION_STATUS" AS ENUM ('ACTIVE', 'INACTIVE');

-- AlterTable
ALTER TABLE "Organization" ADD COLUMN     "deactivatedAt" TIMESTAMP(3),
ADD COLUMN     "status" "ORGANIZATION_STATUS" NOT NULL DEFAULT 'ACTIVE';
