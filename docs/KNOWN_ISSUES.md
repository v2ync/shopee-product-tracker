# Các giới hạn đã biết · 15/12/2026

Nguồn đối chiếu là [nhật ký cuối handoff Phase 1](../handoff.md), [code client](../experiments/addlivetag/client.mjs) và báo cáo tại máy. Đây là kết quả cũ, không phải lần chạy Phase 2. Thư mục `experiments/addlivetag/results/` bị loại khỏi Git. Người nhận bản sao mới có thể dùng dữ kiện bên dưới làm fixture mà không cần thư mục đó.

| Bằng chứng | Kết luận được phép | Việc Sol cần làm |
|---|---|---|
| Edge lấy được giá cấp sản phẩm cho 20/20 mã. Chỉ 3 cặp so cùng điều kiện, đều là sữa Vinamilk một giá và đều khớp. | Độ phủ trong mẫu khá tốt, chưa đo được độ chính xác trên toàn sàn. | Báo riêng số mã nhận được, số cặp đủ điều kiện đối chiếu và số cặp khớp. 0/0 là chưa đủ dữ liệu. |
| Logitech M185/M186 có giá gốc 349.000đ, giảm sản phẩm 80.000đ, giảm voucher 53.800đ. API trả 269.000đ. | Giá trước voucher khớp ở lần này. 215.200đ là một giá khác điều kiện. | Test giữ 269.000đ cho giá cơ sở. Không tự nhân 80% dù 8/11 mẫu có voucher từng theo tỷ lệ đó. |
| Bốn thẻ Flash Sale đều lệch sau khi yêu cầu lấy mới. Bông LMLE hiện 24.500đ trong khi API trả 39.500đ. | Cờ flash và nguồn api không xác nhận giá chớp nhoáng. | Hiển thị rõ “Giá từ AddLiveTag”, không cam kết giá thanh toán. Không tự mở trình duyệt để đối chiếu. |
| Mẫu trả một giá chung, chưa có trường giá/SKU được kiểm chứng. | Chưa thể tự chọn đúng phiên bản. | Giữ phân loại yêu cầu và đánh dấu chưa khả dụng, không phát cảnh báo SKU từ giá chung. |
| Min/max khớp 20/20. Trong 15 mã đủ bằng chứng, chỉ 9 có ít nhất 30 ngày giá. Hai mã 1589295236 và 45703342049 có 89/90 ngày. | Lịch sử không đều. Nguồn daily có thể chỉ còn mốc cuối trong ngày. | Báo số ngày thực có, gap và trạng thái bị cắt. Không nội suy. |
| Lúc máy hiển thị khoảng 00:54 ngày 15/12 UTC+7, nguồn trả 17:54:03 ngày 14/12 thiếu offset. | Chưa biết múi giờ thực của trường đó. | Lưu chuỗi gốc, thời điểm nhận UTC riêng. Không tự gán UTC, giờ địa phương hay coi cache vừa nhận là giá mới. |
| Ba lượt cách nhau một phút lưu 60/60 giá từ cache. Bản dài hạn có 1 tệp round tại lần rà soát. | Chưa xác nhận 72 giờ, 99% hay độ trễ 15 phút. | Không khởi động lại Phase 1. Đo riêng trong M11 nếu có yêu cầu chạy thật. |
| Trong sandbox từng có lỗi DNS. HTML thử nghiệm không có giá hoặc gặp yêu cầu xác minh. | Thiếu mạng chưa đủ kết luận nguồn lỗi. | Dùng fixture trong test. Không dùng phiên đăng nhập của người dùng. |

## Tra cứu cục bộ

Các tên dưới đây tính từ `experiments/addlivetag/results/`. Không đóng gói chúng vào tài liệu bàn giao.

- `edge-audit-2026-12-14T18-37-09-063Z/doi-chieu-edge.md` ghi đối chiếu từng mã.
- `chrome-price-breakdown-2026-12-14T19-17-09-053Z/comparison.json` ghi phép tính voucher.
- `2026-12-14T18-52-59-349Z-91c35871-285d-4350-86fa-32242620411d/report.md` là báo cáo đợt dài chưa đủ dữ liệu.

Khi phát hiện lỗi mới, thêm triệu chứng, bước tái hiện an toàn, ảnh hưởng, cách giảm tác động, mốc dự kiến xử lý và test hồi quy. Che bí mật và dữ liệu cá nhân.
