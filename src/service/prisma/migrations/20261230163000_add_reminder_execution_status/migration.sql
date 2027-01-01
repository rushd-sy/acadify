-- AlterTable
ALTER TABLE "Reminder" ADD COLUMN     "status" TEXT NOT NULL DEFAULT 'PENDING',
ADD COLUMN     "processingStartedAt" TIMESTAMP(3),
ADD COLUMN     "executedAt" TIMESTAMP(3),
ADD COLUMN     "error" TEXT;

-- CreateIndex
CREATE INDEX "Reminder_archivedAt_status_kind_scheduledAt_idx" ON "Reminder"("archivedAt", "status", "kind", "scheduledAt");
