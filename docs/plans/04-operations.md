# Giai đoạn IV · Vận hành và nghiệm thu M10–M11

> Agent được giao giai đoạn này có Superpowers hãy dùng `superpowers:executing-plans`. Đọc [quy tắc](../../AGENTS.md), [tiến độ](../PROGRESS.md), [đặc tả](../PHASE_2_SPEC.md) và [quyết định](../DECISIONS.md) trước khi sửa file.

**Mục tiêu.** Phát hiện hệ thống gián đoạn, khôi phục thử bản sao một cách an toàn, đo kết quả và quyết định có đủ điều kiện sang Phase 3.

**Kiến trúc.** Tái sử dụng scheduler cho tác vụ định kỳ. Backup chạy trong backend hoặc script quản trị, restore chỉ vào đích thử riêng. Báo cáo lấy từ kết quả có thể đối chiếu.

**Công nghệ.** NestJS, PostgreSQL, pg_dump, pg_restore, pg-boss, Vitest, npm scripts.

**Quy tắc chung.** Chạy lệnh từ root. Các đường dẫn `src/`, `prisma/` và `tests/` trong kế hoạch tính từ `apps/backend/`. Đây là tên file, script, test và cấu hình dự kiến để tạo khi triển khai. Đọc [kiến trúc](../architecture/ARCHITECTURE.md), [schema](../architecture/DATABASE.md) và [HTTP](../architecture/API_DESIGN.md). Không dùng key thật trong test. Không đụng dữ liệu Phase 1.

**Trọng tâm review.** M10 kiểm tra log lộ bí mật, dọn nhầm lịch sử và restore nhầm DB. M11 kiểm tra đánh đồng dữ liệu giả với thực, hoặc bỏ sót gián đoạn khi đếm số lượt.

Với từng ca có thể kiểm thử, viết test, chạy và xác nhận lỗi đúng nguyên nhân trước khi viết hành vi. Chạy lại cùng lệnh sau khi sửa, refactor và chạy cả suite theo [ma trận](../testing/ACCEPTANCE.md). Mỗi lần đổi schema đều cần migration riêng được thử trên DB test sạch và đường nâng cấp từ mốc trước. Chỉ stage các đường dẫn vừa làm, kiểm tra diff, commit cục bộ. Mỗi mốc điền [mẫu bàn giao](../handoffs/MILESTONE_TEMPLATE.md) vào `docs/handoffs/M<n>-handoff.md`, ghi SHA đã kiểm thử, cập nhật PROGRESS và commit phần tài liệu.

Bắt đầu từ mốc M9 đã duyệt, nhánh `feat/phase2-operations`. Chạy `npm run db:test:prepare` và `npm run verify` trước thay đổi và sau từng mốc. Đọc [giới hạn](../KNOWN_ISSUES.md) trước khi kết luận độ chính xác. Giữ nguyên cơ chế xác thực local, không mở cổng ra Internet.

### M10 · Quản trị, lưu trữ và phục hồi

- [ ] **Trạng thái.** Viết `tests/e2e/operations.spec.ts` với `reports degraded source while reads work`. Mô phỏng provider lỗi, dữ liệu cũ có nhãn vẫn đọc được. Khi DB mất kết nối, /health/live 200, /health/ready 503. Thử quyền thiếu, scheduler heartbeat cũ, quota không biết, key chưa cấu hình và kiểm tra provider bị giới hạn tần suất. Sentinel giả trong exception không xuất hiện trong HTTP, SSE, log hay DB. Chạy `npm run test:e2e -- -t "reports degraded source"`.
- [ ] Migration system_state, activity_logs, backup_runs. Tạo `src/modules/monitoring/{health.service,activity-log.service,system.controller}.ts`. Báo lần claim cuối, độ trễ job chờ, số lỗi, lần thành công và nguồn, kích thước DB, tình trạng backup. Chỉ log các field cho phép, cho lọc và phân trang. Với API kiểm tra key, chỉ Owner, trả trạng thái đã lọc. Fixture không được báo đã kiểm chứng live.
- [ ] **Điều khiển.** Thêm test `keeps pause across restart`. Pause khi đang chạy, giữ kết quả hợp lệ đã nhận, ngăn claim fetch mới kể cả refresh tay, không ngắt đọc, backup hoặc thao tác quản trị. Restart vẫn pause. Resume hai lần không nhân số job. Retry job partial chỉ xử lý mục lỗi còn nhu cầu. Viết `src/modules/monitoring/control.service.ts`, nối trạng thái vào scheduler và kiểm tra lại sát lúc gọi nguồn.
- [ ] **Dọn theo hạn.** Tạo `tests/integration/retention.spec.ts` và `src/modules/monitoring/retention.service.ts`. Dùng clock UTC kiểm tra trước mốc 1 ms, đúng mốc và sau mốc. JSON đã lọc 7 ngày, check thành công 30 ngày, lỗi 90 ngày và thùng rác 30 ngày. Kiểm tra khóa ngoại, lịch sử chung, rule còn hiệu lực, gap và review sau dọn. Đọc từng lô có giới hạn, có dry-run đếm trước khi dọn. Không áp TTL cho dữ liệu chưa có quy tắc. Test job bị ngắt và chạy tiếp.
- [ ] **Kiểm tra đích trước.** Viết `tests/integration/backup.spec.ts` với `refuses restore to source`, `rejects corrupted archive`, `restores owner and catalog safely`. Thử URL trỏ dev/test qua tên host khác, cùng instance với tên DB sai, role sai, đích đã có dữ liệu, file ngoài thư mục, checksum sai. Mọi ca từ chối phải xảy ra trước khi ghi. Chạy `npm run test:integration -- -t "refuses restore"`.
- [ ] Viết `src/modules/backup/backup.service.ts` và script root `scripts/backup.mjs`, `scripts/restore-test.mjs`. Thêm service Compose riêng `db-restore-test` qua profile chỉ dùng khi thử, port loopback khác, role và volume riêng. Thêm mẫu `RESTORE_TEST_DATABASE_URL` trong .env.example. Giữ bí mật ngoài tham số dòng lệnh. Triển khai quy trình bên dưới. Tạo GET/POST system/backups, chỉ Owner, không nhận đường dẫn tùy ý từ request.
- [ ] **Tự động.** Đề xuất cấu hình local mỗi ngày lúc 03h theo APP_TIMEZONE khi backend hoạt động. Nếu lỡ lịch, chạy một lần khi khởi động. Khóa chống chạy đồng thời với yêu cầu tay. Đề xuất giữ 7 bản thành công mới nhất và luôn giữ bản đã restore thành công gần nhất. Chỉ dọn tệp ứng dụng tự tạo có metadata, kiểm tra đúng thư mục. Tài liệu hóa chính sách và kiểm thử bằng fixture trước khi bật dọn. Bản cloud mã hóa thuộc giai đoạn deploy.
- [ ] Chạy quy trình thử với dữ liệu tổng hợp, ghi checksum, kích thước, thời gian, bản PostgreSQL và bảng đối chiếu. Commit `feat(ops): add health controls retention and verified local backups`.

#### Quy trình backup và restore dùng để nghiệm thu F14

1. Tạo bộ dữ liệu test cố định gồm hai owner, sản phẩm chung, chuỗi giá, gap, phán quyết và cảnh báo. Ngừng các tác vụ thay đổi bộ mẫu để có số đếm nhất quán. Chụp số hàng, vài khóa tham chiếu và kết quả truy vấn min/max. Tách bảng vận hành thay đổi trong lúc dump khỏi so sánh số lượng cố định.
2. Kiểm tra server và công cụ tương thích. Script `npm run db:backup` phải hiển thị tên môi trường an toàn, dùng cấu hình test trong bài thử. Tạo bản dump custom bằng pg_dump trong thư mục riêng, loại schema queue kỹ thuật, ghi tạm trước và chỉ công bố sau exit 0, file khác rỗng và đọc được mục lục. Tính SHA-256, lưu metadata và file manifest đồng hành để tìm được bản sao cả khi DB gốc mất. Không đưa URL kết nối vào manifest.
3. Chạy `npm run db:restore:test -- --backup-id <id>`. Tra ID qua manifest, kiểm tra checksum, nguồn, phiên bản và đích. Xác minh bằng kết nối đọc vào đúng service phục hồi, tên DB trống mới tạo cho lượt thử, role giới hạn, không trùng dev/test. Từ chối nếu mơ hồ. Không xóa DB cũ để lấy chỗ. Không nhận lệnh shell hoặc path từ đầu vào. Dùng pg_restore với dừng khi gặp lỗi, bỏ owner/ACL của nguồn khi cần. Không dùng tùy chọn xóa dữ liệu có sẵn.
4. Không khởi động backend live, queue, scheduler, alert worker hay SSE trên bản phục hồi. Dùng client đọc riêng kiểm tra migration, FK, unique, số bản ghi và mẫu JOIN theo owner. Kiểm tra không có cuộc gọi ra ngoài. Xác minh cả chuỗi giá và số cảnh báo. Chỉ đặt verified_at khi toàn bộ phép kiểm tra đạt. Bản dump đọc được mục lục chưa đủ để kết luận phục hồi được.
5. Nếu lỗi, giữ bản tốt cũ, ghi lý do đã lọc, khoanh vùng DB thử. Thử lại với đích mới sau khi sửa. **Thay DB đang sử dụng bằng bản phục hồi là việc riêng cần duyệt**, phải xác nhận dữ liệu có thể mất kể từ thời điểm dump, sao lưu hiện trạng, tắt ghi và chuẩn bị cách quay lại.

### M11 · Nghiệm thu toàn hệ thống

- [ ] **Từ máy sạch.** Kiểm tra README bằng checkout thử độc lập từ commit đã chọn. Không dựa vào .env, file cá nhân hoặc kết quả Phase 1 của tác giả. Dùng mẫu cấu hình test, `npm ci`, `npm run db:up`, `npm run db:test:prepare`, `npm run verify`. Ghi Node, npm, PostgreSQL, migration cuối, số test theo suite và tổng thời gian. Kiểm tra Swagger khớp route và ví dụ thực tế.
- [ ] **Hồi quy.** Chạy các fixture A–C và test F01–F15 trong ma trận. Mở rộng `tests/e2e/ownership.spec.ts` qua toàn bộ luồng từ import đến SSE và quyền quản trị. Kiểm tra đồng thời, mất kết nối, đọc lại sau restart, pause/resume, cảnh báo trùng, restore. Chuyển lỗi mới thành ca regression trước khi sửa.
- [ ] **Đếm lượt đúng.** Viết `tests/integration/soak.spec.ts` với `counts persisted runs after restart`. Trước tiên dùng ba lượt cùng giá. Kỳ vọng ba check mỗi mã và một điểm giá ban đầu nếu liên tục. Chạy `npm run test:integration -- -t "counts persisted runs"`. Viết `scripts/soak.mjs` dùng fixture, fake clock nghiệp vụ và kiểm tra DB. Tách lượt dự kiến, đã bắt đầu, hoàn tất, số mã có giá dùng được, số điểm thay đổi, lượt cache, số call, retry và gap.
- [ ] Chạy `npm run test:soak -- --mode fixture --runs 72`. Với 20 mã đến hạn mỗi lượt và không gián đoạn, đối chiếu 1.440 cơ hội quan sát, không đòi 1.440 mốc thay đổi. Chạy thêm kịch bản dừng sau lượt 30, bỏ lỡ ba chu kỳ rồi khởi động lại. Báo số lượt thiếu, thời gian gap và dữ liệu bù ngày, không tạo ba check giả. Dùng ít nhất một ca queue thật kiểm tra restart riêng với fake clock.
- [ ] **Hiệu năng.** Đo thời gian truy vấn lịch sử 730 ngày, số query danh sách 20/100 mục, độ trễ job và số call khi hai owner trùng mã. Kiểm tra kế hoạch SQL trên DB test, tìm truy vấn lặp, đo lại trên cùng dữ liệu sau tối ưu. Báo cỡ mẫu, cấu hình, median và p95 nếu đủ mẫu. Chưa có chỉ tiêu tốc độ được duyệt thì báo kết quả quan sát, không tự đặt chuẩn đạt.
- [ ] **Đợt thật.** Chỉ thực hiện khi được giao, thống nhất trước số mã, thời lượng, mức gọi, điều kiện dừng và cách đối chiếu. Ghi giờ bắt đầu, kết thúc, mẫu đủ điều kiện và nguyên nhân loại. Dừng khi key bị từ chối hoặc có rủi ro vượt hạn mức. Nếu chưa chạy, ghi rõ chưa đo độ phủ, chính xác, latency hoặc độ bền tương ứng. Không dùng kết quả 72 lượt fixture thay 72 giờ thật.
- [ ] **Kết luận.** Trong `docs/handoffs/M11-handoff.md` lập bảng theo mẫu. Mỗi F01–F15 có một hoặc nhiều hàng. Cập nhật KNOWN_ISSUES, PROGRESS, README và CHANGELOG. Commit `test(acceptance): verify phase two workflows and recovery`.

| Mã yêu cầu | Môi trường và dữ liệu | Lệnh hoặc cách tái hiện | Mong đợi | Đo được | Trạng thái | Hạn chế hoặc lỗi |
|---|---|---|---|---|---|---|
| F14 | PostgreSQL thử tách biệt | backup và restore theo ID | Dữ liệu mẫu và FK khớp | Điền sau khi chạy | Chưa chạy | Ghi ID bản sao đã lọc |

## Dừng sau M11

Tách kết luận kỹ thuật, khả năng vận hành và độ tin cậy nguồn. Trình bày cách tự demo, mục chưa đạt, phương án xử lý và đề xuất merge khi đủ bằng chứng. Nếu được duyệt merge, chạy lại verify trên main trước khi đề xuất tag và push. Hỏi quyết định sang Phase 3 riêng. Không tự triển khai giao diện hay deploy.
