# M4 · Catalog và lịch sử theo ngày

- Ngày và người thực hiện — 15/12/2026, Antigravity
- Trạng thái — hoàn thành cục bộ (chờ review cuối Giai đoạn II sau M6)
- Nhánh, commit mã nguồn đã kiểm thử, base — nhánh `feat/phase2-core`, commit `cc44034`, base `main` (`3da6f36`, tag `v0.1.0`)
- Phạm vi và tiêu chí — M4 ([kế hoạch II](../plans/02-core.md)); F06 (phần catalog & lịch sử ngày); quyết định 2.1, 2.3.3, 2.7.3, 2.8.4, 2.8.6, 2.9.5, 2.9.6
- Kết quả người dùng có thể thử — Chạy `npm run db:test:prepare` rồi `npm run verify`. Có thể kiểm tra OpenAPI tại `/docs` / `/docs-json` với 3 route mới `GET /api/v1/products`, `GET /api/v1/products/:id`, `GET /api/v1/products/:id/history` (`resolution=daily|observed`, `from/to` hoặc `days<=730`).
- Tệp và quyết định thay đổi —
  - `apps/backend/prisma/schema.prisma` và `apps/backend/prisma/migrations/20261215010000_catalog_and_daily_prices/migration.sql`: thêm các bảng `shops`, `products`, `variants`, `subjects` (có CHECK constraint bảo vệ `LISTING` dùng `scope_key='listing'` & `variant_id IS NULL` còn `VARIANT` dùng `sku/<externalId>` & FK ghép `(product_id, variant_id)`), `price_series` (chưa gắn FK `latest_valid_point_id` chờ `price_history` ở M6) và `daily_prices` (có CHECK giá > 0 và unique `(series_id, price_date)`).
  - `apps/backend/src/modules/products/catalog.service.ts`: `resolveSubject(input)` hỗ trợ upsert đồng thời an toàn trước xung đột `P2002`, giữ riêng sản phẩm trùng tên khác mã, không ghi đè metadata hiện có bằng `null`, tách rõ ý định SKU chưa khớp (`UNRESOLVED` trỏ subject `LISTING`) khỏi `VARIANT` có mã thật, và có guard `assertQuoteApplicableToSubject` chặn dùng quote chung làm giá `VARIANT`.
  - `apps/backend/src/modules/pricing/statistics.ts`: `computeDailyStatistics` tính min/max/avg/median bằng số nguyên `BigInt`, không nội suy ngày thiếu, tách biệt hoàn toàn với `computeObservedStatistics` (trung bình theo thời lượng sẽ kiểm thử đầy đủ ở M6).
  - `apps/backend/src/modules/pricing/daily-history.service.ts`: khử trùng mã, chia lô 20, tách đôi lô đệ quy khi `truncated=true`, dừng ở 1 mã và đánh dấu `partial`, ghi theo ngày nguồn trong transaction ngắn, trả riêng `daily` và `observed` (`observed` rỗng khi chưa có quan sát) và từ chối `subjectId` thuộc sản phẩm khác.
  - `apps/backend/src/modules/products/{dto/products.dto.ts,products.controller.ts,products.module.ts}`, `apps/backend/src/modules/pricing/pricing.module.ts`, `apps/backend/src/app.module.ts`: controller, DTO validation + OpenAPI Swagger cho catalog và history.
  - `apps/backend/vitest.config.ts`: đặt `fileParallelism: false` để các file test integration/e2e dùng chung PostgreSQL `shopee_test` không đua nhau xóa dữ liệu khi chạy `beforeEach`.
  - Test mới: `apps/backend/tests/integration/catalog.spec.ts` (3 tests) và `apps/backend/tests/integration/history.spec.ts` (2 tests, gồm ca đóng và mở lại app trên cùng DB test).
- Cấu hình, migration, dữ liệu có thể bị ảnh hưởng — Thêm migration `20261215010000_catalog_and_daily_prices` (không sửa migration M2 đã áp dụng chung). Đã kiểm chứng áp nâng cấp từ M2 trên `shopee_test` và áp sạch từ đầu trên schema rỗng tạm `m4_clean_check` (đã dọn schema tạm ngay sau kiểm tra). DB dev chưa bị đụng chạm.

## Bằng chứng

| Lệnh hoặc ca | Môi trường và dữ liệu | Kết quả thực, số test, exit code | Giới hạn |
|---|---|---|---|
| `npm run test:integration '--' -t "upserts one listing concurrently"` (trước khi tạo `CatalogService` & `DailyHistoryService`) | PostgreSQL test `127.0.0.1:5433/shopee_test` | Exit 1; lỗi đúng nguyên nhân `Cannot find module '../../src/modules/products/catalog.service'` | — |
| `npm run db:generate` + `npm run db:test:prepare` | PostgreSQL test `127.0.0.1:5433/shopee_test` (nâng cấp từ M2) | Exit 0; áp migration `20261215010000_catalog_and_daily_prices` thành công | — |
| `prisma migrate deploy` trên schema rỗng `m4_clean_check` rồi `DROP SCHEMA` | PostgreSQL test `127.0.0.1:5433/shopee_test` | Exit 0; áp lần lượt cả 2 migration từ đầu không lỗi | — |
| `npm run verify` (`format:check`, `typecheck`, `lint`, `build`, `test:unit`, `test:integration`, `test:e2e`) | Fixture + PostgreSQL test `127.0.0.1:5433/shopee_test` | Exit 0 toàn bộ; **8 file test, 29/29 tests passed** (16 unit + 6 integration + 7 e2e) | Chuỗi `observed` còn rỗng cho tới khi thêm `price_history` ở M6 |

## Chuyển tiếp

- Lỗi còn lại, điều chưa kiểm chứng, rủi ro và file cần xem —
  - `price_series.latest_valid_point_id` chưa gắn FK cho đến khi bảng `price_history` được tạo ở M6.
  - Dữ liệu quan sát thực (`resolution=observed`) và trung bình theo thời lượng sẽ được nối đầy đủ ở M6.
- Hành động kế tiếp cụ thể — Chuyển sang **M5 · Dữ liệu cá nhân và nhập lô** trong [docs/plans/02-core.md](../plans/02-core.md), bắt đầu bằng mở rộng `tests/e2e/ownership.spec.ts` (`rejects mixed owner bulk patch`) và `tests/integration/collections.spec.ts`.
- Đã cập nhật PROGRESS và tài liệu liên quan — [docs/PROGRESS.md](../PROGRESS.md), [CHANGELOG.md](../../CHANGELOG.md).
- Nếu kết thúc giai đoạn — Chưa kết thúc Giai đoạn II (tiếp tục M5–M6 trên nhánh `feat/phase2-core`).
- Quyền và kết quả thực — Chưa merge; chưa push; mọi commit nằm cục bộ trên nhánh `feat/phase2-core`.
