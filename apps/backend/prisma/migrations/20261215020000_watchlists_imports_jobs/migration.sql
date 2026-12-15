-- CreateEnum
CREATE TYPE "WatchMatchState" AS ENUM ('LISTING', 'MATCHED', 'UNRESOLVED');

-- CreateEnum
CREATE TYPE "WatchLifecycle" AS ENUM ('TRACKING', 'PAUSED', 'PURCHASED', 'ARCHIVED', 'DELETED');

-- CreateEnum
CREATE TYPE "TrackingPriority" AS ENUM ('LOW', 'NORMAL', 'HIGH', 'CRITICAL');

-- CreateEnum
CREATE TYPE "ImportPreviewState" AS ENUM ('OPEN', 'CONFIRMED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "ImportRowStatus" AS ENUM ('NEW', 'DUPLICATE', 'INVALID', 'UNRESOLVED', 'CONFLICT');

-- CreateEnum
CREATE TYPE "JobKind" AS ENUM ('ADD_ITEM', 'IMPORT_CONFIRM', 'MANUAL_REFRESH', 'SCHEDULED_CHECK', 'HISTORY_SYNC');

-- CreateEnum
CREATE TYPE "JobState" AS ENUM ('QUEUED', 'RUNNING', 'SUCCEEDED', 'PARTIAL', 'FAILED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "JobItemStatus" AS ENUM ('PENDING', 'RUNNING', 'SUCCEEDED', 'FAILED', 'SKIPPED', 'UNRESOLVED');

-- CreateTable
CREATE TABLE "watch_items" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "owner_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "subject_id" UUID NOT NULL,
    "selection_key" TEXT NOT NULL,
    "requested_variant" TEXT,
    "match_state" "WatchMatchState" NOT NULL,
    "lifecycle" "WatchLifecycle" NOT NULL DEFAULT 'TRACKING',
    "previous_state" "WatchLifecycle",
    "deleted_at" TIMESTAMPTZ(6),
    "track_after_purchase" BOOLEAN NOT NULL DEFAULT false,
    "priority" "TrackingPriority" NOT NULL DEFAULT 'NORMAL',
    "fixed_check_sec" INTEGER,
    "fixed_refresh_sec" INTEGER,
    "target_vnd" BIGINT,
    "note" TEXT,
    "is_favorite" BOOLEAN NOT NULL DEFAULT false,
    "is_pinned" BOOLEAN NOT NULL DEFAULT false,
    "muted" BOOLEAN NOT NULL DEFAULT false,
    "notify_enabled" BOOLEAN NOT NULL DEFAULT true,
    "sale_opt_in" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "watch_items_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "watch_items_target_positive_check" CHECK ("target_vnd" IS NULL OR "target_vnd" > 0)
);

-- CreateTable
CREATE TABLE "collections" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "owner_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "normalized_name" TEXT NOT NULL,
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "collections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tags" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "owner_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "normalized_name" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tags_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "memberships" (
    "owner_id" UUID NOT NULL,
    "item_id" UUID NOT NULL,
    "collection_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "memberships_pkey" PRIMARY KEY ("owner_id","item_id","collection_id")
);

-- CreateTable
CREATE TABLE "item_tags" (
    "owner_id" UUID NOT NULL,
    "item_id" UUID NOT NULL,
    "tag_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "item_tags_pkey" PRIMARY KEY ("owner_id","item_id","tag_id")
);

-- CreateTable
CREATE TABLE "purchases" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "owner_id" UUID NOT NULL,
    "item_id" UUID NOT NULL,
    "paid_total_vnd" BIGINT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "purchased_on" DATE NOT NULL,
    "note" TEXT,
    "reference_price_vnd" BIGINT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "purchases_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "purchases_paid_positive_check" CHECK ("paid_total_vnd" > 0),
    CONSTRAINT "purchases_quantity_positive_check" CHECK ("quantity" > 0),
    CONSTRAINT "purchases_ref_positive_check" CHECK ("reference_price_vnd" IS NULL OR "reference_price_vnd" > 0)
);

-- CreateTable
CREATE TABLE "import_previews" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "owner_id" UUID NOT NULL,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "state" "ImportPreviewState" NOT NULL DEFAULT 'OPEN',
    "fingerprint" TEXT NOT NULL,
    "confirmed_job_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "import_previews_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "import_rows" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "preview_id" UUID NOT NULL,
    "row_number" INTEGER NOT NULL,
    "sanitized_input" TEXT,
    "external_id" TEXT,
    "shop_id" TEXT,
    "options" JSONB NOT NULL DEFAULT '{}',
    "item_id" UUID,
    "status" "ImportRowStatus" NOT NULL,
    "reason" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "import_rows_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "request_receipts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "owner_id" UUID NOT NULL,
    "method" TEXT NOT NULL,
    "route" TEXT NOT NULL,
    "key_hash" TEXT NOT NULL,
    "payload_hash" TEXT NOT NULL,
    "result_kind" TEXT NOT NULL,
    "result_id" UUID,
    "status_code" INTEGER,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "request_receipts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "jobs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "owner_id" UUID,
    "kind" "JobKind" NOT NULL,
    "scope_key" TEXT NOT NULL,
    "request_key" TEXT NOT NULL,
    "request_hash" TEXT NOT NULL,
    "state" "JobState" NOT NULL DEFAULT 'QUEUED',
    "totals" JSONB NOT NULL DEFAULT '{}',
    "started_at" TIMESTAMPTZ(6),
    "finished_at" TIMESTAMPTZ(6),
    "reason" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "jobs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "job_items" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "job_id" UUID NOT NULL,
    "ordinal" INTEGER NOT NULL,
    "item_id" UUID,
    "product_id" UUID,
    "unit_id" UUID,
    "sanitized_input" TEXT,
    "status" "JobItemStatus" NOT NULL DEFAULT 'PENDING',
    "reason" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "job_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "watch_items_owner_id_product_id_selection_key_key" ON "watch_items"("owner_id", "product_id", "selection_key");

-- CreateIndex
CREATE UNIQUE INDEX "watch_items_owner_id_id_key" ON "watch_items"("owner_id", "id");

-- CreateIndex
CREATE INDEX "watch_items_owner_id_lifecycle_updated_at_idx" ON "watch_items"("owner_id", "lifecycle", "updated_at" DESC);

-- CreateIndex
CREATE INDEX "watch_items_subject_id_lifecycle_idx" ON "watch_items"("subject_id", "lifecycle");

-- CreateIndex
CREATE UNIQUE INDEX "collections_owner_id_normalized_name_key" ON "collections"("owner_id", "normalized_name");

-- CreateIndex
CREATE UNIQUE INDEX "collections_owner_id_id_key" ON "collections"("owner_id", "id");

-- Partial unique index: at most one default collection per owner
CREATE UNIQUE INDEX "collections_owner_default_unique" ON "collections"("owner_id") WHERE "is_default" = true;

-- CreateIndex
CREATE UNIQUE INDEX "tags_owner_id_normalized_name_key" ON "tags"("owner_id", "normalized_name");

-- CreateIndex
CREATE UNIQUE INDEX "tags_owner_id_id_key" ON "tags"("owner_id", "id");

-- CreateIndex
CREATE INDEX "memberships_owner_id_collection_id_item_id_idx" ON "memberships"("owner_id", "collection_id", "item_id");

-- CreateIndex
CREATE UNIQUE INDEX "import_previews_owner_id_id_key" ON "import_previews"("owner_id", "id");

-- CreateIndex
CREATE INDEX "import_previews_expires_at_id_idx" ON "import_previews"("expires_at", "id");

-- CreateIndex
CREATE UNIQUE INDEX "import_rows_preview_id_row_number_key" ON "import_rows"("preview_id", "row_number");

-- CreateIndex
CREATE UNIQUE INDEX "request_receipts_owner_id_method_route_key_hash_key" ON "request_receipts"("owner_id", "method", "route", "key_hash");

-- CreateIndex
CREATE INDEX "request_receipts_expires_at_id_idx" ON "request_receipts"("expires_at", "id");

-- CreateIndex
CREATE UNIQUE INDEX "jobs_request_key_key" ON "jobs"("request_key");

-- CreateIndex
CREATE UNIQUE INDEX "job_items_job_id_ordinal_key" ON "job_items"("job_id", "ordinal");

-- AddForeignKey
ALTER TABLE "watch_items" ADD CONSTRAINT "watch_items_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "watch_items" ADD CONSTRAINT "watch_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "watch_items" ADD CONSTRAINT "watch_items_product_id_subject_id_fkey" FOREIGN KEY ("product_id", "subject_id") REFERENCES "subjects"("product_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "collections" ADD CONSTRAINT "collections_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tags" ADD CONSTRAINT "tags_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_owner_id_item_id_fkey" FOREIGN KEY ("owner_id", "item_id") REFERENCES "watch_items"("owner_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_owner_id_collection_id_fkey" FOREIGN KEY ("owner_id", "collection_id") REFERENCES "collections"("owner_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "item_tags" ADD CONSTRAINT "item_tags_owner_id_item_id_fkey" FOREIGN KEY ("owner_id", "item_id") REFERENCES "watch_items"("owner_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "item_tags" ADD CONSTRAINT "item_tags_owner_id_tag_id_fkey" FOREIGN KEY ("owner_id", "tag_id") REFERENCES "tags"("owner_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchases" ADD CONSTRAINT "purchases_owner_id_item_id_fkey" FOREIGN KEY ("owner_id", "item_id") REFERENCES "watch_items"("owner_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "import_previews" ADD CONSTRAINT "import_previews_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "import_rows" ADD CONSTRAINT "import_rows_preview_id_fkey" FOREIGN KEY ("preview_id") REFERENCES "import_previews"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "request_receipts" ADD CONSTRAINT "request_receipts_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_items" ADD CONSTRAINT "job_items_job_id_fkey" FOREIGN KEY ("job_id") REFERENCES "jobs"("id") ON DELETE CASCADE ON UPDATE CASCADE;
