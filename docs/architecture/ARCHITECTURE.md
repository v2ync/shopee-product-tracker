# Kiến trúc backend · Từ lệnh đến dữ liệu bền vững

[Đặc tả F01–F15](../PHASE_2_SPEC.md) · [Dữ liệu](DATABASE.md) · [API](API_DESIGN.md)

## Ranh giới triển khai

**Đã chọn** một ứng dụng NestJS, TypeScript strict, Node LTS, Prisma, pg-boss, PostgreSQL tự quản, npm Workspaces và Vitest. Backend chạy trên Windows, database trong Compose, truy cập riêng qua loopback. **Đề xuất thực thi** dưới đây là điểm xuất phát nhất quán cho bốn giai đoạn. Tên lớp và cách tổ chức nội bộ có thể thay đổi nếu giữ hành vi, test và tài liệu đồng bộ.

```text
Swagger hoặc frontend
   │ lệnh REST và truy vấn                           ▲ sự kiện SSE
   ▼                                                │
Controller → Actor + DTO → Application service → events của từng owner
                              │                         ▲
                              ▼                         │
                   Prisma → PostgreSQL ← worker → transaction giá
                             jobs, items     │          ▲
                              ▲              ▼          │
                       lịch pg-boss     ProviderPort → kiểm tra dữ liệu
                                             │
                                             ▼
                                      AddLiveTag qua HTTPS
```

## Bố cục đích theo thời điểm

```text
apps/backend/
  src/
    main.ts                 khởi tạo app, listener, Swagger
    app.module.ts           ghép module và lifecycle
    config/                 cấu hình kiểm tra theo môi trường
    common/                 Actor, Clock, DTO lỗi, log đã lọc
    modules/                mỗi tên dưới đây là một thư mục
    providers/addlivetag/   client, decoder và ánh xạ dữ liệu
  prisma/schema.prisma
  prisma/migrations/
  tests/{fixtures,unit,integration,e2e}/
packages/shared/            khi có consumer thứ hai
scripts/                    chạy DB test, backup, restore
compose.yaml                PostgreSQL dev và test tách biệt
```

| Module trong `src/modules/` | Chịu trách nhiệm | Đầu ra cần dùng lại |
|---|---|---|
| users | Owner mặc định, danh tính hiện tại và kiểm tra quyền | `Actor { id, role }` do server tạo |
| products | Shop, sản phẩm, phân loại, mục tiêu giá | `resolveSubject(input)` trả productId và subjectId hoặc lý do chưa phân giải |
| watchlists | Theo dõi cá nhân, Collection, tag, nhập, mua, thùng rác | `activeDemand(subjectId, now)` và truy vấn có owner |
| pricing | Xác thực giá, phân loại trạng thái, chuỗi lịch sử, thống kê | `assess(sample, previous, policy)` thuần, `recordResult(tx, result)` |
| tracking | Điều phối yêu cầu làm mới, kiểm tra trùng, gap và kết quả | `requestRefresh(actor, scope, key)`, `getJob(actor, id)` |
| scheduler | Lập lịch, gom lô, giám sát quota, claim/worker pg-boss | `planDue(now)`, `runBatch(batchId)`, `reconcile(now)` |
| comparisons | So sánh đúng phiên bản, truy vấn nhóm, giá rẻ nhất | `rankGroup(actor, groupId)` |
| alerts | Mốc mục tiêu cá nhân/nhóm, chống lặp, quyết định cảnh báo | `evaluate(eventId)`, sự kiện lưu theo owner |
| events | Lưu sự kiện, phục hồi sau mất kết nối, SSE | `readEvents(actor, after)`, stream |
| monitoring | Health, trạng thái nguồn, nhật ký, tạm dừng, retry | API quản trị, số liệu không chứa key |
| backup | Sao lưu cục bộ, kiểm tra, retention | Metadata file, trạng thái phục hồi thử |

Mỗi module cần controller chỉ khi cung cấp HTTP. Controller kiểm tra DTO và quyền, service điều phối quy tắc, repository sở hữu câu lệnh DB. Truy vấn thống kê SQL dùng tham số, ánh xạ trường sắp xếp qua danh sách cho phép. Module khác dùng service export hoặc đọc qua port. Không để controller gọi trực tiếp pg-boss hay URL nhà cung cấp. Có thể đặt port vào module đang sử dụng để tránh import vòng.

## Hai đường đi quan trọng

### Thêm một lần và đọc lại sau khi lỗi

1. Backend lấy actor từ ngữ cảnh. Chuẩn hóa input, phân giải tối đa một lần cho mỗi short URL. Không giữ transaction DB trong lúc chờ mạng.
2. Tạo bản xem trước có hạn nếu nhập lô. Khi xác nhận, ghi job với khóa do client cấp và gắn input vào từng dòng. Upsert sản phẩm, mục tiêu, mục theo dõi, danh sách và tag trong transaction ngắn theo từng dòng hợp lệ.
3. Đọc giá hiện tại một lần cho mỗi product, lấy lịch sử lần đầu cho mã mới. Nếu nguồn lỗi, đánh dấu PENDING hoặc lỗi từng mục, trả phần đã xong cho client. Không xóa Watchlist. Mục chưa phân giải chỉ tồn tại trong dòng nhập.
4. Giai đoạn II dùng cùng hàm xử lý với bộ chạy trong tiến trình. Lưu job và kết quả trước khi trả, có thể chạy đồng bộ với fixture. Trước M7, yêu cầu chưa hoàn tất sau khởi động lại được đánh dấu có thể thử lại. Từ M7 dùng pg-boss và cơ chế phục hồi dưới đây.

### Lịch chạy không phụ thuộc giao diện

1. Vào startup và từng tick, chọn nhu cầu còn hoạt động, khóa dòng khi claim, tạo công việc bền vững. Quét theo lô nhỏ, bỏ qua dòng đang bị xử lý. Một lịch chính, không tạo một cron riêng cho từng sản phẩm.
2. Lưu `jobs` và các đơn vị xử lý trước khi enqueue. Dùng trạng thái QUEUED làm danh sách cần giao. Một dispatcher và vòng quét khởi động lại bù các hàng chờ hoặc lease hết hạn. Dùng khóa theo ID công việc ở pg-boss và kiểm tra claim trong DB. Không giả định gửi vào hàng đợi và ghi Prisma luôn cùng transaction.
3. Worker chỉ lấy ID. Đọc lại dữ liệu, kiểm tra pause và cooldown, cấp quota, thoát transaction rồi gọi mạng. Lọc kết quả theo ID, ghi mỗi đơn vị bằng transaction độc lập. Sau khi crash giữa ghi và ack, kiểm tra khóa kết quả trước khi gọi lại. Cuộc gọi ngoài có thể lặp khi chưa kịp lưu, tác dụng trong DB phải lặp an toàn.
4. Trong cùng transaction ghi giá, tạo sự kiện nghiệp vụ nội bộ có khóa duy nhất. Worker alerts xử lý theo thứ tự trên từng chuỗi. Ghi kết quả, thay đổi trạng thái ngưỡng và event cá nhân trong cùng transaction. Nếu crash sau commit, replay đọc event và không tạo thông báo thứ hai. SSE chỉ đọc dữ liệu đã commit.
5. Khi dừng ứng dụng, ngừng claim, để job đang chạy hoàn tất trong thời gian giới hạn, đóng stream và pool kết nối. Sau restart đối chiếu trạng thái từng job với ledger của ứng dụng, không dựa vào bộ nhớ.

Chi tiết [lịch và xử lý giá](../modules/tracking.md), [giao thức nguồn](../modules/addlivetag.md).

## Cấu hình và vận hành

| Biến dự kiến | Nơi dùng | Kiểm tra khi khởi động |
|---|---|---|
| `NODE_ENV`, `HOST`, `PORT` | NestJS | development/test, mặc định 127.0.0.1 và 3000. Từ chối host ngoài loopback trong chế độ Owner local. |
| `DATABASE_URL`, `TEST_DATABASE_URL` | Prisma và pg-boss | Đích dev và test khác nhau. Test runner ép cả hai client của lần chạy test cùng dùng đích test đã xác thực. |
| `PROVIDER_MODE` | ProviderPort | fixture hoặc live. Mặc định fixture, test không gọi Internet. |
| `ADDLIVETAG_API_KEY` | AddLiveTag adapter | Bắt buộc ở live, báo tên biến nếu thiếu. Không ghi giá trị hoặc headers. |
| `BACKUP_DIRECTORY` | Backup | Thư mục riêng có quyền ghi, nằm ngoài static files, không được theo dõi bằng Git. |
| `APP_TIMEZONE` | Sale và báo cáo | Đề xuất Asia/Ho_Chi_Minh. Sự kiện lưu UTC, không gán múi giờ này cho chuỗi không offset do nguồn trả. |

- Root scripts nạp cấu hình từ gốc một lần, test chọn `.env.test` riêng. Giữ file cá nhân hiện có, hướng dẫn bổ sung tên biến thiếu. Mẫu không chứa credentials thật. Không đặt bí mật trong lệnh, log, SSE hoặc Swagger.
- Đề xuất Compose dùng service `db` và `db-test` ở 127.0.0.1 với port khác nhau, volume và role riêng. Kiểm tra sẵn sàng bằng `pg_isready`. Dùng database phục hồi thứ ba khi thử backup. Không chạy lệnh reset hay xóa volume dev.
- Khóa phiên bản runtime và dependency khi M1–M2 kiểm tra tương thích. Ghi kết quả trong README và lockfile. Chọn phiên bản LTS còn được hỗ trợ, kiểm tra Nest, Prisma, driver PostgreSQL, pg-boss, Vitest trước khi cam kết phiên bản. Chưa có version pin trong đặc tả này.
- Khi chỉ có Owner local, chống request đến từ website ngoài bằng kiểm tra Host/Origin cho thao tác ghi, giới hạn CORS và chấp nhận đúng loại nội dung. Không dùng header hoặc body do client gửi để chọn Owner. Trước khi triển khai từ xa phải có xác thực và phân quyền thực tế.
- Health tách liveness của tiến trình và readiness của DB. Nguồn giá hỏng cho phép đọc dữ liệu cũ có nhãn. Nếu DB ngắt, trả lỗi tạm thời và log an toàn, không hứa đã ghi job.
- Backup dùng định dạng dump PostgreSQL phù hợp với bản server, chỉ lưu metadata trong DB. Tách schema hàng đợi kỹ thuật, phục hồi ở chế độ ngừng chạy job, không để bản thử phát cảnh báo hoặc gọi live. Chi tiết trong [kế hoạch IV](../plans/04-operations.md).
