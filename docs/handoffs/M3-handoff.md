# M3 · URL và dữ liệu nguồn

- Ngày và người thực hiện — 15/12/2026, Antigravity
- Trạng thái — hoàn thành cục bộ (chờ review cuối Giai đoạn II sau M6)
- Nhánh, commit mã nguồn đã kiểm thử, base — nhánh `feat/phase2-core`, commit `da4333a`, base `main` (`3da6f36`, tag `v0.1.0`)
- Phạm vi và tiêu chí — M3 ([kế hoạch II](../plans/02-core.md)); F01; quyết định 2.2, 2.7.3, 2.8.1, 2.8.7, 2.9.4, 2.9.5, 2.9.6
- Kết quả người dùng có thể thử — Chạy `npm run test:unit` (hoặc `npm run verify`) để kiểm tra parser link Shopee (link đầy đủ, slug, short URL, ID lớn vượt `Number.MAX_SAFE_INTEGER`, chặn host giả/port/credentials), mapper đối chiếu shopId/itemId, Fixture C (3 mã chỉ có 1 giá hợp lệ), chặn redirect làm lộ key, xử lý `Retry-After` dạng HTTP date và timeout khi đọc body.
- Tệp và quyết định thay đổi —
  - `apps/backend/src/providers/price-provider.ts`: định nghĩa port `PriceProvider`, token DI `PRICE_PROVIDER`, kiểu `ProviderResult`, `ProviderBatch`, `Quote`, `DailyPoint` và lỗi chuẩn `ProviderError` đã tách khỏi bí mật/headers.
  - `apps/backend/src/providers/addlivetag/input.ts`: `parseInput(raw)` trả union `direct | short | invalid`, `normalizeItemId` giữ nguyên chuỗi ID lớn (`9007199254740993`) và loại số JS không an toàn, `parseAndResolveInputs` giữ ordinal từng dòng, chỉ gọi `resolveShortUrl` một lần cho mỗi short URL đã xác thực, khử trùng sau phân giải và không tự gọi Shopee.
  - `apps/backend/src/providers/addlivetag/client.ts`: chỉ gọi HTTPS tới `https://data.addlivetag.com`, gắn `X-API-Key`, ép `redirect: 'error'`, timeout áp cho cả bước đọc body, phân tích `Retry-After` (giây và HTTP date), chỉ thêm `clear_cache=1` khi `refresh=true`, chưa tự retry và lọc sạch key trước khi báo lỗi.
  - `apps/backend/src/providers/addlivetag/mapper.ts`: xác thực envelope và từng dòng độc lập từ `unknown`, ánh xạ lại theo đúng thứ tự yêu cầu không làm lệch ID khi thiếu dòng, loại xung đột `itemId` hai cấp, loại `shopId` lệch link, chỉ nhận VND nguyên dương (loại giá lẻ `.5`, `500k`, tiền tệ khác VND), bỏ các trường affiliate và không ép `null` limit về `0`.
  - `apps/backend/src/providers/addlivetag/adapter.ts`, `apps/backend/src/providers/fixture-provider.ts`, `apps/backend/src/providers/providers.module.ts`, `apps/backend/src/app.module.ts`: đăng ký `PRICE_PROVIDER` qua DI, mặc định `FixturePriceProvider` ngoại tuyến và chỉ bật `AddLiveTagAdapter` khi `PROVIDER_MODE=live`.
  - Fixture và test: `apps/backend/tests/fixtures/addlivetag/*.json` (7 tệp) và `apps/backend/tests/unit/provider.spec.ts` (10 test cases).
- Cấu hình, migration, dữ liệu có thể bị ảnh hưởng — Không có migration DB mới ở M3, không thay đổi `.env` hay `.env.test`. Mặc định `PROVIDER_MODE=fixture`, không gọi mạng thật trong suite kiểm thử.

## Bằng chứng

| Lệnh hoặc ca | Môi trường và dữ liệu | Kết quả thực, số test, exit code | Giới hạn |
|---|---|---|---|
| `npm run test:unit -- -t "rejects wrong shop"` (trước khi tạo `src/providers/`) | Fixture, Node `v22.12.0` | Exit 1; lỗi đúng nguyên nhân `Cannot find module '../../src/providers/addlivetag/adapter'` | — |
| `npm run verify` (`format:check`, `typecheck`, `lint`, `build`, `test:unit`, `test:integration`, `test:e2e`) | Fixture + PostgreSQL test `127.0.0.1:5433/shopee_test` | Exit 0 toàn bộ; **6 file test, 24/24 tests passed** (16 unit gồm 10 test mới của `provider.spec.ts`, 1 integration, 7 e2e) | Chưa gọi live AddLiveTag (chỉ thử fixture theo phạm vi M3) |

## Chuyển tiếp

- Lỗi còn lại, điều chưa kiểm chứng, rủi ro và file cần xem —
  - Chưa chạy đối chiếu live trên AddLiveTag (theo thiết kế chỉ chạy khi có yêu cầu kiểm chứng live riêng).
  - Trong PowerShell 5.1, khi lọc tên test qua npm cần viết `npm run test:unit '--' -t "<tên>"` vì PowerShell tiêu thụ `--` không bọc nháy trước khi truyền cho npm.
- Hành động kế tiếp cụ thể — Chuyển sang **M4 · Catalog và lịch sử theo ngày** trong [docs/plans/02-core.md](../plans/02-core.md), bắt đầu bằng viết test `apps/backend/tests/integration/catalog.spec.ts` (`upserts one listing concurrently`).
- Đã cập nhật PROGRESS và tài liệu liên quan — [docs/PROGRESS.md](../PROGRESS.md), [CHANGELOG.md](../../CHANGELOG.md).
- Nếu kết thúc giai đoạn — Chưa kết thúc Giai đoạn II (tiếp tục M4–M6 trên nhánh `feat/phase2-core`).
- Quyền và kết quả thực — Chưa merge; chưa push; mọi commit nằm cục bộ trên nhánh `feat/phase2-core`.
