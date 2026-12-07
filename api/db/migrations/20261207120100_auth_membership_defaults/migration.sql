-- A separate migration: an enum value cannot be used in the transaction that adds it.
ALTER TABLE "User" ALTER COLUMN "status" SET DEFAULT 'PENDING';

-- Until now INACTIVE meant "waiting for approval"
UPDATE "User" SET "status" = 'PENDING' WHERE "status" = 'INACTIVE';
