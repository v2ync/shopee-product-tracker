# Phase 2 — Quyết định và ý tưởng để xem lại

Ghi ngày 15/12/2026 trong lúc brainstorm Shopee Product Tracker. Các mục dưới đây ghi lại lựa chọn thiết kế. Chưa triển khai.

**Phạm vi hiện tại** — Công cụ cá nhân theo dõi giá bán trên Shopee qua AddLiveTag. Người dùng thêm sản phẩm một lần, không cần đăng nhập hoặc mở Shopee để cập nhật. Tiến trình theo dõi cần chạy trên máy có mạng. Khi triển khai lên server, có thể tắt máy cá nhân.

## 2.1 — Sản phẩm và phân loại

**Đã chọn C.** Theo dõi giá chung của sản phẩm và giá từng phân loại khi nguồn hỗ trợ. Nếu nguồn chỉ có giá chung, ghi rõ chưa xác định được giá phiên bản người dùng chọn. Không lấy giá phụ kiện rẻ nhất làm giá của sản phẩm chính.

## 2.2 — Nguồn giá và độ tin cậy

**Đã chọn C.** Bắt đầu với AddLiveTag, cho phép bổ sung nguồn độc lập về sau. Theo dõi giá bán trước voucher cá nhân, xu và phí vận chuyển. Phân biệt giá bán hiện tại với giá thấp nhất đã ghi nhận.

Lưu nguồn, loại giá, phân loại nếu biết, nguồn trả từ cache hay vừa lấy mới, thời điểm nguồn cập nhật, thời điểm tracker nhận dữ liệu và trạng thái xác minh. Phân biệt giá đã xác minh, chưa xác minh, đã cũ và bất thường. Khi phát hiện deal bất thường đủ điều kiện, tạo cảnh báo ngay kèm nhãn chưa xác minh và kiểm tra lại theo mục 2.6.2.

## 2.3.1 — Database

**Đã chọn B.** Dùng PostgreSQL tự quản lý trên máy cá nhân khi phát triển và trên server riêng khi triển khai.

## 2.3.2 — Quyền sở hữu và vòng đời dữ liệu

**Đã chọn B.** Giữ chung thông tin sản phẩm và lịch sử giá. Mỗi người có danh sách và mục tiêu riêng. Khi người cuối cùng ngừng theo dõi, dừng gọi API cho sản phẩm đó nhưng giữ dữ liệu. Khi có người theo dõi lại, tiếp tục cập nhật và thử bổ sung lịch sử bị thiếu.

## 2.3.3 — Lưu trữ lịch sử giá

**Đã chọn C.** Giữ lâu dài các mốc biến động giá và lịch sử nhập từ AddLiveTag. Lần đầu thêm sản phẩm, yêu cầu tối đa 730 ngày nếu có dữ liệu. Phân biệt điểm theo ngày do nguồn cung cấp với giá do tracker quan sát theo giờ. Giữ dấu các khoảng gián đoạn.

Giữ nhật ký kiểm tra thành công 30 ngày, nhật ký lỗi 90 ngày và phản hồi JSON đã loại thông tin nhạy cảm 7 ngày.

## 2.3.4 — Sao lưu

**Đã chọn D.** Tự động sao lưu trên máy khi phát triển. Khi triển khai lên server, bổ sung bản sao mã hóa ở nơi lưu trữ cloud riêng. Lịch và số bản sao giữ lại mới là đề xuất.

## 2.4.1 — Tần suất cập nhật

**Đã chọn D.** Kết hợp mức ưu tiên cá nhân với điều chỉnh tự động theo biến động giá và khoảng cách tới giá mục tiêu. Cho phép khóa chu kỳ cố định. Tách tần suất kiểm tra API khỏi tần suất yêu cầu nguồn lấy mới. Các mốc thời gian và ngưỡng điều chỉnh vẫn là đề xuất.

## 2.4.2 — Sale Mode

**Đã chọn C.** Kích hoạt theo lịch hoặc thủ công cho toàn bộ danh sách, một số Watchlist hay từng sản phẩm. Cho phép tạo sự kiện riêng. Ghi giá tham chiếu trước sale, tăng tần suất khi gần giờ sale, ưu tiên theo dõi trong sale rồi trở lại lịch thông thường sau sự kiện. Kiểm tra thường xuyên hơn vẫn có thể bỏ lỡ Flash Sale nếu nguồn không cung cấp đúng giá.

## 2.4.3 — Phân bổ hạn mức API

**Tạm chọn C · Phân bổ linh hoạt.** Trước khi triển khai, giải thích lại bằng một ví dụ có số liệu và cùng người dùng chốt quy tắc. Chưa cố định tỷ lệ phân bổ.

Ví dụ để bàn lại, giả sử một phút có thể lấy mới 150 sản phẩm và dành 30 lượt cho cập nhật thủ công. Nếu người dùng chỉ dùng 5 lượt, hệ thống có thể chuyển một phần trong 25 lượt còn lại sang các sản phẩm đang chờ. Cần chốt mức dự phòng cho lần bấm tiếp theo và cách tránh để sản phẩm ưu tiên thấp chờ quá lâu.

Phân bổ hạn mức quyết định yêu cầu nào được xử lý trước. Thời gian chờ ở mục 2.4.4 quyết định khi nào người dùng có thể bấm lại. Hai lựa chọn này độc lập.

## 2.4.4 — Refresh thủ công

### Đã chọn B · Thời gian chờ cố định

Sau khi yêu cầu cập nhật thủ công, người dùng chờ một khoảng cố định trước khi có thể lặp lại cùng thao tác.

| Thao tác | Thời gian chờ |
|---|---:|
| Cập nhật một sản phẩm | 60 giây |
| Cập nhật một Watchlist | 3 phút |
| Cập nhật tất cả sản phẩm đang theo dõi | 5 phút |

Giữ các mốc này cả trong Sale Mode. Hết thời gian chờ nghĩa là có thể yêu cầu cập nhật lại. Việc gọi nguồn vẫn phụ thuộc vào hạn mức API.

### Để sau · Phương án C — Thời gian chờ theo tình huống

Xem lại nếu 60 giây khiến người dùng khó kiểm tra một deal ngắn hoặc phải chờ dù giá hiển thị đã quá cũ. Các ý tưởng dưới đây chưa thuộc phạm vi triển khai hiện tại.

- Giảm thời gian chờ của một sản phẩm xuống 15 giây trong Sale Mode. Giữ 60 giây ở chế độ thường, 3 phút cho Watchlist và 5 phút cho toàn bộ danh sách.
- Cho phép yêu cầu ngay nếu dữ liệu đã quá hạn và nguồn còn hạn mức.
- Cân nhắc nút **Force Refresh** cho chủ sở hữu. Nút này chỉ bỏ qua thời gian chờ nội bộ. Vẫn tuân thủ hạn mức và thời gian chờ do nhà cung cấp yêu cầu.

## 2.4.5 — Tự động phục hồi sau gián đoạn

**Đã chọn B.** Khi có kết nối trở lại, xác định khoảng gián đoạn của từng sản phẩm đang theo dõi và ưu tiên lấy giá hiện tại. Sau đó truy vấn History API cho các ngày bị ảnh hưởng, bỏ qua bản ghi trùng, đánh dấu phần còn thiếu và tiếp tục lịch cập nhật bình thường.

Giữ riêng dữ liệu bổ sung theo ngày và giá tracker quan sát theo giờ. Ví dụ, nếu mất kết nối từ 10 giờ đến 16 giờ, một mức giá của ngày đó không cho biết giá từng giờ trong khoảng trống. Giữ dấu gián đoạn trên biểu đồ và không dùng giá lịch sử để phát cảnh báo giảm giá hiện tại.

**Để sau** — Có thể bàn lại thông báo sự cố và phục hồi khi thiết kế Telegram ở Phase 4.

## 2.5.1 — Tổ chức Watchlist

**Đã chọn C · Collections + Tags.** Người dùng có thể tạo nhiều danh sách và gắn nhiều nhãn cho cùng một sản phẩm. Ví dụ, AirPods có thể nằm trong cả “Quà sinh nhật” và “Dự định mua tháng này”, kèm nhãn `#tai-nghe`.

- Dùng chung lịch sử và lượt cập nhật giá cho cùng sản phẩm, phân loại và nguồn dù xuất hiện ở nhiều danh sách. Danh sách và nhãn thuộc riêng từng người dùng.
- Gỡ một món khỏi danh sách này vẫn giữ nó trong các danh sách khác.
- Các danh sách tự động như “Đang giảm giá” và “Đạt giá mục tiêu” thay đổi theo dữ liệu giá và mục tiêu của người dùng.

## 2.5.2 — Thêm sản phẩm và nhập hàng loạt

**Đã chọn B · Standard cho Phase 2.**

- **Quick Add** — Dán link Shopee đầy đủ, link rút gọn hoặc nhập ID. Lấy thông tin và lịch sử giá có sẵn, thêm vào danh sách mặc định với ưu tiên Normal rồi bắt đầu theo dõi.
- **Advanced Add** — Cho phép đặt giá mục tiêu, mức ưu tiên, Collection, Tags, ghi chú và tùy chọn tham gia Sale Mode, nhận thông báo ngay khi thêm.
- **Bulk Import** — Nhận nhiều link, tự trích xuất link từ văn bản hoặc nhập tệp CSV, JSON. Cho xem trước sản phẩm mới, sản phẩm đã theo dõi, link lỗi và mục chưa lấy được dữ liệu. Cho phép đặt chung Collection, Tags và mức ưu tiên cho cả lô.
- **Xử lý trùng** — Quy link đầy đủ và link rút gọn về cùng mã sản phẩm. Nếu trùng cả phân loại và Collection thì báo đã có. Nếu khác Collection thì thêm vào danh sách mới và dùng chung lịch sử. Cho phép theo dõi riêng phân loại khác hoặc kích hoạt lại mục đã ngừng theo dõi.
- **Lỗi tạm thời** — Giữ mục ở trạng thái chờ và thử lại khi API chưa trả được giá. Tách link không hợp lệ để người dùng sửa.

### Để sau — Ba cách thêm sản phẩm của phương án C

Các tính năng sau nằm ngoài phạm vi Phase 2. Chưa chốt thời điểm triển khai.

- [ ] **Telegram Bot** — Gửi link Shopee cho bot để thêm vào Watchlist.
- [ ] **Chrome Extension** — Bấm nút theo dõi ngay trên trang sản phẩm Shopee.
- [ ] **Share to Tracker** — Chọn tracker trong menu chia sẻ trên điện thoại để thêm sản phẩm trực tiếp từ ứng dụng Shopee.

## 2.5.3 — Trạng thái và vòng đời sản phẩm

**Đã chọn B · Standard cho Phase 2.** Theo dõi riêng tình trạng bán trên Shopee và quyết định theo dõi của từng người dùng.

- **Tình trạng bán** — Đang bán (Available), hết hàng (Out of Stock), đã xác nhận bị gỡ (Removed), chưa xác định (Unknown) hoặc đang chờ dữ liệu (Pending). Một lần API không trả về sản phẩm chưa đủ để kết luận sản phẩm đã bị gỡ.
- **Theo dõi cá nhân** — Đang theo dõi (Tracking), tạm dừng (Paused), đã mua (Purchased), lưu trữ (Archived) hoặc đã xóa (Deleted). Tạm dừng, lưu trữ và xóa đều ngừng theo dõi cho người dùng đó.
- **Đã mua** — Cho phép ghi giá thực tế đã thanh toán, ngày mua, số lượng và ghi chú. Người dùng chọn tiếp tục hoặc ngừng theo dõi giá sau khi mua.
- **Thùng rác** — Cho phép khôi phục mục đã xóa trong 30 ngày. Hết hạn thì xóa hẳn thông tin theo dõi cá nhân của mục đó. Giữ lịch sử giá chung theo mục 2.3.2. Gỡ khỏi một Collection vẫn giữ mục trong các Collection khác.

### Để sau — Ba tính năng phân tích của phương án C

Phase 2 ghi nhận dữ liệu mua hàng. Chưa chốt thời điểm triển khai các phân tích sau.

- [ ] **Thống kê chi tiêu** — Tổng hợp số tiền đã chi và các sản phẩm đã mua theo tháng.
- [ ] **Phân tích hiệu quả săn sale** — So sánh giá mua thực tế với giá lúc bắt đầu theo dõi và mức thấp nhất đã ghi nhận đến ngày mua. Phân biệt giá sau ưu đãi cá nhân với giá bán trên sàn.
- [ ] **Phân tích giá sau khi mua** — Cho biết giá tăng hoặc giảm bao nhiêu so với giá mua, dựa trên lịch sử có được sau ngày mua. Ghi rõ khoảng thời gian thiếu dữ liệu.

## 2.5.4 — Ghi chú, đánh dấu và mức độ ưu tiên

**Đã chọn B · Standard cho Phase 2.**

- **Notes và Tags** — Ghi chú và gắn nhãn riêng cho từng sản phẩm của người dùng. Giữ ghi chú khi tạm dừng theo dõi.
- **Favorite, Pin và Priority** — Đánh dấu yêu thích, ghim lên đầu danh sách và chọn mức ưu tiên cập nhật độc lập với nhau. Ghim hoặc đánh dấu yêu thích không tự tăng tần suất kiểm tra giá.
- **Mute** — Tắt thông báo của sản phẩm, giữ nguyên lịch cập nhật giá.
- **Chỉnh sửa hàng loạt** — Cho phép chọn nhiều sản phẩm để chỉnh cùng lúc, bao gồm thay đổi mức ưu tiên.

### Phương án C — Chỉ lưu để tham khảo, ưu tiên thấp

Người dùng thấy nhóm này hơi thừa. Không đưa vào kế hoạch triển khai mặc định. Chỉ xem lại từng ý tưởng khi có nhu cầu cụ thể.

- **Reminder** — Nhắc xem lại sản phẩm vào ngày đã chọn.
- **Purchase Deadline** — Đặt hạn chót cần mua.
- **Custom Fields** — Tự tạo trường thông tin như thời hạn bảo hành.
- **Attachments** — Đính kèm ảnh hoặc tài liệu.
- **Note History** — Xem lịch sử chỉnh sửa ghi chú.

## 2.5.5 — So sánh sản phẩm giữa nhiều shop

**Đã chọn B · Nhóm so sánh thủ công cho Phase 2.**

- Người dùng đặt tên nhóm, chọn sản phẩm từ các shop và xác nhận các phiên bản, phân loại tương đương nhau.
- Hiển thị bảng so sánh giá và thông tin sản phẩm cùng biểu đồ lịch sử giá chung, mỗi shop một đường.
- Đánh dấu shop có giá thấp nhất trong các lựa chọn tương đương. Nếu nguồn chỉ trả giá chung và chưa xác định được giá của phân loại đã chọn, hiển thị rõ giới hạn này và loại giá đó khỏi phép so sánh.
- Cho phép đặt giá mục tiêu chung. Khi một lựa chọn đủ điều kiện có giá bằng hoặc thấp hơn mục tiêu, tạo cảnh báo ghi rõ shop, sản phẩm và mức giá.

### Phương án C — So sánh tự động, ưu tiên thấp

Chỉ lưu để tham khảo. Chưa đưa vào kế hoạch triển khai hoặc ấn định phase.

- Tự tìm sản phẩm tương tự ở các shop khác.
- Tự nhận diện cùng model và phiên bản.
- Gợi ý shop có giá tốt.
- Phân tích uy tín của shop khi có đủ dữ liệu.
- Phát hiện shop mới có giá thấp hơn.

## 2.6.1 — Xử lý lỗi API và thử lại

**Đã chọn C · Exponential Backoff + Circuit Breaker.**

- Với lỗi tạm thời như timeout hoặc HTTP 5xx, tăng dần thời gian chờ giữa các lần thử lại. Thành công thì đặt lại bộ đếm lỗi. Lịch đề xuất là 30 giây, 1, 2, 4 và 8 phút, sau đó chờ chu kỳ tiếp theo.
- Nếu nhiều yêu cầu liên tiếp cho thấy cả nguồn gặp sự cố, tạm dừng gọi nguồn đó, kể cả các lượt thử lại đang chờ. Sau thời gian nghỉ, gửi một yêu cầu thăm dò. Nếu thành công thì khôi phục dần, nếu thất bại thì tiếp tục chờ.
- Một sản phẩm không tìm thấy chỉ ảnh hưởng đến sản phẩm đó. Giữ kết quả hợp lệ của các mã khác trong cùng lô.
- Với HTTP 429, tuân thủ thời gian chờ của nhà cung cấp. Khi xác nhận API key không còn hợp lệ, tạm dừng nguồn đến khi cập nhật key.
- Giữ giá hợp lệ gần nhất kèm thời điểm ghi nhận. Khi nguồn phục hồi, áp dụng quy trình bổ sung dữ liệu ở mục 2.4.5.

Lịch thử lại, ngưỡng lỗi để tạm dừng nguồn và thời gian chờ trước khi thăm dò chưa được chốt thành thông số cố định.

## 2.6.2 — Kiểm tra và xác minh giá bất thường

**Đã chọn C · Kết hợp kiểm tra tự động và xác nhận thủ công.**

- Kiểm tra mã sản phẩm, phân loại, giá, đơn vị tiền tệ, thời điểm và bản ghi trùng trước khi so sánh. Nếu thiếu giá, giá không hợp lệ hoặc sai mã, ghi lỗi và giữ giá hợp lệ gần nhất. Không tạo cảnh báo deal từ dữ liệu lỗi.
- Khi giá có thể hợp lệ nhưng biến động bất thường, lưu bản ghi kèm nguồn, thời điểm và lý do cần kiểm tra. Đánh dấu riêng trên biểu đồ và tạm loại khỏi giá thấp nhất, giá trung bình, giá trung vị và Price Score. Các ngưỡng phần trăm đã thảo luận chỉ là đề xuất.
- Nếu mức giảm thỏa điều kiện cảnh báo, báo ngay với nhãn “Deal chưa xác minh” theo mục 2.2. Tự yêu cầu lấy mới và đối chiếu với nguồn độc lập nếu có. Nhiều lần cùng một nguồn trả về cùng giá chỉ cho thấy tính nhất quán.
- Cho phép người dùng chọn **Giá đúng** hoặc **Giá sai**. Khi người dùng xác nhận đúng hoặc nguồn độc lập xác nhận cùng sản phẩm, phân loại và điều kiện bán tại thời điểm liên quan, đưa giá vào lịch sử hợp lệ và tính lại thống kê. Nếu xác nhận sai, giữ bản ghi để tra cứu và loại khỏi thống kê. Nếu chưa đủ bằng chứng, giữ trạng thái chờ xác minh.

## 2.6.3 — Theo dõi tình trạng hệ thống và nhật ký hoạt động

**Đã chọn B · Standard.** Phase 2 thu thập dữ liệu và xây dựng các thao tác quản trị ở backend. Phase 3 hiển thị các chức năng này trên Dashboard.

- Theo dõi kết nối từng nguồn API, hạn mức còn lại nếu nguồn cung cấp, kết nối PostgreSQL và hoạt động của bộ lập lịch.
- Ghi nhật ký hoạt động, cho phép tìm kiếm và lọc theo thời gian, sản phẩm, nguồn và mức độ lỗi. Loại thông tin nhạy cảm như API key và chuỗi kết nối trước khi ghi.
- Cho phép tạm dừng hoặc tiếp tục cập nhật toàn hệ thống, thử lại các mục thất bại và xử lý danh sách giá chờ xác minh theo mục 2.6.2.
- Hiển thị dung lượng database và trạng thái lần sao lưu gần nhất.
- Khi có nhiều người dùng, giới hạn các thao tác quản trị toàn hệ thống cho Owner/Admin.

## 2.7.1 — Kiến trúc backend

**Đã chọn B · Modular Monolith.** Triển khai một ứng dụng backend dùng PostgreSQL tự quản lý. Tách các chức năng thành module có trách nhiệm và giao diện giao tiếp rõ ràng để có thể kiểm thử từng phần.

- Các nhóm chức năng gồm người dùng, sản phẩm, Watchlist, theo dõi và phân tích giá, so sánh, cảnh báo, lập lịch, giám sát và sao lưu.
- Đặt phần kết nối AddLiveTag trong module riêng để có thể bổ sung nguồn khác mà vẫn dùng chung logic theo dõi và phân tích giá.
- Giữ cách chạy local và triển khai đơn giản. Chỉ cân nhắc tách dịch vụ riêng khi một module thực sự cần vận hành hoặc mở rộng độc lập.

## 2.7.2 — Tài khoản, phân quyền và dữ liệu cá nhân

**Đã chọn B · Multi-user Ready cho Phase 2.** Tạo bảng `users` và một tài khoản Owner mặc định. Chuẩn bị cấu trúc phân quyền để có thể bổ sung Admin, User và Guest sau này.

- Chỉ bỏ qua màn hình đăng nhập khi ứng dụng chạy riêng trên máy cá nhân và chỉ nhận kết nối từ chính máy đó. Bổ sung xác thực và kiểm tra quyền trước khi mở cho người khác hoặc cho phép truy cập từ Internet.
- Dùng chung thông tin shop, sản phẩm, phân loại và lịch sử giá cơ sở.
- Gắn Watchlist, Collections, Tags, ghi chú, giá mục tiêu, lịch sử mua hàng và cấu hình thông báo với từng chủ sở hữu. Quyền Admin không mặc định cho phép đọc dữ liệu riêng của người khác.
- Owner quản lý API key, bản sao lưu, cấu hình toàn hệ thống và quyền Admin. Phase 2 chưa triển khai đăng ký công khai hoặc toàn bộ quy trình xác thực của phương án C.

## 2.7.3 — Mở rộng nguồn dữ liệu và sàn thương mại điện tử

**Đã chọn B · Multi-platform Ready.** Trong Phase 2, chỉ tích hợp Shopee qua AddLiveTag.

- Phân biệt sàn đăng bán sản phẩm (`platform`) với nguồn cung cấp giá (`provider`). Một sản phẩm có thể nhận báo giá từ nhiều nguồn.
- Nhận diện sản phẩm bằng cặp `(platform, external_id)`. Cùng mã trên hai sàn khác nhau được lưu thành hai sản phẩm riêng.
- Tách xử lý link từng sàn khỏi kết nối từng nguồn. Chuẩn hóa dữ liệu trước khi chuyển cho bộ theo dõi giá, giữ lại thông tin về nguồn và điều kiện bán.

### Để sau — Phương án C · Full Multi-platform

Ngoài phạm vi Phase 2. Chưa ấn định thời điểm triển khai. Trước khi thêm sàn, kiểm chứng nguồn giá và khả năng nhận diện đúng phân loại của sàn đó.

- [ ] Tích hợp Lazada và TikTok Shop.
- [ ] Nhận diện cùng sản phẩm, model và phiên bản giữa các sàn.
- [ ] Mở rộng nhóm so sánh để đối chiếu giá và lịch sử giá xuyên sàn.
- [ ] Tìm sàn có giá thấp nhất trong các lựa chọn tương đương và hỗ trợ cảnh báo theo giá mục tiêu chung.

## 2.8.1 — Ngôn ngữ lập trình

**Đã chọn B · TypeScript.** Dùng TypeScript cho backend Phase 2 và frontend ở giai đoạn sau. Dữ liệu từ API bên ngoài vẫn cần được kiểm tra khi chạy theo mục 2.6.2.

Phase 1 đang tạm dừng theo quyết định của người dùng. Có thể bắt đầu Phase 2 với AddLiveTag và theo dõi thêm sai lệch giá trong quá trình sử dụng. Giữ các tệp JavaScript thử nghiệm trong `experiments/addlivetag/` làm tài liệu tham khảo, đặc biệt cho phần xử lý link và phản hồi API.

## 2.8.2 — Môi trường thực thi backend

**Đã chọn A · Node.js.** Khi triển khai, chọn một phiên bản LTS tương thích với framework, thư viện PostgreSQL và hàng đợi đã chọn. Chưa chốt số phiên bản cụ thể.

## 2.8.3 — Framework backend

**Đã chọn B · NestJS.** Dùng NestJS với TypeScript trên Node.js cho backend Phase 2. Tổ chức các chức năng thành module theo mục 2.7.1. Controller tiếp nhận yêu cầu, service xử lý nghiệp vụ và module công khai những chức năng cần chia sẻ với module khác.

## 2.8.4 — Truy cập PostgreSQL

**Đã chọn A · Prisma kết hợp SQL khi cần.** Dùng Prisma để khai báo cấu trúc và quan hệ giữa các bảng, quản lý migration và đọc ghi dữ liệu cho sản phẩm, Watchlist, người dùng và lịch sử giá. Có thể viết SQL trực tiếp có tham số cho các phép tính như trung vị 90 ngày hoặc truy vấn phân tích cần tối ưu.

## 2.8.5 — Lập lịch và hàng đợi công việc

**Đã chọn B · pg-boss.** Dùng PostgreSQL hiện có để lưu công việc đang chờ. Dùng pg-boss để lập lịch, xếp ưu tiên, giới hạn số việc chạy đồng thời và thử lại với thời gian chờ tăng dần. Phase 2 chưa cần Redis.

Tracker quyết định sản phẩm nào đến hạn, cách gom lô, phân bổ hạn mức AddLiveTag và điều chỉnh lịch trong Sale Mode. Khi khởi động lại, kiểm tra các lượt còn thiếu theo mục 2.4.5 và tránh ghi trùng giá hoặc tạo lại cùng một cảnh báo khi chạy lại công việc. Quy tắc phân bổ hạn mức ở mục 2.4.3 vẫn cần bàn lại trước khi triển khai.

## 2.8.6 — API giữa giao diện và backend

**Đã chọn C · REST API + Server-Sent Events (SSE).** Giao diện dùng REST để đọc dữ liệu và gửi lệnh như thêm sản phẩm hoặc yêu cầu cập nhật. Khi giao diện đang mở, backend dùng SSE để gửi tiến độ nhập hàng loạt, kết quả cập nhật giá và sự kiện cảnh báo. Đóng giao diện vẫn giữ lịch chạy của pg-boss. SSE không thay đổi tần suất lấy giá từ AddLiveTag.

**Đưa cả năm mục sau vào phạm vi triển khai Phase 2.** Đường dẫn và tham số bên dưới là ví dụ cho Sol.

| Tính năng | Cách dùng trong tracker |
|---|---|
| Phiên bản API | Dùng tiền tố `/api/v1` để có thể giữ giao diện cũ hoạt động khi triển khai phiên bản mới song song. |
| Swagger/OpenAPI | Sinh tài liệu từ backend để xem và thử các lệnh REST trước khi có giao diện. Ghi rõ kiểu sự kiện SSE và dữ liệu mẫu. |
| Phân trang | Cho phép lấy từng trang, ví dụ `page=2&limit=20`. Đặt giới hạn kích thước trang và trả thông tin phân trang. |
| Lọc và sắp xếp | Cho phép lấy các mục đang theo dõi theo thứ tự giá tăng dần. Dùng thêm mã mục để ổn định thứ tự khi trùng giá. |
| Định dạng lỗi thống nhất | Trả mã HTTP phù hợp, mã lỗi ổn định và thông báo dễ hiểu. Với yêu cầu cập nhật quá sớm, cho biết số giây còn phải chờ. Không lộ API key hoặc thông tin nội bộ. |

**Ví dụ nghiệm thu đề xuất** — Gửi yêu cầu Refresh All qua REST, nhận mã công việc và theo dõi tiến độ qua SSE. Nếu mất kết nối, giao diện có thể đọc lại trạng thái công việc qua REST mà không khởi chạy lần nữa. Kiểm tra người dùng chỉ nhận sự kiện thuộc phạm vi của mình và bản cập nhật gửi lại không tạo cảnh báo trùng.

## 2.8.7 — Kiểm thử backend

**Đã chọn A · Vitest.** Triển khai sáu nhóm kiểm thử theo từng milestone, ưu tiên tình huống liên quan đến chức năng vừa thay đổi.

| Nhóm | Ví dụ nghiệm thu |
|---|---|
| Unit | Hai link của cùng sản phẩm được quy về một mã để lấy giá. |
| Integration | NestJS, Prisma và pg-boss phối hợp trên PostgreSQL thử nghiệm. Việc chạy lại cùng một công việc không tạo bản ghi giá trùng. |
| End-to-End | Gửi lệnh Refresh qua REST, nhận tiến độ qua SSE và đọc lại kết quả. |
| Regression | Thêm ca kiểm thử tái hiện lỗi vừa sửa và chạy lại các ca cũ. |
| Failure | Mô phỏng timeout, HTTP 429 và mất kết nối để kiểm tra thời gian chờ và phục hồi. |
| Data Validation | Giá 0 không tạo đáy mới. Giá bất thường chờ xác minh được tách khỏi thống kê. |

Dùng đồng hồ giả để kiểm tra lịch, Sale Mode và thời gian thử lại. Dùng dữ liệu riêng cho môi trường kiểm thử. Báo cáo riêng các phép đo thực tế về độ trễ và độ ổn định của nguồn giá nếu có.

## 2.8.8 — Môi trường phát triển và triển khai

**Đã chọn B · Hybrid Docker.** Khi phát triển, chạy backend NestJS trực tiếp trên Windows bằng Node.js. Frontend ở Phase 3 cũng chạy trực tiếp trên Windows.

- Dùng Docker Compose để chạy PostgreSQL. pg-boss dùng chung PostgreSQL với backend. Tách database kiểm thử khỏi database phát triển để các bài test không ảnh hưởng dữ liệu cá nhân.
- Lưu dữ liệu PostgreSQL trong Docker Volume và sao lưu riêng theo mục 2.3.4.
- Khi triển khai lên server, đóng gói cả backend, frontend và PostgreSQL bằng Docker Compose.

## 2.8.9 — Quản lý thư viện

**Đã chọn A · npm.** Dùng npm thống nhất cho backend, frontend và các lệnh cài đặt, kiểm thử, build trong tài liệu, CI và Docker. Tất cả agent dùng `package-lock.json`, không tạo thêm lockfile của pnpm, Yarn hoặc Bun.

Khi thay đổi thư viện, cập nhật `package.json` và `package-lock.json` cùng nhau. Khi đã có lockfile, dùng `npm ci` để cài sạch theo các phiên bản đã khóa trong môi trường kiểm thử tự động và khi build Docker.

## 2.9.1 — Cấu trúc thư mục

**Đã chọn B · Monorepo + npm Workspaces.** Quản lý các ứng dụng và thư viện trong cùng repository. Khai báo workspace ở `package.json` gốc, dùng chung một `package-lock.json` tại gốc. Mỗi workspace có `package.json` riêng. Chỉ tạo thư mục khi cần.

- `apps/backend/` chứa backend NestJS, Prisma và các bài kiểm thử Phase 2. `apps/frontend/` dành cho Phase 3.
- `packages/shared/` chứa kiểu dữ liệu và code dùng chung khi có nhu cầu. Giữ cấu hình riêng của server và thông tin bí mật ngoài thư viện này.
- `experiments/addlivetag/` giữ nguyên các thử nghiệm Phase 1, tách khỏi các workspace ứng dụng.
- `docs/` lưu tài liệu kiến trúc, quyết định, bàn giao, lộ trình và kiểm thử. `scripts/` dành cho tác vụ tự động. `backups/` chứa bản sao lưu cục bộ, loại khỏi Git.
- Đặt `AGENTS.md`, `README.md`, `CHANGELOG.md`, `compose.yaml`, `.gitignore`, `.env.example` và `.env` cục bộ tại gốc. Chạy lệnh phát triển, test, build, migration và sao lưu từ thư mục gốc.

## 2.9.2 — Quy ước viết code và tài liệu

**Đã chọn D · Professional Code + Vietnamese Documentation.**

- Đặt tên trong code và viết comment bằng tiếng Anh. Giải thích mục đích, quy tắc nghiệp vụ, thuật toán và lý do cho các quyết định khó hiểu. Tránh diễn giải lại từng dòng code.
- Viết tài liệu kiến trúc và hướng dẫn từng module quan trọng bằng tiếng Việt trong `docs/modules/`. Mô tả đầu vào, đầu ra, luồng xử lý và ví dụ thực tế. Thêm sơ đồ cho thuật toán phức tạp, chẳng hạn cách bộ lập lịch ưu tiên sản phẩm khi gần hết hạn mức API.
- Dùng `kebab-case` cho tên file, thư mục và đường dẫn API, `PascalCase` cho class và interface, `camelCase` cho hàm và biến, `UPPER_SNAKE_CASE` cho hằng số và biến môi trường, `snake_case` cho tên bảng và cột PostgreSQL.
- Bật TypeScript strict, hạn chế `any`, dùng ESLint để kiểm tra và Prettier để định dạng. Tách bí mật và cấu hình có thể thay đổi khỏi mã nguồn.
- Giữ thay đổi trong phạm vi công việc. Tái sử dụng logic sẵn có, tránh phụ thuộc và lớp trừu tượng chưa cần thiết. Dọn code thừa và lệnh debug tạm trước khi bàn giao.

## 2.9.3 — Git, nhánh làm việc và quyền tự chủ của agent

**Đã chọn Feature Branch + Conventional Commits + Version Tags + Semi-Autonomous.**

- **Feature Branch** — Mỗi tính năng hoặc milestone có nhánh riêng, ví dụ `feat/m2-database`, `fix/price-validation` hoặc `docs/architecture`. Khi nhiều agent làm song song, dùng Git worktree riêng cho từng nhánh.
- **Conventional Commits** — Mỗi commit tập trung vào một thay đổi có ý nghĩa. Dùng `feat`, `fix`, `refactor`, `test`, `docs`, `perf` hoặc `chore`, ví dụ `fix(pricing): exclude invalid prices`.
- **Version Tags** — Gắn tag dạng `vX.Y.Z` cho các mốc ổn định đã kiểm thử và được duyệt trên `main`. Số phiên bản cụ thể cho từng milestone mới là đề xuất.
- **Semi-Autonomous** — Agent được tự tạo nhánh, commit cục bộ trên nhánh đó, chạy test và review trong phạm vi nhiệm vụ. Khi bàn giao, tóm tắt thay đổi, kết quả kiểm thử và vấn đề còn lại để người dùng duyệt.
- **Merge và push** — Chỉ merge vào `main` sau khi người dùng duyệt. Chỉ push nhánh hoặc tag lên GitHub khi người dùng yêu cầu. Duyệt merge không đồng nghĩa với yêu cầu push.

### Chủ động đề xuất thời điểm push lên GitHub

Agent cần chủ động báo cho người dùng khi có mốc đáng lưu trên GitHub. Nêu rõ đề xuất push nhánh hoặc tag nào, lý do, kết quả kiểm tra và phần còn thiếu nếu có. Nếu chưa sẵn sàng, nêu việc cần hoàn thành trước. Chờ người dùng đồng ý rồi mới push.

- **Lần đầu** — Đề xuất lưu mốc khởi đầu trên repository riêng tư sau khi khởi tạo Git, chọn lọc mã nguồn và tài liệu, kiểm tra các tệp và lịch sử commit sẽ gửi. Loại trừ bí mật, dữ liệu cá nhân, hồ sơ trình duyệt và bản sao lưu.
- **Trong quá trình làm** — Đề xuất push nhánh tính năng khi một phần việc đã kiểm thử và sẵn sàng review, cần bàn giao sang máy khác hoặc cần lưu mốc trước thay đổi lớn. Không nhắc lại sau từng commit nhỏ.
- **Khi hoàn thành giai đoạn** — Theo mục 2.10.1, gom các milestone để review sau M2, M6, M9 và M11. Sau khi người dùng duyệt merge và agent kiểm tra lại trên `main`, đề xuất push `main` cùng tag phiên bản nếu có. Khi viết `AGENTS.md`, đưa quy tắc chủ động đề xuất và chờ duyệt này vào hướng dẫn chung.

## 2.9.4 — Biến môi trường và quản lý API key

**Đã chọn B · Biến môi trường + Dashboard trạng thái.** Backend lấy API key từ biến môi trường. Khi phát triển, chủ sở hữu đổi key trong `.env` và khởi động lại backend. Không lưu key trong database hoặc gửi giá trị key cho frontend.

- Tách cấu hình Development, Testing và Production. Dùng `.env.test` và database riêng khi kiểm thử. Chỉ đưa `.env.example` với tên biến và giá trị mẫu an toàn vào Git. Kiểm tra cấu hình trước khi khởi động hoặc chạy test.
- Phase 2 cung cấp API kiểm tra kết nối cho người có quyền quản trị. Dashboard Phase 3 hiển thị trạng thái cấu hình, kết nối, hạn mức còn lại nếu nguồn cung cấp, lần thành công gần nhất và thời gian phản hồi. Nút **Test Connection** yêu cầu backend gọi thử nguồn và trả về kết quả đã lọc.
- Không ghi bí mật vào mã nguồn, log, terminal, tài liệu hoặc báo cáo. Không tự đổi hoặc thu hồi key. Kiểm tra tệp nhạy cảm trước khi commit và push.

## 2.9.5 — Kiểm thử, nghiệm thu và migration

**Đã chọn C · TDD + Quality Gates.** Áp dụng cho các agent triển khai Phase 2. Đây là quy trình cần thực hiện khi phát triển, chưa phải kết quả kiểm thử.

### Quy trình cho từng chức năng có thể kiểm thử

1. Viết test mô tả hành vi mong muốn. Khi sửa lỗi, viết test tái hiện lỗi.
2. Chạy test và xác nhận thất bại đúng nguyên nhân trước khi sửa code.
3. Triển khai chức năng, chạy lại test và xác nhận kết quả đạt.
4. Refactor nếu cần, chạy lại các test liên quan rồi commit trên nhánh làm việc.

### Điều kiện hoàn thành milestone

- TypeScript và ESLint không còn lỗi, Prettier đúng định dạng, build thành công.
- Chạy tất cả bài kiểm thử hiện có của Phase 2. Unit, integration, regression và các luồng E2E liên quan phải đạt. Bao gồm các tình huống lỗi và kiểm tra dữ liệu ở mục 2.8.7 khi liên quan.
- Kiểm chứng migration nếu schema thay đổi, kiểm tra thông tin nhạy cảm và cập nhật tài liệu liên quan.
- Báo cáo lệnh đã chạy, kết quả thực tế và phần chưa kiểm chứng. Phân biệt dữ liệu giả lập với kết quả đo trên hệ thống thật. Nếu còn bước bắt buộc thất bại hoặc chưa chạy được, ghi rõ lý do và giữ trạng thái chưa nghiệm thu.
- Không tự ý xóa, bỏ qua test thất bại hoặc sửa kỳ vọng chỉ để test đạt. Không tuyên bố đã chạy hay đã đạt khi chưa có kết quả.

### Bảo vệ dữ liệu khi migration

- Mỗi thay đổi schema phải có tệp migration. Nếu migration đã áp dụng ở môi trường dùng chung cần sửa, tạo migration tiếp theo và giữ nguyên tệp đã áp dụng.
- Thử trên database kiểm thử riêng trước. Không tự ý xóa hoặc đặt lại database để xử lý lỗi.
- Trước thao tác có nguy cơ phá hủy dữ liệu thật, nêu rõ tác động và chờ người dùng duyệt. Sao lưu trước khi áp dụng migration có nguy cơ mất dữ liệu.

## 2.9.6 — Quy tắc cho agent, tài liệu và bàn giao

**Đã chọn B · Standard.** Agent tiếp quản đọc `AGENTS.md`, `docs/PROGRESS.md` và bản bàn giao gần nhất trước khi làm việc. Đọc thêm các quyết định và tài liệu module liên quan đến nhiệm vụ.

| Tệp hoặc thư mục | Nội dung |
|---|---|
| `AGENTS.md` | Phạm vi nhiệm vụ, quy ước code, bảo mật, kiểm thử, cập nhật tài liệu và quyền Git. Chủ động đề xuất thời điểm push theo mục 2.9.3, chờ người dùng duyệt merge và yêu cầu push riêng. |
| `README.md`, `CHANGELOG.md` | Hướng dẫn cài đặt, chạy, sử dụng và lịch sử thay đổi theo phiên bản. |
| `docs/PROJECT_OVERVIEW.md`, `docs/PROGRESS.md` | Mục tiêu, phạm vi, milestone hiện tại, việc đã làm, việc tiếp theo và trở ngại. |
| `docs/DECISIONS.md` | Các quyết định đã chốt và lý do. Đánh dấu riêng các quyết định tạm thời như mục 2.4.3. |
| `docs/FUTURE_FEATURES.md`, `docs/KNOWN_ISSUES.md` | Tách ý tưởng để sau khỏi lỗi và giới hạn đã biết. Không tự triển khai tính năng để sau. |
| `docs/architecture/`, `docs/modules/` | Tài liệu tiếng Việt về kiến trúc, database, API và cách từng module hoạt động. |
| `docs/handoffs/M<n>-handoff.md` | Một bản bàn giao cho mỗi milestone, gồm phạm vi đã làm, tệp thay đổi, quyết định kỹ thuật, nhánh và commit, cách chạy, kết quả test thật và giả lập, lỗi còn lại, phần chưa kiểm chứng và bước tiếp theo. |

Khi bàn giao, cập nhật tiến độ và tài liệu bị ảnh hưởng. Ghi kết quả kiểm thử ngay trong bản bàn giao. Không bắt buộc tạo báo cáo test riêng hay nhật ký cho từng phiên agent.

Agent tự xử lý chi tiết kỹ thuật nhỏ trong phạm vi đã chốt. Nếu cần đổi kiến trúc hoặc công nghệ, trình bày vấn đề, bằng chứng, phương án và ảnh hưởng rồi chờ người dùng quyết định.

## 2.10.1 — Lộ trình và cách giao việc cho Sol

**Đã chọn B · Triển khai theo bốn giai đoạn.** Sol tự thực hiện các milestone trong giai đoạn đã được giao. Mỗi milestone có kiểm thử, commit cục bộ và bản bàn giao riêng theo mục 2.9.5–2.9.6. Người dùng review tổng thể ở cuối mỗi giai đoạn.

| Giai đoạn | Phạm vi theo thứ tự | Kết quả để người dùng review |
|---|---|---|
| I · Nền tảng | M0 Git và tài liệu chung → M1 NestJS, TypeScript, npm Workspaces và công cụ kiểm thử → M2 Docker Compose, PostgreSQL, Prisma và migration | Sau M2, backend chạy được trên máy cá nhân, kiểm thử dùng database riêng và migration đã được kiểm chứng. |
| II · Theo dõi thủ công | M3 AddLiveTag và xử lý link → M4 sản phẩm, phân loại và lịch sử giá → M5 Watchlist, nhập hàng loạt và trạng thái cá nhân → M6 ghi nhận biến động và cập nhật thủ công | Sau M6, dùng Swagger để thêm một link Shopee, xem lịch sử giá, quản lý Watchlist và yêu cầu cập nhật giá. |
| III · Tự động hóa | M7 pg-boss, lịch chạy, hàng đợi, hạn mức và Sale Mode → M8 thử lại, tạm ngắt nguồn, xác minh giá và phục hồi → M9 so sánh, cảnh báo và SSE | Sau M9, kiểm tra tracker cập nhật khi đã đóng Shopee, xử lý lỗi và phát cảnh báo theo giá mục tiêu mà không tạo bản sao khi chạy lại. |
| IV · Vận hành và nghiệm thu | M10 tình trạng hệ thống, nhật ký, dung lượng và sao lưu → M11 kiểm thử tích hợp, kiểm thử dài hạn, tối ưu và nghiệm thu | Sau M11, đánh giá kết quả thực tế, giới hạn còn lại và mức độ sẵn sàng cho Phase 3. Phân biệt kết quả mô phỏng với đợt chạy thật. |

**Trước M7** — Tại buổi review sau M6, giải thích lại cách phân bổ hạn mức API bằng ví dụ có số liệu và chốt mục 2.4.3 với người dùng. Không coi tỷ lệ minh họa là cấu hình đã duyệt.

**Quyền bàn giao và Git** — Nếu gặp trở ngại nghiêm trọng hoặc cần đổi thiết kế đã chốt, báo ngay thay vì chờ cuối giai đoạn. Sau mỗi giai đoạn, trình bày cách kiểm tra kết quả, phần chưa đạt và nhánh cần merge. Chỉ merge vào `main` khi người dùng duyệt. Chủ động đề xuất push sau khi kiểm tra lại trên `main`, chỉ push khi người dùng yêu cầu.
