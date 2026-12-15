# Bộ theo dõi · Lịch, giá và cảnh báo

[Phase 2](../PHASE_2_SPEC.md) · [DB](../architecture/DATABASE.md) · [Nguồn](addlivetag.md)

**Đã chốt** cách vận hành, giới hạn Refresh 60/180/300 giây và retention. Các số khác trong trang này là cấu hình đề xuất phục vụ implementation và test. Riêng phân bổ quota ở 2.4.3 chờ quyết định của người dùng trước M7.

## 1. Giá nào được phép dùng?

| Trường hợp | Lưu | Ảnh hưởng giá hiện tại và cảnh báo |
|---|---|---|
| Mã sai, giá 0, âm, thiếu hoặc sai tiền tệ | Nhật ký lý do đã lọc | Giữ nguyên giá tốt trước đó. Không coi là giảm. |
| `stale`, fallback hoặc phản hồi cũ hơn quan sát đã biết | Dấu kiểm tra cũ | Hiển thị trạng thái tham khảo. Không dịch mốc lịch sử hay kích hoạt mục tiêu. |
| Cache hợp lệ `db` | Thời điểm nhận, nguồn, timestamp gốc | Giá cấp sản phẩm có thể hiển thị và lưu. Không tự gọi là vừa lấy mới. |
| Thành công từ `api` | Check, thay đổi và mốc lấy mới | Đủ điều kiện giá cơ sở nếu đúng mục tiêu. Nhãn xác minh vẫn dựa bằng chứng. |
| Lựa chọn chưa có SKU | Lưu giá chung một lần cho listing | Không chấm mục tiêu hoặc xếp hạng SKU. Nêu lý do trong chi tiết sản phẩm. |
| Giảm hoặc tăng bất thường | Điểm SUSPECT và tác vụ xác minh | Cách ly thống kê. Chỉ cảnh báo sớm nếu đang giảm và thỏa điều kiện của người dùng. |

Đề xuất trả `freshness=UNKNOWN` nếu thiếu offset. Nếu nguồn báo cache không xác định tuổi mà vừa chạm mục tiêu, yêu cầu lấy mới trước khi kết luận đạt giá thường. Vẫn ghi điểm nghi vấn và báo sớm với nhãn chưa xác minh khi đúng điều kiện. Dùng `receivedAt` cho thứ tự nhận, `lastFreshAt` cho lần nhận từ api và `sourceAt` cho thời điểm nguồn xác nhận được. Chỉ so nguồn thời gian đáng tin cậy. Cấm phản hồi đến trễ từ claim cũ thay thế trạng thái của claim mới.

### Bốn tình huống dễ hiểu khác nhau

1. **Phạm vi cảnh báo cá nhân · đề xuất.** Quick Add không chọn phiên bản thì mục tiêu áp dụng cho giá chung của trang (LISTING). Có thể báo mức này với nhãn “Giá chung, chưa xác nhận phân loại” nếu có nhiều phiên bản hoặc chưa rõ. Mục đã chọn phiên bản nhưng chưa map được (UNRESOLVED) chỉ xem giá tham khảo. Trong nhóm so sánh, yêu cầu xác nhận cùng sản phẩm, cùng điều kiện và đúng SKU hoặc có bằng chứng một giá. Không dùng nhãn do người dùng nhập để chứng minh SKU.
2. **Độ mới · đề xuất.** Tách tuổi giá ở nguồn khỏi thời điểm kiểm tra thành công. Với nguồn thiếu offset, vẫn ghi UNKNOWN cho tuổi giá. Để xét mục tiêu và xếp hạng, dùng lần nhận trực tiếp từ api gần nhất của chính mức giá đó làm bằng chứng tạm, hết hiệu lực lúc đến hạn refresh kế tiếp, tối đa 180 phút theo cấu hình ban đầu. Nếu timestamp có offset cho thấy giá cũ hơn giới hạn hoặc nguồn báo stale thì loại. Cache cùng giá không gia hạn bằng chứng. Cache đổi giá cần lấy mới để đủ điều kiện. Chỉ thông báo sớm có nhãn với trường hợp nghi vấn chưa xác minh như mục 1.
3. **Một nguồn · đã chốt.** Nhiều lần AddLiveTag trả cùng giá không tự xác minh được giá nghi vấn. Phase 2 cần Owner xác nhận đúng hoặc sai. Chỉ xem nguồn khác là bằng chứng khi thực sự độc lập và trùng ngữ cảnh. Đề xuất thử lại tự động một lần sau khi có quota rồi để chờ, tránh vòng lặp không giới hạn.
4. **Tiếp tục theo dõi · đề xuất.** Sau pause, lưu trữ, restore hoặc bật lại theo dõi sau mua, tạo lại baseline riêng cho người dùng ở lần đọc hợp lệ đầu tiên. Nếu giá đã thấp thì hiển thị đạt mục tiêu, không phát lại thông báo cho giai đoạn nghỉ. Lần tiếp theo phải lên trên rồi xuống lại mới tạo sự kiện. Áp dụng kể cả khi người khác duy trì chuỗi liên tục. Khoảng nghỉ cá nhân không tạo gap của chuỗi chung khi vẫn có người theo dõi.

## 2. Chuỗi giá và số liệu

- Chuỗi gồm đúng subject, nguồn, loại giá, tiền tệ. Chuỗi chưa có giá bắt đầu từ lần đầu hợp lệ. Ghi mốc khi giá, giá gốc hay điều kiện bán đổi hoặc bắt đầu lại sau khoảng mất dữ liệu. Không tạo mốc chỉ vì vừa đọc lại cache.
- Đề xuất kiểm tra phần trăm tuyệt đối so với điểm hợp lệ trước, dùng phép nhân số nguyên. Dưới 30% bình thường, từ 30% đến dưới 50% gắn cờ, từ 50% đến dưới 80% yêu cầu lấy mới, từ 80% cách ly. Điểm bị nguồn đánh dấu đáng ngờ đi thẳng vào diện kiểm tra. Các ngưỡng này chỉ là giá trị khởi đầu. Không chia cho 0. So trong cùng chuỗi.
- Nếu không có giá trước, không suy ra giảm 100%. Điểm nghi vấn mới giữ nguyên con trỏ giá tốt. Lặp lại qua cùng provider chỉ tăng số bằng chứng nhất quán. Khi xác minh đúng, chấp nhận theo thời gian gốc và tính lại thống kê, không lùi con trỏ nếu đã có mẫu mới hơn. Khi sai, giữ bản ghi REJECTED và loại khỏi mọi thống kê.
- Trả series `daily` (điểm ngày gốc) và `observed` (mốc tracker) riêng. Người dùng chọn độ phân giải. Nếu cần biểu đồ ngày kết hợp, ưu tiên giá tracker hợp lệ cuối ngày có dữ liệu, còn lại dùng daily cùng ngày, ghi nguồn từng điểm. Không dùng giá theo ngày để tự dựng các giờ bị thiếu.
- Min/max lấy trên điểm hợp lệ thuộc cửa sổ, gồm giá đang có hiệu lực ở đầu cửa sổ khi liên tục. Trung bình quan sát dùng `Σ(giá × thời lượng) / Σ(thời lượng)`. Cắt khoảng tại biên cửa sổ, đầu gap và lần kiểm tra hợp lệ cuối. Nếu chưa đủ thời lượng thì trả null. Với daily, trung bình và trung vị tính trên mỗi ngày có dữ liệu đúng một lần. Ngày thiếu không tính là 0. Không trộn trung bình theo thời lượng với trung bình ngày.
- Fixture 08–10 giờ 500k, 10–11 giờ 400k, gap 11–13 giờ, 13–14 giờ 600k và đã kiểm tra đến 14 giờ. Phủ 4/6 giờ, trung bình 500k, min 400k, max 600k. Tách daily cùng ngày 450k khỏi phép tính này. Luôn trả số điểm, phạm vi và độ phủ để phân biệt ít dữ liệu với ít biến động.

## 3. Quyết định lịch

```text
Từng mục còn hoạt động
 → ưu tiên cơ sở hoặc lịch khóa
 → sự kiện Sale áp dụng và biến động nếu không khóa
 → hợp nhất theo mã mà provider có thể lấy
 → kiểm tra đến hạn, hàng đang chạy, quota và trạng thái nguồn
 → phân bổ lô và lưu lý do lịch tiếp theo
```

- Nhu cầu gồm TRACKING hoặc PURCHASED có chọn tiếp tục. Bỏ mục pause, lưu trữ, xóa. Mute chỉ chặn thông báo. Không còn nhu cầu thì dừng xếp lịch và ghi gap nếu đang có chuỗi. Kiểm tra quyền và nhu cầu cả khi thực thi. Dừng toàn hệ thống ưu tiên hơn Sale và thao tác tay, chỉ chặn lượt lấy mới, vẫn cho đọc và phục hồi quản trị.
- **Ví dụ cho đồng hồ giả**, chu kỳ kiểm tra theo phút. NORMAL 60, LOW 360, HIGH 15, CRITICAL 5. Lịch khóa thắng đề xuất thích nghi và Sale của chính mục đó. Giá ổn định 7 ngày có thể giãn tới 180 phút cho NORMAL. Giảm ít nhất 10% đề xuất 30 phút, gần mục tiêu trong 5% từ phía trên đề xuất 5 phút. Đừng vô tình làm chậm ưu tiên cao hơn. Chỉ áp dụng khi có đủ bằng chứng liên tục. Lấy lại lịch cơ sở khi tín hiệu không còn.
- Sự kiện dùng khoảng nửa mở [start,end). Ví dụ PRE_SALE từ 7 ngày trước, WARM_UP từ 60 phút trước, HUNTING trong sự kiện, POST_SALE khi kết thúc. Ghi snapshot tham chiếu 7/14/30 ngày kèm độ phủ. Ví dụ WARM_UP 30 phút và HUNTING 10 phút cho NORMAL. Sau khi kết thúc lưu mốc sau sale, tính lại từ cấu hình hiện tại và sự kiện còn hiệu lực. Hủy thủ công có cùng quy tắc. Không gắn nhãn sale ảo chỉ vì giá thay đổi.
- Gộp nhiều nhu cầu bằng thời hạn sớm nhất cho mỗi khóa lấy giá, tối đa một lượt cho cùng mã khi chỉ có Batch listing. Hai người cần 15 và 60 phút thì dùng 15 phút. Lịch khóa không ngăn một người khác cần dữ liệu sớm hơn. Sau khi gỡ người thứ nhất, tính lại thành 60 phút.
- `nextCheckAt` và `nextRefreshAt` độc lập. Tick kiểm tra mặc định cho phép cache. Chỉ chủ động ép lấy mới khi đến hạn refresh, khi người dùng Refresh hoặc cần xác minh. Phản hồi thực tế từ api mới cập nhật lần lấy mới. Cache hit không đẩy lùi thời điểm phải refresh. Đề xuất refresh cơ sở 180 phút, giảm trong Hunting nếu quota cho phép. Với lịch cố định, ghép hai hạn theo thời điểm sớm hơn.

## 4. Lượt tay, chia lô và điểm cần chốt

Tra cùng khóa yêu cầu trước. Cùng hành động và payload trả lại job cũ. Lượt mới trong cửa sổ cooldown trả HTTP 429 và `retryAfterSeconds`. Thời hạn tính từ lần nhận thành công yêu cầu theo owner và phạm vi, không gia hạn do lượt bị từ chối. Scope sản phẩm theo productId, Watchlist theo collectionId, toàn bộ theo owner. Yêu cầu nhóm và đơn giao nhau gắn vào công việc đang chờ. Nếu lượt thường đang chạy chỉ trả cache, gom tối đa một lần ép mới tiếp theo khi cần. Không bỏ qua hạn mức nguồn.

**Bàn lại tại review M6.** Ví dụ minh họa 150 lượt lấy mới/phút, còn 25/30 suất thủ công sau 5 lượt. Cho mượn hết thì thao tác tay cuối phút có thể phải đợi. Giữ lại 5 và cho mượn tối đa 20 giúp giảm chờ nhưng có thể bỏ phí suất. Đề xuất đưa hai phương án ra để người dùng chọn, đồng thời thống nhất thời gian chờ tối đa trước khi nâng ưu tiên LOW. Ghi kết quả vào [2.4.3](../DECISIONS.md) trước khi triển khai bộ phân bổ. Không mặc định quota tài khoản luôn bằng 150.

Sau khi chốt, triển khai như sau.

1. Chia lane thao tác tay, xác minh/thử lại, tự động. Xếp theo hạn, ưu tiên và thời gian đã chờ. Tách bộ đếm resolve, History, DB và nguồn khi provider phân biệt.
2. Khóa bản ghi ngân sách trước khi reserve. Đếm mã lấy mới thay vì số request. Lô 20 mã có thể tốn 20 lượt. Chỉ cấp `max_api` theo số mã thực và phần còn lại, không vượt hạn mức vì chạy nhiều worker.
3. Đối chiếu lượng dự phòng với thông tin phản hồi. Thiếu tín hiệu chắc chắn thì giữ dự phòng đến hết cửa sổ. Khi hết quota hoãn sang lần được phép, không coi đó là lỗi sản phẩm. Không nhân vòng retry ở cả client lẫn queue.

## 5. Sự cố và phục hồi

- Mỗi yêu cầu mạng là một lần thử. Lỗi một mã không làm hỏng 19 mã tốt. Với lỗi thử lại được, chỉ gửi các mã còn lỗi. Gán cùng unit, tăng attempt, giữ số lần tối đa. Đề xuất retry sau 30, 60, 120, 240, 480 giây, thêm jitter nhỏ ở live. Sau giới hạn trả trạng thái cuối, chờ chu kỳ tiếp theo.
- 401/403 chặn key đến khi cấu hình được sửa và thử lại thành công. 429 hoãn theo mốc lớn nhất giữa Retry-After và cooldown đã biết. Không đưa hai loại này vào bộ đếm 5xx. Timeout và lỗi mạng diện rộng có thể mở circuit của nguồn. Đề xuất 5 lần lỗi toàn request liên tiếp, nghỉ 5 phút, chỉ một probe nhờ khóa DB. Thành công thì đóng dần, lỗi thì mở lại. Một mã không tồn tại không mở circuit.
- Khi khởi động lại, đối chiếu lease cũ, xác định đầu gap từ lượt đáng lẽ phải kiểm tra đầu tiên bị lỡ, lấy giá hiện tại, kết thúc gap tại lần hợp lệ đầu tiên. Nếu chưa có giá hợp lệ, giữ gap mở. Bù History theo ngày trong phạm vi còn lấy được, ghi trạng thái đầy đủ theo ngày, một phần hoặc không có. Không xếp lại từng tick cũ. Không biến gap thành thời gian chắc chắn đứng giá.

## 6. Cảnh báo và chống trùng

M9 chỉ đưa sự kiện vào hộp thư nội bộ và SSE. Ví dụ cho test dùng giá 900 → 750 → 740 → 850 → 730, mục tiêu 750. Hai đợt đạt là 750 và 730. Giá 740 vẫn trong đợt đầu. Các số cùng đơn vị.

| Tình huống | Quy tắc đề xuất |
|---|---|
| Tạo hoặc sửa mục tiêu | Tăng revision, lập trạng thái ban đầu từ giá hiện tại, hiển thị đạt nếu đã dưới ngưỡng. Không gửi hồi tố. |
| ABOVE → BELOW | `price <= target` và đúng điều kiện. Khóa rule, tăng crossing_no, tạo một sự kiện. Giá phải vượt lại ngưỡng mới mở đợt sau. |
| UNKNOWN hoặc thiếu dữ liệu | Giữ bằng chứng gần nhất. Lần quan sát hợp lệ đầu tạo baseline. Không suy ra đã vượt lên từ dữ liệu thiếu. |
| Mute hoặc tắt thông báo | Cập nhật trạng thái nhưng không gửi cho mục đó, không gửi bù khi bật lại. Nhóm có cờ nhận riêng, bỏ thành viên mute khỏi xét phát thông báo. |
| Nhiều shop | Lấy min của các mục đủ điều kiện. Nếu shop đang dưới ngưỡng bỗng mất dữ liệu, chưa đủ bằng chứng để reset đợt. Chỉ reset khi các mục liên quan đã xác nhận vượt lại. |
| SUSPECT chạm mục tiêu | Tạo cảnh báo tạm duy nhất theo rule và ứng viên nếu thỏa điều kiện. Không dịch trạng thái hợp lệ. Nếu xác nhận đúng, nâng chính thông báo đó khi còn phù hợp. Khi sai hoặc không còn phù hợp, cập nhật nhãn. Không phát cảnh báo mua mới từ lịch sử. |
| Replay, mất kết nối, backfill | Khóa event theo rule, revision và đợt hoặc ID ứng viên. Đọc lại kết quả cũ thay vì nhân đôi. Backfill chỉ dùng cho lịch sử. |

Mọi công thức và tình huống trên cần fixture có thể kiểm chứng. Đọc [ma trận kiểm thử](../testing/ACCEPTANCE.md).
