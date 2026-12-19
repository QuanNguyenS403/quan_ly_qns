# Bảng đối chiếu số dòng dữ liệu (Google Sheets / Sitemap ↔ Dashboard mới)

> Đối chiếu trực tiếp trên bản sao cơ sở dữ liệu thực tế `data/qns.db` sau khi chạy migration (`schema_migrations` v1) trên nhánh `rebuild-dashboard`.

| Nguồn / Tab gốc | Số dòng gốc | Bảng & Mục đích trên Dashboard | Số dòng sau chuyển đổi | Trạng thái khớp |
| --- | ---: | --- | ---: | --- |
| Sheet 1 → `Kế Toán` (vùng NVL & Chi phí) | 24 | `cost_items` (Sản phẩm & kho → Giá vốn và chi phí) | 24 | Khớp 100% |
| Sheet 1 → `Kế Toán` (vùng Giá vốn SP Pyjama) | 4 | `product_costs` (Sản phẩm & kho → Giá vốn và chi phí / Sản phẩm) | 4 | Khớp 100% |
| Sheet 1 → `telegram_bot_2` (Insight khách hàng) | 155 | `cskh_insights` (Chăm sóc khách hàng → Insight khách hàng) | 155 | Khớp 100% |
| Sheet 1 → `telegram_bot_2` (Kịch bản chốt đơn) | 183 | `cskh_scripts` (Chăm sóc khách hàng → Kịch bản chốt đơn) | 183 | Khớp 100% |
| Sheet 1 → `KOL` | 58 | `creators` (`creator_type='KOL'`, Marketing → Creator) | 58 | Khớp 100% |
| Sheet 1 → `KOC` | 107 | `creators` (`creator_type='KOC'`, Marketing → Creator) | 107 | Khớp 100% |
| Sheet 1 → `Mẫu Lookbook` | 2 | `lookbook_models` (Marketing → Lookbook và studio) | 2 | Khớp 100% |
| Sheet 1 → `Marketing` | 2 | `marketing_docs` (Marketing → Kế hoạch marketing) | 2 | Khớp 100% |
| Sheet 1 → `Homestay` | 40 | `studios` (Marketing → Lookbook và studio) | 40 | Khớp 100% |
| Sheet 1 → `Trả Job` | 11 dòng (12 link video) | `creator_jobs` (Marketing → Creator → tab Trả job video) | 12 | Đầy đủ 100% link |
| Sheet 1 → `forms.gle/A88SRxTZgwE8PWWD7` | 106 | `creator_sample_requests` (Marketing → Creator → tab Đăng ký nhận mẫu) | 106 | Khớp 100% |
| Sheet 2 → `Chi Tiết SP Pyjama` | 3 | `products` (`source='sheet'`) + `product_variants` (`6` biến thể) | 3 SP / 6 biến thể | Khớp 100% |
| Sitemap `quannguyens.com/sitemap.xml` | 3 | `products` (`source='website'`, nhãn *"Cần bổ sung chi tiết"*) | 3 | Khớp 100% |
| Sheet 2 → `Đơn Hàng` | 7 | `orders` (`7` đơn liên kết `customer_id`) | 7 | Khớp 100% |
| Sheet 2 → `Chi Tiết SP` | 8 | `order_items` (`8` dòng liên kết `product_id`) | 8 | Khớp 100% |
| Suy ra từ `orders` | 2 | `customers` (Bán hàng → Khách hàng) | 2 | Khớp 100% |
| Ghi chú tự sinh trùng lặp (`sheet1_sync`) | 5 | Đã xoá bỏ hoàn toàn (R5) | 0 | Đạt R5 |
| Dữ liệu thương hiệu, dự án, voucher, công việc | Seed gốc | `brand_items` (`5`), `projects` (`4`), `vouchers` (`1`), `tasks` (`1`), `notes` (`2`) | Đầy đủ | Đạt R1 |
