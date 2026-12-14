-- AlterTable
ALTER TABLE "sessions" ADD COLUMN     "visitor_id" TEXT,
ADD COLUMN     "visitor_traits" JSONB;
