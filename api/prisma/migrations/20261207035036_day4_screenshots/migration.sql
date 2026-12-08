/*
  Warnings:

  - Added the required column `height` to the `screenshots` table without a default value. This is not possible if the table is not empty.
  - Added the required column `mime_type` to the `screenshots` table without a default value. This is not possible if the table is not empty.
  - Added the required column `size_bytes` to the `screenshots` table without a default value. This is not possible if the table is not empty.
  - Added the required column `storage_key` to the `screenshots` table without a default value. This is not possible if the table is not empty.
  - Added the required column `width` to the `screenshots` table without a default value. This is not possible if the table is not empty.

*/
-- DropIndex
DROP INDEX "screenshots_session_id_idx";

-- AlterTable
ALTER TABLE "screenshots" ADD COLUMN     "height" INTEGER NOT NULL,
ADD COLUMN     "label" TEXT,
ADD COLUMN     "mime_type" TEXT NOT NULL,
ADD COLUMN     "size_bytes" INTEGER NOT NULL,
ADD COLUMN     "storage_key" TEXT NOT NULL,
ADD COLUMN     "width" INTEGER NOT NULL;

-- CreateIndex
CREATE INDEX "screenshots_session_id_captured_at_idx" ON "screenshots"("session_id", "captured_at");
