/*
  Warnings:

  - You are about to drop the `screenshots` table. If the table is not empty, all the data it contains will be lost.

*/
-- DropForeignKey
ALTER TABLE "screenshots" DROP CONSTRAINT "screenshots_session_id_fkey";

-- AlterTable
ALTER TABLE "sessions" ADD COLUMN     "deleted_by_user_at" TIMESTAMP(3);

-- DropTable
DROP TABLE "screenshots";

-- CreateTable
CREATE TABLE "project_users" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "project_id" TEXT NOT NULL,
    "must_change_password" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "project_users_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "project_users_email_key" ON "project_users"("email");

-- CreateIndex
CREATE INDEX "project_users_project_id_idx" ON "project_users"("project_id");

-- CreateIndex
CREATE INDEX "sessions_deleted_by_user_at_started_at_idx" ON "sessions"("deleted_by_user_at", "started_at");

-- AddForeignKey
ALTER TABLE "project_users" ADD CONSTRAINT "project_users_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
