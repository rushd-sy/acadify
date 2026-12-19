/*
  Warnings:

  - The `telegramStatus` column on the `Notification` table would be dropped and recreated. This will lead to data loss if there is data in the column.

*/
-- AlterTable
ALTER TABLE "Notification" DROP COLUMN "telegramStatus",
ADD COLUMN     "telegramStatus" TEXT NOT NULL DEFAULT 'PENDING';

-- DropEnum
DROP TYPE "TelegramDeliveryStatus";

-- CreateIndex
CREATE INDEX "Notification_telegramStatus_createdAt_idx" ON "Notification"("telegramStatus", "createdAt");
