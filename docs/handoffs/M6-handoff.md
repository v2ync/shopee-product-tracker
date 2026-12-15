# M6 · Ghi nhận giá và Refresh

- Ngày và người thực hiện — 15/12/2026, Antigravity
- Trạng thái — đã duyệt (người dùng duyệt Giai đoạn II và chốt chính thức 2.4.3 ngày 15/12/2026)
- Nhánh, commit mã nguồn đã kiểm thử, base — nhánh `feat/phase2-core`, commit `7fe7ded` (bổ sung giữ khóa nguyên tử `ON CONFLICT DO NOTHING` cho `fetch_units` trên `8382b6d`), base `main` (`3da6f36`, tag `v0.1.0`)
- Phạm vi và tiêu chí — M6 ([kế hoạch II](../plans/02-core.md)); F06 (hoàn thiện phần observed), F07, F10 (phần chất lượng/cách ly điểm SUSPECT); quyết định 2.3.3, 2.4.4, 2.6.2 (nền tảng), 2.8.4, 2.8.6, 2.9.5, 2.9.6. **Không** triển khai chính sách mượn quota 2.4.3, scheduler pg-boss (M7) hay cảnh báo/SSE (M9).
- Kết quả người dùng có thể thử — Chạy `npm run db:up`, `npm run db:test:prepare`, `npm run verify`. Để tự demo trên Swagger (`http://127.0.0.1:3000/docs`, `PROVIDER_MODE=fixture`): áp `npm run db:migrate` và `npm run db:seed` lên DB dev (`127.0.0.1:5434/shopee_dev`), chạy `npm run dev:backend`, sau đó thử lần lượt:
  1. **Fixture A:** `POST /api/v1/collections` tạo 2 danh sách, `POST /api/v1/watch-items` thêm `https://shopee.vn/product/88201679/45703342049` (hoặc link rút gọn `https://s.shopee.vn/fixture-a`) gắn vào cả 2 danh sách; thêm thêm 1 bản chọn phân loại `"Đen XL"` để xem `matchState=UNRESOLVED` không nhận giá chung.
  2. **Fixture C:** Thêm 3 mã `1589295236` (hợp lệ), `7770000001` (stale), `7770000002` (missing) vào một Collection.
  3. **Lịch sử & Làm mới:** Gọi `GET /api/v1/products/:id/history?resolution=daily` và `resolution=observed`; gửi `POST /api/v1/refreshes` 2 lần với cùng `Idempotency-Key` (nhận cùng `jobId`), rồi đổi `Idempotency-Key` gửi lại ngay trong 60/180/300 giây để thấy `429 REFRESH_COOLDOWN` kèm `Retry-After`; đọc `GET /api/v1/jobs/:id`.
  4. **Độ bền sau restart:** Dừng `npm run dev:backend`, khởi động lại rồi gọi lại `GET /api/v1/watch-items`, `GET /api/v1/products/:id/history` và `GET /api/v1/jobs/:id` để xác nhận dữ liệu giữ nguyên trong PostgreSQL.
  *(Lưu ý: cảnh báo tự động, hộp thư alert, SSE và lịch chạy nền pg-boss **chưa** được triển khai trong Giai đoạn II.)*
- Tệp và quyết định thay đổi —
  - `apps/backend/prisma/schema.prisma` và `apps/backend/prisma/migrations/20261215030000_observations_units_cooldowns/migration.sql`: thêm `price_history` (ràng buộc giá > 0, unique `(series_id, seq)`, unique `sample_key`, index `(series_id, received_at DESC, seq DESC)`, partial index cho `quality = 'SUSPECT'`, cờ `after_gap`), gắn FK `price_series.latest_valid_point_id -> price_history(id)`, thêm `fetch_units` (partial unique `active_key` khi `QUEUED`/`RUNNING`/`RETRY_WAIT`), gắn FK `job_items.unit_id -> fetch_units(id)`, thêm `price_checks` (unique `(unit_id, attempt_no)`, TTL index), `raw_payloads` (TTL 7 ngày, chỉ lưu JSON đã lọc) và `cooldowns` (PK `(owner_id, scope_type, scope_id)`).
  - `apps/backend/src/modules/pricing/quality.ts`: hàm thuần `assess(sample, previous, policy)` và `isFreshProofValid`: `db` cùng giá không gia hạn `lastFreshAt` và không sinh điểm thừa; `db` đổi giá ghi điểm nhưng chưa đủ bằng chứng cho alert (`needsRefresh=true`); tách `SUSPECT` (giảm/tăng >= 50% / >= 80% bằng phép nhân `BigInt`) khỏi `latest_valid_point_id`; loại giá 0, tiền tệ khác VND, sai SKU, phản hồi `stale`/trễ.
  - `apps/backend/src/modules/pricing/observations.service.ts`: `recordResult(tx, result)` khóa hàng `price_series` (`FOR UPDATE`), kiểm tra `claimVersion` và chống lặp `(unit_id, attempt_no)`, luôn ghi `price_checks` (TTL 30 ngày đạt / 90 ngày lỗi), lưu `raw_payloads` đã lọc (TTL 7 ngày), chỉ dịch con trỏ `latest_valid_point_id` và `last_fresh_at` khi đạt quy tắc, không tự đánh dấu `REMOVED` khi mã thiếu.
  - `apps/backend/src/modules/pricing/daily-history.service.ts`: nối `resolution=observed` đọc `price_history` (loại `SUSPECT`/`REJECTED`) và tính trung bình theo thời lượng `computeObservedStatistics` tách biệt hoàn toàn khỏi `daily`.
  - `apps/backend/src/modules/watchlists/{watch-items.service.ts,import.service.ts}`: kích hoạt hai bộ lọc động `view=PRICE_DROP` (so 2 điểm hợp lệ gần nhất cùng đoạn liên tục, bỏ qua `afterGap=true` và `UNRESOLVED`) và `view=TARGET_REACHED` (cần bằng chứng `api` còn hạn <= 180 phút và không áp cho `UNRESOLVED`); nối Add và Import Confirm dùng chung `BatchRunner`.
  - `apps/backend/src/modules/tracking/{batch-runner.ts,refresh.service.ts,tracking.controller.ts,dto/tracking.dto.ts,tracking.module.ts}`: `POST /api/v1/refreshes` kiểm tra quyền, replay `Idempotency-Key` trước cooldown, khóa hàng cooldown nguyên tử (`60/180/300` giây cố định, không kéo dài timer khi trả `429`), chia sẻ `fetch_unit` đang chạy khi trùng phạm vi, chạy lô tuần tự ngoài transaction và đánh dấu phần đang chạy bị gián đoạn thành `RETRY_WAIT`/`PARTIAL` khi khởi động lại (`recoverInterruptedUnits`).
  - Test mới/mở rộng: `tests/unit/quality.spec.ts` (3 tests gồm ví dụ trung bình thời lượng có gap), `tests/e2e/refresh.spec.ts` (3 tests gồm `shares concurrent refresh job`, biên ±1s của 60/180/300s, Fixture C lỗi giữa batch, `PRICE_DROP`/`TARGET_REACHED`, trùng đơn-collection và phục hồi restart), mở rộng `tests/integration/history.spec.ts` (thêm ca `resolution=observed`).
- Cấu hình, migration, dữ liệu có thể bị ảnh hưởng — Thêm migration `20261215030000_observations_units_cooldowns` (không sửa các migration M2/M4/M5). Đã kiểm chứng áp nâng cấp từ M5 trên `shopee_test` và áp sạch cả 4 migration từ đầu trên schema rỗng `m6_clean_check` (đã dọn sau kiểm tra). DB dev chưa bị tự động đụng chạm.

## Bằng chứng

| Lệnh hoặc ca | Môi trường và dữ liệu | Kết quả thực, số test, exit code | Giới hạn |
|---|---|---|---|
| `npm run test:unit '--' -t "does not renew freshness"` (trước khi tạo `quality.ts`) | Fixture, Node `v22.12.0` | Exit 1; lỗi đúng nguyên nhân `Cannot find module '../../src/modules/pricing/quality'` | — |
| `npm run test:e2e '--' -t "shares concurrent refresh job"` (trước khi tạo `TrackingController` & `RefreshService`) | Fixture + PostgreSQL test `127.0.0.1:5433/shopee_test` | Exit 1; lỗi đúng nguyên nhân `expected 404 to be 202` | — |
| `npm run db:generate` + `npm run db:test:prepare` | PostgreSQL test `127.0.0.1:5433/shopee_test` (nâng cấp từ M5) | Exit 0; áp `20261215030000_observations_units_cooldowns` thành công | — |
| `prisma migrate deploy` trên schema rỗng `m6_clean_check` rồi `DROP SCHEMA` | PostgreSQL test `127.0.0.1:5433/shopee_test` | Exit 0; áp lần lượt cả 4 migration từ đầu | — |
| `npm run verify` (`format:check`, `typecheck`, `lint`, `build`, `test:unit`, `test:integration`, `test:e2e`) | Fixture + PostgreSQL test `127.0.0.1:5433/shopee_test` | Exit 0 toàn bộ; **14 file test, 43/43 tests passed** (19 unit + 10 integration + 14 e2e) | Chưa có scheduler tự động (M7), recovery gap tự động/xác minh review (M8), cảnh báo/SSE (M9) và chạy live |

## Chuyển tiếp & Điểm cần chốt trước M7 (Quyết định 2.4.3)

- **Quyết định 2.4.3 cần người dùng chốt trước khi bắt đầu Giai đoạn III (M7):**
  - *Ví dụ minh họa:* Giả sử nguồn có **150 lượt lấy mới/phút**, dành riêng **30 lượt** cho thao tác tay và đến giữa phút người dùng mới bấm **5 lượt** (còn **25 lượt** chưa dùng trong phần thủ công).
  - **Phương án 1 (Mượn toàn bộ 25 suất còn lại):** Cho lịch tự động mượn hết 25 lượt để tận dụng tối đa quota, tránh bỏ phí. *Đánh đổi:* Nếu người dùng bấm Refresh ở cuối phút có thể phải đợi sang cửa sổ phút tiếp theo.
  - **Phương án 2 (Giữ dự phòng cứng 5 suất, chỉ cho mượn tối đa 20):** Luôn giữ lại một vùng đệm (ví dụ 5 lượt) cho thao tác tay cuối phút để giảm chờ. *Đánh đổi:* Có thể bỏ phí tối đa 5 suất nếu không ai bấm tay cuối phút đó.
  - **Cần chốt kèm:** (a) chọn phương án mượn & mức đệm dự phòng, (b) thời gian chờ tối đa (starvation threshold) trước khi nâng ưu tiên tạm cho các sản phẩm `LOW`, (c) cách tính cửa sổ quota (cố định theo phút/reset từ provider hay trượt).
- Lỗi còn lại, điều chưa kiểm chứng, rủi ro và file cần xem —
  - Cảnh báo (`alert_rules`, `alert_events`), nhóm so sánh, SSE (`GET /events`), scheduler pg-boss (`schedules`, `sale_events`, `quota_windows`) và quy trình xác minh điểm `SUSPECT` (`price_reviews`) thuộc Giai đoạn III (M7–M9).
  - Chưa chạy kiểm chứng live AddLiveTag (mọi kiểm thử hiện chạy ngoại tuyến với `PROVIDER_MODE=fixture`).
  - DB dev (`127.0.0.1:5434/shopee_dev`) cần người dùng chạy `npm run db:migrate` và `npm run db:seed` sau khi duyệt/trước khi demo Swagger bằng `npm run dev:backend`.
- Hành động kế tiếp cụ thể — Dừng tại đây chờ người dùng review toàn bộ **Giai đoạn II (M3–M6)** trên nhánh `feat/phase2-core`, chốt **quyết định 2.4.3** vào [docs/DECISIONS.md](../DECISIONS.md), sau đó mới duyệt merge vào `main` và chuyển sang **Giai đoạn III (M7–M9)** theo [docs/plans/03-automation.md](../plans/03-automation.md) trên nhánh `feat/phase2-automation` (bắt đầu bằng `tests/unit/schedule.spec.ts`).
- Đã cập nhật PROGRESS và tài liệu liên quan — [docs/PROGRESS.md](../PROGRESS.md), [README.md](../../README.md), [CHANGELOG.md](../../CHANGELOG.md), [docs/PROJECT_OVERVIEW.md](../PROJECT_OVERVIEW.md).
- Nếu kết thúc giai đoạn — **Kết thúc Giai đoạn II (M3–M6).** Đề nghị người dùng:
  1. Review nhánh `feat/phase2-core` (các commit tính năng `da4333a`, `cc44034`, `1e00270`, `8382b6d`, `7fe7ded` cùng các handoff M3–M6) và chạy thử `npm run db:test:prepare`, `npm run verify` + demo Swagger.
  2. Chốt quyết định **2.4.3** để ghi vào `docs/DECISIONS.md`.
  3. Xác nhận duyệt merge `feat/phase2-core` vào `main`. Sau khi merge và chạy lại `npm run verify` trên `main`, đề xuất push `main` lên repo GitHub private và gắn tag mốc ổn định tiếp theo (`v0.2.0`) — chỉ thực hiện push/tag khi người dùng yêu cầu riêng.
- Quyền và kết quả thực — Đã được người dùng duyệt chốt mục 2.4.3 (Phương án 2 · vùng đệm cứng 5 lượt, 20% manual, LOW starvation 12 giờ, cửa sổ cố định theo `reset_at`/60s), duyệt merge `feat/phase2-core` vào `main`, và yêu cầu push `main` kèm tag `v0.2.0` sau khi chạy lại `npm run verify` trên `main`.
