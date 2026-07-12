/*
  Warnings:

  - You are about to drop the column `cancelled_at` on the `construction_milestones` table. All the data in the column will be lost.
  - You are about to drop the column `created_by` on the `construction_milestones` table. All the data in the column will be lost.
  - You are about to drop the column `description` on the `construction_milestones` table. All the data in the column will be lost.
  - You are about to drop the column `due_date` on the `construction_milestones` table. All the data in the column will be lost.
  - You are about to drop the column `status` on the `construction_milestones` table. All the data in the column will be lost.
  - You are about to drop the column `updated_at` on the `construction_milestones` table. All the data in the column will be lost.
  - You are about to drop the column `cancelled_at` on the `construction_updates` table. All the data in the column will be lost.
  - You are about to drop the column `created_by` on the `construction_updates` table. All the data in the column will be lost.
  - You are about to drop the column `description` on the `construction_updates` table. All the data in the column will be lost.
  - You are about to drop the column `updated_at` on the `construction_updates` table. All the data in the column will be lost.
  - Added the required column `author_id` to the `construction_updates` table without a default value. This is not possible if the table is not empty.
  - Added the required column `body` to the `construction_updates` table without a default value. This is not possible if the table is not empty.
  - Added the required column `week` to the `construction_updates` table without a default value. This is not possible if the table is not empty.

*/
-- DropIndex
DROP INDEX "construction_milestones_site_id_cancelled_at_idx";

-- DropIndex
DROP INDEX "construction_milestones_site_id_created_at_idx";

-- DropIndex
DROP INDEX "construction_milestones_site_id_status_idx";

-- DropIndex
DROP INDEX "construction_updates_site_id_cancelled_at_idx";

-- DropIndex
DROP INDEX "construction_updates_site_id_created_at_idx";

-- DropIndex
DROP INDEX "messages_from_id_idx";

-- DropIndex
DROP INDEX "notifications_from_user_id_created_at_idx";

-- DropIndex
DROP INDEX "user_payments_user_id_site_id_status_idx";

-- DropIndex
DROP INDEX "vendor_requests_requested_by_idx";

-- AlterTable
ALTER TABLE "construction_milestones" DROP COLUMN "cancelled_at",
DROP COLUMN "created_by",
DROP COLUMN "description",
DROP COLUMN "due_date",
DROP COLUMN "status",
DROP COLUMN "updated_at",
ADD COLUMN     "is_completed" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "order" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "construction_updates" DROP COLUMN "cancelled_at",
DROP COLUMN "created_by",
DROP COLUMN "description",
DROP COLUMN "updated_at",
ADD COLUMN     "author_id" TEXT NOT NULL,
ADD COLUMN     "body" TEXT NOT NULL,
ADD COLUMN     "deleted_at" TIMESTAMP(3),
ADD COLUMN     "is_published" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "media_items" JSONB[] DEFAULT ARRAY[]::JSONB[],
ADD COLUMN     "published_at" TIMESTAMP(3),
ADD COLUMN     "week" INTEGER NOT NULL,
ALTER COLUMN "photo_urls" SET DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "notifications" ADD COLUMN     "metadata" JSONB;

-- AlterTable
ALTER TABLE "sites" ADD COLUMN     "contact_email" TEXT,
ADD COLUMN     "contact_phone" TEXT,
ADD COLUMN     "contact_website" TEXT,
ADD COLUMN     "contractor_id" TEXT,
ADD COLUMN     "cover_image_url" TEXT,
ADD COLUMN     "expected_delivery_at" TIMESTAMP(3),
ADD COLUMN     "generated_unit_keys" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "logo_url" TEXT,
ADD COLUMN     "phase" TEXT NOT NULL DEFAULT 'living',
ADD COLUMN     "primary_color" TEXT,
ADD COLUMN     "template_config" JSONB;

-- CreateTable
CREATE TABLE "delivery_files" (
    "id" TEXT NOT NULL,
    "site_id" TEXT NOT NULL,
    "unit_key" TEXT NOT NULL,
    "user_id" TEXT,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "signed_at" TIMESTAMP(3),
    "signer_ip" TEXT,
    "notes" TEXT,
    "file_url" TEXT,
    "deleted_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "delivery_files_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "delivery_files_site_id_status_idx" ON "delivery_files"("site_id", "status");

-- CreateIndex
CREATE INDEX "delivery_files_user_id_idx" ON "delivery_files"("user_id");

-- CreateIndex
CREATE INDEX "delivery_files_site_id_deleted_at_idx" ON "delivery_files"("site_id", "deleted_at");

-- CreateIndex
CREATE UNIQUE INDEX "delivery_files_site_id_unit_key_key" ON "delivery_files"("site_id", "unit_key");

-- CreateIndex
CREATE INDEX "construction_milestones_site_id_order_idx" ON "construction_milestones"("site_id", "order");

-- CreateIndex
CREATE INDEX "construction_updates_site_id_week_idx" ON "construction_updates"("site_id", "week" DESC);

-- CreateIndex
CREATE INDEX "construction_updates_site_id_is_published_idx" ON "construction_updates"("site_id", "is_published");

-- CreateIndex
CREATE INDEX "construction_updates_site_id_deleted_at_idx" ON "construction_updates"("site_id", "deleted_at");
