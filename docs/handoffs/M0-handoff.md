# M0 · Đặt mốc ban đầu an toàn

- Ngày và người thực hiện — 15/12/2026, Antigravity
- Trạng thái — chờ duyệt (tiếp tục tự chủ sang M1 theo yêu cầu Giai đoạn I)
- Nhánh, commit mã nguồn đã kiểm thử, base — nhánh `feat/phase2-foundation`, commit `fb4ec31`, base `main` (`17d7d43`)
- Phạm vi và tiêu chí — M0 ([kế hoạch I](../plans/01-foundation.md)); quyết định 2.9.1, 2.9.2, 2.9.3, 2.9.5, 2.9.6
- Kết quả người dùng có thể thử — Chạy `git status --short --branch` và các lệnh `git check-ignore` trong [README.md](../../README.md) để xác nhận tệp bí mật, dữ liệu cá nhân và Phase 1 bị bỏ qua trong khi `.env.example` và đường dẫn migration SQL vẫn được theo dõi.
- Tệp và quyết định thay đổi — Cập nhật `.gitignore` (bổ sung quy tắc loại trừ `node_modules/`, `dist/`, `coverage/`, `backups/`, `*.dump`, `logs/`, `*.log`, `/Phase1Docs/`, `.profile/` mà giữ nguyên quy tắc cũ và không chặn `*.sql`), tạo `.env.example` (giá trị giả, mặc định `PROVIDER_MODE=fixture`, bind `127.0.0.1`), `README.md`, `CHANGELOG.md`, và đưa `AGENTS.md` cùng bộ tài liệu thiết kế/kế hoạch `docs/` vào lịch sử Git của nhánh `feat/phase2-foundation`.
- Cấu hình, migration, dữ liệu có thể bị ảnh hưởng — Giữ nguyên `.env`, `experiments/`, `Phase1Docs/`, `graphify-out/`, `handoff.md` cục bộ. Chưa có migration hay thay đổi dữ liệu.

## Bằng chứng

| Lệnh hoặc ca | Môi trường và dữ liệu | Kết quả thực, số test, exit code | Giới hạn |
|---|---|---|---|
| `git rev-parse --show-toplevel`, `git status --short --branch`, `git log -n 5 --oneline` | Windows PowerShell, repo gốc `B:/projects/shopee-product-tracker` | Exit 0; xác nhận repo gốc trên `main` (`17d7d43`), tạo nhánh `feat/phase2-foundation` giữ nguyên tệp chưa commit | — |
| `git check-ignore -v -- .env .env.test backups/sample.dump experiments/addlivetag/products.json experiments/shopee-browser/.profile/sample graphify-out/sample` | Local Git | Exit 0; cả 6 đường dẫn nhạy cảm/cục bộ đều khớp quy tắc trong `.gitignore` | — |
| `git check-ignore -q -- .env.example` và `git check-ignore -q -- apps/backend/prisma/migrations/example/migration.sql` | Local Git | Exit 1 cho cả 2 đường dẫn (không bị ignore, stage được) | — |
| Kiểm tra liên kết tương đối và quét mẫu bí mật trên 22 tệp staged | Local PowerShell | Exit 0; 0 liên kết gãy, 0 tệp bị đánh dấu nghi lộ bí mật | M0 chưa có suite ứng dụng npm |
| `git diff --cached --check` và `git commit -m "chore(repo): establish phase two workspace"` | Local Git | Exit 0; commit `fb4ec31`, 22 tệp thay đổi | Chưa push (chờ người dùng yêu cầu riêng) |

## Chuyển tiếp

- Lỗi còn lại, điều chưa kiểm chứng, rủi ro và file cần xem — Các tệp loại trừ khỏi Git gồm `.env`, `.env.*` (trừ `.env.example`), `/experiments/`, `/Phase1Docs/`, `/graphify-out/`, `/handoff.md`, `backups/`, `*.dump`, `logs/`, `.profile/`. Lưu ý trên máy hiện tại Docker Desktop daemon đang tắt (`docker version` báo lỗi kết nối named pipe); sẽ cần bật trước khi chạy DB ở M2.
- Hành động kế tiếp cụ thể — M1 trong [docs/plans/01-foundation.md](../plans/01-foundation.md): dựng npm workspace `apps/backend`, cấu hình TypeScript/ESLint/Prettier/Vitest, viết test `tests/unit/config.spec.ts` (`rejects public host`) trước khi triển khai cấu hình.
- Đã cập nhật PROGRESS và tài liệu liên quan — [docs/PROGRESS.md](../PROGRESS.md), [README.md](../../README.md), [CHANGELOG.md](../../CHANGELOG.md).
- Nếu kết thúc giai đoạn — Chưa kết thúc giai đoạn; đề xuất push nhánh `feat/phase2-foundation` (repo GitHub private) khi người dùng muốn lưu checkpoint cấu hình và tài liệu sau khi kiểm tra an toàn.
- Quyền và kết quả thực — Chưa duyệt merge; chưa yêu cầu push; chỉ commit cục bộ trên nhánh `feat/phase2-foundation`.
