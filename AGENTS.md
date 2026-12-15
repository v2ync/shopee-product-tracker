# Hướng dẫn cho agent · Shopee Product Tracker

## Nhận việc

1. Đọc yêu cầu mới nhất, [tiến độ](docs/PROGRESS.md) và handoff gần nhất. Khi chưa có handoff từng mốc, dùng [bàn giao Phase 2](docs/handoffs/PHASE_2_HANDOFF.md). Kiểm tra thư mục hiện hành, trạng thái Git và các thay đổi chưa commit trước khi sửa. Giữ nguyên công việc của người khác.
2. Đọc [tổng quan](docs/PROJECT_OVERVIEW.md), [đặc tả](docs/PHASE_2_SPEC.md), [quyết định](docs/DECISIONS.md) và [lộ trình](docs/roadmaps/PHASE_2_ROADMAP.md). Dùng [ghi chú gốc](docs/phase-2-notes.md) để đối chiếu từng lựa chọn đã chốt. Phân biệt quyết định người dùng với ví dụ và cấu hình đề xuất.
3. Chỉ làm phần được giao. Yêu cầu viết hoặc review tài liệu chỉ cho phép công việc tài liệu. Khi nhận triển khai cả giai đoạn, tự làm, kiểm thử, sửa lỗi và bàn giao từng mốc theo thứ tự. Không cần hỏi lại chi tiết kỹ thuật nhỏ. Việc đổi công nghệ, thay đổi phạm vi hoặc có nguy cơ mất dữ liệu cần nêu bằng chứng, phương án, tác động và chờ người dùng quyết định.
4. Đọc [kiến trúc](docs/architecture/ARCHITECTURE.md), [dữ liệu](docs/architecture/DATABASE.md), [API](docs/architecture/API_DESIGN.md) và module liên quan. Chọn đúng một kế hoạch. Dừng sau M2, M6, M9 hoặc M11 để trình bày kết quả cho người dùng. Báo sớm khi có trở ngại nghiêm trọng.

| Phạm vi | Kế hoạch | Kết quả review |
|---|---|---|
| M0–M2 | [Nền tảng](docs/plans/01-foundation.md) | Dựng sạch backend và hai DB |
| M3–M6 | [Theo dõi thủ công](docs/plans/02-core.md) | Demo Swagger, chốt lại 2.4.3 trước M7 |
| M7–M9 | [Tự động hóa](docs/plans/03-automation.md) | Backend tự chạy, phục hồi và cảnh báo |
| M10–M11 | [Vận hành](docs/plans/04-operations.md) | Thử restore, nghiệm thu F01–F15 |

## Giới hạn sản phẩm

- Phase 1 tạm dừng. Giữ nguyên `experiments/`, `Phase1Docs/`, `handoff.md` và dữ liệu cục bộ. Không tự khởi động monitor. [Vấn đề đã biết](docs/KNOWN_ISSUES.md) nêu giới hạn của dữ liệu thật.
- Phase 2 tập trung backend local. Không làm frontend, dịch vụ bên ngoài, đăng nhập công khai, AI hoặc các mục [để sau](docs/FUTURE_FEATURES.md) khi chưa được giao.
- Dùng [adapter AddLiveTag](docs/modules/addlivetag.md). Không cần tài khoản Shopee, cookie, trình duyệt hay xử lý CAPTCHA. Đối chiếu [quy tắc theo dõi](docs/modules/tracking.md) trước khi sửa lịch, giá, so sánh hoặc cảnh báo. Không tự suy diễn giá chung là giá của SKU. Giữ lịch sử giá độc lập với dữ liệu từng người dùng.
- 2.4.3 đang tạm chọn C. Nếu mục này còn tạm chọn, giải thích lại bằng ví dụ tại review M6 và ghi quyết định của người dùng trước khi làm M7.

## Viết code và bảo vệ dữ liệu

- Chạy lệnh từ root. Dùng npm Workspaces và một `package-lock.json` gốc, cập nhật cùng package.json. Backend ở `apps/backend/`. Chỉ tạo workspace mới khi thực sự cần. TypeScript strict, hạn chế any, ESLint và Prettier. Không sửa ngoài phạm vi.
- Tên và comment code tiếng Anh. Dùng kebab-case cho file code, thư mục và route, PascalCase cho class/interface, camelCase cho biến/hàm, UPPER_SNAKE_CASE cho hằng và biến môi trường, snake_case cho bảng/cột. Tài liệu và bàn giao bằng tiếng Việt. Giải thích lý do, ví dụ và luồng xử lý trong `docs/modules/`.
- Mặc định fixture. Test tự động chạy trên môi trường riêng, kiểm tra đúng đích trước khi ghi. Dùng migration có phiên bản cho từng thay đổi schema. Thử trên DB riêng từ đầu và từ mốc trước. Không sửa migration đã áp dụng chung, tự reset DB hay xóa volume. Sao lưu và chờ duyệt trước thao tác có thể mất dữ liệu thật.
- Chỉ backend đọc bí mật từ môi trường. Không ghi giá trị key, cookie, URL chứa mật khẩu, profile, raw chưa lọc vào code, terminal, log, Swagger, handoff, Git hoặc client. Chỉ đưa `.env.example` an toàn vào Git. Giữ file cấu hình cá nhân đang có. Không tự đổi key. Không bật live để làm cho test fixture đạt.
- Bind loopback khi dùng Owner local. Actor do server chọn. Mọi tài nguyên cá nhân đều cần kiểm tra quyền, gồm job, import, group và SSE. Giữ riêng số liệu thử nghiệm và kết quả đo thật.

## Kiểm tra và bàn giao

- Theo [quy trình TDD và ma trận test](docs/testing/ACCEPTANCE.md). Viết test mô tả hành vi hoặc tái hiện lỗi, xác nhận thất bại đúng nguyên nhân, triển khai, chạy lại rồi refactor. Kiểm tra ca lỗi, quyền và dữ liệu khi liên quan. Không bỏ qua test thất bại.
- M0 kiểm tra file, M1 chạy từng script đã tạo. Từ M2 chạy `npm run db:test:prepare` và `npm run verify` trong môi trường test đúng đích. Trước khi báo đạt, kiểm tra exit code, số test và kết quả migration. Thiếu kiểm tra bắt buộc thì ghi chưa nghiệm thu.
- Sau mỗi mốc viết `docs/handoffs/M<n>-handoff.md` theo [mẫu](docs/handoffs/MILESTONE_TEMPLATE.md). Cập nhật PROGRESS, README, CHANGELOG, tài liệu module và vấn đề liên quan khi có thay đổi. Nêu nhánh, commit đã test, cách kiểm tra, lệnh, kết quả, lỗi, phần chưa kiểm chứng và bước tiếp theo.

## Git và thời điểm đề xuất push

- Trong nhiệm vụ triển khai, tự tạo nhánh tính năng và commit cục bộ theo Conventional Commits. Ví dụ `feat/tracking-refresh` và `fix(pricing): exclude invalid observations`. Khi nhiều agent cùng làm, tách nhánh và worktree theo quy định môi trường, thống nhất một người quản lý lockfile và migration.
- Chỉ stage file có chủ đích, rà diff và lịch sử sẽ gửi. Loại mọi bí mật, dữ liệu cá nhân, kết quả thử, backup và file sinh tự động. Không tự xóa thay đổi, sửa lịch sử hoặc ghi đè nhánh của người khác.
- **Chủ động đề xuất push lần đầu** sau khi M0 kiểm tra an toàn file và lịch sử, ưu tiên repo GitHub private. Đề xuất push nhánh khi phần việc đã kiểm thử sẵn sàng review, trước thay đổi lớn hoặc khi cần chuyển máy. Nêu rõ nhánh, lý do, test và thiếu sót. Không nhắc sau từng commit nhỏ.
- **Chỉ merge vào main sau khi người dùng duyệt.** Kiểm tra lại trên main rồi đề xuất push main và tag `vX.Y.Z` tại mốc ổn định đã duyệt. **Chỉ push nhánh hoặc tag khi người dùng yêu cầu riêng.** Duyệt merge không cấp quyền push.
