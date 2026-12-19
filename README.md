# QuanNguyen·S (QNS) — Hệ Thống Quản Lý Nội Bộ

Dashboard quản trị nội bộ duy nhất cho thương hiệu đồ ngủ cao cấp **QuanNguyen·S (`quannguyens.com`)**, chạy tại `https://quannguyens.id.vn` qua Cloudflare Tunnel, tích hợp đồng bộ 2 Google Sheets, quét sitemap `quannguyens.com` và API Webhook đẩy dữ liệu thời gian thực.

---

## Kiến trúc 8 nhóm chức năng (18 mục)

1. **Tổng quan**: Khối **Cần xử lý ngay** (chờ thanh toán, chưa vận đơn, dưới ngưỡng tồn, việc quá hạn, lỗi đồng bộ), lọc kỳ, doanh thu đã thanh toán (`PAID`) vs dự kiến, lãi gộp, biểu đồ ngày.
2. **Bán hàng**:
   - **Đơn hàng** (`/don-hang`): phân trang phía server, lọc đầy đủ, ngăn chi tiết nối tới khách hàng & sản phẩm, lịch sử thay đổi.
   - **Khách hàng** (`/khach-hang`): hồ sơ tổng hợp đơn hàng, lọc khách quen, gộp khách trùng SĐT/email.
   - **Voucher và chính sách** (`/voucher-chinh-sach`): mã giảm giá (`QNS10`), lượt dùng thực tế từ đơn hàng, quy trình VietQR & COD.
3. **Sản phẩm và kho**:
   - **Sản phẩm** (`/san-pham`): tồn kho chi tiết theo màu & size (chuẩn 50 bộ/size · 100 bộ/mẫu), giá vốn, lãi gộp, gắn nhãn mẫu từ sitemap cần bổ sung chi tiết.
   - **Giá vốn và chi phí** (`/gia-von-chi-phi`): tổng tất toán, giá vốn từng bộ, bảng nguyên vật liệu/xưởng/ads.
4. **Marketing và creator**:
   - **Creator** (`/creator`): KOL, KOC, đăng ký nhận mẫu, video trả job liên kết hồ sơ creator & sản phẩm.
   - **Lookbook và studio** (`/lookbook-studio`): mẫu lookbook, homestay/studio chụp hình, đánh dấu đã đi & phản hồi.
   - **Kế hoạch marketing** (`/ke-hoach-marketing`): lưu trữ tài liệu & liên kết plan.
5. **Chăm sóc khách hàng**:
   - **Kịch bản chốt đơn** (`/kich-ban-chot-don`): mẫu tư vấn, sao chép nhanh, đánh dấu hiệu quả.
   - **Insight khách hàng** (`/insight-khach-hang`): nỗi đau, động cơ ẩn sâu, giải pháp & liên kết sang kịch bản.
6. **Thương hiệu và website**:
   - **Thương hiệu** (`/thuong-hieu`): bản gốc định vị, slogan, đối tượng khách, bảng màu, chất liệu.
   - **Nội dung và kênh** (`/noi-dung-kenh`): bài đăng & caption Fanpage, Instagram, TikTok.
   - **Website và dự án** (`/website-du-an`): website, landing page, chuyển Shopify theme, chatbot AI, đẩy việc sang Checklist.
7. **Công việc**:
   - **Checklist và ghi chú** (`/checklist-ghi-chu`): kéo thả trạng thái việc và ghi chú tự do tách riêng.
8. **Hệ thống (chỉ Quản trị viên)**:
   - **Nguồn và đồng bộ** (`/he-thong/nguon-dong-bo`): nguồn Sheet/sitemap, nạp `.xlsx`, báo cáo độ phủ cột & tab, lịch sử chạy, ngưỡng cảnh báo tồn.
   - **API và khoá** (`/he-thong/api-khoa`): tạo/thu hồi khoá API lưu dạng băm, hướng dẫn tích hợp Apps Script (`docs/api.md`).
   - **Người dùng và bảo mật** (`/he-thong/nguoi-dung-bao-mat`): quản lý tài khoản (`admin`, `staff`, `viewer`), đổi mật khẩu, nhật ký hành động (`audit_log`).

---

## Cài đặt & Chạy

```bash
npm install
cp .env.example .env
```

> **Bắt buộc bảo mật khi khởi tạo DB lần đầu:** Điền `ADMIN_EMAIL` và `ADMIN_PASSWORD` (tối thiểu 10 ký tự) trong file `.env`. Nếu cơ sở dữ liệu chưa có người dùng mà thiếu 2 biến này, server sẽ từ chối khởi động.

### Chạy phát triển (Local)
```bash
npm run dev
```
- Frontend Vite: `http://localhost:5173`
- Backend Express + SQLite (`node:sqlite`): `http://localhost:3001`

### Build & Chạy Production
```bash
npm run build
npm start
```

### Kiểm thử tự động
```bash
npm test
```

---

## Tài liệu liên quan
- Kiểm kê hiện trạng & ánh xạ cột: [docs/inventory.md](docs/inventory.md)
- Tài liệu API & Google Apps Script `onEdit`: [docs/api.md](docs/api.md)

---

## Bảo mật & Triển khai Production (PM2 + Cloudflare Tunnel)

- **Chính sách đồng bộ:** Khi đồng bộ Google Sheets, dữ liệu trên Sheet được ưu tiên cập nhật về Dashboard (xung đột được ghi lại vào nhật ký đồng bộ và `audit_log`).
- **Bảo vệ lớp ngoài:** Mọi route trừ `/api/health`, trang đăng nhập và `/api/sync/webhook` đều yêu cầu phiên đăng nhập `HttpOnly` (`SameSite=Lax`, `Secure` qua HTTPS reverse proxy với `TRUST_PROXY=1`).
- **Nếu từng đẩy mật khẩu mặc định lên git public:** Hãy đổi ngay mật khẩu quản trị viên trong **Hệ thống → Người dùng và bảo mật**, xoay vòng khoá API trong **Hệ thống → API và khoá**, và dùng `git filter-repo` hoặc BFG Repo-Cleaner để xoá mật khẩu cũ khỏi lịch sử commit.
- **Chạy luôn bật trên Windows:** Dùng `ecosystem.config.cjs` với PM2 (`pm2 start ecosystem.config.cjs`) và cấu hình tunnel riêng (`cloudflared-config.yml`).
