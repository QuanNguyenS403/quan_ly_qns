# QuanNguyenS (QNS) — Hệ Thống Quản Lý Nội Bộ & Đồng Bộ Dữ Liệu

Dashboard quản lý nội bộ cho thương hiệu thời trang sleepwear **QuanNguyenS (`quannguyens.com`)**, chạy tại domain nội bộ **`https://quannguyens.id.vn`** qua Cloudflare Tunnel, tích hợp đồng bộ dữ liệu từ Google Sheets, quét sitemap website, và API Webhook push theo thời gian thực.

## Tính năng chính
- **Bảo mật đăng nhập nội bộ**: Chặn toàn bộ truy cập trang chủ & API nếu chưa đăng nhập (session `HttpOnly` cookie, mã hóa mật khẩu `scrypt`, phân quyền `admin` / `staff`).
- **Tổng quan (Overview)**: KPI doanh thu hợp lệ, đơn hàng, tồn kho Pyjama, giá trị kho, biểu đồ doanh thu theo ngày, sản phẩm bán chạy, trạng thái đồng bộ dữ liệu.
- **Quản lý Sản phẩm Pyjama**: Đồng bộ chi tiết chất liệu, định lượng GSM, tiêu chuẩn OEKO-TEX, bản mệnh Ngũ Hành, tồn kho theo màu/size, và tự động phát hiện các mẫu mới từ `quannguyens.com/sitemap.xml`.
- **Quản lý Đơn hàng & Chi tiết SP**: Tìm kiếm, lọc trạng thái, xem chi tiết từng sản phẩm trong đơn, cập nhật trạng thái đơn/thanh toán, mã vận đơn Viettel Post, và ghi chú audit.
- **Khách hàng CRM**: Tự động tổng hợp từ lịch sử đơn hàng (tổng đơn, tổng chi tiêu, khu vực), hỗ trợ gắn tags và ghi chú chăm sóc.
- **Ghi chú & Setup Checklist**: Lưu trữ toàn bộ ghi chú vận hành, định vị thương hiệu, voucher, quy trình thanh toán VietQR/COD, và checklist kỹ thuật.
- **Trung tâm Đồng bộ & API**:
  - Đồng bộ trực tiếp từ Google Sheets (`export?format=xlsx`).
  - Hỗ trợ nạp file `.xlsx` thủ công cho các sheet riêng tư (HTTP 401).
  - Trình xem dữ liệu thô (**Dynamic Sheet Explorer**) cho mọi tab trong Google Sheets.
  - **Webhook Push API** (`POST /api/sync/webhook` với header `x-api-key`) để nhận dữ liệu mới nhất khi push từ Google Apps Script hoặc backend website.

## Cài đặt & Chạy local
```bash
npm install
cp .env.example .env
npm run dev
```
- Frontend Vite: `http://localhost:5173`
- Backend Express + SQLite (`node:sqlite`): `http://localhost:3001`

### Build & Chạy Production
```bash
npm run build
npm start
```

### Tài khoản mặc định (khi khởi tạo DB lần đầu)
- **Email**: `admin@quannguyens.com`
- **Mật khẩu**: `QnsAdmin@2026`
*(Có thể cấu hình qua `ADMIN_EMAIL` / `ADMIN_PASSWORD` trong `.env` và đổi trực tiếp trong mục **Tài khoản & Bảo mật**).*

## Kết nối Google Sheets
Hệ thống đã cấu hình sẵn 2 nguồn:
1. `1TnpncVKRa66Rjb_IFq_-W5yAWS-Lyvb8sQYBjHQCJec` (Sheet 1 — Master Setup)
   - *Lưu ý*: Nếu Sheet 1 đang ở chế độ riêng tư (HTTP 401), hãy mở quyền **"Bất kỳ ai có đường liên kết đều có thể xem"** hoặc tải file `.xlsx` và upload trong mục **Đồng bộ & API**.
2. `1nHKbTYU2woXvBaf5m5B7w4N4DO7MLACp0gyb32BQyPg` (Sheet 2 — Sản phẩm Pyjama, Đơn Hàng, Chi Tiết SP)
   - Tự động đồng bộ khi khởi động hoặc bấm **Đồng bộ ngay**.

## Kiểm thử
```bash
npm test
```

---

## Triển khai Production lên Cloudflare (`quannguyens.id.vn`)

Hệ thống chạy backend Express + `node:sqlite` (`data/qns.db`) ở cổng `3001`, đồng thời phục vụ frontend đã build trong `dist/` và chặn bot tìm kiếm qua `public/robots.txt` (`Disallow: /`).

### Bước 1: Gỡ `quannguyens.id.vn` khỏi dự án cũ (`qnstech` trên Cloudflare Pages)
1. Đăng nhập **Cloudflare Dashboard** → **Workers & Pages** → chọn project **`qnstech`**.
2. Vào tab **Custom domains** → xóa cả `quannguyens.id.vn` và `www.quannguyens.id.vn`.

### Bước 2: Dọn bản ghi DNS trên Cloudflare (Zone `quannguyens.id.vn`)
1. Vào **DNS → Records** của domain `quannguyens.id.vn`.
2. **Chỉ xóa 2 bản ghi `CNAME` đang trỏ về `qnstech.pages.dev`** (`quannguyens.id.vn` / `@` và `www`).
3. **TUYỆT ĐỐI GIỮ NGUYÊN** các bản ghi Email đang hoạt động:
   - `MX` → `mx92112.maychuemail.net`
   - `CNAME mail` → `mail92112.maychuemail.com`
   - (Và giữ nguyên mọi bản ghi `TXT` SPF/DKIM/DMARC nếu có.)

### Bước 3: Build frontend & Cấu hình `.env`
```bash
npm install
npm run build
```
Trong file `.env` trên máy chạy server, kiểm tra các biến:
```env
PORT=3001
APP_DOMAIN=quannguyens.id.vn
APP_URL=https://quannguyens.id.vn
```
*(Không nên đặt `NODE_ENV=production` trong `.env` vì `vite build` sẽ báo warning; `npm start` và `ecosystem.config.cjs` đã tự động set `NODE_ENV=production` khi chạy server.)*
> **Lưu ý bảo mật Live DB (`data/qns.db`):** `seedInitialData()` chỉ tạo admin và `webhook_api_key` khi DB chưa có dữ liệu. Nếu bạn đã khởi tạo `data/qns.db` trước đó, **không đổi mật khẩu hay webhook key chỉ bằng cách sửa `.env`** — hãy đăng nhập Dashboard và đổi trực tiếp trên giao diện:
> - Đổi mật khẩu Admin tại mục **Tài khoản & Bảo mật**.
> - Xoay vòng Webhook Key tại mục **Đồng bộ & API → Tạo key mới** (`POST /api/sync/regenerate-key`).

### Bước 4: Tạo & Chạy Cloudflare Tunnel riêng (`quan-ly-qns`)
> **Cảnh báo quan trọng:**
> - Nếu máy Windows đang chạy sẵn Windows Service `Cloudflared` (`C:\ProgramData\cloudflared\token`) cho dự án khác (ví dụ `nhacualand`), **tuyệt đối KHÔNG chạy `cloudflared service install` và KHÔNG ghi đè thư mục `C:\ProgramData\cloudflared\`**.
> - Nếu tồn tại file cũ `C:\Users\<USER>\.cloudflared\config.yml`, mọi lệnh `cloudflared tunnel route dns` chạy **thiếu cờ `--config`** có thể bị đọc nhầm UUID tunnel cũ! Luôn tạo `cloudflared-config.yml` trước và truyền `--config cloudflared-config.yml`.

1. Tạo tunnel mới *(nếu `C:\Users\<USER>\.cloudflared\cert.pem` đã tồn tại từ trước thì bỏ qua `cloudflared tunnel login`; kiểm tra tunnel bằng `cloudflared tunnel list`)*:
   ```powershell
   cloudflared tunnel create quan-ly-qns
   ```
2. **Tạo `cloudflared-config.yml` ngay sau khi có UUID:** Sao chép `cloudflared-config.example.yml` thành `cloudflared-config.yml` (đã được `.gitignore` bỏ qua) và điền `<TUNNEL_UUID>` + đường dẫn credentials `.json` vừa sinh trong `C:\Users\<USER>\.cloudflared\`.
3. Trỏ DNS bằng đúng `--config cloudflared-config.yml` (dùng `-f` nếu cần ghi đè CNAME cũ):
   ```powershell
   cloudflared tunnel --config cloudflared-config.yml route dns -f quan-ly-qns quannguyens.id.vn
   cloudflared tunnel --config cloudflared-config.yml route dns -f quan-ly-qns www.quannguyens.id.vn
   ```
   *(Kiểm tra log in ra phải khớp đúng `tunnelID=<TUNNEL_UUID>` của `quan-ly-qns`.)*
4. Chạy bằng PM2 (khuyến nghị) để quản lý cả app Node.js (`qns-dashboard`) và tunnel (`qns-tunnel`) độc lập:
   ```powershell
   npm install -g pm2
   pm2 start ecosystem.config.cjs
   pm2 save
   ```
   *(Hoặc chạy thủ công: terminal 1 chạy `npm start`, terminal 2 chạy `cloudflared tunnel --config cloudflared-config.yml run quan-ly-qns`.)*

### Bước 5: (Khuyến nghị) Bảo vệ lớp ngoài bằng Cloudflare Zero Trust Access
1. Vào **Cloudflare Zero Trust → Access → Applications → Add an application → Self-hosted**.
2. Gán domain `quannguyens.id.vn` và `www.quannguyens.id.vn`, đặt policy **Allow** theo Email quản trị viên (OTP).
3. Tạo thêm application/policy **Bypass** (Allow Everyone) cho 2 đường dẫn sau để Webhook và Healthcheck hoạt động không bị chặn bởi màn hình Access OTP:
   - `quannguyens.id.vn/api/sync/webhook`
   - `quannguyens.id.vn/api/health`

### Bước 6: Kiểm tra sau khi deploy
- `https://quannguyens.id.vn/api/health` trả về `{"ok":true,"service":"quan-ly-qns",...}`.
- `https://quannguyens.id.vn/robots.txt` trả về `User-agent: *` và `Disallow: /`.
- Đăng nhập Dashboard và kiểm tra cookie `qns_session` có đủ cờ `HttpOnly`, `SameSite=Lax`, `Secure` (khi `NODE_ENV=production` qua HTTPS Cloudflare).
