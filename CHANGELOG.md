# Changelog

Mọi thay đổi đáng chú ý của Phase 2 được ghi nhận tại đây.

## [Unreleased]

### Added
- **M3:** Thêm cổng `PriceProvider` (`PRICE_PROVIDER`), parser chuẩn hóa link/ID Shopee giữ nguyên ID lớn và chặn URL/host giả (`src/providers/addlivetag/input.ts`), HTTP client AddLiveTag chặn redirect/lộ key/timeout đọc body và tôn trọng `Retry-After` (`client.ts`), mapper xác thực envelope/item độc lập, kiểm tra shopId/VND và loại bỏ trường affiliate (`mapper.ts`), adapter (`adapter.ts`), `FixturePriceProvider` ngoại tuyến (`fixture-provider.ts`), `ProvidersModule`, 7 fixture JSON và 10 unit test trong `tests/unit/provider.spec.ts`.
- **M2:** Thêm `compose.yaml` (hai container `postgres:16-alpine` độc lập cho `shopee_dev` ở `127.0.0.1:5434` và `shopee_test` ở `127.0.0.1:5433`), cơ chế bảo vệ đích DB test trước khi ghi (`scripts/db-target.mjs`, `scripts/prepare-test-db.mjs`, `scripts/run-db-tests.mjs`, `scripts/run-dev-db.mjs`, `scripts/verify.mjs`), schema Prisma + migration khởi đầu `users` & `data_sources`, seed idempotent `local-owner` & `ADDLIVETAG`, `PrismaModule`, endpoint `GET /api/v1/health/ready`, `UsersModule` (`ActorService`, `ActorGuard`, `@CurrentActor`), cùng test unit/integration/e2e cho cách ly DB, seed lặp, chống giả mạo actor và mất kết nối DB.
- **M1:** Khởi tạo npm workspace `apps/backend` (NestJS 11, TypeScript strict, ESLint 9, Prettier 3, Vitest 3 + SWC), kiểm tra cấu hình loopback/live-key (`src/config/env.ts`), bộ lọc che bí mật log (`src/common/redact.ts`), bootstrap HTTP thống nhất (`prefix /api/v1`, validation whitelist, chặn Host/Origin ngoài loopback, `x-request-id`, filter lỗi chuẩn, Swagger tại `/docs` & `/docs-json`), endpoint `GET /api/v1/health/live`, và suite test unit + e2e.
- **M0:** Khởi tạo cấu trúc kho mã Phase 2 trên nhánh `feat/phase2-foundation`, mở rộng `.gitignore` bảo vệ bí mật, dữ liệu cá nhân và kết quả Phase 1, thêm `.env.example`, `README.md`, `CHANGELOG.md`, `AGENTS.md` và bộ tài liệu thiết kế/kế hoạch Phase 2 trong `docs/`.
