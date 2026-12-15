# Giai đoạn I · Nền tảng M0–M2

> Agent được giao giai đoạn này có Superpowers hãy dùng `superpowers:executing-plans`. Đọc [quy tắc](../../AGENTS.md), [tiến độ](../PROGRESS.md), [đặc tả](../PHASE_2_SPEC.md) và [quyết định](../DECISIONS.md) trước khi sửa file.

**Mục tiêu.** Từ một thư mục có thí nghiệm cũ, tạo backend cài lại được bằng npm, có Swagger và database dev, test riêng.

**Kiến trúc.** Một npm workspace backend. Nest dùng cùng bootstrap cho dev và e2e. Actor lấy từ server. Prisma là đường ghi nghiệp vụ.

**Công nghệ.** Git, Node.js LTS, npm Workspaces, NestJS, TypeScript strict, Vitest, PostgreSQL Compose, Prisma.

**Quy tắc chung.** Chạy lệnh từ root. Các đường dẫn `src/`, `prisma/` và `tests/` trong kế hoạch tính từ `apps/backend/`. Đây là tên file, script, test và cấu hình dự kiến để tạo khi triển khai. Đọc [kiến trúc](../architecture/ARCHITECTURE.md), [schema](../architecture/DATABASE.md) và [HTTP](../architecture/API_DESIGN.md). Không dùng key thật trong test. Không đụng dữ liệu Phase 1.

**Trọng tâm review.** M0 kiểm tra file bị Git nhận nhầm. M1 kiểm tra rò key và truy cập từ origin ngoài. M2 kiểm tra nhầm đích DB, seed lặp và giả mạo actor.

Với từng ca có thể kiểm thử, viết test, chạy và xác nhận lỗi đúng nguyên nhân trước khi viết hành vi. Chạy lại cùng lệnh sau khi sửa, refactor và chạy cả suite theo [ma trận](../testing/ACCEPTANCE.md). Mỗi lần đổi schema đều cần migration riêng được thử trên DB test sạch và đường nâng cấp từ mốc trước. Chỉ stage các đường dẫn vừa làm, kiểm tra diff, commit cục bộ. Mỗi mốc điền [mẫu bàn giao](../handoffs/MILESTONE_TEMPLATE.md) vào `docs/handoffs/M<n>-handoff.md`, ghi SHA đã kiểm thử, cập nhật PROGRESS và commit phần tài liệu.

### M0 · Đặt mốc ban đầu an toàn

- [ ] **Kiểm kê.** Ghi tên thư mục và trạng thái Git, kể cả trường hợp repo cha. Kiểm tra `Get-Location`, `git rev-parse --show-toplevel`, `git status --short --branch` nếu có repo. Nếu đã có repo đúng root, giữ lịch sử, xác nhận base và thay đổi của người khác. Không tạo Git lồng trong repo khác.
- [ ] **Dùng repo có sẵn.** Tại lần kiểm tra gần nhất đã có main theo dõi origin/main. Không init lại, không tạo commit rỗng. Sau khi được giao M0, xác nhận base, kiểm tra danh tính Git đã cấu hình và dùng `git switch -c feat/phase2-foundation` khi chưa có nhánh. Nếu nhánh đã tồn tại, kiểm tra và tiếp tục trên đúng nhánh. Giữ các file tài liệu chưa commit, không ghi đè khi chuyển nhánh. Nếu máy mới thiếu Git metadata, kiểm tra đã mở đúng checkout trước khi làm tiếp.
- [ ] **Khoanh vùng file.** Bổ sung `.gitignore` giữ quy tắc cũ. Kiểm tra `.env`, `.env.*` ngoại trừ `.env.example`, `node_modules/`, `dist/`, `coverage/`, `backups/`, dump, log, cache, `graphify-out/`, profile, đầu vào cá nhân và kết quả thí nghiệm. Không bỏ qua migration SQL. Không tự thêm Phase 1 vào Git.
- [ ] **Tạo tài liệu khởi đầu.** Viết README.md có mục tiêu, trạng thái hiện tại, yêu cầu máy, liên kết tài liệu và hướng dẫn các bước đã chạy được. CHANGELOG.md có Unreleased. Tạo .env.example bằng tên biến trong kiến trúc và giá trị giả, fixture mặc định. Giữ nguyên .env sẵn có. Đảm bảo các liên kết tới báo cáo chỉ có local được ghi chú khi đóng gói.
- [ ] **Chứng minh trước commit.** Dùng đường dẫn mẫu bên dưới. Mỗi file nhạy cảm phải có quy tắc ignore. Hai file hợp lệ phải có thể được stage. Xem tên file và rà nội dung được chọn bằng công cụ chỉ báo đường dẫn khi nghi lộ bí mật. Không in nội dung file bí mật.

```powershell
git check-ignore -v -- .env .env.test backups/sample.dump experiments/addlivetag/products.json experiments/shopee-browser/.profile/sample graphify-out/sample
git check-ignore -q -- .env.example
# Expected exit 1
git check-ignore -q -- apps/backend/prisma/migrations/example/migration.sql
# Expected exit 1
git status --short --untracked-files=all
git add -- .gitignore .env.example README.md CHANGELOG.md AGENTS.md
git diff --cached --name-only
git diff --cached --check
```

- [ ] Thêm từng file Markdown đã duyệt trong docs bằng đường dẫn cụ thể. Rà lại index, sửa các link bị thiếu khi checkout nếu có. Commit `chore(repo): establish phase two workspace`. Nêu danh sách file loại trừ, đề xuất push nhánh tài liệu và cấu hình khi đã xác nhận đúng repo, lịch sử và file an toàn. Không tự tạo remote hoặc push. M0 chưa có suite ứng dụng.

### M1 · Server tối thiểu có thể kiểm thử

- [ ] **Công cụ.** Kiểm tra phiên bản hỗ trợ lẫn nhau và chọn Node LTS tương thích cả M2, M7. Tạo root `package.json` private, workspace `apps/backend`, `apps/backend/package.json`, tsconfig, ESLint, Prettier, `vitest.config.ts`. Dùng npm cài ở workspace thích hợp, chỉ một package-lock.json gốc. Đặt script M1 theo ma trận. Test dùng transform hỗ trợ decorators và metadata Nest hoặc inject token rõ ràng. Tách bootstrap và listen để test không chiếm port 3000.
- [ ] **Cấu hình.** Tạo `tests/unit/config.spec.ts` với `rejects public host`, `requires key only in live mode`, `redacts nested secrets`. Fixture khởi động không cần key. Host 0.0.0.0, port 0, chế độ lạ và live thiếu key đều lỗi có tên trường. Với sentinel giả trong headers, URL và cause, assert chuỗi log không chứa sentinel. Chạy `npm run test:unit -- -t "rejects public host"`. Viết `src/config/env.ts` và `src/common/redact.ts`. Test runner khóa mode fixture và từ chối gửi HTTP ra ngoài.
- [ ] **HTTP.** Viết `tests/e2e/bootstrap.spec.ts` với `serves liveness` và `rejects unknown fields`. Dùng controller chỉ đăng ký trong test cho DTO, tránh route debug ở dev. Kiểm tra `GET /api/v1/health/live` trả 200, field lạ trả 400 có requestId, ghi từ Origin ngoài bị chặn, tài liệu OpenAPI không có bí mật. Chạy `npm run test:e2e -- -t "serves liveness"`.
- [ ] Viết `src/main.ts`, `src/app.module.ts`, `src/common/bootstrap.ts`, filter lỗi và `src/modules/monitoring/health.controller.ts`. Thống nhất prefix, validation, Host/Origin, requestId và serialize theo API. Đặt Swagger tại `/docs`, JSON tại `/docs-json`. Test đóng app và mọi handle trong teardown.
- [ ] **Tái lập.** Trong bản làm việc sạch, chạy `npm ci`, `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm run build`, `npm test`. Mở `npm run dev:backend`, thử `Invoke-RestMethod http://127.0.0.1:3000/api/v1/health/live` và Swagger. Ghi phiên bản, lệnh và kết quả vào README và handoff. Commit `feat(backend): bootstrap local Nest API and test harness`.

### M2 · Cơ sở dữ liệu và quyền sở hữu

- [ ] **Cách ly trước.** Viết `tests/unit/db-target.spec.ts` với `refuses development database`. Kiểm tra thiếu URL, hai URL khác mật khẩu nhưng cùng đích, localhost và 127.0.0.1 cùng port, sai role hoặc sai database đều bị từ chối trước migrate. Dùng spy khẳng định không gọi lệnh ghi. Chạy `npm run test:unit -- -t "refuses development database"`.
- [ ] Tạo `compose.yaml`, `scripts/db-target.mjs` và `scripts/prepare-test-db.mjs`. Đề xuất dev/test dùng 5432/5433, tên shopee_dev/shopee_test và role, volume độc lập. Bind loopback và kiểm tra health. Chỉ truyền biến PostgreSQL cần thiết vào container. Đọc cấu hình test riêng, kiểm tra danh sách đích cho phép, kết nối đọc xác nhận `current_database()` và `current_user`. Chặn khi không chứng minh được đích. Không cho phép role test ghi vào dev.
- [ ] **Schema.** Tạo `prisma/schema.prisma`, migration khởi đầu users, data_sources, unique và seed tại `prisma/seed.ts`. Thêm Prisma module, provider và shutdown hook. Bổ sung readiness gọi truy vấn đọc nhẹ. Viết `tests/integration/seed.spec.ts` với `seeds one owner twice`, áp migration và seed trên DB test, chạy seed lại, assert cùng UUID và một bản ghi cho mỗi khóa nguồn. Không để lệnh test phụ thuộc dữ liệu dev.
- [ ] **Actor.** Thêm `tests/e2e/ownership.spec.ts` với `ignores forged owner header`. Gửi ID giả qua header và body, xác nhận server luôn dùng Owner local hoặc từ chối trường lạ. Tạo `src/modules/users/actor.service.ts`, guard và interface Actor. Test actor thứ hai bằng override trong Nest test module. Kiểm tra 404 cho tài nguyên của actor khác từ M5.
- [ ] **Chạy thử.** `npm run db:up` → `npm run db:test:prepare` → `npm run test:integration -- -t "seeds one owner twice"` → `npm run verify`. Sau khi xác nhận đúng đích dev mới, chạy `npm run db:migrate`, `npm run db:seed` hai lần và kiểm tra readiness 200. Mô phỏng mất kết nối bằng test double, ready trả 503 trong khi live vẫn 200. Ghi cách bật Docker, tạo file môi trường mới khi thiếu và chạy lại từ đầu. Commit `feat(db): isolate PostgreSQL test database and seed local owner`.

## Dừng sau M2

Bàn giao đường dẫn Swagger, cách kiểm tra hai DB không lẫn nhau, phiên bản đã chọn, số test thật, nhánh và SHA. Đưa bằng chứng cài lại từ lockfile và danh sách bước chưa chạy. Chờ review trước merge và [giai đoạn II](02-core.md).
