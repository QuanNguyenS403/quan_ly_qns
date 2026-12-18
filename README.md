# QuanNguyenS (QNS) — Hệ Thống Quản Lý Nội Bộ & Đồng Bộ Dữ Liệu

Dashboard quản lý nội bộ cho thương hiệu thời trang sleepwear **QuanNguyenS (`quannguyens.com`)**, tích hợp đồng bộ dữ liệu từ Google Sheets, quét sitemap website, và API Webhook push theo thời gian thực.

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
