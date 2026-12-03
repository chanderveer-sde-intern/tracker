-- DropIndex
DROP INDEX "events_session_id_timestamp_idx";

-- AlterTable
ALTER TABLE "events" ADD COLUMN     "seq" SERIAL NOT NULL;

-- AlterTable
ALTER TABLE "sessions" ADD COLUMN     "event_count" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "first_event_at" TIMESTAMP(3),
ADD COLUMN     "last_event_at" TIMESTAMP(3),
ADD COLUMN     "page_count" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- CreateIndex
CREATE INDEX "events_session_id_timestamp_seq_idx" ON "events"("session_id", "timestamp", "seq");
