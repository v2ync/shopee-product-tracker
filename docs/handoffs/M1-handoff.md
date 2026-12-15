# M1 · Server tối thiểu có thể kiểm thử

- Ngày và người thực hiện — 15/12/2026, Antigravity
- Trạng thái — chờ duyệt (tiếp tục tự chủ sang M2 theo yêu cầu Giai đoạn I)
- Nhánh, commit mã nguồn đã kiểm thử, base — nhánh `feat/phase2-foundation`, commit `d43779d`, base `main` (`17d7d43`)
- Phạm vi và tiêu chí — M1 ([kế hoạch I](../plans/01-foundation.md)); quyết định 2.7.1, 2.8.1, 2.8.2, 2.8.3, 2.8.6, 2.8.7, 2.8.9, 2.9.1, 2.9.4
- Kết quả người dùng có thể thử — Chạy `npm ci`, `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm run build`, `npm test`, sau đó chạy `npm run dev:backend` và mở `http://127.0.0.1:3000/api/v1/health/live`, `http://127.0.0.1:3000/docs`, `http://127.0.0.1:3000/docs-json`.
- Tệp và quyết định thay đổi — Tạo root `package.json`, `package-lock.json`, `eslint.config.mjs`, `.prettierrc.json`, `.prettierignore`, workspace `apps/backend/` với `tsconfig*.json`, `vitest.config.ts`, `tests/setup.ts` (khóa `PROVIDER_MODE=fixture` và chặn HTTP ngoài loopback trong test), `src/config/env.ts` (dùng `process.loadEnvFile` có sẵn của Node 22.12, ép host loopback, đòi `ADDLIVETAG_API_KEY` chỉ khi `live`), `src/common/redact.ts`, `src/common/http-exception.filter.ts`, `src/common/bootstrap.ts` (tách `configureApp` khỏi `listen`, prefix `/api/v1`, validation whitelist/forbidNonWhitelisted, chặn Host/Origin ngoài loopback, Swagger `/docs` & `/docs-json`), `src/modules/monitoring/health.controller.ts`, `src/app.module.ts`, `src/main.ts`, `tests/unit/config.spec.ts`, `tests/e2e/bootstrap.spec.ts`.
- Cấu hình, migration, dữ liệu có thể bị ảnh hưởng — Chọn bộ phiên bản tương thích Node `>=22.12.0 <23.0.0`: NestJS `11.2.12`, `@nestjs/swagger` `11.4.8`, TypeScript `5.9.3`, Vitest `3.2.7` + `unplugin-swc` `1.5.7`, ESLint `9.39.5`, Prettier `3.10.3`. (Lưu ý: Vitest 4.1.x gặp lỗi npm 10.9 Arborist `edgesOut` khi giải cây optional peerDeps nên chốt Vitest 3.2.x; Prisma 6.x và pg-boss 12.x tương thích Node 22.12 đã kiểm tra trước). Không đụng `.env` hay dữ liệu Phase 1.

## Bằng chứng

| Lệnh hoặc ca | Môi trường và dữ liệu | Kết quả thực, số test, exit code | Giới hạn |
|---|---|---|---|
| `npm run test:unit -- -t "rejects public host"` (trước khi viết `env.ts`/`redact.ts`) | Fixture, Node `v22.12.0` | Exit 1; lỗi đúng nguyên nhân `Cannot find module '../../src/common/redact'` | — |
| `npm run test:e2e -- -t "serves liveness"` (trước khi viết `app.module.ts`/`bootstrap.ts`) | Fixture, Node `v22.12.0` | Exit 1; lỗi đúng nguyên nhân `Cannot find module '../../src/app.module'` | — |
| `npm ci` | Sạch từ `package-lock.json` | Exit 0; cài 316 gói (cảnh báo nhẹ `EBADENGINE` trên `eslint-visitor-keys@5.0.1` yêu cầu `^22.13.0`) | `npm audit` báo 3 cảnh báo dev-dependency từ chuỗi transitive, chưa ảnh hưởng runtime local |
| `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm run build` | Root PowerShell | Đều Exit 0; không có lỗi TS, lint, format hay build | — |
| `npm test` (`tests/unit/config.spec.ts` + `tests/e2e/bootstrap.spec.ts`) | Fixture, loopback ephemeral port | Exit 0; 2 file test, **8/8 tests passed** (4 unit + 4 e2e) | Chưa có DB readiness/integration (phạm vi M2) |
| `npm run dev:backend` + `Invoke-RestMethod` `/api/v1/health/live`, `/docs`, `/docs-json` | Local loopback `127.0.0.1:3000`, `PROVIDER_MODE=fixture` | Exit 0; liveness 200 `{data:{status:"ok",...}}`, Swagger UI 200, OpenAPI 3.0.0 JSON có `/api/v1/health/live` | — |

## Chuyển tiếp

- Lỗi còn lại, điều chưa kiểm chứng, rủi ro và file cần xem — Chưa có PostgreSQL, Prisma migration hay Actor (phạm vi M2). Cảnh báo `EBADENGINE` trên `eslint-visitor-keys@5.0.1` (`^22.13.0` vs máy `22.12.0`) không làm lỗi ESLint 9.39.5.
- Hành động kế tiếp cụ thể — M2 trong [docs/plans/01-foundation.md](../plans/01-foundation.md): viết `tests/unit/db-target.spec.ts` (`refuses development database`) trước khi tạo `compose.yaml`, `scripts/db-target.mjs`, `scripts/prepare-test-db.mjs`, Prisma schema/migration/seed và `ActorService`.
- Đã cập nhật PROGRESS và tài liệu liên quan — [docs/PROGRESS.md](../PROGRESS.md), [README.md](../../README.md), [CHANGELOG.md](../../CHANGELOG.md).
- Nếu kết thúc giai đoạn — Chưa kết thúc giai đoạn (còn M2).
- Quyền và kết quả thực — Chưa duyệt merge; chưa yêu cầu push; chỉ commit cục bộ trên `feat/phase2-foundation`.
