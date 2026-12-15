# Phase 2 · Lộ trình M0–M11

[Bàn giao cho Sol](../handoffs/PHASE_2_HANDOFF.md) · [Tiến độ thật](../PROGRESS.md) · [Tiêu chí chung](../testing/ACCEPTANCE.md)

Công việc đi lần lượt theo bảng. Mỗi mốc sử dụng kết quả ngay phía trên. Cột cuối là bằng chứng cần tạo, chưa phải kết quả chạy. Làm việc trong nhánh riêng, test và bàn giao từng milestone, chỉ cần review tổng thể ở bốn mốc trừ khi phát sinh thay đổi lớn, rủi ro dữ liệu hoặc trở ngại nghiêm trọng.

| Mốc | Phạm vi | Bằng chứng có thể kiểm chứng |
|---|---|---|
| [M0](../plans/01-foundation.md) | Rà soát repo Git hiện có và tệp được chọn, hướng dẫn và cấu hình làm việc | Danh sách tệp dự kiến, không có key, dữ liệu cá nhân hay file sinh tự động. |
| [M1](../plans/01-foundation.md) | Nest, TypeScript, Vitest, npm, cấu hình, Swagger | Cài sạch được, liveness 200 và lỗi DTO chuẩn. |
| [M2](../plans/01-foundation.md) | Compose, Prisma, migration, Actor | Hai DB biệt lập, seed lặp, test truy cập chéo và chặn nhầm DB. |
| [M3](../plans/02-core.md) | Provider và parser | Link dài, ngắn, trùng, lỗi từng dòng và retry-after có fixture. |
| [M4](../plans/02-core.md) | Catalog, subject, giá theo ngày | Đọc lại từ DB sau restart, giữ ID lớn và phân loại chưa khớp. |
| [M5](../plans/02-core.md) | Collection, nhập lô, sở hữu và mua hàng | Một link hai danh sách, khôi phục thùng rác và hai owner tách biệt. |
| [M6](../plans/02-core.md) | Refresh, lịch sử quan sát, cooldown | Demo Swagger từ link đến lịch sử, test hai lần nhấn đồng thời. |
| [M7](../plans/03-automation.md) | pg-boss, ngân sách, lịch, Sale Mode | Giả lập lịch, giới hạn được duyệt, claim đồng thời không lấy trùng. |
| [M8](../plans/03-automation.md) | Retry, phục hồi, xác minh | Restart tại điểm lỗi, bù ngày, giữ gap giờ và xác minh có dấu vết. |
| [M9](../plans/03-automation.md) | Nhóm so sánh, ngưỡng và SSE | Cùng giá xuống ngưỡng sinh một cảnh báo, đóng tab vẫn theo dõi được. |
| [M10](../plans/04-operations.md) | Health, log, backup, dọn dữ liệu | Thử restore vào DB tách biệt, thử pause/resume, kiểm tra TTL. |
| [M11](../plans/04-operations.md) | Hồi quy, độ bền và nghiệm thu | Bảng F01–F15 có trạng thái, bằng chứng, giới hạn. Tách thử ngắn, mô phỏng và chạy thật. |

## Bốn buổi review

| Sau mốc | Demo tối thiểu | Quyết định |
|---|---|---|
| M2 · Nền tảng | Dựng từ README, chỉ ra hai DB, chạy kiểm tra và mở Swagger. | Duyệt nền tảng hoặc trả lỗi cụ thể. |
| M6 · Chức năng chính | Thêm hai link cùng mã, đổi Watchlist, kiểm tra lịch sử và bấm refresh hai lần. | Duyệt phần thủ công. Giải thích bằng số và chốt 2.4.3 trước M7. |
| M9 · Tự động hóa | Mất mạng giả lập, xem lại gap, nhận đúng một cảnh báo tạm dù cùng kết quả được xử lý hai lần. | Duyệt tự động hóa và các giới hạn của nguồn. |
| M11 · Vận hành | Kiểm tra backup khôi phục được và báo cáo độ tin cậy có mẫu số. | Xác nhận tiêu chí đạt, thiếu hoặc hoãn có chủ đích trước Phase 3. |

Mỗi buổi nêu nhánh, commit, phần thay đổi, test, lỗi và cách quay lại. Chờ duyệt merge. Sau khi merge, chạy lại kiểm tra trên main, chủ động đề xuất push và tag nếu đủ điều kiện. Chỉ thực hiện push khi người dùng yêu cầu. Ngoài bốn mốc, có thể đề xuất lưu checkpoint sớm trước thay đổi lớn hoặc chuyển máy.

## Cách chỉnh phạm vi

Nếu một mốc không đạt, sửa trong cùng phạm vi, chạy lại test và ghi rõ phần còn thiếu. Không chuyển sang giai đoạn kế tiếp khi phần trước chưa được duyệt. Một lỗi nguồn bên ngoài không cản trở thử nghiệm bằng fixture, nhưng không dùng fixture để chấm chỉ số độ chính xác live.
