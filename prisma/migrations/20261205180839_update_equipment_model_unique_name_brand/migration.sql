/*
  Warnings:

  - A unique constraint covering the columns `[name,brand,tenantId]` on the table `equipment_models` will be added. If there are existing duplicate values, this will fail.

*/
-- DropIndex
DROP INDEX "equipment_models_name_tenantId_key";

-- CreateIndex
CREATE UNIQUE INDEX "equipment_models_name_brand_tenantId_key" ON "equipment_models"("name", "brand", "tenantId");
