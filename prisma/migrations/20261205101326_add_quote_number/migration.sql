-- AlterTable
ALTER TABLE "quotes" ADD COLUMN "number" INTEGER;

-- Backfill existing quotes with a sequential number per tenant
UPDATE "quotes" AS q
SET "number" = numbered.rn
FROM (
    SELECT
        id,
        ROW_NUMBER() OVER (PARTITION BY "tenantId" ORDER BY id)::INTEGER AS rn
    FROM "quotes"
) AS numbered
WHERE q.id = numbered.id;

-- AlterTable
ALTER TABLE "quotes" ALTER COLUMN "number" SET NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "quotes_number_tenantId_key" ON "quotes"("number", "tenantId");
