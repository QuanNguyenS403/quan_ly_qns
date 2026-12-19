# Quy Tắc Dự Án: Tự Động Commit & Push Lên `main`

Quy tắc này **chỉ áp dụng riêng trong dự án `d:\Quản Lý QNS`**.

## Hành vi bắt buộc sau khi thay đổi dữ liệu / mã nguồn
1. Sau mỗi lần chỉnh sửa mã nguồn, cấu hình, migration, tài liệu hoặc test trong dự án này (và hoàn tất kiểm tra `npm test` / `npm run build` nếu có sửa code), **tự động thực hiện ngay** quy trình Git mà không cần chờ người dùng nhắc:
   - Kiểm tra đang ở nhánh `main` (`git branch --show-current`).
   - Kiểm tra `git status -s` để chắc chắn **không stage** bất kỳ tệp nhạy cảm hoặc tệp sinh cục bộ nào được loại trừ trong `.gitignore` (`.env`, `secrets/`, `*-service-account*.json`, `data/*.db*`, `data/backups/`, `dist/`, `cloudflared-config.yml`, `*.log`).
   - Stage các thay đổi hợp lệ (`git add -A`), tạo commit với mô tả rõ ràng trên nhánh `main`, và chạy `git push origin main`.
2. Nếu kiểm thử thất bại hoặc `git push` gặp lỗi (xung đột, mất kết nối, thiếu quyền), dừng đẩy lên remote và báo lỗi cụ thể cho người dùng.
