# Giai đoạn II · Theo dõi thủ công M3–M6

> Agent được giao giai đoạn này có Superpowers hãy dùng `superpowers:executing-plans`. Đọc [quy tắc](../../AGENTS.md), [tiến độ](../PROGRESS.md), [đặc tả](../PHASE_2_SPEC.md) và [quyết định](../DECISIONS.md) trước khi sửa file.

**Mục tiêu.** Trong Swagger, thêm sản phẩm, quản lý Watchlist, xem dữ liệu ngày và các lần quan sát thực, yêu cầu cập nhật và xem job.

**Kiến trúc.** Provider đứng sau port. Catalog và giá dùng chung. Watchlist và yêu cầu riêng theo actor. Bộ chạy trong process có job bền, chuyển sang queue ở M7.

**Công nghệ.** NestJS, Prisma, PostgreSQL, fetch qua adapter và Vitest.

**Quy tắc chung.** Chạy lệnh từ root. Các đường dẫn `src/`, `prisma/` và `tests/` trong kế hoạch tính từ `apps/backend/`. Đây là tên file, script, test và cấu hình dự kiến để tạo khi triển khai. Đọc [kiến trúc](../architecture/ARCHITECTURE.md), [schema](../architecture/DATABASE.md) và [HTTP](../architecture/API_DESIGN.md). Không dùng key thật trong test. Không đụng dữ liệu Phase 1.

**Trọng tâm review.** M3 bắt nhầm ID. M4 ngăn nhầm SKU và ngày. M5 chặn lộ dữ liệu chéo. M6 kiểm tra đua giữa refresh, giá cũ tới trễ và cache làm sai thời điểm lấy mới.

Với từng ca có thể kiểm thử, viết test, chạy và xác nhận lỗi đúng nguyên nhân trước khi viết hành vi. Chạy lại cùng lệnh sau khi sửa, refactor và chạy cả suite theo [ma trận](../testing/ACCEPTANCE.md). Mỗi lần đổi schema đều cần migration riêng được thử trên DB test sạch và đường nâng cấp từ mốc trước. Chỉ stage các đường dẫn vừa làm, kiểm tra diff, commit cục bộ. Mỗi mốc điền [mẫu bàn giao](../handoffs/MILESTONE_TEMPLATE.md) vào `docs/handoffs/M<n>-handoff.md`, ghi SHA đã kiểm thử, cập nhật PROGRESS và commit phần tài liệu.

Bắt đầu sau review M2 trên nhánh `feat/phase2-core` từ base đã duyệt. Chạy `npm run db:test:prepare`, `npm run verify` trước thay đổi và sau từng mốc. Dùng [hợp đồng AddLiveTag](../modules/addlivetag.md) và [ngữ nghĩa giá, cooldown](../modules/tracking.md). Endpoint mới nào cũng có DTO, lỗi, OpenAPI và e2e.

### M3 · URL và dữ liệu nguồn

- [ ] **Parser.** Viết `tests/unit/provider.spec.ts`. Ca `rejects wrong shop` có link shop 123 nhưng productInfo trả shop 456. Ca `keeps large item id` nhận chuỗi `9007199254740993` nguyên vẹn, số JS không an toàn phải bị loại. Thêm host giả, port, thông tin đăng nhập trong URL và slug thiếu mã. Chạy `npm run test:unit -- -t "rejects wrong shop"`.
- [ ] Tạo `src/providers/price-provider.ts` theo interface của module. Viết `src/providers/addlivetag/input.ts` với `parseInput(raw)` trả union direct, short hoặc invalid. Chỉ dùng resolveShortUrl cho short đã kiểm tra. Lưu ordinal từng dòng và khử trùng sau phân giải, không tự truy cập Shopee.
- [ ] **Transport.** Tạo `tests/fixtures/addlivetag/` với JSON tối thiểu từ hợp đồng, phiên bản đảo thứ tự, sai mã, thiếu dòng, giá lẻ, stale, giới hạn thiếu và phản hồi cắt. Viết test `maps missing rows without shifting ids`, `honors retry date` và `never forwards secret on redirect`. Mock transport bắt method, host, query và số lần gọi. Đảm bảo clear_cache chỉ có khi ép mới.
- [ ] Viết `src/providers/addlivetag/{client,mapper,adapter}.ts` và `src/providers/fixture-provider.ts`. Mapper nhận unknown, xác thực envelope và từng item riêng. Phân biệt lỗi HTTP và lỗi nghiệp vụ. Dùng timeout kể cả lúc đọc body, phân tích Retry-After, trả lỗi chuẩn đã lọc và chưa tự retry. Đăng ký qua DI token, default fixture. Kiểm tra một lô ba mã fixture C có đúng một giá hợp lệ. Commit `feat(provider): normalize Shopee inputs and AddLiveTag results`.

### M4 · Catalog và lịch sử theo ngày

- [ ] **Danh tính.** Viết `tests/integration/catalog.spec.ts` với `upserts one listing concurrently`. Hai request đồng thời cho cùng platform và externalId phải tạo một product và một listing. Tên giống nhau nhưng khác mã giữ riêng. Chạy `npm run test:integration -- -t "upserts one listing concurrently"`.
- [ ] Thêm migration M4 theo DATABASE. Chưa thêm FK trỏ price_history cho đến khi bảng có ở M6. Viết `src/modules/products/catalog.service.ts` với `resolveSubject(input)`. Upsert shop nếu có định danh, cập nhật metadata đã kiểm tra, không ghi đè bằng null do lỗi. Mục chưa biết SKU giữ intent riêng khi thêm Watchlist, dùng listing để tham khảo. Guard cấm trả quote listing như giá VARIANT.
- [ ] **History.** Viết `tests/integration/history.spec.ts` với `does not fill missing day`. Ba ngày có giá 100000, thiếu, 140000 thì coverage 2/3, min 100000, max 140000, trung bình và median 120000. Gửi lại cùng dữ liệu vẫn hai điểm. Thử 730 ngày, quá giới hạn, mã trùng và range bị cắt.
- [ ] Viết `src/modules/pricing/daily-history.service.ts`, `statistics.ts` và `src/modules/products/products.controller.ts`. Khử trùng, chia lô 20, tách đôi khi truncated, dừng tại một mã, báo partial. Ghi theo ngày nguồn trong transaction ngắn. Trả phân giải daily và observed riêng, observed trống khi chưa có dữ liệu. Kiểm tra query theo subject khác product bị từ chối. Đóng app, mở lại với cùng DB test và đối chiếu giá. Commit `feat(catalog): persist product subjects and daily price series`.

### M5 · Dữ liệu cá nhân và nhập lô

- [ ] **Quyền.** Mở rộng `tests/e2e/ownership.spec.ts` và `tests/integration/collections.spec.ts`. Tạo A, B dùng chung catalog. Ca `rejects mixed owner bulk patch` gửi một ID của B lẫn vào lô A, kiểm tra cả hai giữ nguyên. Thử đọc, sửa, gỡ, restore, confirm và lấy job bằng ID người khác. Chạy `npm run test:e2e -- -t "rejects mixed owner bulk patch"`.
- [ ] Thêm migration M5 và seed Collection mặc định lặp an toàn cho owner có sẵn. Tạo `src/modules/watchlists/{watch-items,collections,tags}.service.ts` và controllers theo API. Mọi truy vấn cá nhân scope theo actor, kiểm tra FK ghép. Viết `tests/e2e/add-item.spec.ts` trước khi kết nối Quick Add và Advanced Add. Cùng sản phẩm khác collection chỉ thêm membership. Không ghi đè tùy chỉnh khi thêm trùng. Tách mục UNRESOLVED khỏi mục LISTING.
- [ ] **Vòng đời.** Trong `tests/integration/lifecycle.spec.ts` kiểm tra tracking, pause, archive, mua có và không tiếp tục, thùng rác ngay trước ngày 30 và đúng hạn. Triển khai `lifecycle.service.ts` với `activeDemand(subjectId, now)`. Lưu previous state, xử lý ở biên bằng đồng hồ inject. Purge cá nhân không xóa catalog, test hàm dọn riêng trước khi lên lịch M10. Bỏ theo dõi người cuối dừng nhu cầu, mute và ghim không đổi lịch.
- [ ] **Nhập.** Viết `tests/e2e/import.spec.ts` với `confirms the same preview once`. Dùng cùng một link dạng đầy đủ và ngắn, một dòng lỗi và một sản phẩm hợp lệ khác. Test UTF-8 BOM, CSV có dấu phẩy trong dấu nháy, JSON sai cấu trúc, preview hết hạn, chọn số dòng ngoài range và hai confirm đồng thời.
- [ ] Viết `src/modules/watchlists/import.service.ts` và `src/modules/tracking/jobs.service.ts`. Preview chỉ lưu bản xem trước có hạn và kết quả từng dòng, không tạo watch-item. Confirm kiểm tra owner, hạn, lựa chọn và hash. Tạo job cùng job_items, thực thi transaction theo dòng, upsert an toàn, gộp mã cho History. Dòng sai có lý do riêng. Lưu trạng thái, còn thiếu giá hiện tại thì để PENDING đến M6. Bổ sung `getJob(actor,id)`, test quyền và tổng dòng kể cả trùng. Commit `feat(watchlists): add owner collections imports and lifecycle`.

### M6 · Ghi nhận giá và Refresh

- [ ] **Phân loại giá.** Viết `tests/unit/quality.spec.ts` với `does not renew freshness on cache hit` và `keeps previous valid point`. api 500000 lúc 08h, db 500000 lúc 09h, db 490000 lúc 10h. Chỉ lần đầu là lần lấy mới, 490000 chưa đủ bằng chứng cho alert. Thử trễ, stale, tiền khác, sai SKU, giá 0, giảm 90%. Chạy `npm run test:unit -- -t "does not renew freshness"`. Viết `src/modules/pricing/quality.ts` với `assess(sample,previous,policy)`.
- [ ] **Ghi bền.** Migration M6 và `src/modules/pricing/observations.service.ts`. Trong `recordResult(tx,result)` khóa chuỗi, kiểm tra đơn vị, lần thử và thứ tự. Ghi price_check riêng cả khi không đổi, raw đã lọc có TTL. Chỉ ghi điểm khi thỏa quy tắc, cập nhật con trỏ hợp lệ và bằng chứng lấy mới đúng mức giá. Điểm nghi vấn giữ riêng chờ M8. Bổ sung test hai bộ lọc động `view=PRICE_DROP` và `view=TARGET_REACHED` theo đặc tả. Thử giảm qua gap và SKU chưa khớp để không tính giảm nhầm. Mở rộng history.spec.ts bằng ví dụ trung bình theo thời lượng trong module tracking. Dùng gap giả trong unit trước M8.
- [ ] **Xung đột.** Viết `tests/e2e/refresh.spec.ts` với `shares concurrent refresh job`. Dùng Promise.all gửi hai lệnh cùng Idempotency-Key và body, kỳ vọng cùng jobId, một call và một check. Đổi body cùng key trả 409. Khác key trong cooldown trả 429. Test ±1 giây quanh 60/180/300 và yêu cầu bị từ chối không kéo dài timer. Thử một đơn trùng với một collection và lỗi giữa batch.
- [ ] Viết `src/modules/tracking/{refresh.service,batch-runner,tracking.controller}.ts`. `requestRefresh(actor,scope,key)` kiểm tra quyền, replay trước cooldown, reserve job và units nguyên tử. Kết nối Add, Confirm và Refresh với cùng runner, gọi ngoài transaction, kiểm tra lại nhu cầu, dùng hạn mức đã biết và chạy lô tuần tự. Không giả lập chính sách 2.4.3. Khi khởi động lại, hiển thị phần gián đoạn có thể thử lại. GET job không lộ người dùng chung unit. Commit `feat(tracking): record observations and deduplicate manual refresh`.

## Dừng sau M6

Demo Swagger bằng fixture A và C. Thêm link, gắn vào hai danh sách, xem lịch sử, gửi hai refresh, xem job, đóng rồi mở lại backend để kiểm tra dữ liệu. Ghi rõ cảnh báo và lịch chưa triển khai.

**Cần quyết định trước M7.** Giả sử có 150 lượt/phút, dành 30 cho thao tác tay và mới dùng 5. So sánh cho lịch mượn cả 25 với giữ 5, chỉ mượn 20. Giải thích người bấm cuối phút có thể phải chờ và hỏi thời gian tối đa để nâng ưu tiên LOW. Ghi phương án được duyệt, giới hạn từng loại và cách tính cửa sổ. Chờ review trước [giai đoạn III](03-automation.md).
