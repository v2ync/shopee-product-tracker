# Shopee Product Tracker

Backend cá nhân (Phase 2) theo dõi biến động giá sản phẩm Shopee từ máy local (Windows + Node.js + PostgreSQL trên Docker Compose), dùng adapter AddLiveTag và chạy mặc định ở chế độ `fixture` ngoại tuyến.

## Trạng thái hiện tại

- **15/12/2026** — Đang triển khai **Giai đoạn I (M0–M2)** trên nhánh `feat/phase2-foundation`.
- Phase 1 tạm dừng (các tệp thử nghiệm ở `experiments/`, `Phase1Docs/`, `handoff.md` chỉ lưu cục bộ và bị loại khỏi Git).
- Xem tiến độ chi tiết tại [docs/PROGRESS.md](docs/PROGRESS.md).

## Yêu cầu môi trường và phiên bản đã kiểm chứng

- Git
- Node.js LTS `>=22.12.0 <23.0.0` (đã kiểm chứng trên `v22.12.0`, npm `10.9.0`)
- Stack chính đã khóa qua `package-lock.json`: NestJS `11.2.x`, `@nestjs/swagger` `11.4.x`, TypeScript `5.9.x`, Vitest `3.2.x` + `unplugin-swc` `1.5.x`, ESLint `9.39.x`, Prettier `3.10.x`
- Docker Desktop / Docker Engine + Docker Compose (cần từ M2 để chạy PostgreSQL dev và test)

## Cấu hình ban đầu

Tạo tệp môi trường từ mẫu (không chỉnh sửa hoặc đưa `.env` thật lên Git):

```powershell
Copy-Item .env.example .env
```

Biến môi trường sử dụng giá trị giả lập mặc định (`PROVIDER_MODE=fixture`, bind `127.0.0.1`). Chỉ cần điền `ADDLIVETAG_API_KEY` khi bật `PROVIDER_MODE=live`.

## Lệnh kiểm tra và chạy backend (M0–M1)

Cài sạch từ lockfile gốc và chạy đầy đủ kiểm tra:

```powershell
npm ci
npm run typecheck
npm run lint
npm run format:check
npm run build
npm test
```

Chạy backend cục bộ (`127.0.0.1:3000`, chế độ `fixture`):

```powershell
npm run dev:backend
# Trong cửa sổ khác:
Invoke-RestMethod http://127.0.0.1:3000/api/v1/health/live
# Swagger UI: http://127.0.0.1:3000/docs
# OpenAPI JSON: http://127.0.0.1:3000/docs-json
```

> Các lệnh Docker Compose, Prisma migration và kiểm tra DB sẽ được bổ sung sau khi hoàn thành M2.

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
