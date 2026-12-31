-- AlterTable
ALTER TABLE "Reminder" ADD COLUMN     "attemptCount" INTEGER NOT NULL DEFAULT 0;

-- CreateIndex
CREATE INDEX "Reminder_archivedAt_status_kind_processingStartedAt_idx" ON "Reminder"("archivedAt", "status", "kind", "processingStartedAt");
