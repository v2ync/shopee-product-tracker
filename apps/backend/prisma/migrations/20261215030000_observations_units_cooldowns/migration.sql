-- CreateEnum
CREATE TYPE "PriceProvenance" AS ENUM ('API', 'DB', 'FALLBACK', 'UNKNOWN');

-- CreateEnum
CREATE TYPE "FetchOperation" AS ENUM ('PRICE_CHECK', 'HISTORY_SYNC');

-- CreateEnum
CREATE TYPE "FetchUnitState" AS ENUM ('QUEUED', 'RUNNING', 'RETRY_WAIT', 'SUCCEEDED', 'FAILED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "FetchMode" AS ENUM ('CACHE_OK', 'FORCE_REFRESH');

-- CreateEnum
CREATE TYPE "CooldownScopeType" AS ENUM ('PRODUCT', 'COLLECTION', 'ALL');

-- CreateTable
CREATE TABLE "price_history" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "series_id" UUID NOT NULL,
    "seq" BIGINT NOT NULL,
    "price_vnd" BIGINT NOT NULL,
    "original_vnd" BIGINT,
    "received_at" TIMESTAMPTZ(6) NOT NULL,
    "source_time_raw" TEXT,
    "source_at" TIMESTAMPTZ(6),
    "provenance" "PriceProvenance" NOT NULL,
    "quality" "PriceQuality" NOT NULL,
    "reason" TEXT,
    "after_gap" BOOLEAN NOT NULL DEFAULT false,
    "sample_key" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "price_history_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "price_history_price_positive_check" CHECK ("price_vnd" > 0),
    CONSTRAINT "price_history_original_positive_check" CHECK ("original_vnd" IS NULL OR "original_vnd" > 0)
);

-- CreateTable
CREATE TABLE "fetch_units" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "source_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "operation" "FetchOperation" NOT NULL DEFAULT 'PRICE_CHECK',
    "active_key" TEXT NOT NULL,
    "state" "FetchUnitState" NOT NULL DEFAULT 'QUEUED',
    "lease_until" TIMESTAMPTZ(6),
    "claim_version" INTEGER NOT NULL DEFAULT 0,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "due_at" TIMESTAMPTZ(6) NOT NULL,
    "mode" "FetchMode" NOT NULL DEFAULT 'CACHE_OK',
    "last_error" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fetch_units_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "price_checks" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "series_id" UUID,
    "unit_id" UUID NOT NULL,
    "attempt_no" INTEGER NOT NULL,
    "received_at" TIMESTAMPTZ(6) NOT NULL,
    "http_status" INTEGER,
    "item_status" TEXT NOT NULL,
    "provenance" "PriceProvenance",
    "source_time_raw" TEXT,
    "price_vnd" BIGINT,
    "reason" TEXT,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "price_checks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "raw_payloads" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "request_key" TEXT NOT NULL,
    "captured_at" TIMESTAMPTZ(6) NOT NULL,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "sanitized_body" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "raw_payloads_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cooldowns" (
    "owner_id" UUID NOT NULL,
    "scope_type" "CooldownScopeType" NOT NULL,
    "scope_id" TEXT NOT NULL,
    "until_at" TIMESTAMPTZ(6) NOT NULL,
    "last_job_id" UUID,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cooldowns_pkey" PRIMARY KEY ("owner_id","scope_type","scope_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "price_history_sample_key_key" ON "price_history"("sample_key");

-- CreateIndex
CREATE UNIQUE INDEX "price_history_series_id_seq_key" ON "price_history"("series_id", "seq");

-- CreateIndex
CREATE INDEX "price_history_series_id_received_at_seq_idx" ON "price_history"("series_id", "received_at" DESC, "seq" DESC);

-- Partial index for SUSPECT review queue
CREATE INDEX "price_history_suspect_idx" ON "price_history"("series_id", "received_at" DESC) WHERE "quality" = 'SUSPECT';

-- Partial unique index for active fetch_units
CREATE UNIQUE INDEX "fetch_units_active_key_live_idx" ON "fetch_units"("active_key") WHERE "state" IN ('QUEUED', 'RUNNING', 'RETRY_WAIT');

-- CreateIndex
CREATE UNIQUE INDEX "price_checks_unit_id_attempt_no_key" ON "price_checks"("unit_id", "attempt_no");

-- CreateIndex
CREATE INDEX "price_checks_expires_at_id_idx" ON "price_checks"("expires_at", "id");

-- CreateIndex
CREATE UNIQUE INDEX "raw_payloads_request_key_key" ON "raw_payloads"("request_key");

-- CreateIndex
CREATE INDEX "raw_payloads_expires_at_id_idx" ON "raw_payloads"("expires_at", "id");

-- AddForeignKey
ALTER TABLE "price_history" ADD CONSTRAINT "price_history_series_id_fkey" FOREIGN KEY ("series_id") REFERENCES "price_series"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "price_series" ADD CONSTRAINT "price_series_latest_valid_point_id_fkey" FOREIGN KEY ("latest_valid_point_id") REFERENCES "price_history"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fetch_units" ADD CONSTRAINT "fetch_units_source_id_fkey" FOREIGN KEY ("source_id") REFERENCES "data_sources"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fetch_units" ADD CONSTRAINT "fetch_units_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_items" ADD CONSTRAINT "job_items_unit_id_fkey" FOREIGN KEY ("unit_id") REFERENCES "fetch_units"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "price_checks" ADD CONSTRAINT "price_checks_series_id_fkey" FOREIGN KEY ("series_id") REFERENCES "price_series"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "price_checks" ADD CONSTRAINT "price_checks_unit_id_fkey" FOREIGN KEY ("unit_id") REFERENCES "fetch_units"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cooldowns" ADD CONSTRAINT "cooldowns_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
