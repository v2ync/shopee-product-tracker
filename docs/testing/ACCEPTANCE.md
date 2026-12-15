# Kiểm thử và nghiệm thu Phase 2

[Phạm vi F01–F15](../PHASE_2_SPEC.md) · [Cách lưu bằng chứng](../handoffs/MILESTONE_TEMPLATE.md)

**Đây là tiêu chí tương lai.** Chưa có test Phase 2 nào được triển khai hoặc chạy. Các lệnh, tên test và đường dẫn sau là giao diện Sol cần tạo. Chạy từ thư mục gốc PowerShell.

## 1. Hợp đồng lệnh

| Từ mốc | Lệnh npm dự kiến | Dấu hiệu đạt |
|---|---|---|
| M1 | `npm ci` sau khi có lockfile, `npm run dev:backend` | Cài từ trạng thái sạch ở môi trường dùng thử, app chỉ nghe loopback, Swagger mở được. |
| M1 | `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm run build` | Mỗi lệnh exit 0, không sửa file trong chế độ kiểm tra. |
| M1 | `npm run test:unit`, `npm run test:e2e`, `npm test` | Vitest chạy một lần, không watch. In số test đã chạy, không coi suite rỗng là thành công. |
| M2 | `npm run db:up`, `npm run db:migrate`, `npm run db:seed` | Compose sẵn sàng, migration có phiên bản, owner local duy nhất. |
| M2 | `npm run db:test:prepare`, `npm run test:integration` | Chỉ kết nối DB test. Xác minh target trước mọi thay đổi. |
| M2 | `npm run verify` | Lần lượt kiểm tra định dạng, type, lint, build và tất cả suite đang có. Dừng khi một lệnh lỗi. |
| M10 | `npm run db:backup`, `npm run db:restore:test -- --backup-id <id>` | Backup đã ghi checksum, restore vào đích tách biệt, đối chiếu nội dung và không chạy worker live. |
| M11 | `npm run test:soak -- --mode fixture --runs 72` | Dùng thời gian giả, có số lượt, số request, lỗi, số mốc thực lưu và khoảng trống. |

**Chọn test theo tên.** Đề xuất cấu hình các script `test:unit`, `test:integration`, `test:e2e` ở root chuyển tiếp tham số cho Vitest. Ví dụ `npm run test:unit -- -t "rejects wrong shop"`. Các kế hoạch dùng tên test trong bảng để chạy theo mẫu này. Kiểm tra tên khớp và test thật sự được chạy. Không chạy `npm ci` vào thư mục có thay đổi dependency dang dở của người khác.

## 2. Quy trình mỗi thay đổi

1. Đọc quyết định, hợp đồng và kết quả trước đó. Viết test với đầu vào và kết quả mong đợi rõ. Với lỗi có sẵn, thêm regression trước.
2. Chạy test mục tiêu. Ghi lại lý do thất bại. Lỗi import do chưa viết module chỉ có ý nghĩa ở bước dựng khung, sau đó xác nhận thất bại hành vi cụ thể.
3. Viết phần nhỏ nhất để đạt test. Chạy lại, refactor và kiểm chứng. Chạy các suite liên quan, sau đó toàn bộ kiểm tra đã có trước khi kết thúc mốc.
4. Lưu kết quả và phạm vi còn thiếu trong handoff. Không bỏ test lỗi, sửa kỳ vọng cho xanh hoặc ngầm thay đổi test live thành mock. Nếu test chưa chạy vì thiếu môi trường thì ghi chưa kiểm chứng.
5. M0 chỉ có tài liệu và kiểm tra tệp, chưa có npm project. M1 dùng kiểm tra riêng trước khi có verify. Từ M2 dùng verify với DB test sẵn sàng. Đo thành công qua exit code, số test và các assertion, không qua dòng cuối của log.

## 3. Ma trận tối thiểu

Vị trí dưới `apps/backend/tests/`. Unit dùng đồng hồ, provider và ID generator có thể thay bằng fake. Integration dùng PostgreSQL thử thật, migration thật và pg-boss thật sau M7. E2E khởi động Nest trên cổng loopback tạm thời và gọi HTTP, thay nguồn bằng fixture có kiểm soát.

| Mã | File test dự kiến | Ca qua và ca âm phải có |
|---|---|---|
| F01 | `unit/provider.spec.ts` | ID lớn giữ nguyên, short và full về cùng mã, chặn host giả và shop sai. |
| F02 | `e2e/add-item.spec.ts` | Quick Add NORMAL, Advanced Add options đúng, SKU chưa xác định không nhận giá chung. |
| F03 | `e2e/import.spec.ts` | CSV có dấu phẩy, JSON, text, dòng trùng và lỗi. Preview không ghi, confirm lặp có cùng job. |
| F04 | `integration/collections.spec.ts` | Ghim, mute không đổi lịch. Gỡ một membership giữ mục còn lại. Owner khác bị chặn. |
| F05 | `integration/lifecycle.spec.ts` | Đã mua, restore trước 30 ngày, purge tại mốc, không mất catalog. Resume khi người khác vẫn theo dõi không báo hồi tố. |
| F06 | `integration/history.spec.ts` | Ngày trùng và thiếu, 730 ngày, cắt lô, không cộng hai nguồn khác độ phân giải. Min/max và độ phủ đúng. |
| F07 | `e2e/refresh.spec.ts` | Cùng key dưới concurrency, khác body, giây 59/60, 179/180, 299/300, Sale Mode không bỏ cooldown. |
| F08 | `unit/schedule.spec.ts` và `integration/queue.spec.ts` | Cửa sổ sale chồng nhau, lịch khóa, hai owner một mã, hết ngân sách, job chạy lại sau restart. |
| F09 | `integration/recovery.spec.ts` | Crash sau commit trước ack và lỗi từng phần. Không có điểm lặp, ngừng gọi khi người cuối cùng dừng. |
| F10 | `unit/quality.spec.ts` và `integration/review.spec.ts` | 0đ, giảm mạnh, cùng nguồn lặp lại, Owner duyệt, timestamp thiếu offset, cache không gia hạn. |
| F11 | `integration/comparison.spec.ts` | Hai shop đồng hạng, phân loại sai, sai tiền tệ, thiếu bằng chứng, mục tiêu chung đổi. |
| F12 | `e2e/events.spec.ts` | Đạt ngưỡng đúng hai đợt, SSE đóng và nối lại, quyền riêng, event cũ và khử trùng. |
| F13 | `e2e/operations.spec.ts` | API lỗi nhưng DB đọc được, DB mất kết nối, log không lộ key, pause/resume, retry chỉ phần lỗi. |
| F14 | `integration/backup.spec.ts` | Tệp hỏng bị từ chối, kiểm tra đúng đích, row count và FK sau restore, không có call ra ngoài. |
| F15 | `e2e/ownership.spec.ts` | Owner A, B test dùng chung product, tách dữ liệu cả job, alerts, group, preview và SSE. Không cho chọn actor qua request. |

## 4. Ca xuyên module dùng lại

**Fixture A** — Đồng hồ cố định, hai người dùng giả, ba collection, một mã `45703342049`. Link dài và ngắn cùng đích, một yêu cầu ghi rõ phân loại không map được. Khẳng định một product, một listing subject, các watch_item riêng biệt và đúng quyền, một lượt Batch cho cùng due window. Khi gỡ người A, người B còn nhu cầu. Gỡ người B cuối cùng thì lịch dừng. Bật lại không nhân đôi product.

**Fixture B** — Giá đơn vị đồng 900000 → 750000 → 740000 → 850000 → 730000, target 750000. Kỳ vọng hai đợt cảnh báo. Cho một callback lặp, worker dừng sau commit và SSE kết nối lại, số cảnh báo vẫn là hai. Thử 900000 → 90000, replay cùng nguồn vẫn cách ly. Ghi nhận đúng và sai ở hai test độc lập.

**Fixture C** — Batch ba mã gồm một thành công, một stale, một không trả về. HTTP hợp lệ 1/1 nhưng giá dùng được 1/3. Lỗi thiếu mã không tự chuyển REMOVED. Lặp 429 và 503 riêng để phân biệt quota với lỗi nguồn. Dùng sentinel bí mật giả, khẳng định không xuất hiện trong log, API, payload đã lưu và snapshot test.

**Fixture D** — 20 mã, 72 lượt, 1.440 cơ hội quan sát nếu đều đến hạn. Ghi rõ giả định có khóa chu kỳ 60 phút, không có sale hoặc trigger khác. Tách số lần quan sát khỏi số giá thay đổi, số hit cache, số request nguồn và số trigger retry. Dừng ở lượt 30 rồi restart, không chạy bù hàng chục lần đã lỡ.

## 5. Đo thực tế và diễn giải

Chỉ chạy kiểm chứng live có phạm vi được giao. Tách khóa, môi trường, log và báo cáo khỏi fixture. Không chạy lại Phase 1 tự động. Đợt dài cần thời điểm bắt đầu, kết thúc, số lần dự kiến, số lần thực sự chạy, mã không thu được, tổng lỗi, thời gian dài nhất bị ngắt và bằng chứng khôi phục. 72 điểm cách nhau một giờ chỉ trải 71 giờ từ đầu đến cuối. Nếu báo cáo 72 giờ thực phải đo đủ thời lượng, ghi cả giờ bắt đầu và kết thúc.

- Độ phủ = số mã xác nhận đang bán có giá hợp lệ / số mã đang bán đã đối chiếu. Độ chính xác = số cặp khớp hoàn toàn / số cặp hợp lệ cùng điều kiện trong 5 phút. Báo số cặp bị loại. Mẫu số 0 cho kết luận chưa đủ dữ liệu.
- Tỷ lệ HTTP thành công khác tỷ lệ giá hợp lệ. Đo số giây từ lần thấy giá Shopee thật đổi tới lúc provider trả đúng, tách chế độ thường và ép mới. Không có sự kiện thay đổi thì chưa đo được.
- Các mốc 90% độ phủ, 95% độ chính xác, 99% phản hồi, 3 giờ thường và 15 phút ép mới là mục tiêu thử nghiệm từ Phase 1. Chưa có bằng chứng đủ để hứa các tỷ lệ này cho người dùng.
- Kết quả kỹ thuật của backend và độ tin cậy nguồn là hai kết luận riêng. Chưa có phép đo thật thì ghi giới hạn, không thay bằng tỷ lệ từ fake timers.
