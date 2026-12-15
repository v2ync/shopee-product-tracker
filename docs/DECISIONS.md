# Sổ quyết định Phase 2

Đối chiếu với [ghi chú đã chốt](phase-2-notes.md) ngày 15/12/2026. Mã mục ổn định dùng khi review. **37 mục đã chọn, một mục tạm chọn là 2.4.3.** Ký tự A–D chỉ có nghĩa trong từng câu hỏi. Các giá trị gợi ý trong tài liệu kỹ thuật không tự trở thành quyết định của người dùng.

| Mục | Lựa chọn | Lý do và hệ quả | Mốc chính |
|---|---|---|---|
| 2.1 | C · Sản phẩm và phân loại | Giữ được link dù nguồn chưa biết SKU, tránh gán giá phụ kiện cho phiên bản chính. | M4 |
| 2.2 | C · Đa nguồn, cảnh báo sớm | Ghi xuất xứ, gửi sự kiện chưa xác minh để tránh bỏ lỡ deal, chỉ tích hợp AddLiveTag trước. | M3, M8–9 |
| 2.3.1 | B · PostgreSQL tự quản lý | Dùng một hệ quản trị xuyên suốt máy cá nhân và server. | M2 |
| 2.3.2 | B · Dừng lấy giá khi không còn người theo dõi | Giữ lịch sử, tiết kiệm quota, bù khi theo dõi lại. | M5–7 |
| 2.3.3 | C · Lưu kết hợp | Giữ mốc thay đổi lâu dài, giới hạn nhật ký 30/90 ngày và JSON 7 ngày. | M4, M6, M10 |
| 2.3.4 | D · Sao lưu cục bộ trước | Dễ thử phục hồi ngay, bổ sung bản sao cloud mã hóa khi deploy. | M10 |
| 2.4.1 | D · Ưu tiên và thích nghi | Có thể khóa lịch riêng, tách lần kiểm tra khỏi yêu cầu nguồn lấy mới. | M7 |
| 2.4.2 | C · Sale Mode theo lịch và thủ công | Chọn toàn bộ, Collection hoặc từng món, tự quay về lịch thường. | M7 |
| 2.4.3 | **Tạm C · Phân bổ linh hoạt** | Cần ví dụ số và người dùng duyệt cách mượn quota, dự phòng và chống chờ lâu trước M7. | Review M6 |
| 2.4.4 | B · Cooldown cố định | 60 giây từng sản phẩm, 180 giây từng Watchlist, 300 giây toàn bộ, kể cả Sale Mode. | M6 |
| 2.4.5 | B · Phục hồi chủ động | Ưu tiên giá hiện tại, bù lịch sử theo ngày, giữ khoảng trống theo giờ. | M8 |
| 2.5.1 | C · Collections và Tags | Một món thuộc nhiều danh sách, chỉ một nguồn lịch sử. | M5 |
| 2.5.2 | B · Thêm đơn và hàng loạt | Dán link, ID, văn bản, CSV và JSON, xem trước và xử lý trùng. | M5 |
| 2.5.3 | B · Vòng đời cá nhân | Đã mua có tùy chọn theo dõi tiếp, thùng rác 30 ngày. | M5 |
| 2.5.4 | B · Ghi chú, thích, ghim, mute, ưu tiên | Tùy chỉnh hàng loạt mà không tự nâng mức theo dõi. | M5 |
| 2.5.5 | B · So sánh thủ công | Người dùng chọn các phiên bản tương đương và mục tiêu nhóm. | M9 |
| 2.6.1 | C · Backoff và circuit breaker | Giãn lần thử và tạm ngắt nguồn lỗi diện rộng. | M8 |
| 2.6.2 | C · Xác minh kết hợp | Tách giá nghi vấn khỏi thống kê, lưu dấu quyết định đúng hoặc sai. | M8 |
| 2.6.3 | B · Giám sát tiêu chuẩn | Có dữ liệu cho Dashboard, thao tác quản trị và log đã lọc. | M10 |
| 2.7.1 | B · Modular Monolith | Một backend nhiều module, vận hành đơn giản. | M1 |
| 2.7.2 | B · Sẵn sàng nhiều người dùng | Owner mặc định, quyền sở hữu ngay từ schema, local riêng tư trước. | M2, M5 |
| 2.7.3 | B · Sẵn sàng nhiều sàn | Tách platform và provider, ID duy nhất trong từng sàn. | M3–4 |
| 2.8.1 | B · TypeScript | Chia sẻ kiểu dữ liệu và phát hiện lỗi sớm. | M1 |
| 2.8.2 | A · Node.js LTS | Tận dụng môi trường và kinh nghiệm Phase 1, kiểm tra tương thích khi cài. | M1 |
| 2.8.3 | B · NestJS | Tổ chức controller, service và module thống nhất. | M1 |
| 2.8.4 | A · Prisma và SQL tham số | Migration có phiên bản, dùng SQL khi cần thống kê phức tạp. | M2 |
| 2.8.5 | B · pg-boss | Lịch, hàng đợi và retry trên PostgreSQL hiện có. | M7 |
| 2.8.6 | C · REST và SSE | API v1, Swagger, phân trang, lọc, sắp xếp, lỗi chuẩn và tiến độ trực tiếp. | M1, M9 |
| 2.8.7 | A · Vitest | Sáu nhóm test, đồng hồ giả tách biệt phép đo thật. | M1–11 |
| 2.8.8 | B · Hybrid Docker | Backend local, PostgreSQL Compose, volume và DB test riêng. | M2 |
| 2.8.9 | A · npm | Một hệ quản lý dependency và lockfile gốc. | M1 |
| 2.9.1 | B · npm Workspaces | Một repo cho ứng dụng và thư viện chung khi cần. | M0–1 |
| 2.9.2 | D · Code tiếng Anh, tài liệu tiếng Việt | Giữ code nhất quán và dễ học qua tài liệu module. | M0–11 |
| 2.9.3 | Feature Branch, Conventional Commits, Version Tags, Semi-Autonomous | Tự commit nhánh riêng, người dùng duyệt merge và quyết định push riêng. | M0–11 |
| 2.9.4 | B · Biến môi trường và trạng thái key | Chỉ backend giữ key, không hiển thị giá trị cho frontend. | M1, M10 |
| 2.9.5 | C · TDD và điều kiện nghiệm thu | Có bằng chứng trước và sau khi thay đổi, bảo vệ migration. | M0–11 |
| 2.9.6 | B · Tài liệu và bàn giao tiêu chuẩn | Lưu tiến độ và kết quả test trong từng bàn giao. | M0–11 |
| 2.10.1 | B · Bốn giai đoạn | Sol tự làm từng giai đoạn, người dùng review sau M2, M6, M9, M11. | M0–11 |

## Cách thay đổi quyết định

Khi phát hiện mâu thuẫn, trích mã mục, mô tả bằng chứng, phương án và ảnh hưởng đến dữ liệu, API, test. Ghi lựa chọn mới cùng ngày và người duyệt sau khi có xác nhận. Cập nhật đặc tả liên quan và ghi chú ở [tiến độ](PROGRESS.md). Không ghi đè lịch sử thảo luận.
