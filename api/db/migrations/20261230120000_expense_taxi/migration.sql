-- AlterTable
ALTER TABLE "Expense" ADD COLUMN     "carSize" VARCHAR(20);

-- Taxi category under Travel. Categories are otherwise seeded by hand, so add
-- it here for databases that already have the other categories.
INSERT INTO "ExpenseCategory" ("name", "norName", "group")
VALUES ('Taxi', 'Taxi', 'Travel')
ON CONFLICT DO NOTHING;
