# Shopee Product Tracker

Backend cá nhân (Phase 2) theo dõi biến động giá sản phẩm Shopee từ máy local (Windows + Node.js + PostgreSQL trên Docker Compose), dùng adapter AddLiveTag và chạy mặc định ở chế độ `fixture` ngoại tuyến.

## Trạng thái hiện tại

- **15/12/2026** — **Giai đoạn I (M0–M2)** đã duyệt, merge vào `main` và gắn tag `v0.1.0`. Đang triển khai **Giai đoạn II (M3–M6)** trên nhánh `feat/phase2-core`.
- Phase 1 tạm dừng (các tệp thử nghiệm ở `experiments/`, `Phase1Docs/`, `handoff.md` chỉ lưu cục bộ và bị loại khỏi Git).
- Xem tiến độ chi tiết tại [docs/PROGRESS.md](docs/PROGRESS.md).

## Yêu cầu môi trường và phiên bản đã kiểm chứng

- Git
- Node.js LTS `>=22.12.0 <23.0.0` (đã kiểm chứng trên `v22.12.0`, npm `10.9.0`)
- Docker Desktop / Docker Engine + Docker Compose `v5.7.0` (PostgreSQL `postgres:16-alpine`)
- Stack chính đã khóa qua `package-lock.json`: NestJS `11.2.12`, `@nestjs/swagger` `11.4.8`, Prisma `6.19.0`, `pg` `8.16.x`, TypeScript `5.9.3`, Vitest `3.2.7` + `unplugin-swc` `1.5.7`, ESLint `9.39.5`, Prettier `3.10.3`

## Cấu hình ban đầu

1. **Tạo hoặc bổ sung `.env`** (giữ nguyên tệp cá nhân đang có, không đưa `.env` lên Git):
   - Nếu máy mới chưa có `.env`: `Copy-Item .env.example .env`
   - Nếu đã có `.env` từ Phase 1, bổ sung dòng `DATABASE_URL` từ [.env.example](.env.example):
     ```env
     DATABASE_URL=postgresql://shopee_dev:dev_local_password_change_me@127.0.0.1:5434/shopee_dev?schema=public
     ```
     *(Mặc định cổng `5434` cho DB dev để tránh xung đột với PostgreSQL cài sẵn trên cổng `5432` của Windows; có thể đổi bằng `POSTGRES_DEV_PORT` nếu cần.)*
2. **Tạo `.env.test`** cho DB kiểm thử tách biệt (bị Git bỏ qua):
   ```env
   NODE_ENV=test
   HOST=127.0.0.1
   PORT=3000
   PROVIDER_MODE=fixture
   TEST_DATABASE_URL=postgresql://shopee_test:test_local_password_change_me@127.0.0.1:5433/shopee_test?schema=public
   ```
3. Mặc định `PROVIDER_MODE=fixture` chạy ngoại tuyến, không cần `ADDLIVETAG_API_KEY`. Chỉ điền khóa khi bật `PROVIDER_MODE=live`.

## Chạy từ đầu và kiểm tra (M0–M2)

Mở **Docker Desktop** trước khi chạy các lệnh database:

```powershell
# 1. Cài sạch dependency và sinh Prisma Client
npm ci

# 2. Dựng 2 container PostgreSQL độc lập (db:5434 và db-test:5433)
npm run db:up
docker compose ps

# 3. Chuẩn bị DB test (xác minh đúng đích shopee_test trước khi migrate) và chạy toàn bộ kiểm tra
npm run db:test:prepare
npm run verify

# 4. Áp migration và seed DB dev (chạy seed 2 lần để xác nhận idempotent)
npm run db:migrate
npm run db:seed
npm run db:seed

# 5. Chạy backend cục bộ (127.0.0.1:3000, chế độ fixture)
npm run dev:backend
```

Trong cửa sổ PowerShell khác:

```powershell
Invoke-RestMethod http://127.0.0.1:3000/api/v1/health/live
Invoke-RestMethod http://127.0.0.1:3000/api/v1/health/ready
```

- Swagger UI: `http://127.0.0.1:3000/docs`
- OpenAPI JSON: `http://127.0.0.1:3000/docs-json`

## Tài liệu dự án

- [Hướng dẫn agent](AGENTS.md)
- [Tổng quan dự án](docs/PROJECT_OVERVIEW.md)
- [Tiến độ thực tế](docs/PROGRESS.md)
- [Đặc tả Phase 2 (F01–F15)](docs/PHASE_2_SPEC.md)
- [38 quyết định đã chốt](docs/DECISIONS.md)
- [Giới hạn dữ liệu đã biết](docs/KNOWN_ISSUES.md) *(lưu ý: liên kết tới `handoff.md` và `experiments/` chỉ tồn tại cục bộ tại máy gốc)*
- [Kiến trúc](docs/architecture/ARCHITECTURE.md) · [Cơ sở dữ liệu](docs/architecture/DATABASE.md) · [API & SSE](docs/architecture/API_DESIGN.md)
- [Lộ trình M0–M11](docs/roadmaps/PHASE_2_ROADMAP.md) · [Kế hoạch kiểm thử](docs/testing/ACCEPTANCE.md)
- [Kế hoạch Giai đoạn I (M0–M2)](docs/plans/01-foundation.md)
- Handoff đã tạo: [M0](docs/handoffs/M0-handoff.md) · [M1](docs/handoffs/M1-handoff.md) · [M2](docs/handoffs/M2-handoff.md)
