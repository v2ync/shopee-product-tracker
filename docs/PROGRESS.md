# Tiến độ thực tế

**15/12/2026 · Giai đoạn I (M0–M2) đã được duyệt, merge vào `main` và gắn mốc `v0.1.0`. Sẵn sàng sang Giai đoạn II (M3–M6) khi được giao.**

- Phase 1 tạm dừng theo lựa chọn của người dùng. Bằng chứng và giới hạn ở [KNOWN_ISSUES](KNOWN_ISSUES.md). Không đợi đủ 72 giờ để viết backend.
- Có [bộ tài liệu bàn giao](handoffs/PHASE_2_HANDOFF.md). Hiện chưa có backend TypeScript, package gốc hoặc database Phase 2. Lúc kiểm tra lại ngày 15/12, Git đã có `main` theo dõi `origin/main` tại mốc cục bộ `17d7d43`. Chưa đối chiếu với máy chủ. Kiểm tra lại bằng `git status -sb` và `git log -1 --oneline` khi nhận việc. Không khởi tạo lại Git. M0 còn phần rà soát tệp, cấu hình và hướng dẫn.
- Sau khi được giao triển khai, đọc [kế hoạch I](plans/01-foundation.md), bắt đầu bằng việc kiểm tra phạm vi Git và bảo vệ dữ liệu. Không bật lịch hoặc API live khi chỉ đang đọc tài liệu.

| Giai đoạn | Trạng thái từng milestone | Bàn giao | Duyệt merge / push |
|---|---|---|---|
| I | M0 (`fb4ec31`), M1 (`d43779d`), M2 (`b7878a2`) đã duyệt | [M0](handoffs/M0-handoff.md) · [M1](handoffs/M1-handoff.md) · [M2](handoffs/M2-handoff.md) | Đã duyệt & merge / đã push `main` + tag `v0.1.0` |
| II | M3, M4, M5, M6 chưa bắt đầu | Chưa có | Chưa / chưa |
| III | M7, M8, M9 chưa bắt đầu | Chưa có | Chưa / chưa |
| IV | M10, M11 chưa bắt đầu | Chưa có | Chưa / chưa |

## Việc cần quay lại

- **Trước M7** — Chốt tỷ lệ mượn quota, mức dự phòng thủ công và thời gian chờ tối đa cho LOW trong mục 2.4.3. Xem [ví dụ 150 lượt](modules/tracking.md).
- **M1–M2** — Chọn và khóa bộ phiên bản tương thích sau khi kiểm tra cài sạch. Không lấy phiên bản đang có trên một máy làm cam kết hỗ trợ.
- **M7–M10** — Ngưỡng biến động, retry, circuit, chu kỳ thích nghi, lịch backup và retention bản sao là mặc định đề xuất. Ghi cấu hình đã dùng và căn cứ vào handoff từng mốc.
- **Khi cần gọi live** — Xác nhận key hiện hành qua backend. Key từng chia sẻ trong chat nên chủ sở hữu cần thay trước khi triển khai rộng. Không gửi lại qua chat hoặc lưu vào tài liệu.

## Cập nhật khi chuyển người

Thay trạng thái từng milestone bằng đang làm, cần xử lý, chờ duyệt hoặc đã duyệt. Ghi ngày, nhánh, commit gần nhất, link bản bàn giao, test chưa đạt và việc tiếp theo. Tách trạng thái người dùng đã duyệt merge khỏi việc đã push thực tế. Chỉ cập nhật kết quả sau khi có bằng chứng.
