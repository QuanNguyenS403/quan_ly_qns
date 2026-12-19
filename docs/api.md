# Tài liệu API nội bộ & Webhook Push (`quan_ly_qns`)

Mọi API đều yêu cầu đăng nhập (cookie phiên `qns_session`), **trừ 3 ngoại lệ**:
1. `GET /api/health` — Kiểm tra tình trạng server.
2. `POST /api/auth/login` — Đăng nhập.
3. `POST /api/sync/webhook` — Đẩy dữ liệu tự động bằng khoá API (`x-api-key` hoặc `Authorization: Bearer`).

---

## 1. Xác thực & Khoá API Webhook

- Tạo khoá theo từng hệ thống gọi (`apps_script`, `website`, ...) tại **Hệ thống → API và khoá** (`POST /api/api-keys`).
- Khoá chỉ hiển thị **1 lần duy nhất** khi tạo; server lưu dạng băm SHA-256 và đối chiếu bằng `crypto.timingSafeEqual`.
- Giới hạn tần suất: **120 request / phút** cho mỗi khoá.
- Hỗ trợ header `Idempotency-Key` để chống đẩy trùng khi mạng thử lại.

### Endpoint đẩy dữ liệu
`POST https://quannguyens.id.vn/api/sync/webhook`

Headers:
```http
Content-Type: application/json
x-api-key: qns_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
Idempotency-Key: order-QNS-NEW-001-20261219
```

### Các `type` được hỗ trợ (12 loại)

| `type` | Trường bắt buộc trong `data` | Ghi chú |
| --- | --- | --- |
| `trigger_sync` | `spreadsheet_id` (tùy chọn) | Tín hiệu real-time: server lập tức kéo dữ liệu mới nhất từ Google Sheet riêng tư qua Service Account API v4 |
| `order` | `order_code` | Tự động cập nhật khách hàng (`customers`) |
| `order_items` | `order_code`, `product_name` | Nhận 1 object hoặc mảng `data` / `data.items` |
| `product` | `id` hoặc `slug` | Cập nhật giá, tồn kho, trạng thái |
| `customer` | `customer_key` hoặc `phone` / `email` | Cập nhật hồ sơ, tag, ghi chú |
| `task` | `title` | Tạo/cập nhật việc trong Checklist (`tasks`) |
| `note` | `title` | Tạo ghi chú tự do (`notes`) |
| `creator` | `name` | Tạo/cập nhật KOL, KOC, Affiliate |
| `cost_item` | `name` | Thêm/cập nhật khoản chi phí, nguyên vật liệu |
| `cskh_script` | `external_key`, `script_template` | Kịch bản chốt đơn CSKH |
| `cskh_insight` | `external_key`, `pain_point` | Insight khách hàng |
| `content_item` | `title` | Bài viết / caption kênh Fanpage, Instagram, TikTok |

---

## 2. Ví dụ Google Apps Script (`onEdit`) đẩy đơn hàng lên Dashboard

Dán đoạn mã sau vào **Tiện ích mở rộng → Apps Script** của Google Sheet **Đơn Hàng**:

```javascript
const QNS_WEBHOOK_URL = 'https://quannguyens.id.vn/api/sync/webhook';
const QNS_API_KEY = 'DAN_KHOA_API_CUA_BAN_VAO_DAY';

function onEditOrderPush(e) {
  const sheet = e.range.getSheet();
  if (sheet.getName() !== 'Đơn Hàng') return;

  const row = e.range.getRow();
  if (row <= 1) return; // Bỏ qua dòng tiêu đề

  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  const values = sheet.getRange(row, 1, 1, sheet.getLastColumn()).getValues()[0];
  const obj = {};
  headers.forEach((h, i) => { obj[h] = values[i]; });

  const orderCode = obj['Mã Đơn'];
  if (!orderCode) return;

  const payload = {
    type: 'order',
    data: {
      order_code: String(orderCode),
      order_date: obj['Ngày Đặt'] ? Utilities.formatDate(new Date(obj['Ngày Đặt']), 'Asia/Ho_Chi_Minh', 'yyyy-MM-dd') : null,
      customer_name: obj['Tên Khách'] || '',
      phone: obj['Số Điện Thoại'] ? String(obj['Số Điện Thoại']) : '',
      email: obj['Email'] || '',
      full_address: obj['Địa Chỉ Đầy Đủ'] || obj['Địa Chỉ'] || '',
      products_summary: obj['Tên Sản Phẩm'] || '',
      variants_summary: obj['Biến Thể'] || '',
      quantities_summary: String(obj['Số Lượng'] || '1'),
      total_amount: Number(obj['Tổng Cộng']) || 0,
      payment_method: obj['Phương Thức TT'] || 'COD',
      payment_status: obj['Trạng Thái TT'] || 'UNPAID',
      order_status: obj['Trạng Thái ĐH'] || 'PROCESSING',
      tracking_code: obj['Mã Vận Đơn'] || '',
      carrier: obj['Đơn Vị Vận Chuyển'] || 'Viettel Post',
      notes: obj['Ghi Chú'] || '',
      source: 'sheet'
    }
  };

  UrlFetchApp.fetch(QNS_WEBHOOK_URL, {
    method: 'post',
    contentType: 'application/json',
    headers: {
      'x-api-key': QNS_API_KEY,
      'Idempotency-Key': 'sheet-' + orderCode + '-' + Date.now()
    },
    payload: JSON.stringify(payload),
    muteHttpExceptions: true
  });
}
```

---

## 2.1. Kết nối Google Sheet ở chế độ Giới hạn người truy cập (Private / Restricted)

Khi chuyển 2 Google Sheet sang chế độ **Giới hạn người truy cập**, link export công khai và API Key thông thường sẽ bị Google trả lỗi `401/403`. Hệ thống sử dụng **2 lớp phối hợp** để nhận tín hiệu và cập nhật dữ liệu 1 chiều hoàn toàn tự động:

1. **Google Service Account (API v4 — Đọc dữ liệu bảo mật):**
   - Bật **Google Sheets API** trong Google Cloud Console, tạo **Service Account** và tải file JSON Key.
   - Nạp file JSON vào **Hệ thống → Nguồn và đồng bộ** (hoặc lưu tại `secrets/google-service-account.json` / biến môi trường `GOOGLE_SERVICE_ACCOUNT_JSON`).
   - Trên cả 2 Google Sheet: bấm **Chia sẻ (Share)** → thêm email của Service Account với quyền **Người xem (Viewer)** → bật chế độ **Bị hạn chế (Restricted)**.

2. **Google Apps Script Trigger (`trigger_sync` — Bắn tín hiệu tức thì về Website):**
   - Dán đoạn script sau vào **Tiện ích mở rộng → Apps Script** của **cả 2 Google Sheet**, sau đó tạo Trigger `On edit` / `On form submit` / `On change` gọi hàm `notifyQnsWebsite`:

```javascript
const QNS_WEBHOOK_URL = 'https://quannguyens.id.vn/api/sync/webhook';
const QNS_API_KEY = 'DAN_KHOA_API_CUA_BAN_VAO_DAY';

function notifyQnsWebsite(e) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheetName = e && e.range ? e.range.getSheet().getName() : '';

  UrlFetchApp.fetch(QNS_WEBHOOK_URL, {
    method: 'post',
    contentType: 'application/json',
    headers: {
      'x-api-key': QNS_API_KEY
    },
    payload: JSON.stringify({
      type: 'trigger_sync',
      data: {
        spreadsheet_id: ss.getId(),
        sheet_name: sheetName
      }
    }),
    muteHttpExceptions: true
  });
}
```

---

## 3. Các API đọc dữ liệu có phân trang & lọc phía server

- `GET /api/orders?page=1&pageSize=25&status=CONFIRMED&paymentStatus=PAID&from=2026-12-01&to=2026-12-31&hasTracking=no&q=...&sortBy=order_date&sortDir=desc`
- `GET /api/products?page=1&pageSize=25&source=sheet&stockState=low&q=...`
- `GET /api/customers?page=1&pageSize=25&repeatOnly=1&q=...`
- `GET /api/search?q=...` — Tìm kiếm toàn cục (Đơn hàng, Khách hàng, Sản phẩm, Creator).
- `GET /api/sync/events` — Luồng Server-Sent Events tự động cập nhật giao diện khi có dữ liệu mới.
