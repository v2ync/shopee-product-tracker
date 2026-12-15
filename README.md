# Shopee Product Tracker

Backend cá nhân (Phase 2) theo dõi biến động giá sản phẩm Shopee từ máy local (Windows + Node.js + PostgreSQL trên Docker Compose), dùng adapter AddLiveTag và chạy mặc định ở chế độ `fixture` ngoại tuyến.

## Trạng thái hiện tại

- **15/12/2026** — Đang triển khai **Giai đoạn I (M0–M2)** trên nhánh `feat/phase2-foundation`.
- Phase 1 tạm dừng (các tệp thử nghiệm ở `experiments/`, `Phase1Docs/`, `handoff.md` chỉ lưu cục bộ và bị loại khỏi Git).
- Xem tiến độ chi tiết tại [docs/PROGRESS.md](docs/PROGRESS.md).

## Yêu cầu môi trường

- Git
- Node.js LTS (máy phát triển hiện tại: `v22.12.0`, npm `10.9.0`; sẽ khóa dải tương thích sau khi kiểm chứng cài sạch ở M1–M2)
- Docker Desktop / Docker Engine + Docker Compose (cần từ M2 để chạy PostgreSQL dev và test)

## Cấu hình ban đầu

Tạo tệp môi trường từ mẫu (không chỉnh sửa hoặc đưa `.env` thật lên Git):

```powershell
Copy-Item .env.example .env
```

Biến môi trường sử dụng giá trị giả lập mặc định (`PROVIDER_MODE=fixture`, bind `127.0.0.1`). Chỉ cần điền `ADDLIVETAG_API_KEY` khi bật `PROVIDER_MODE=live`.

## Kiểm tra đã chạy được (M0)

Kiểm tra quy tắc bỏ qua tệp nhạy cảm và tệp migration:

```powershell
git check-ignore -v -- .env .env.test backups/sample.dump experiments/addlivetag/products.json experiments/shopee-browser/.profile/sample graphify-out/sample
git check-ignore -q -- .env.example   # kỳ vọng exit 1 (được theo dõi)
git check-ignore -q -- apps/backend/prisma/migrations/example/migration.sql  # kỳ vọng exit 1 (được theo dõi)
```

> Các lệnh npm/Docker cho backend và database sẽ được cập nhật ngay khi hoàn thành M1 và M2.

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
