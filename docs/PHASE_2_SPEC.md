# Đặc tả Phase 2 · Bộ theo dõi giá Shopee

**Bản thiết kế để duyệt · 15/12/2026** · [38 quyết định](DECISIONS.md) · [Triển khai theo giai đoạn](roadmaps/PHASE_2_ROADMAP.md)

## 1. Kết quả cần đạt

Một chủ sở hữu có thể dán link, đặt giá mục tiêu, đóng trình duyệt và quay lại xem các lần kiểm tra, lịch sử và cảnh báo. Không bắt buộc mở Shopee để nhận giá. Kết quả phải phân biệt nguồn cũ, chưa xác minh, nghi vấn, mất dữ liệu và đúng phân loại. Lưu được lý do khi hệ thống không thể kết luận.

**Cách đọc.** Các lựa chọn nghiệp vụ trong [sổ quyết định](DECISIONS.md) là phạm vi đã thống nhất. Tên tệp, trường, route, cách chia transaction, ngưỡng và chính sách xử lý trường hợp chưa bàn là **đề xuất kỹ thuật** để agent có thể làm đồng nhất. Có thể chỉnh chi tiết nhỏ kèm test và ghi chú. Riêng 2.4.3 phải hỏi trước M7. Các ví dụ số là fixture, trừ bằng chứng có nguồn ở [KNOWN_ISSUES](KNOWN_ISSUES.md).

## 2. Các hướng đã cân nhắc

| Bài toán | Hướng khác đã xét | Hướng chọn và đánh đổi |
|---|---|---|
| Lấy giá khi đóng trình duyệt | Tự động dùng phiên Shopee, hoặc chỉ dùng dữ liệu được nhập tay | Dùng API ngoài, giữ giá cơ sở và nguồn. Không cần giữ đăng nhập nhưng phụ thuộc độ phủ dữ liệu. |
| Khi thiếu phân loại | Cấm thêm link hoặc coi giá chung là giá của mọi phiên bản | Lưu link, phân biệt mục tiêu và giá tham khảo. Cảnh báo đúng SKU có thể chưa khả dụng. |
| Lưu lịch sử | Lưu mọi mẫu mãi mãi hoặc chỉ lưu thay đổi | Lưu biến động lâu dài và nhật ký ngắn hạn, cần quản lý khoảng gián đoạn riêng. |
| Vận hành | Nhiều dịch vụ và Redis hoặc cron thuần | Một ứng dụng module hóa và pg-boss. Chi phí vận hành thấp hơn, cần kiểm soát tải DB và tính lặp lại. |
| Mở rộng | Xây cả giao diện công khai và nhiều sàn ngay | Một Owner local, một sàn. Tách dữ liệu cá nhân ngay, để xác thực từ xa và nguồn khác sang giai đoạn sau. |

## 3. Luồng nghiệp vụ và tiêu chí chấp nhận

Mã F dùng để truy vết từ ý định đến test. Mỗi dòng phải có bằng chứng khi bàn giao milestone tương ứng.

| Mã | Người dùng làm gì | Kết quả quan sát được |
|---|---|---|
| F01 | Dán mã, link đầy đủ, link rút gọn hoặc đoạn chat lẫn nhiều URL | Chỉ nhận dạng đúng mẫu Shopee. Báo riêng lỗi theo dòng. Cùng mã sau khi phân giải chỉ tiêu tốn một lượt lấy giá cho cùng đợt. |
| F02 | Thêm nhanh hoặc thêm kèm cấu hình | Thêm nhanh vào danh sách mặc định, ưu tiên NORMAL. Thêm nâng cao chọn phân loại, nhiều Collection, tag, giá mục tiêu, ghi chú, ưu tiên, thông báo, tham gia Sale. |
| F03 | Nhập hàng loạt rồi xác nhận | Xem trước mới, trùng, lỗi và chờ. Không ghi Watchlist trước khi xác nhận. Lỗi một mục không làm mất các mục hợp lệ. Gửi lại cùng thao tác trả kết quả cũ. |
| F04 | Gắn một món vào hai Collection, ghim, thích, tắt chuông | Hai nơi cùng tham chiếu một mục cá nhân. Gỡ một liên kết giữ nguyên nơi kia. Ghim/thích độc lập với ưu tiên. Mute giữ lịch kiểm tra. |
| F05 | Tạm dừng, mua, lưu trữ, xóa hoặc khôi phục | Hành vi theo bảng trạng thái. Không xóa lịch sử giá chung. Dừng gọi khi người theo dõi cuối cùng ngừng hoạt động. |
| F06 | Xem chi tiết và lịch sử | Tên, shop, ảnh, đánh giá, số bán khi có, link, giá hiện tại, giá gốc nếu có, loại, nguồn, độ mới, độ phủ và khoảng trống. Nhập tối đa 730 ngày, giữ riêng giá trong ngày. |
| F07 | Bấm cập nhật sản phẩm, danh sách hoặc tất cả | Báo mã công việc, tiến độ và lần có thể thử tiếp. Giới hạn lần lượt 60/180/300 giây cả trong Sale Mode. Tôn trọng hạn mức nguồn. |
| F08 | Đặt ưu tiên, khóa lịch hoặc bật Sale Mode | Chạy tự động với trình duyệt đóng. Kiểm tra được lý do lịch kế tiếp, giai đoạn sự kiện và lần lấy mới gần nhất. |
| F09 | Khởi động lại sau mất mạng | Lấy giá hiện tại trước, ghi gap, bù ngày có sẵn, tránh phát cảnh báo từ dữ liệu bù và không gửi dồn mọi lượt đã bỏ lỡ. |
| F10 | Xem giá giảm mạnh, đánh dấu đúng/sai | Sự kiện có nhãn chờ xác minh, cách ly khỏi thống kê. Phán quyết có dấu vết. Tính lại khi hợp lệ, không nhân đôi cảnh báo cũ. |
| F11 | Lập nhóm so sánh nhiều shop | Xác nhận từng mục tương đương, đặt mục tiêu chung, xem từng chuỗi và danh sách đồng hạng rẻ nhất. Loại giá sai phân loại hoặc cũ, giải thích lý do. |
| F12 | Nhận tiến độ, cảnh báo, mất kết nối SSE rồi mở lại | Kết quả nằm trong DB. REST đọc lại được, SSE lọc theo người nhận. Đăng ký lại không khởi chạy job mới. |
| F13 | Kiểm tra tình trạng hệ thống | Có trạng thái nguồn, DB, scheduler, hạn mức, lỗi đã lọc, dung lượng, backup. Admin có thể tạm dừng, tiếp tục, thử lại mục lỗi và kiểm tra kết nối. |
| F14 | Sao lưu và thử khôi phục | Có tệp local, thông tin kiểm chứng, lịch dọn và bằng chứng khôi phục trên DB riêng. Không ảnh hưởng dữ liệu thật. |
| F15 | Thử truy cập bằng hai danh tính test | Tách danh sách, tag, ghi chú, giá mua, mục tiêu, jobs và sự kiện. Mã sản phẩm chung trỏ cùng catalog. Chỉ local khi chưa có xác thực. |

## 4. Vòng đời và quyền sở hữu

Tách ba lớp. Mỗi shop có các sản phẩm, mỗi sản phẩm có thể có phiên bản thật. Một người theo dõi một mục tiêu giá. Collection chỉ là cách phân nhóm mục tiêu của người đó.

| Trạng thái cá nhân | Có nhu cầu lấy giá? | Chuyển tiếp |
|---|---|---|
| TRACKING | Có | Tạm dừng, mua, lưu trữ, xóa |
| PAUSED | Không | Tiếp tục, mua, lưu trữ, xóa |
| PURCHASED | Chỉ khi chọn theo dõi tiếp | Ghi giá đã thanh toán, số lượng, ngày và ghi chú riêng. Có thể mua lại, tạm dừng, lưu trữ hoặc xóa. |
| ARCHIVED | Không | Kích hoạt lại hoặc xóa |
| DELETED | Không | Khôi phục trong 30 ngày kể từ lúc xóa, sau đó dọn dữ liệu cá nhân của mục |

**Quy ước đề xuất.** Khi restore, dùng trạng thái trước khi xóa, bỏ qua Collection không còn tồn tại, dùng danh sách mặc định nếu cần. Khi dọn vĩnh viễn, xóa liên kết, mục tiêu, ghi chú và các bản ghi mua thuộc mục theo cùng transaction. Hiển thị rõ tác động trước khi xóa. Sau khi ngừng, kiểm tra lại nhu cầu trong worker trước khi gọi nguồn. Công việc đã gửi có thể lưu quan sát chung, phải kiểm tra lại quyền nhận trước khi gửi sự kiện.

- Tình trạng bán toàn cục có PENDING, AVAILABLE, OUT_OF_STOCK, UNKNOWN, REMOVED. Chỉ kết luận hết hàng hoặc bị gỡ từ bằng chứng rõ. Một lần thiếu sản phẩm hoặc mất kết nối không chứng minh tình trạng bán.
- Tách trạng thái nhập PENDING, READY, FAILED khỏi tình trạng bán và theo dõi. Link ngắn chưa phân giải giữ ở dòng nhập có thể thử lại. Không tạo ID giả cho sản phẩm.
- Danh sách động “Đang giảm giá” so hai giá hợp lệ gần nhất cùng chuỗi trong đoạn liên tục. “Đạt giá mục tiêu” chỉ dùng giá đủ điều kiện hiện tại. Lọc động không tạo bản sao. Giá nghi vấn nằm ở luồng xác minh.
- Với nhiều người, trạng thái và quyền của chủ sở hữu được kiểm tra khi đọc và ghi. Một người tạm dừng không ngăn người khác lấy giá. Trong bản local, phán quyết giá ảnh hưởng thống kê chung chỉ do Owner. Để mở quyền rộng hơn cần chính sách duyệt riêng.

## 5. Hợp đồng nhập và so sánh đề xuất

- CSV UTF-8 có dòng tiêu đề `input,variant,targetPriceVnd`. JSON là mảng object tương đương. Chuỗi ID không ép sang số. Dùng trình đọc CSV hỗ trợ dấu phẩy trong ngoặc kép, BOM và CRLF. Chấp nhận một hoặc nhiều dòng text, bỏ dấu câu ngoài link và phát hiện link bị lỗi. Giới hạn đề xuất 500 dòng, 1 MiB mỗi lần. Không tải nội dung từ URL tùy ý.
- Kết quả xem trước có khóa từng dòng, trạng thái, lý do, mã chuẩn nếu có. Gộp các dòng trùng cùng mục tiêu nhưng giữ số dòng gốc. Mặc định không ghi đè cấu hình cá nhân khi thêm vào Collection mới. Nếu hai dòng cùng mục tiêu có giá đích mâu thuẫn, yêu cầu chọn trước khi ghi.
- Lưu nhóm so sánh thủ công gồm từ hai mục của cùng chủ sở hữu. Mỗi thành viên có tên shop, giá và lý do đủ hoặc thiếu điều kiện. Bắt buộc cùng tiền tệ, loại giá và đúng mục tiêu. Một link nhiều phiên bản chỉ có giá chung được xem tham khảo. Trả đủ các shop đồng giá, không tự quyết định uy tín.
- Giao diện, Telegram, extension, phân tích sau mua, Price Score, kết luận sale ảo tự động và tích hợp sàn khác đều nằm ở [phạm vi để sau](FUTURE_FEATURES.md). Backend chỉ tạo dữ liệu và sự kiện nội bộ cần thiết.

## 6. Điểm nghiệm thu cuối

Một người mới phải dựng được máy local từ hướng dẫn đã kiểm chứng, chạy fixture hoàn toàn ngoại tuyến sau cài dependency, thử lại cùng lệnh không nhân đôi dữ liệu và tự phân biệt lỗi nguồn với lỗi ứng dụng. Không được đánh dấu thành công chỉ vì API trả 200. Xem [ma trận nghiệm thu](testing/ACCEPTANCE.md) và [phạm vi từng đợt](roadmaps/PHASE_2_ROADMAP.md).
