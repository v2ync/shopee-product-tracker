# Ý tưởng để sau

[Bắt đầu ở Phase 2](PROJECT_OVERVIEW.md) · [Quyết định gốc](phase-2-notes.md)

Hàng đợi ý tưởng, không phải lệnh triển khai. Khi đưa một mục vào phạm vi, ghi người duyệt, giai đoạn, bằng chứng cần có và điều kiện nghiệm thu.

| Khi nào xem lại | Ý tưởng | Điều kiện để đáng làm |
|---|---|---|
| Phase 3 | Dashboard sản phẩm, biểu đồ, tiến độ SSE, tình trạng nguồn, kiểm tra kết nối, quản lý danh sách và màn hình xác minh | Backend đã có dữ liệu, API và quyền theo owner. |
| Phase 4 | Bot Telegram gửi cảnh báo, báo cáo ngày, sự cố và phục hồi | Đã khử trùng cảnh báo, có quyền gửi rõ ràng và chính sách bảo vệ địa chỉ người nhận. Cảnh báo khi server ngừng hẳn cần giám sát ngoài hệ thống. |
| Phase 4 | Điểm đáng mua, nhận diện dấu hiệu sale ảo, phân tích biến động và giá trung vị trước sale | Đủ độ phủ và cùng điều kiện giá. Phân biệt kết luận thống kê với quảng cáo trên sàn. |
| Khi deploy | Chạy toàn hệ thống bằng Compose, xác thực trước khi truy cập từ xa, backup cloud mã hóa và thử restore | Cần server, quản lý bí mật, hồ sơ phân quyền và kiểm tra phục hồi. |
| Khi cần nhập nhanh · 2.5.2 C | Gửi link qua Telegram, nút trên Chrome Extension, Share to Tracker từ điện thoại | Dùng chung quy tắc parse, preview và chống trùng. Không lưu cookie Shopee. |
| Sau khi đủ lịch sử mua · 2.5.3 C | Tổng chi tiêu theo tháng, hiệu quả săn sale, phân tích sau mua | Ghi rõ giá theo đơn vị và giá sau voucher. Ngừng theo dõi có thể tạo khoảng thiếu dữ liệu. |
| Nếu cooldown cản trở · 2.4.4 C | 15 giây khi sale, bỏ chờ cho giá quá hạn, Owner Force Refresh | Có số liệu rằng chế độ thường không đáp ứng. Luôn tuân thủ quota nguồn. |
| Khi mở cho bạn bè | Đăng nhập, mời bạn, chống truy cập chéo, quản lý tài khoản và quyền | Tách dữ liệu owner đã qua test. Xem xét khôi phục mật khẩu, xác thực hai bước và quản lý phiên. |
| Khi có nguồn thứ hai | Đối chiếu SKU, giá flash, lưu bằng chứng nguồn độc lập, xem xét Lazada và TikTok Shop | Kiểm chứng từng API, quyền sử dụng, đơn vị giá, hạn mức và độ trễ trước khi tích hợp. |
| Để sau · 2.7.3 C | Nhận diện phiên bản tương đương xuyên sàn, biểu đồ so sánh, tìm sàn rẻ nhất và mục tiêu chung | Có dữ liệu đối chiếu cùng model, phiên bản, tiền tệ và điều kiện bán. |
| Khi mở công khai | Guest tra cứu, kiểm soát tải, rà soát quyền khai thác dữ liệu, cân nhắc duy trì giá khi hết người theo dõi | Chưa mặc định được phép phân phối lại dữ liệu. Xác nhận điều kiện nguồn trước khi mở. |
| Phase 6 hoặc sau | Trợ lý hỏi đáp và phân tích tùy chọn | Ưu tiên chức năng thống kê xác định được, đo lợi ích thực trước khi bổ sung AI. |

## Ưu tiên thấp theo yêu cầu của người dùng

- **2.5.4 C** — Reminder, hạn chót mua, trường tùy chỉnh, ảnh đính kèm, lịch sử ghi chú. Chỉ xem lại khi có nhu cầu cụ thể.
- **2.5.5 C** — Tự tìm sản phẩm tương tự, nhận diện cùng model, gợi ý shop có giá tốt, phân tích uy tín và phát hiện shop mới rẻ hơn. Giữ lại so sánh thủ công trong Phase 2.

## Chưa có lý do vận hành

Chưa cần microservices, Redis, Nx/Turborepo, quản lý nhiều key qua giao diện, biểu đồ CPU/RAM, nhật ký chi tiết từng phiên agent hoặc báo cáo test riêng cho từng milestone. Đánh giá lại khi có vấn đề đo được.
