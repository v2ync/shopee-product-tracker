-- CreateEnum
CREATE TYPE "Platform" AS ENUM ('SHOPEE');

-- CreateEnum
CREATE TYPE "ProductAvailability" AS ENUM ('PENDING', 'AVAILABLE', 'OUT_OF_STOCK', 'UNKNOWN', 'REMOVED');

-- CreateEnum
CREATE TYPE "SubjectKind" AS ENUM ('LISTING', 'VARIANT');

-- CreateEnum
CREATE TYPE "PriceKind" AS ENUM ('BASE', 'FLASH', 'UNKNOWN');

-- CreateEnum
CREATE TYPE "PriceQuality" AS ENUM ('UNVERIFIED', 'VERIFIED', 'SUSPECT', 'REJECTED');

-- CreateTable
CREATE TABLE "shops" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "platform" "Platform" NOT NULL,
    "external_id" TEXT NOT NULL,
    "name" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "shops_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "products" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "platform" "Platform" NOT NULL,
    "external_id" TEXT NOT NULL,
    "shop_id" UUID,
    "name" TEXT,
    "canonical_url" TEXT,
    "image_url" TEXT,
    "category" TEXT,
    "rating" DOUBLE PRECISION,
    "sold_count" INTEGER,
    "availability" "ProductAvailability" NOT NULL DEFAULT 'PENDING',
    "last_seen_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "products_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "variants" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "product_id" UUID NOT NULL,
    "external_id" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "options" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "variants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "subjects" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "product_id" UUID NOT NULL,
    "kind" "SubjectKind" NOT NULL,
    "variant_id" UUID,
    "scope_key" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "subjects_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "subjects_kind_scope_check" CHECK (
      ("kind" = 'LISTING' AND "variant_id" IS NULL AND "scope_key" = 'listing')
      OR
      ("kind" = 'VARIANT' AND "variant_id" IS NOT NULL AND "scope_key" LIKE 'sku/%')
    )
);

-- CreateTable
CREATE TABLE "price_series" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "subject_id" UUID NOT NULL,
    "source_id" UUID NOT NULL,
    "price_kind" "PriceKind" NOT NULL DEFAULT 'BASE',
    "currency" TEXT NOT NULL DEFAULT 'VND',
    "latest_valid_point_id" UUID,
    "last_success_at" TIMESTAMPTZ(6),
    "last_fresh_at" TIMESTAMPTZ(6),
    "last_fresh_price_vnd" BIGINT,
    "last_check_at" TIMESTAMPTZ(6),
    "last_status" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "price_series_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "price_series_fresh_price_check" CHECK ("last_fresh_price_vnd" IS NULL OR "last_fresh_price_vnd" > 0)
);

-- CreateTable
CREATE TABLE "daily_prices" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "series_id" UUID NOT NULL,
    "price_date" DATE NOT NULL,
    "price_vnd" BIGINT NOT NULL,
    "original_vnd" BIGINT,
    "source_time_raw" TEXT,
    "observed_at" TIMESTAMPTZ(6) NOT NULL,
    "flags" JSONB NOT NULL DEFAULT '{}',
    "quality" "PriceQuality" NOT NULL DEFAULT 'UNVERIFIED',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "daily_prices_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "daily_prices_price_positive_check" CHECK ("price_vnd" > 0),
    CONSTRAINT "daily_prices_original_positive_check" CHECK ("original_vnd" IS NULL OR "original_vnd" > 0)
);

-- CreateIndex
CREATE UNIQUE INDEX "shops_platform_external_id_key" ON "shops"("platform", "external_id");

-- CreateIndex
CREATE UNIQUE INDEX "products_platform_external_id_key" ON "products"("platform", "external_id");

-- CreateIndex
CREATE UNIQUE INDEX "variants_product_id_external_id_key" ON "variants"("product_id", "external_id");

-- CreateIndex
CREATE UNIQUE INDEX "variants_product_id_id_key" ON "variants"("product_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "subjects_product_id_scope_key_key" ON "subjects"("product_id", "scope_key");

-- CreateIndex
CREATE UNIQUE INDEX "subjects_product_id_id_key" ON "subjects"("product_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "price_series_subject_id_source_id_price_kind_currency_key" ON "price_series"("subject_id", "source_id", "price_kind", "currency");

-- CreateIndex
CREATE UNIQUE INDEX "daily_prices_series_id_price_date_key" ON "daily_prices"("series_id", "price_date");

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "shops"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "variants" ADD CONSTRAINT "variants_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subjects" ADD CONSTRAINT "subjects_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subjects" ADD CONSTRAINT "subjects_product_id_variant_id_fkey" FOREIGN KEY ("product_id", "variant_id") REFERENCES "variants"("product_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "price_series" ADD CONSTRAINT "price_series_subject_id_fkey" FOREIGN KEY ("subject_id") REFERENCES "subjects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "price_series" ADD CONSTRAINT "price_series_source_id_fkey" FOREIGN KEY ("source_id") REFERENCES "data_sources"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "daily_prices" ADD CONSTRAINT "daily_prices_series_id_fkey" FOREIGN KEY ("series_id") REFERENCES "price_series"("id") ON DELETE CASCADE ON UPDATE CASCADE;
