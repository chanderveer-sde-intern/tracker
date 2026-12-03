/*
  Warnings:

  - Added the required column `batch_id` to the `events` table without a default value. This is not possible if the table is not empty.

*/
-- AlterTable
ALTER TABLE "events" ADD COLUMN     "batch_id" TEXT NOT NULL;

-- AlterTable
ALTER TABLE "projects" ADD COLUMN     "allowed_origins" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "sessions" ADD COLUMN     "ended_at" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "event_batches" (
    "id" TEXT NOT NULL,
    "session_id" TEXT NOT NULL,
    "event_count" INTEGER NOT NULL,
    "received_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "event_batches_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "event_batches_session_id_idx" ON "event_batches"("session_id");

-- CreateIndex
CREATE INDEX "events_timestamp_idx" ON "events"("timestamp");

-- CreateIndex
CREATE INDEX "events_batch_id_idx" ON "events"("batch_id");

-- AddForeignKey
ALTER TABLE "event_batches" ADD CONSTRAINT "event_batches_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "events" ADD CONSTRAINT "events_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "event_batches"("id") ON DELETE CASCADE ON UPDATE CASCADE;
