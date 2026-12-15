# REST v1 và SSE · Hợp đồng triển khai

Đây là hợp đồng **đề xuất**, chưa có endpoint đang chạy. Tên tuyến tính từ `http://127.0.0.1:3000/api/v1`. Sau M1, Swagger ở `/docs` và JSON tại `/docs-json` trên cùng host. Giữ Swagger đồng bộ với DTO, lỗi và ví dụ. [Mô hình dữ liệu](DATABASE.md) · [Đặc tả](../PHASE_2_SPEC.md).

## Quy ước máy khách

- JSON UTF-8, camelCase. UUID nội bộ là string. Mã sàn là chuỗi chữ số, tiền VND là chuỗi nguyên dương. Thời điểm UTC dạng ISO có Z, input lịch chấp nhận offset rõ ràng, ngày theo lịch YYYY-MM-DD. Thiếu dữ liệu trả null kèm lý do khi cần. Không xem tiền là số thực.
- Đề xuất `{data, meta?}` cho thành công, `{error:{code,message,details?,retryAfterSeconds?},requestId}` cho lỗi. Tạo xong 201, job đã ghi bền 202, đọc hoặc cập nhật 200, xóa 204. 400 sai DTO, 403 không đủ quyền quản trị, 404 không tồn tại hoặc thuộc người khác, 409 trùng xung đột, 422 dữ liệu nghiệp vụ không hợp lệ, 429 cooldown, 503 nguồn hoặc DB chưa sẵn sàng. Có dữ liệu cũ trả 200 kèm trạng thái nếu route đọc được từ DB.
- Server tự gắn actor. Bỏ qua hoặc từ chối trường ownerId từ client, ưu tiên DTO whitelist và từ chối thuộc tính lạ. Không chuyển key ra trình duyệt. Quyền quản trị chỉ Owner/Admin, quản lý bí mật và backup chỉ Owner. Dùng principal giả ở test, không có route chuyển user công khai.
- Danh sách dùng `page=1&limit=20`, tối đa đề xuất 100, trả `meta.page,limit,total`. Cho phép sort theo tên, giá, updatedAt, priority tùy tài nguyên, dùng `-priceVnd` để giảm dần và thêm id để ổn định thứ tự. Giá thiếu xếp cuối. Validate enum, ngày, giới hạn và khóa sort. Lịch sử giới hạn theo khoảng ngày, trả cờ cắt nếu có.
- Thao tác có thể chạy lặp gồm add, confirm, mua, refresh, tạo sự kiện và review nhận header `Idempotency-Key`. Khóa theo actor + method + route cụ thể + key, băm payload chuẩn hóa. Cùng key và body trả cùng resource/job, khác body trả 409. Dùng unique DB ngay cả khi hai request cùng đến. Đề xuất giữ kết quả request ít nhất 24 giờ, tách khỏi khóa nghiệp vụ chống lặp lâu dài.

## Bản đồ route theo milestone

Các dòng có nhiều method là các thao tác cùng nhóm. `:id` là khóa nội bộ của tài nguyên. Mọi route cá nhân lọc owner, kể cả theo dõi job, lỗi và stream.

| Mốc | Method và path | Hợp đồng |
|---|---|---|
| M1–2 | GET `/health/live`, `/health/ready` | Tiến trình sống, kiểm tra DB từ M2. Không lộ cấu hình. |
| M4 | GET `/products`, `/products/:id` | Tra theo `platform,externalId,q`. Trả metadata và options, quote có phạm vi và độ mới. |
| M4 | GET `/products/:id/history` | `subjectId,source,kind,resolution=daily/observed,from,to` hoặc `days=90`. Trả points, gaps, coverage, stats, truncated. Xác minh subject thuộc sản phẩm. |
| M5 | POST, GET `/watch-items` | Thêm nhanh hoặc nâng cao, lọc `lifecycle,collectionId,tagId,priority,favorite,view`. Tạo có thể trả job 202 khi nguồn chưa phân giải xong. |
| M5 | GET, PATCH, DELETE `/watch-items/:id` | Đọc, sửa thuộc tính hoặc đưa vào thùng rác. Phân biệt DELETE với gỡ membership. |
| M5 | POST `/watch-items/:id/restore`, POST `/watch-items/:id/purchases` | Restore trong 30 ngày. Ghi `paidTotalVnd,quantity,purchasedOn,trackAfterPurchase,note?`. Không đưa giá mua vào lịch sử chung. |
| M5 | PATCH `/watch-items/bulk` | `ids,patch` cho thuộc tính cho phép như priority, muted, tagIds. Xác minh toàn bộ quyền trước khi ghi. |
| M5 | GET, POST `/collections` và `/tags`, PATCH, DELETE `/collections/:id` và `/tags/:id` | Tên thuộc owner. Không xóa mặc định. |
| M5 | PUT, DELETE `/collections/:id/items/:itemId` | Gắn hoặc gỡ liên kết, giữ các danh sách còn lại. Thao tác lặp an toàn. |
| M5 | POST `/imports/preview`, POST `/imports/:id/confirm` | JSON chứa text hoặc rows, hoặc multipart tệp CSV/JSON. Preview trả previewId, expiresAt, rows và counts. Confirm nhận rowNumbers, defaults và overrides, tạo job. |
| M5–6 | GET `/jobs/:id` | Trạng thái QUEUED/RUNNING/SUCCEEDED/PARTIAL/FAILED/CANCELLED, số mục, lỗi từng dòng, kết quả và thời điểm. Tổng dòng đầu vào tách khỏi số mã gọi mạng. |
| M6 | POST `/refreshes` | `scope=PRODUCT/COLLECTION/ALL`, `scopeId` bắt buộc với hai loại đầu. Chỉ chọn mã trong phạm vi có quyền và nhu cầu. 202 kèm jobId, 429 kèm thời gian chờ. |
| M7 | GET, POST `/sales`, PATCH, DELETE `/sales/:id` | name, startAt, endAt, timezone, scope ALL/COLLECTION/ITEM, targetIds, enabled. Tắt ngay bằng enabled=false. |
| M7 | GET `/watch-items/:id/schedule` | Thời hạn kiểm tra, hạn ép mới, lý do và sự kiện áp dụng. PATCH watch-item để khóa hoặc bỏ khóa lịch. |
| M8 | GET `/price-reviews`, POST `/price-reviews/:pointId` | Owner lọc theo trạng thái, gửi verdict VALID/INVALID và reason. Xung đột quyết định trả 409. |
| M9 | GET, POST `/comparison-groups`, GET, PATCH, DELETE `/comparison-groups/:id` | name, memberIds, confirmedItemIds, targetVnd, notifyEnabled. Chi tiết trả ranking, đồng hạng, excluded và series theo shop. |
| M9 | GET `/alerts`, PATCH `/alerts/:id` | Cảnh báo nội bộ của actor, lọc theo trạng thái, đánh dấu đã đọc. Ngưỡng sửa trên watch-item hoặc group. |
| M9 | GET `/events` | SSE theo actor, hỗ trợ Last-Event-ID. |
| M10 | GET `/system/health`, GET `/system/logs` | Quyền quản trị, lọc log theo thời gian, level, source và mã sản phẩm. |
| M10 | POST `/system/pause`, `/system/resume`, `/system/retry-failed` | Đặt trạng thái mong muốn hoặc xếp lại phần lỗi retry được của jobId. Không nhân đôi phần đã thành công. |
| M10 | POST `/system/providers/:code/test` | Kiểm tra key thông qua backend, giới hạn tần suất, chỉ trả status, latency, quota, lastSuccessAt. Không đổi key. |
| M10 | GET, POST `/system/backups` | Owner xem trạng thái hoặc tạo tác vụ sao lưu. Restore chỉ thực hiện trên DB riêng bằng quy trình vận hành. |

## Ví dụ cho test hợp đồng

Tất cả số liệu dưới đây là giả lập. Header cho mỗi lệnh tạo là một khóa riêng. Một request retry dùng lại khóa cũ.

**Thêm nâng cao** · POST `/watch-items`

```json
{"input":"https://shopee.vn/product/38003654/1589295236","variant":"Đen XL","targetVnd":"150000","priority":"HIGH","collectionIds":[],"tagIds":[],"notifyEnabled":true,"saleOptIn":true}
```

**Kết quả nếu nguồn chỉ có giá chung** · 201

```json
{"data":{"id":"10000000-0000-4000-8000-000000000001","lifecycle":"TRACKING","matchState":"UNRESOLVED","currentPriceVnd":null,"reference":{"scope":"LISTING","priceVnd":"169000","source":"ADDLIVETAG","provenance":"db","freshness":"UNKNOWN"},"alertEligible":false,"reason":"VARIANT_PRICE_UNAVAILABLE"}}
```

**Làm mới** · POST `/refreshes` với `{"scope":"ALL"}`, trả 202. Lấy `data.jobId` để đọc `/jobs/:id`.

```json
{"data":{"jobId":"20000000-0000-4000-8000-000000000002","state":"QUEUED","total":20,"completed":0}}
```

**Thử bấm lần nữa bằng key khác sau 10 giây** · 429, header `Retry-After: 290`

```json
{"error":{"code":"REFRESH_COOLDOWN","message":"Bạn có thể cập nhật lại sau 290 giây.","retryAfterSeconds":290},"requestId":"req-demo-2"}
```

## SSE và mất kết nối

Server trả `text/event-stream`. `id` là thứ tự event lưu bền. Ví dụ nội dung một bản tin, có dòng trống kết thúc.

```text
id: 42
event: job.progress
data: {"jobId":"20000000-0000-4000-8000-000000000002","completed":12,"total":20,"failed":1}

```

- Đề xuất các loại `job.progress`, `job.finished`, `price.changed`, `alert.created`, `alert.updated`, `system.health` (chỉ quản trị). Giá chung phải ánh xạ sang người đang theo dõi hợp lệ. Lỗi chỉ mang mã an toàn.
- Với Last-Event-ID, phát lại event có seq lớn hơn và đúng owner. Thiết lập đọc bền vững từ cursor để không bỏ khoảng giữa truy vấn và subscribe. Đề xuất heartbeat 20 giây, hủy listener khi client đóng. Khi cursor quá cũ, gửi `sync.required` và yêu cầu tải lại snapshot REST. Không coi khoảng nhảy seq toàn hệ thống là mất bản tin cá nhân.
- Client khử trùng theo id, tải lại tài nguyên sau reconnect khi cần và không tự POST refresh. SSE không giữ lịch chạy. Nếu M9 chưa có, client kiểm tra `GET /jobs/:id`.
- Các mã lỗi tối thiểu cần test gồm `INVALID_INPUT`, `SCOPE_NOT_FOUND`, `IDEMPOTENCY_CONFLICT`, `REFRESH_COOLDOWN`, `TRACKING_PAUSED`, `PROVIDER_UNAVAILABLE`, `FORBIDDEN`. Lỗi nguồn sau khi đã trả 202 thuộc job, không đổi response đã gửi.
