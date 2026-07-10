-- CreateTable
CREATE TABLE "construction_updates" (
    "id" TEXT NOT NULL,
    "site_id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "photo_urls" TEXT[],
    "created_by" TEXT NOT NULL,
    "cancelled_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "construction_updates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "construction_milestones" (
    "id" TEXT NOT NULL,
    "site_id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'planned',
    "due_date" TEXT,
    "completed_at" TIMESTAMP(3),
    "created_by" TEXT NOT NULL,
    "cancelled_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "construction_milestones_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "construction_updates_site_id_created_at_idx" ON "construction_updates"("site_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "construction_updates_site_id_cancelled_at_idx" ON "construction_updates"("site_id", "cancelled_at");

-- CreateIndex
CREATE INDEX "construction_milestones_site_id_created_at_idx" ON "construction_milestones"("site_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "construction_milestones_site_id_status_idx" ON "construction_milestones"("site_id", "status");

-- CreateIndex
CREATE INDEX "construction_milestones_site_id_cancelled_at_idx" ON "construction_milestones"("site_id", "cancelled_at");
