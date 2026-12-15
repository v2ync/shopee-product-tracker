# M<n> · Tên milestone

Thay mọi trường trong dấu ngoặc nhọn bằng bằng chứng của lần chạy. Lưu thành `docs/handoffs/M<n>-handoff.md` với số thật. Không ghi key, chuỗi kết nối, dữ liệu người mua hoặc đường dẫn đến profile trình duyệt.

- Ngày và người thực hiện — <ngày, agent>
- Trạng thái — <đang làm / bị chặn / chờ duyệt / đã duyệt>
- Nhánh, commit mã nguồn đã kiểm thử, base — <tên và SHA thật>
- Phạm vi và tiêu chí — <M, F, mục quyết định liên quan>
- Kết quả người dùng có thể thử — <lệnh hoặc thao tác, kết quả phải thấy>
- Tệp và quyết định thay đổi — <đường dẫn và lý do>
- Cấu hình, migration, dữ liệu có thể bị ảnh hưởng — <tên biến, phiên bản, rollback an toàn>

## Bằng chứng

| Lệnh hoặc ca | Môi trường và dữ liệu | Kết quả thực, số test, exit code | Giới hạn |
|---|---|---|---|
| <test trước sửa> | <fixture/DB test/live> | <lỗi đúng nguyên nhân> | <ghi chú> |
| <test sau sửa và kiểm tra đầy đủ> | <môi trường> | <đạt/thất bại/chưa chạy> | <thiếu gì> |

## Chuyển tiếp

- Lỗi còn lại, điều chưa kiểm chứng, rủi ro và file cần xem — <chi tiết>
- Hành động kế tiếp cụ thể — <mốc, đường dẫn kế hoạch, ca đầu tiên>
- Đã cập nhật PROGRESS và tài liệu liên quan — <danh sách>
- Nếu kết thúc giai đoạn — <đề nghị duyệt merge, cách xác nhận, đề xuất push sau kiểm tra main>
- Quyền và kết quả thực — <merge đã duyệt hay chưa, push đã yêu cầu hay chưa, đã thực hiện đến đâu>
