# PostgreSQL · Mô hình dữ liệu và tính nhất quán

[Đặc tả](../PHASE_2_SPEC.md) · [Thuật toán](../modules/tracking.md) · [API](API_DESIGN.md)

Đây là **schema logic đề xuất** để Sol chuyển thành Prisma và migration theo từng milestone. M2 dựng hạ tầng và các khóa nền. M4–M10 bổ sung bảng ngay khi có chức năng tiêu thụ. Gộp hoặc tách bảng được nếu giữ nguyên ràng buộc và chứng minh bằng test. Mọi tên SQL viết snake_case, Prisma dùng camelCase và ánh xạ rõ.

## 1. Quy ước

- Mặc định PK `id uuid`, `created_at` và `updated_at timestamptz`, các trường đều bắt buộc trừ dấu `?`. FK đặt tên theo bảng đích. `owner_id` trỏ users. ID của sàn dùng text chữ số, không dùng số thực. Tiền dùng bigint VND, ràng buộc giá hợp lệ > 0, trả chuỗi thập phân qua JSON để tránh sai số và lỗi serialize BigInt. Phần trăm làm tròn khi hiển thị.
- `U(a,b)` là unique. Dữ liệu cá nhân có `U(owner_id,id)` để dùng FK ghép chặn liên kết chéo owner. Cột trạng thái dùng enum hoặc text với CHECK. Chỉ dùng JSONB cho cấu hình, payload đã lọc hoặc metadata có giới hạn, không giấu quan hệ cần join trong JSON.
- Tách `received_at` UTC do server ghi, `source_time_raw` nguyên văn và `source_at?` chỉ khi có offset đáng tin. Ngày nhập từ History là DATE, độc lập thời điểm lấy. Không so timestamp chưa biết múi giờ với đồng hồ máy.
- DDL của ứng dụng thuộc Prisma Migrate. Các bảng kỹ thuật của pg-boss ở schema riêng do pg-boss quản lý. Giới hạn phạm vi migration và introspection để không xóa bảng hàng đợi. Kiểm tra bằng migration trên DB có pg-boss từ M7.

```text
users ──< watch_items >── subjects >── products >── shops
             │                 │             └──< variants
             ├──< memberships >── collections
             ├──< item_tags >── tags
             ├──< purchases    ├──< price_series >── data_sources
             └──< comparison_members              ├──< price_history
                          │                       ├──< daily_prices
                  comparison_groups               ├──< price_checks
                                                  └──< tracking_gaps
jobs ──< job_items >── fetch_units ──< attempts
users ──< alert_rules ──< alert_events ──> user_events
```

## 2. Danh mục và mục tiêu

| Mốc · Bảng | Trường chính và ràng buộc |
|---|---|
| M2 · users | login text U, role OWNER/ADMIN/USER, enabled bool. Seed owner local idempotent. Guest chưa cần tài khoản. |
| M2 · data_sources | code text U, enabled, capabilities jsonb. Seed ADDLIVETAG. Không có cột chứa API key. |
| M4 · shops | platform, external_id, name?, U(platform, external_id). |
| M4 · products | platform, external_id, shop_id?, name?, canonical_url?, image_url?, category?, rating?, sold_count?, availability, last_seen_at?. U(platform, external_id). Tạo được sản phẩm tối thiểu từ ID hợp lệ khi API chưa có metadata. |
| M4 · variants | product_id, external_id, label, options jsonb, U(product_id,external_id), U(product_id,id). Chỉ ID thực đã biết thuộc product. |
| M4 · subjects | product_id, kind LISTING/VARIANT, variant_id?, scope_key text. U(product_id,scope_key). LISTING có khóa `listing` và variant_id null. VARIANT dùng `sku/<external-id>` và FK ghép (product_id,variant_id). |
| M4 · price_series | subject_id, source_id, price_kind, currency, latest_valid_point_id?, last_success_at?, last_fresh_at?, last_fresh_price_vnd?, last_check_at?, last_status. U(subject_id,source_id,price_kind,currency). BASE/VND là chuỗi chính. |

Dùng `scope_key` khác null để một sản phẩm chỉ có một mục tiêu giá chung. Không dùng unique đơn thuần trên cặp có variant_id nullable. Không suy đoán ID từ chuỗi “Đen 128GB”. Với lựa chọn chưa map được, mục người dùng trỏ subject LISTING kèm `requested_variant` và `match_state=UNRESOLVED`. Khi có mapping xác nhận, đổi mục tiêu trong giao dịch, giữ lịch sử giá chung riêng biệt.

## 3. Theo dõi cá nhân và nhóm

| Mốc · Bảng | Trường chính và ràng buộc |
|---|---|
| M5 · watch_items | owner_id, product_id, subject_id, selection_key, requested_variant?, match_state, lifecycle, previous_state?, deleted_at?, track_after_purchase, priority, fixed_check_sec?, fixed_refresh_sec?, target_vnd?, note?, is_favorite, is_pinned, muted, notify_enabled, sale_opt_in. U(owner_id,product_id,selection_key). FK subject phải đúng product. |
| M5 · collections, tags | Mỗi bảng có owner_id, name, normalized_name, U(owner_id,normalized_name). Collections có is_default, unique có điều kiện trên owner khi is_default=true. Seed một mặc định. |
| M5 · memberships, item_tags | owner_id, item_id, collection_id hoặc tag_id. PK ghép theo ba trường. FK ghép owner ở cả hai đầu. Xóa liên kết không xóa watch_item. |
| M5 · purchases | owner_id, item_id, paid_total_vnd, quantity > 0, purchased_on date, note?, reference_price_vnd?. Ghi tổng thực trả, tách giá tham chiếu theo đơn vị. |
| M5 · import_previews, import_rows | owner_id, expires_at, state, fingerprint. Dòng có preview_id, row_number, sanitized_input, options, item_id?, status, reason?. U(preview_id,row_number). Xóa văn bản gốc sau tách link, không lưu nguyên đoạn chat. |
| M9 · comparison_groups | owner_id, name, target_vnd?, notify_enabled. |
| M9 · comparison_members | owner_id, group_id, item_id, confirmed_at?. PK(owner_id,group_id,item_id). Cùng owner ở các FK. |
| M9 · alert_rules | owner_id, item_id? hoặc group_id? (XOR), state UNKNOWN/ABOVE/BELOW, revision, crossing_no, last_processed_seq?. Một rule hoạt động cho mỗi mục hoặc nhóm. Đọc ngưỡng từ mục hoặc nhóm, tránh hai bản giá mục tiêu lệch nhau. |
| M9 · alert_events | owner_id, rule_id, revision, crossing_no, point_id, type, status, dedupe_key U, evidence jsonb. Snapshot mức giá và ngưỡng lúc phát sinh. |

`selection_key` là `listing`, `sku/<id>` hoặc `label/<nhãn đã chuẩn hóa>` để người dùng lưu nhiều lựa chọn chưa có ID. Khi thêm trùng một mục trong thùng rác, trả thao tác restore rõ ràng. Không ngầm làm mất trạng thái cũ. Khi dọn vĩnh viễn, dọn liên kết và dữ liệu riêng thuộc mục, xóa hoặc ẩn danh payload tham chiếu cũ, không cascade từ watch_item sang catalog. Nhóm còn dưới hai mục hiển thị chưa đủ dữ liệu và ngừng phát cảnh báo nhóm.

## 4. Giá và bằng chứng

| Mốc · Bảng | Trường chính và ràng buộc |
|---|---|
| M4 · daily_prices | series_id, price_date, price_vnd, original_vnd?, source_time_raw?, observed_at, flags, quality. U(series_id,price_date). Ghi bản thay thế cùng ngày nếu dữ liệu mới đủ tin cậy, giữ dấu chỉnh sửa khi mâu thuẫn. |
| M6 · price_history | series_id, seq bigint, price_vnd, original_vnd?, received_at, source_time_raw?, source_at?, provenance, quality, reason?, sample_key U. U(series_id,seq). Lưu điểm đầu, thay đổi giá/điều kiện và mốc bắt đầu lại sau gap. |
| M6 · price_checks | series_id?, unit_id, attempt_no, received_at, http_status?, item_status, provenance?, source_time_raw?, price_vnd?, reason?, expires_at. U(unit_id,attempt_no) cho mỗi mã lấy trong một lượt. |
| M6 · raw_payloads | request_key U, captured_at, expires_at, sanitized_body jsonb. Chỉ bản đã lọc, không ghi headers hoặc dữ liệu người dùng. |
| M8 · tracking_gaps | series_id, starts_at, ends_at?, cause, daily_fill_status, missing_days. U(series_id,starts_at). Tối đa một gap mở trên mỗi chuỗi. |
| M8 · price_reviews | point_id, actor_id?, verdict, reason, evidence_source_id?, reviewed_at, request_key U. Ghi quyết định nối tiếp, có thể truy ngược. |

Một lần kiểm tra hợp lệ giá giữ nguyên chỉ cập nhật đồng hồ của chuỗi và nhật ký. Lưu tín hiệu nghi vấn trong price_history với quality riêng, không di chuyển con trỏ latest_valid. Nếu nguồn lặp lại cùng giá nghi vấn, liên kết lần kiểm tra với ứng viên hiện tại. Tách quality (UNVERIFIED, VERIFIED, SUSPECT, REJECTED) khỏi provenance (api, db, fallback) và trạng thái cũ của phản hồi. Không FK bắt buộc từ lịch sử vĩnh viễn sang nhật ký sắp bị dọn.

**Chỉ mục đề xuất** — price_history(series_id,received_at DESC,seq DESC), partial index cho SUSPECT, daily_prices(series_id,price_date), watch_items(owner_id,lifecycle,updated_at DESC), watch_items(subject_id,lifecycle), memberships(owner_id,collection_id,item_id), mỗi bảng có TTL thêm (expires_at,id). Trước khi thêm index trùng khóa unique, kiểm tra kế hoạch truy vấn với dữ liệu đại diện trên DB test.

## 5. Lịch, công việc và vận hành

| Mốc · Bảng | Trường chính và ràng buộc |
|---|---|
| M5 · request_receipts | owner_id, method, route, key_hash, payload_hash, result_kind, result_id?, status_code?, expires_at. U(owner_id,method,route,key_hash). Dùng cho thao tác lặp không nhất thiết tạo job như ghi mua hàng. Ghi cùng transaction với tài nguyên, không lưu nguyên body. |
| M5 · jobs, job_items | jobs có owner_id?, kind, scope_key, request_key, request_hash, state, totals, started_at?, finished_at?, reason?. U(request_key) đã bao gồm actor, route và key. job_items có job_id, ordinal, item_id?, unit_id? (M6), status, reason?, U(job_id,ordinal). |
| M6 · fetch_units | source_id, product_id, operation, active_key, state, lease_until?, claim_version, attempts, due_at, mode. Partial unique(active_key) khi QUEUED/RUNNING/RETRY_WAIT. Nhiều job_items có thể trỏ một unit. |
| M6 · cooldowns | owner_id, scope_type, scope_id, until_at, last_job_id. PK(owner_id,scope_type,scope_id), dùng khóa `all` cho toàn bộ. |
| M7 · schedules | source_id, product_id, next_check_at, next_refresh_at, priority, reason, active, last_planned_at. U(source_id,product_id), index có điều kiện (next_check_at,priority) khi active. |
| M7 · sale_events, sale_targets | owner_id, name, start_at, end_at, timezone, enabled, scope, config jsonb. Kiểm tra start < end. Targets liên kết nhóm hoặc mục theo đúng owner, ALL không cần targets. |
| M7 · quota_reservations | window_id, unit_id, attempt_no, amount, settled_at?, charged?. U(window_id,unit_id,attempt_no). Mỗi hạn mức liên quan cần một reservation riêng. Phản hồi đến muộn chỉ quyết toán đúng cửa sổ đã cấp. |
| M7–8 · source_state, quota_windows | Lưu theo source_id, loại hạn mức và cửa sổ. remaining?, reserved, reset_at?, blocked_until?, circuit_state, failures, next_probe_at?. Khóa dòng trước khi cấp ngân sách. |
| M9 · domain_events, user_events | domain_events có seq, series_id, kind, point_id, dedupe_key U, processed_at?. user_events có owner_id, event_seq tăng dần, kind, resource_id, payload, dedupe_key U, expires_at. Index (owner_id,event_seq). |
| M10 · system_state, activity_logs, backup_runs | Cờ dừng và heartbeat. Log có level, code, product_id?, source_id?, correlation_id, created_at. Backup có id, status, size, checksum, started_at, finished_at?, verified_at?, reason?. |

`attempts` trong sơ đồ tương ứng từng lần thử ở price_checks. `claim_version` tăng mỗi lần nhận lại lease. Chỉ claim hiện hành được chốt kết quả. Jobs hệ thống không có owner chỉ được đọc bởi quyền quản trị. Giữ khóa chống lặp event bền vững độc lập với TTL của bản tin truyền SSE.

## 6. Các giao dịch bắt buộc kiểm thử

1. **Thêm trùng song song** — upsert bằng khóa tự nhiên dưới unique constraint. Nếu va chạm, đọc lại bản đã có rồi gắn membership. Hai owner, cùng product, ba Collection phải tạo một product và hai watch_items.
2. **Làm mới** — tra khóa idempotency trước khi kiểm tra cooldown. Khóa dòng cooldown, kiểm tra phạm vi và yêu cầu đang chạy, ghi job, thời hạn và liên kết unit cùng giao dịch. Dùng upsert để xử lý lần đầu chưa có dòng cooldown. Một lượt chờ trùng không trừ quota hai lần.
3. **Ghi giá** — khóa chuỗi và kiểm tra claim/khóa mẫu, bỏ kết quả cũ đến trễ, so sánh với điểm hợp lệ hiện tại, ghi check, điểm, trạng thái, event và kết quả unit trước khi commit. Không giữ khóa trong lúc gọi mạng. Nếu khóa nhiều chuỗi, sắp theo ID để nhất quán.
4. **Xác minh và cảnh báo** — khóa ứng viên và trạng thái rule, xác minh cùng subject, tính lại từ chuỗi có thứ tự, tạo tối đa một event mỗi đợt. Phán quyết cũ không đè điểm hợp lệ mới hơn. Xem [thuật toán](../modules/tracking.md).
5. **Dọn dữ liệu** — TTL dựa giờ máy UTC. Check thành công 30 ngày, thất bại 90 ngày, JSON đã lọc 7 ngày, thùng rác 30 ngày. Chạy theo lô giới hạn, dùng đồng hồ giả kiểm thử tại mốc. Lịch sử giá, gap, phán quyết và khóa chống ghi trùng không mất vì dọn log. Đề xuất preview 30 phút, user_events 7 ngày có REST phục hồi, log vận hành 30 ngày, riêng alert_events vẫn giữ trong thời gian mục còn tồn tại.

## 7. Duyệt migration

Ghi SQL vào thư mục migration. Dùng SQL có tham số cho truy vấn tùy chỉnh, partial index hoặc CHECK cần SQL trực tiếp thì đưa DDL vào migration đã review. Chạy lại từ DB rỗng và nâng cấp từ snapshot test của mốc trước. Kiểm tra FK, khóa unique, row counts và đọc lại mẫu. Với thay đổi phá hủy, chuẩn bị dump và phương án quay về, xin duyệt trước khi chạm dữ liệu thật. Không sửa migration đã áp dụng chung.
