/*
  Warnings:

  - A unique constraint covering the columns `[quoteId]` on the table `service_orders` will be added. If there are existing duplicate values, this will fail.

*/
-- DropForeignKey
ALTER TABLE "parts_replaced" DROP CONSTRAINT "parts_replaced_partId_fkey";

-- DropForeignKey
ALTER TABLE "service_orders" DROP CONSTRAINT "service_orders_equipmentId_fkey";

-- AlterTable
ALTER TABLE "parts_replaced" ADD COLUMN     "description" TEXT,
ADD COLUMN     "itemType" TEXT NOT NULL DEFAULT 'PRODUCT',
ALTER COLUMN "partId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "service_orders" ADD COLUMN     "quoteId" TEXT,
ALTER COLUMN "equipmentId" DROP NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "service_orders_quoteId_key" ON "service_orders"("quoteId");

-- AddForeignKey
ALTER TABLE "service_orders" ADD CONSTRAINT "service_orders_quoteId_fkey" FOREIGN KEY ("quoteId") REFERENCES "quotes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_orders" ADD CONSTRAINT "service_orders_equipmentId_fkey" FOREIGN KEY ("equipmentId") REFERENCES "equipments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "parts_replaced" ADD CONSTRAINT "parts_replaced_partId_fkey" FOREIGN KEY ("partId") REFERENCES "parts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
