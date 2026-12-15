# Tiến độ thực tế

**15/12/2026 · Giai đoạn I (M0–M2) đã được duyệt, merge vào `main` (`3da6f36`, tag `v0.1.0`) và push hoàn tất. Đang triển khai Giai đoạn II (M3–M6) trên nhánh `feat/phase2-core`.**

- Phase 1 tạm dừng theo lựa chọn của người dùng. Bằng chứng và giới hạn ở [KNOWN_ISSUES](KNOWN_ISSUES.md). Không đợi đủ 72 giờ để viết backend.
- Nền tảng Phase 2 đã có đủ trong `main` (`v0.1.0`): workspace gốc `package.json`/`package-lock.json`, backend TypeScript NestJS (`apps/backend/`), bộ test Vitest, Docker Compose với hai PostgreSQL tách biệt (`shopee_dev` ở `127.0.0.1:5434`, `shopee_test` ở `127.0.0.1:5433`), migration đầu tiên (`users`, `data_sources`) và seed idempotent `local-owner` + `ADDLIVETAG`.
- Đang làm theo [kế hoạch II](plans/02-core.md) trên nhánh `feat/phase2-core` (base `main` tại `3da6f36`). Điểm dừng tiếp theo là review sau M6 và chốt mục 2.4.3. Không bật lịch tự động hay gọi API live trong bộ test fixture.

| Giai đoạn | Trạng thái từng milestone | Bàn giao | Duyệt merge / push |
|---|---|---|---|
| I | M0 (`fb4ec31`), M1 (`d43779d`), M2 (`b7878a2`) đã duyệt | [M0](handoffs/M0-handoff.md) · [M1](handoffs/M1-handoff.md) · [M2](handoffs/M2-handoff.md) | Đã duyệt & merge (`b90013b` / `3da6f36`) · đã push `main` + tag `v0.1.0` |
| II | M3 (`da4333a`), M4 (`cc44034`), M5 (`1e00270`) hoàn thành cục bộ; M6 đang làm | [M3](handoffs/M3-handoff.md) · [M4](handoffs/M4-handoff.md) · [M5](handoffs/M5-handoff.md) | Chưa / chưa |
| III | M7, M8, M9 chưa bắt đầu | Chưa có | Chưa / chưa |
| IV | M10, M11 chưa bắt đầu | Chưa có | Chưa / chưa |

## Việc cần quay lại

- **Trước M7** — Chốt tỷ lệ mượn quota, mức dự phòng thủ công và thời gian chờ tối đa cho LOW trong mục 2.4.3. Xem [ví dụ 150 lượt](modules/tracking.md).
- **M1–M2 (đã hoàn thành)** — Đã chốt và khóa bộ phiên bản tương thích qua `package-lock.json` và ghi trong [README](../README.md) (Node `>=22.12.0 <23.0.0`, NestJS 11.2.12, Prisma 6.19.0, Vitest 3.2.7).
- **M7–M10** — Ngưỡng biến động, retry, circuit, chu kỳ thích nghi, lịch backup và retention bản sao là mặc định đề xuất. Ghi cấu hình đã dùng và căn cứ vào handoff từng mốc.
- **Khi cần gọi live** — Xác nhận key hiện hành qua backend. Key từng chia sẻ trong chat nên chủ sở hữu cần thay trước khi triển khai rộng. Không gửi lại qua chat hoặc lưu vào tài liệu.

## Cập nhật khi chuyển người

Thay trạng thái từng milestone bằng đang làm, cần xử lý, chờ duyệt hoặc đã duyệt. Ghi ngày, nhánh, commit gần nhất, link bản bàn giao, test chưa đạt và việc tiếp theo. Tách trạng thái người dùng đã duyệt merge khỏi việc đã push thực tế. Chỉ cập nhật kết quả sau khi có bằng chứng.
