# Shopee Product Tracker · Hồ sơ dự án

**15/12/2026 · Phase 2 đã hoàn thành và merge vào `main` Giai đoạn I (M0–M2, tag `v0.1.0`) và Giai đoạn II (M3–M6, tag `v0.2.0`), chốt đủ 38/38 quyết định (gồm 2.4.3), sẵn sàng cho Giai đoạn III (M7–M9).** Dự án phục vụ một người mua tại Việt Nam. Mục tiêu là biết giá bán một món đã thay đổi ra sao sau khi dán link một lần, ngay cả khi đã đóng Shopee. Giá đối chiếu là giá trước voucher cá nhân, xu và phí vận chuyển.

**Bắt đầu từ [hướng dẫn bàn giao cho Sol](handoffs/PHASE_2_HANDOFF.md)** nếu bạn tiếp quản công việc. Để duyệt phạm vi, đọc [đặc tả](PHASE_2_SPEC.md) và [bốn mốc nghiệm thu](roadmaps/PHASE_2_ROADMAP.md).

## Từ một link đến một quyết định mua

Ví dụ giả lập với một phiên bản xác định. Người dùng thêm bàn phím giá 890.000đ vào hai Collection và đặt mục tiêu 750.000đ. Tracker chỉ hỏi nguồn một lần cho cùng lượt. Khi giá đạt 740.000đ, tracker lưu biến động và tạo một sự kiện cho người theo dõi. Giá quay lại 890.000đ rồi hạ xuống 740.000đ là một đợt mới. Nếu 99.000đ chỉ là giá chung của trang bán kèm keycap, tracker không được quy giá đó cho phiên bản bàn phím.

| Mốc | Người dùng có thể kiểm tra |
|---|---|
| Sau M2 | Chạy backend ở máy cá nhân, phân biệt database phát triển và kiểm thử. |
| Sau M6 | Dùng Swagger thêm link, quản lý danh sách, xem giá và làm mới thủ công. |
| Sau M9 | Đóng trình duyệt, giữ tiến trình chạy, xem các lượt theo dõi và cảnh báo đã lưu khi quay lại. |
| Sau M11 | Đọc kết quả nghiệm thu, xem tình trạng nguồn, thử phục hồi một bản sao vào database riêng. |

## Giới hạn cần nhớ

- **Phase 1 tạm dừng.** CLI JavaScript còn ở [experiments/addlivetag](../experiments/addlivetag/README.md). Chỉ dùng tham khảo. [Bàn giao cũ](../handoff.md) dành cho thử nghiệm. Không khởi động lại đợt 72 lượt.
- **Phase 2 là backend.** Chạy Node.js trên Windows và PostgreSQL trong Docker. Máy phải thức và có mạng để lấy giá thật. Muốn tắt máy cá nhân mà vẫn theo dõi được cần triển khai trên máy chủ ở Phase 5.
- **Phase 3** làm giao diện. **Phase 4** triển khai kênh thông báo và phân tích nâng cao. **Phase 5** triển khai server, xác thực và sao lưu ngoài máy. **Phase 6** mới xem xét AI. Chưa phê duyệt thêm sàn, đăng ký công khai hoặc phát hành thương mại.
- Không dùng tài khoản, cookie, profile trình duyệt hay CAPTCHA của Shopee. Chưa có chứng cứ rằng AddLiveTag theo kịp Flash Sale hoặc phân biệt được giá từng SKU. Đọc [giới hạn thực tế](KNOWN_ISSUES.md).

## Bản đồ tài liệu

| Câu hỏi | Nơi đọc |
|---|---|
| Tôi đang ở bước nào, được phép làm gì? | [Tiến độ](PROGRESS.md) · [Quy tắc chung](../AGENTS.md) |
| Điều gì đã chốt, điều gì được hoãn? | [38 quyết định](DECISIONS.md) · [Để sau](FUTURE_FEATURES.md) · [Ghi chú gốc](phase-2-notes.md) |
| Hành vi nào cần giữ? | [Đặc tả và ví dụ nghiệm thu](PHASE_2_SPEC.md) |
| Module nào gọi module nào? | [Kiến trúc](architecture/ARCHITECTURE.md) · [Kết nối AddLiveTag](modules/addlivetag.md) · [Bộ theo dõi](modules/tracking.md) |
| Lưu và truy vấn thế nào? | [PostgreSQL](architecture/DATABASE.md) · [REST và SSE](architecture/API_DESIGN.md) |
| Kiểm chứng và bàn giao ra sao? | [Kế hoạch kiểm thử](testing/ACCEPTANCE.md) · [Mẫu bàn giao](handoffs/MILESTONE_TEMPLATE.md) |

Tài liệu dùng đường dẫn tương đối từ thư mục gốc. Các lệnh của Phase 2 là hợp đồng dự kiến mà Sol sẽ tạo dần. Chỉ chạy lệnh sau khi milestone tạo ra nó đã hoàn thành.
