-- AlterTable
ALTER TABLE "Expense" ADD COLUMN     "carSize" VARCHAR(20);

-- Taxi category under Travel, for databases that already have the seeded
-- categories. An empty table is left to the seed: inserting Taxi first would
-- give it id 1, which some forms still hardcode for Accommodation.
INSERT INTO "ExpenseCategory" ("name", "norName", "group")
SELECT 'Taxi', 'Taxi', 'Travel'
WHERE EXISTS (SELECT 1 FROM "ExpenseCategory")
ON CONFLICT DO NOTHING;
