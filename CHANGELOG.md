# Changelog

Mọi thay đổi đáng chú ý của Phase 2 được ghi nhận tại đây.

## [Unreleased]

## [0.2.0] - 2026-12-15

### Added
- **M6:** Thêm migration `20261215030000_observations_units_cooldowns` (`price_history` + FK `price_series.latest_valid_point_id` + partial index `SUSPECT`, `fetch_units` + partial unique `active_key` + FK `job_items.unit_id`, `price_checks`, `raw_payloads` 7 ngày TTL, `cooldowns`), hàm thuần đánh giá chất lượng/độ mới giá `assess` (`quality.ts`), `ObservationsService` khóa hàng chuỗi & tách điểm nghi vấn, `resolution=observed` với trung bình theo thời lượng, 2 bộ lọc động `view=PRICE_DROP` và `view=TARGET_REACHED`, `BatchRunner` dùng chung cho Add/Confirm/Refresh có phục hồi gián đoạn sau restart, `RefreshService` + `POST /api/v1/refreshes` chống đua `Idempotency-Key` và cooldown cố định `60/180/300` giây, cùng các suite test `quality.spec.ts`, `refresh.spec.ts` và mở rộng `history.spec.ts`.
- **M5:** Thêm migration `20261215020000_watchlists_imports_jobs` (`watch_items`, `collections` với partial unique mặc định theo owner, `tags`, `memberships`, `item_tags`, `purchases`, `import_previews`, `import_rows`, `request_receipts`, `jobs`, `job_items`), seed idempotent Collection mặc định, `ClockModule` và băm idempotency, các module Watchlists (`WatchItemsService`, `CollectionsService`, `TagsService`, `LifecycleService`, `ImportService`) và `JobsService`/`JobsController` với toàn bộ endpoint REST + OpenAPI, cùng 5 suite test (`ownership.spec.ts` mở rộng, `collections.spec.ts`, `lifecycle.spec.ts`, `add-item.spec.ts`, `import.spec.ts`).
- **M4:** Thêm migration `20261215010000_catalog_and_daily_prices` (`shops`, `products`, `variants`, `subjects` với CHECK constraint `LISTING`/`VARIANT` & FK ghép, `price_series`, `daily_prices`), `CatalogService` xử lý upsert đồng thời an toàn & guard chống dùng quote chung làm giá `VARIANT`, `DailyHistoryService` chia lô 20 + tách đôi khi truncated + thống kê `BigInt` không nội suy ngày thiếu (`statistics.ts`), các endpoint `GET /api/v1/products`, `GET /api/v1/products/:id`, `GET /api/v1/products/:id/history`, cùng test integration `catalog.spec.ts` và `history.spec.ts`.
- **M3:** Thêm cổng `PriceProvider` (`PRICE_PROVIDER`), parser chuẩn hóa link/ID Shopee giữ nguyên ID lớn và chặn URL/host giả (`src/providers/addlivetag/input.ts`), HTTP client AddLiveTag chặn redirect/lộ key/timeout đọc body và tôn trọng `Retry-After` (`client.ts`), mapper xác thực envelope/item độc lập, kiểm tra shopId/VND và loại bỏ trường affiliate (`mapper.ts`), adapter (`adapter.ts`), `FixturePriceProvider` ngoại tuyến (`fixture-provider.ts`), `ProvidersModule`, 7 fixture JSON và 10 unit test trong `tests/unit/provider.spec.ts`.

### Decisions
- **2.4.3:** Chốt chính thức Phương án 2 tại review M6 (20% quota cho `MANUAL`, giữ cứng vùng đệm 5 lượt, mượn phần dư cho lịch tự động, nâng ưu tiên tạm `LOW` sau 12 giờ quá hạn, cửa sổ cố định theo `reset_at`/60 giây, đếm theo số mã sản phẩm và tách `api`/`db`/`history`/`resolve`).

## [0.1.0] - 2026-12-15

### Added
- **M2:** Thêm `compose.yaml` (hai container `postgres:16-alpine` độc lập cho `shopee_dev` ở `127.0.0.1:5434` và `shopee_test` ở `127.0.0.1:5433`), cơ chế bảo vệ đích DB test trước khi ghi (`scripts/db-target.mjs`, `scripts/prepare-test-db.mjs`, `scripts/run-db-tests.mjs`, `scripts/run-dev-db.mjs`, `scripts/verify.mjs`), schema Prisma + migration khởi đầu `users` & `data_sources`, seed idempotent `local-owner` & `ADDLIVETAG`, `PrismaModule`, endpoint `GET /api/v1/health/ready`, `UsersModule` (`ActorService`, `ActorGuard`, `@CurrentActor`), cùng test unit/integration/e2e cho cách ly DB, seed lặp, chống giả mạo actor và mất kết nối DB.
- **M1:** Khởi tạo npm workspace `apps/backend` (NestJS 11, TypeScript strict, ESLint 9, Prettier 3, Vitest 3 + SWC), kiểm tra cấu hình loopback/live-key (`src/config/env.ts`), bộ lọc che bí mật log (`src/common/redact.ts`), bootstrap HTTP thống nhất (`prefix /api/v1`, validation whitelist, chặn Host/Origin ngoài loopback, `x-request-id`, filter lỗi chuẩn, Swagger tại `/docs` & `/docs-json`), endpoint `GET /api/v1/health/live`, và suite test unit + e2e.
- **M0:** Khởi tạo cấu trúc kho mã Phase 2 trên nhánh `feat/phase2-foundation`, mở rộng `.gitignore` bảo vệ bí mật, dữ liệu cá nhân và kết quả Phase 1, thêm `.env.example`, `README.md`, `CHANGELOG.md`, `AGENTS.md` và bộ tài liệu thiết kế/kế hoạch Phase 2 trong `docs/`.
