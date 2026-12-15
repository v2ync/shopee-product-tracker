# Tiến độ thực tế

**15/12/2026 · Giai đoạn I (M0–M2, tag `v0.1.0`) và Giai đoạn II (M3–M6, merge `e59434e`, tag `v0.2.0`) đã được duyệt và merge vào `main`. Mục 2.4.3 đã chốt chính thức trong [DECISIONS.md](DECISIONS.md). Sẵn sàng sang Giai đoạn III (M7–M9) khi được giao.**

- Phase 1 tạm dừng theo lựa chọn của người dùng. Bằng chứng và giới hạn ở [KNOWN_ISSUES](KNOWN_ISSUES.md). Không đợi đủ 72 giờ để viết backend.
- Nền tảng Phase 2 (`main`, `v0.1.0`) gồm workspace gốc, backend NestJS (`apps/backend/`), Vitest, Docker Compose 2 PostgreSQL tách biệt (`shopee_dev`: `5434`, `shopee_test`: `5433`), migration M2 và seed `local-owner` + `ADDLIVETAG`.
- Giai đoạn II đã merge vào `main` (`e59434e`, tag `v0.2.0`) với 4 migration kiểm chứng cả nâng cấp và dựng mới, **14/14 file test (43/43 tests passed)** qua `npm run verify`:
  - **M3 (`da4333a`):** Parser URL/ID lớn Shopee, HTTP client & mapper AddLiveTag, `FixturePriceProvider`, DI token `PRICE_PROVIDER`.
  - **M4 (`cc44034`):** Catalog (`shops`, `products`, `variants`, `subjects`, `price_series`, `daily_prices`), đồng thời an toàn, guard SKU/listing, lịch sử theo ngày chia lô 20 + tách đôi khi truncated.
  - **M5 (`1e00270`):** `watch_items`, `collections` (seed mặc định), `tags`, `memberships`, `item_tags`, `purchases`, `import_previews`/`import_rows`, `request_receipts`, `jobs`/`job_items`, cách ly chéo owner, vòng đời 30 ngày thùng rác & nhập lô idempotent.
  - **M6 (`7fe7ded`, nối tiếp `8382b6d`):** `quality.ts` (`assess`), `price_history`, `price_checks`, `raw_payloads`, `fetch_units` (reserve nguyên tử `ON CONFLICT DO NOTHING`), `cooldowns`, `ObservationsService`, `BatchRunner`, `RefreshService` (`60/180/300`s, `Idempotency-Key`), `resolution=observed` với trung bình theo thời lượng, và 2 bộ lọc động `PRICE_DROP`/`TARGET_REACHED`.
- **Chưa triển khai (thuộc Giai đoạn III–IV):** lịch tự động pg-boss, phân bổ quota 2.4.3 (đã chốt Phương án 2 tại [DECISIONS.md](DECISIONS.md)), Sale Mode (M7), retry/circuit/gap backfill/price reviews (M8), nhóm so sánh/cảnh báo/SSE (M9), backup/restore & monitoring quản trị (M10–M11).

| Giai đoạn | Trạng thái từng milestone | Bàn giao | Duyệt merge / push |
|---|---|---|---|
| I | M0 (`fb4ec31`), M1 (`d43779d`), M2 (`b7878a2`) đã duyệt | [M0](handoffs/M0-handoff.md) · [M1](handoffs/M1-handoff.md) · [M2](handoffs/M2-handoff.md) | Đã duyệt & merge (`b90013b` / `3da6f36`) · đã push `main` + tag `v0.1.0` |
| II | M3 (`da4333a`), M4 (`cc44034`), M5 (`1e00270`), M6 (`7fe7ded`) đã duyệt | [M3](handoffs/M3-handoff.md) · [M4](handoffs/M4-handoff.md) · [M5](handoffs/M5-handoff.md) · [M6](handoffs/M6-handoff.md) | Đã duyệt & merge (`e59434e`) · push `main` + tag `v0.2.0` |
| III | M7, M8, M9 chưa bắt đầu (đã mở khóa sau khi chốt 2.4.3) | Chưa có | Chưa / chưa |
| IV | M10, M11 chưa bắt đầu | Chưa có | Chưa / chưa |

## Việc cần quay lại

- **Trước M7 (đã chốt ngày 15/12/2026)** — Mục 2.4.3 đã chốt **Phương án 2** (20% manual, giữ cứng vùng đệm 5 lượt, mượn phần dư cho lịch tự động, nâng ưu tiên tạm `LOW` sau 12 giờ quá hạn, cửa sổ cố định theo `reset_at`/60 giây, đếm theo số mã sản phẩm). Xem chi tiết tại [DECISIONS.md](DECISIONS.md).
- **M1–M2 (đã hoàn thành)** — Đã chốt và khóa bộ phiên bản tương thích qua `package-lock.json` và ghi trong [README](../README.md) (Node `>=22.12.0 <23.0.0`, NestJS 11.2.12, Prisma 6.19.0, Vitest 3.2.7).
- **M7–M10** — Ngưỡng biến động, retry, circuit, chu kỳ thích nghi, lịch backup và retention bản sao là mặc định đề xuất. Ghi cấu hình đã dùng và căn cứ vào handoff từng mốc.
- **Khi cần gọi live** — Xác nhận key hiện hành qua backend. Key từng chia sẻ trong chat nên chủ sở hữu cần thay trước khi triển khai rộng. Không gửi lại qua chat hoặc lưu vào tài liệu.

## Cập nhật khi chuyển người

Thay trạng thái từng milestone bằng đang làm, cần xử lý, chờ duyệt hoặc đã duyệt. Ghi ngày, nhánh, commit gần nhất, link bản bàn giao, test chưa đạt và việc tiếp theo. Tách trạng thái người dùng đã duyệt merge khỏi việc đã push thực tế. Chỉ cập nhật kết quả sau khi có bằng chứng.
