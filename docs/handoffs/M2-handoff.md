# M2 · Cơ sở dữ liệu và quyền sở hữu

- Ngày và người thực hiện — 15/12/2026, Antigravity
- Trạng thái — chờ duyệt (điểm dừng review cuối Giai đoạn I trước khi sang M3)
- Nhánh, commit mã nguồn đã kiểm thử, base — nhánh `feat/phase2-foundation`, commit `b7878a2`, base `main` (`17d7d43`)
- Phạm vi và tiêu chí — M2 ([kế hoạch I](../plans/01-foundation.md)); F15 (nền tảng actor server-side); quyết định 2.3.1, 2.7.2, 2.8.4, 2.8.8, 2.9.5, 2.9.6
- Kết quả người dùng có thể thử — Mở Docker Desktop, chạy `npm ci`, `npm run db:up`, `npm run db:test:prepare`, `npm run verify`, áp `npm run db:migrate` và `npm run db:seed` hai lần lên DB dev (`127.0.0.1:5434/shopee_dev`), rồi chạy `npm run dev:backend` để kiểm tra `/api/v1/health/live`, `/api/v1/health/ready`, Swagger `/docs` và `/docs-json`.
- Tệp và quyết định thay đổi —
  - `compose.yaml`: hai service `postgres:16-alpine` độc lập (`db` cổng `127.0.0.1:${POSTGRES_DEV_PORT:-5434}:5432`, `db-test` cổng `127.0.0.1:${POSTGRES_TEST_PORT:-5433}:5432`), hai role (`shopee_dev`, `shopee_test`) và hai volume (`shopee_dev_data`, `shopee_test_data`) tách biệt, chỉ truyền biến `POSTGRES_*`. Chọn cổng mặc định dev `5434` vì máy Windows phát triển có sẵn tiến trình `postgres` cục bộ chiếm cổng `5432`.
  - `scripts/db-target.mjs`, `scripts/prepare-test-db.mjs`, `scripts/run-db-tests.mjs`, `scripts/run-dev-db.mjs`, `scripts/verify.mjs`: chuẩn hóa loopback (`localhost`/`127.0.0.1`/`::1`), chặn chạy test nếu thiếu `TEST_DATABASE_URL`, trùng đích dev, sai port/role/database hoặc sai `current_database()`/`current_user` trên kết nối thực trước khi ghi; dùng `process.execPath` không qua shell để giữ nguyên tham số `-t "..."`.
  - `scripts/dev-backend.mjs`: chuyển `dev:backend` từ `tsx watch` sang biên dịch `tsc --watch` + `node --watch dist/main.js` vì `esbuild`/`tsx` không sinh `emitDecoratorMetadata` cho NestJS DI (phát hiện khi smoke test `/api/v1/health/ready` ở M2).
  - `apps/backend/prisma/schema.prisma`, `apps/backend/prisma/migrations/20261215000000_init_users_and_data_sources/migration.sql`, `apps/backend/prisma/seed.ts`: bảng `users` (unique `login`, enum `UserRole`), `data_sources` (unique `code`, không có cột API key), seed idempotent `local-owner` (`OWNER`) và `ADDLIVETAG`.
  - `apps/backend/src/common/prisma/` (`PrismaModule`, `PrismaService` có `checkReady()` và `onModuleDestroy`), `apps/backend/src/modules/monitoring/health.controller.ts` (bổ sung `GET /api/v1/health/ready`), `apps/backend/src/modules/users/` (`Actor`, `ActorService`, `ActorGuard`, `@CurrentActor`, `UsersModule`).
  - Test mới: `tests/unit/db-target.spec.ts`, `tests/integration/seed.spec.ts`, `tests/e2e/ownership.spec.ts`.
- Cấu hình, migration, dữ liệu có thể bị ảnh hưởng — Giữ nguyên `.env` cá nhân hiện có của người dùng (chỉ chứa `ADDLIVETAG_API_KEY`). Tạo `.env.test` cục bộ (bị `.gitignore` loại trừ) cho `TEST_DATABASE_URL`. Thêm `prisma@6.19.0`, `@prisma/client@6.19.0`, `pg@^8.16.0` và `postinstall: prisma generate` vào `apps/backend/package.json` + `package-lock.json` gốc. Migration `20261215000000_init_users_and_data_sources` chỉ tạo bảng mới trên `shopee_test` và `shopee_dev` mới dựng; rollback an toàn bằng không dùng dữ liệu cũ hay chạm DB bên ngoài.

## Bằng chứng

| Lệnh hoặc ca | Môi trường và dữ liệu | Kết quả thực, số test, exit code | Giới hạn |
|---|---|---|---|
| `npm run test:unit -- -t "refuses development database"` (trước khi tạo `scripts/db-target.mjs`) | Fixture, Node `v22.12.0` | Exit 1; lỗi đúng nguyên nhân `Cannot find module '../../../../scripts/db-target.mjs'` | — |
| `npm run test:integration -- -t "seeds one owner twice"` và `npm run test:e2e -- -t "ignores forged owner header"` (trước khi tạo `seed.ts` & `UsersModule`) | PostgreSQL test `127.0.0.1:5433/shopee_test` đã migrate sạch | Đều Exit 1; lỗi đúng nguyên nhân `Cannot find module '../../prisma/seed'` | — |
| `npm ci` (sau khi chốt Prisma 6.19.0 + `postinstall`) | Cài sạch từ `package-lock.json` | Exit 0; 366 gói, tự sinh Prisma Client v6.19.0 | Cảnh báo `EBADENGINE` trên `eslint-visitor-keys@5.0.1` (`^22.13.0` vs máy `22.12.0`); `npm audit` báo 7 mục từ chuỗi transitive dev/prisma |
| `npm run db:up` + `docker compose ps` | Docker Compose `v5.7.0`, `postgres:16-alpine` | Exit 0; `db` (`127.0.0.1:5434`) và `db-test` (`127.0.0.1:5433`) đều `healthy` | Máy gốc có tiến trình `postgres` cục bộ trên `5432` nên dev dùng mặc định `5434` |
| `npm run db:test:prepare` | PostgreSQL test `127.0.0.1:5433/shopee_test` | Exit 0; xác minh `current_database()=shopee_test`, `current_user=shopee_test`, áp migration `20261215000000_init_users_and_data_sources` | — |
| `npm run verify` (`format:check`, `typecheck`, `lint`, `build`, `test:unit`, `test:integration`, `test:e2e`) | Fixture + PostgreSQL test `127.0.0.1:5433/shopee_test` | Exit 0 toàn bộ; **5 file test, 14/14 tests passed** (6 unit + 1 integration + 7 e2e, gồm cả ca mất kết nối DB trả 503 trong khi `/health/live` trả 200) | Kiểm tra 404 chéo owner trên tài nguyên cá nhân bắt đầu từ M5 theo kế hoạch |
| `npm run db:migrate` và `npm run db:seed` chạy 2 lần (truyền `DATABASE_URL` trỏ `127.0.0.1:5434/shopee_dev`) | PostgreSQL dev `127.0.0.1:5434/shopee_dev` | Exit 0 cả 3 lệnh; cả 2 lần seed giữ nguyên cùng UUID `local-owner` và `ADDLIVETAG` | Người dùng cần bổ sung `DATABASE_URL` vào `.env` cá nhân nếu muốn chạy `db:migrate`/`dev:backend` không cần truyền biến tạm |
| `npm run dev:backend` + `Invoke-RestMethod` `/api/v1/health/live`, `/api/v1/health/ready`, `/docs`, `/docs-json` | Local `127.0.0.1:3000`, `PROVIDER_MODE=fixture`, DB dev `5434` | `/health/live` 200, `/health/ready` 200 (`database: ok`), `/docs` 200, `/docs-json` có đủ 2 route health | — |

## Chuyển tiếp

- Lỗi còn lại, điều chưa kiểm chứng, rủi ro và file cần xem —
  - Chưa thử gọi API live AddLiveTag (chỉ bắt đầu từ M3 trở đi theo phạm vi).
  - Kiểm tra 404 cho tài nguyên thuộc actor khác sẽ thêm từ M5 khi có bảng tài nguyên cá nhân (`watch_items`, `collections`).
  - Tệp `.env` cá nhân của người dùng chưa có `DATABASE_URL` (giữ nguyên theo quy định không tự sửa file cá nhân); khi tự chạy `npm run dev:backend` hoặc `npm run db:migrate`, cần thêm `DATABASE_URL` từ [.env.example](../../.env.example) vào `.env` hoặc đặt tạm trong PowerShell.
  - Docker Desktop cần đang mở khi chạy `npm run db:up`, `npm run db:test:prepare`, `npm run verify`.
- Hành động kế tiếp cụ thể — Dừng chờ người dùng review kết quả Giai đoạn I (M0–M2). Sau khi được duyệt và merge, bước tiếp theo là M3 trong [docs/plans/02-core.md](../plans/02-core.md) với ca đầu tiên kiểm thử parser & adapter AddLiveTag (`tests/unit/provider.spec.ts`).
- Đã cập nhật PROGRESS và tài liệu liên quan — [docs/PROGRESS.md](../PROGRESS.md), [README.md](../../README.md), [CHANGELOG.md](../../CHANGELOG.md), [.env.example](../../.env.example).
- Nếu kết thúc giai đoạn — Kết thúc Giai đoạn I (M0–M2). Đề nghị người dùng review nhánh `feat/phase2-foundation` (các commit `fb4ec31`..`b7878a2` + handoff), tự chạy thử theo hướng dẫn, rồi xác nhận duyệt merge vào `main`. Sau khi merge và chạy lại `npm run verify` trên `main`, đề xuất push nhánh/main lên repo GitHub private và gắn tag mốc ổn định (chỉ thực hiện khi người dùng yêu cầu riêng).
- Quyền và kết quả thực — Chưa duyệt merge; chưa yêu cầu push; mọi commit hiện chỉ nằm cục bộ trên nhánh `feat/phase2-foundation`.
