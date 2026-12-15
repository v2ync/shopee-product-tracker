# Sol · Nhận việc Phase 2

**Đọc trước khi sửa file.** Người dùng đã chốt tính năng và công nghệ qua [38 mục](../DECISIONS.md). Bộ tài liệu này mô tả việc cần triển khai. Check trạng thái mới nhất trong [PROGRESS](../PROGRESS.md) và chỉ chạy đúng giai đoạn được giao.

## Prompt có thể gửi nguyên văn khi duyệt giai đoạn I

> Sol, hãy đọc AGENTS.md và docs/handoffs/PHASE_2_HANDOFF.md, kiểm tra docs/PROGRESS.md rồi triển khai riêng giai đoạn I (M0–M2) theo docs/plans/01-foundation.md. Giữ nguyên thử nghiệm Phase 1, dữ liệu cục bộ và key cá nhân. Tự làm, test và commit trên nhánh riêng trong phạm vi được giao. Viết handoff sau từng milestone. Sau M2, đưa mình cách tự kiểm tra, kết quả thật và đề xuất Git. Dừng chờ mình review trước M3. Không tự merge hoặc push.

## Trình tự đọc

1. [Quy tắc agent](../../AGENTS.md), [tóm tắt sản phẩm](../PROJECT_OVERVIEW.md), [tiến độ](../PROGRESS.md), handoff gần nhất nếu có.
2. [Đặc tả F01–F15](../PHASE_2_SPEC.md), [phạm vi để sau](../FUTURE_FEATURES.md), [giới hạn nguồn](../KNOWN_ISSUES.md). Nếu cần lý do, mở mã mục trong [ghi chú](../phase-2-notes.md).
3. [Kiến trúc](../architecture/ARCHITECTURE.md), [database](../architecture/DATABASE.md), [API](../architecture/API_DESIGN.md). Kiểm tra [adapter](../modules/addlivetag.md) từ M3, [lịch và giá](../modules/tracking.md) trước M6.
4. [Roadmap](../roadmaps/PHASE_2_ROADMAP.md), [test](../testing/ACCEPTANCE.md) và đúng một kế hoạch dưới đây.

| Giai đoạn | Kế hoạch | Đề xuất nhánh tích hợp cục bộ | Điểm dừng |
|---|---|---|---|
| I | [M0–M2](../plans/01-foundation.md) | `feat/phase2-foundation` | M2 |
| II | [M3–M6](../plans/02-core.md) | `feat/phase2-core` | M6 và quyết định 2.4.3 |
| III | [M7–M9](../plans/03-automation.md) | `feat/phase2-automation` | M9 |
| IV | [M10–M11](../plans/04-operations.md) | `feat/phase2-operations` | M11 |

Dùng nhánh tính năng riêng cho từng mốc nếu cần. Có thể nối tiếp các commit theo thứ tự trên cùng nhánh giai đoạn khi làm tuần tự. Với nhiều agent song song, tách worktree, nhánh và tệp chịu trách nhiệm, chỉ định một agent tích hợp thay đổi ở lockfile và migrations. Tôn trọng quy ước Git của môi trường làm việc.

## Kiểm tra bàn giao tại máy Windows

```powershell
Get-Location
Get-ChildItem -Force -Name
Test-Path -LiteralPath '.git'
Test-Path -LiteralPath '.env'
node --version
npm.cmd --version
docker compose version
docker version
```

- Workspace ban đầu ở `B:/projects/shopee-product-tracker`. Lúc ghi tài liệu có Node 22.12.0, npm 10.9.0, Compose v5.7.0. Việc có CLI không chứng minh Docker Engine đang chạy. Không kết luận phiên bản tương thích trước M1.
- Repo tại máy gốc đã có Git. Không init lại. Khi nhận việc, xác nhận nhánh và rà soát cả file chưa được Git theo dõi. Chỉ gửi link GitHub sẽ thiếu tài liệu nếu chúng chưa được commit và push. Các liên kết tới `experiments/` và `handoff.md` chỉ dùng trên máy gốc. Nếu thiếu, dùng dữ kiện trong [giới hạn nguồn](../KNOWN_ISSUES.md) và [mẫu JSON](../modules/addlivetag.md) để tự dựng fixture.
- Giữ nguyên `handoff.md`, `Phase1Docs/`, `experiments/` và `graphify-out/`. Không di chuyển hoặc commit hàng loạt. Các kết quả thử và dữ liệu cá nhân có thể không có trên máy khác. Không mở profile, không lấy key từ chat.
- [Handoff Phase 1](../../handoff.md) là báo cáo trước đây. Các lệnh hiện có `check`, `monitor`, `report` trong thí nghiệm không phải các lệnh Phase 2. Không chạy monitor hoặc gọi API thật để chứng minh bước dựng khung.
- Không biên dịch những tệp trong `experiments/` vào backend. Dùng fixture để phát triển trước. Không yêu cầu người dùng cung cấp link hoặc key cho M0–M2.

## Hợp đồng kết thúc từng mốc

Dùng [mẫu bàn giao](MILESTONE_TEMPLATE.md), ghi SHA mã đã test, ghi cách chạy lại, nêu các kết quả chưa đạt và việc kế tiếp. Cập nhật PROGRESS. Cuối giai đoạn gửi bản tóm tắt tiếng Việt, link handoff, cách xem demo, đề xuất merge và nêu thời điểm nên push. Nếu còn vấn đề nghiêm trọng thì báo sớm. Không tự chuyển sang Phase 3.

## Các quyết định tuyệt đối không suy diễn

- Phase 1 đã tạm dừng. Chưa chứng minh giá của mọi phân loại, Flash Sale và SLA. Tên nguồn `api` không xác nhận giá Shopee cho tài khoản người mua.
- Chưa có quyết định con số phân bổ quota chính thức. Hỏi lại đúng lúc review sau M6 với ví dụ trong tài liệu tracking.
- Chưa có quyền publish, push, tự xoay key, xử lý dữ liệu thật có nguy cơ mất mát hoặc chạy đợt quan sát dài chỉ vì đọc handoff. Việc mở truy cập Internet phải có xác thực và được giao riêng.
