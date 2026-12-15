# Changelog

Mọi thay đổi đáng chú ý của Phase 2 được ghi nhận tại đây.

## [Unreleased]

### Added
- **M1:** Khởi tạo npm workspace `apps/backend` (NestJS 11, TypeScript strict, ESLint 9, Prettier 3, Vitest 3 + SWC), kiểm tra cấu hình loopback/live-key (`src/config/env.ts`), bộ lọc che bí mật log (`src/common/redact.ts`), bootstrap HTTP thống nhất (`prefix /api/v1`, validation whitelist, chặn Host/Origin ngoài loopback, `x-request-id`, filter lỗi chuẩn, Swagger tại `/docs` & `/docs-json`), endpoint `GET /api/v1/health/live`, và suite test unit + e2e.
- **M0:** Khởi tạo cấu trúc kho mã Phase 2 trên nhánh `feat/phase2-foundation`, mở rộng `.gitignore` bảo vệ bí mật, dữ liệu cá nhân và kết quả Phase 1, thêm `.env.example`, `README.md`, `CHANGELOG.md`, `AGENTS.md` và bộ tài liệu thiết kế/kế hoạch Phase 2 trong `docs/`.
