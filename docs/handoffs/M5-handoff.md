# M5 · Dữ liệu cá nhân và nhập lô

- Ngày và người thực hiện — 15/12/2026, Antigravity
- Trạng thái — hoàn thành cục bộ (chờ review cuối Giai đoạn II sau M6)
- Nhánh, commit mã nguồn đã kiểm thử, base — nhánh `feat/phase2-core`, commit `1e00270`, base `main` (`3da6f36`, tag `v0.1.0`)
- Phạm vi và tiêu chí — M5 ([kế hoạch II](../plans/02-core.md)); F02, F03, F04, F05, F15; quyết định 2.3.2, 2.5.1, 2.5.2, 2.5.3, 2.5.4, 2.7.2, 2.8.4, 2.8.6, 2.9.5, 2.9.6
- Kết quả người dùng có thể thử — Chạy `npm run db:test:prepare` rồi `npm run verify`, hoặc mở Swagger `/docs` để thử các nhóm route `/watch-items` (Quick Add, Advanced Add, bulk patch, soft-delete, restore, purchases), `/collections`, `/tags`, `/imports/preview`, `/imports/:id/confirm`, `/jobs/:id`.
- Tệp và quyết định thay đổi —
  - `apps/backend/prisma/schema.prisma` và `apps/backend/prisma/migrations/20261215020000_watchlists_imports_jobs/migration.sql`: thêm `watch_items` (FK ghép `(product_id, subject_id)` -> `subjects`, unique `(owner_id, product_id, selection_key)`, unique `(owner_id, id)`), `collections` (partial unique `is_default=true` theo `owner_id`), `tags`, `memberships` và `item_tags` (FK ghép `owner_id` ở cả hai đầu chặn liên kết chéo owner), `purchases` (CHECK `paid_total_vnd > 0`, `quantity > 0`), `import_previews`, `import_rows`, `request_receipts`, `jobs`, `job_items`.
  - `apps/backend/prisma/seed.ts` và `apps/backend/src/modules/watchlists/watchlist-helpers.ts`: seed idempotent Collection mặc định (`Watchlist mặc định`) cho mọi owner hiện có.
  - `apps/backend/src/common/clock.ts`, `apps/backend/src/common/idempotency.ts`: token `CLOCK` có thể inject cho test mốc thời gian 30 ngày / hết hạn preview và hàm băm payload/idempotency chuẩn hóa.
  - `apps/backend/src/modules/watchlists/{collections,tags,lifecycle,watch-items,import}.service.ts` cùng controllers và DTOs:
    - Tách mục `UNRESOLVED` (`selection_key = label/...`) khỏi `LISTING`; thêm trùng vào collection khác chỉ gắn membership và không ghi đè tùy chỉnh.
    - `PATCH /watch-items/bulk` xác minh toàn bộ quyền sở hữu trong một transaction trước khi ghi; lẫn một ID của owner khác trả 404 và giữ nguyên tất cả.
    - `LifecycleService`: `activeDemand(subjectId, now)` dừng nhu cầu khi người cuối dừng; mute và pin độc lập lịch/nhu cầu; ghi mua tách khỏi lịch sử chung; thùng rác giữ `previous_state`, khôi phục được trước đúng 30 ngày (tự gán về Collection mặc định nếu collection cũ đã bị xóa), từ chối ở đúng mốc 30 ngày và `purgeExpiredTrash` không xóa catalog chung.
    - `ImportService`: hỗ trợ text, CSV (UTF-8 BOM, CRLF, dấu phẩy trong ngoặc kép), JSON và `rows` tối đa 500 dòng / 1 MiB; preview có hạn 30 phút và không ghi Watchlist; confirm kiểm tra owner, hạn, dải dòng, xung đột, và chống đua đồng thời để hai confirm song song trả cùng một `jobId`; gộp mã để sync daily history và giữ trạng thái `PENDING` cho mục chưa có quan sát giá đến M6.
  - `apps/backend/src/modules/tracking/{jobs.service,jobs.controller,tracking.module}.ts`: `GET /api/v1/jobs/:id` kiểm tra quyền owner (hoặc OWNER/ADMIN với job hệ thống), tách tổng dòng đầu vào (`totalRows`) với số mã duy nhất (`uniqueProducts`).
  - Test mới/mở rộng: `tests/e2e/ownership.spec.ts` (bổ sung `rejects mixed owner bulk patch` & cách ly chéo owner toàn diện), `tests/integration/collections.spec.ts`, `tests/integration/lifecycle.spec.ts`, `tests/e2e/add-item.spec.ts`, `tests/e2e/import.spec.ts` (`confirms the same preview once`, BOM CSV, JSON lỗi, preview hết hạn).
- Cấu hình, migration, dữ liệu có thể bị ảnh hưởng — Thêm migration `20261215020000_watchlists_imports_jobs` (không sửa migration trước). Đã kiểm chứng áp nâng cấp từ M4 trên `shopee_test` và áp sạch từ đầu trên schema rỗng `m5_clean_check` (đã dọn ngay sau kiểm tra).

## Bằng chứng

| Lệnh hoặc ca | Môi trường và dữ liệu | Kết quả thực, số test, exit code | Giới hạn |
|---|---|---|---|
| `npm run test:e2e '--' -t "rejects mixed owner bulk patch"` (trước khi tạo `WatchlistsModule`) | Fixture + PostgreSQL test `127.0.0.1:5433/shopee_test` | Exit 1; lỗi đúng nguyên nhân `expected 201 "Created", got 404 "Not Found"` | — |
| `npm run db:generate` + `npm run db:test:prepare` | PostgreSQL test `127.0.0.1:5433/shopee_test` (nâng cấp từ M4) | Exit 0; áp `20261215020000_watchlists_imports_jobs` thành công | — |
| `prisma migrate deploy` trên schema rỗng `m5_clean_check` rồi `DROP SCHEMA` | PostgreSQL test `127.0.0.1:5433/shopee_test` | Exit 0; áp lần lượt cả 3 migration từ đầu | — |
| `npm run verify` (`format:check`, `typecheck`, `lint`, `build`, `test:unit`, `test:integration`, `test:e2e`) | Fixture + PostgreSQL test `127.0.0.1:5433/shopee_test` | Exit 0 toàn bộ; **12 file test, 36/36 tests passed** (16 unit + 9 integration + 11 e2e) | Hai bộ lọc động `view=PRICE_DROP`, `view=TARGET_REACHED` và luồng ghi quan sát thực sẽ hoàn thiện ở M6 |

## Chuyển tiếp

- Lỗi còn lại, điều chưa kiểm chứng, rủi ro và file cần xem —
  - Dòng nhập hợp lệ chưa có giá hiện tại hiện giữ `PENDING` chờ kết nối với `BatchRunner` và `ObservationsService` ở M6.
  - Bộ lọc `view=PRICE_DROP` và `view=TARGET_REACHED` trên `GET /watch-items` sẽ kích hoạt đầy đủ khi bảng `price_history` có ở M6.
  - Multipart upload trực tiếp cho CSV/JSON có thể bổ sung thêm bên cạnh body JSON `csv`/`jsonText`/`text`/`rows` nếu frontend Phase 3 cần gửi `multipart/form-data`.
- Hành động kế tiếp cụ thể — Chuyển sang **M6 · Ghi nhận giá và Refresh** trong [docs/plans/02-core.md](../plans/02-core.md), bắt đầu bằng viết unit test `apps/backend/tests/unit/quality.spec.ts` (`does not renew freshness on cache hit` và `keeps previous valid point`).
- Đã cập nhật PROGRESS và tài liệu liên quan — [docs/PROGRESS.md](../PROGRESS.md), [CHANGELOG.md](../../CHANGELOG.md).
- Nếu kết thúc giai đoạn — Chưa kết thúc Giai đoạn II (còn M6 trên nhánh `feat/phase2-core`, sau đó dừng review và chốt 2.4.3).
- Quyền và kết quả thực — Chưa merge; chưa push; mọi commit nằm cục bộ trên nhánh `feat/phase2-core`.
