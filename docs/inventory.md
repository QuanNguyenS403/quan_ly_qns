# Kiểm kê hiện trạng hệ thống `quan_ly_qns` (Giai đoạn 0)

> Tài liệu này kiểm kê 100% các nguồn dữ liệu hiện có (2 Google Sheets, sitemap `quannguyens.com`, cơ sở dữ liệu SQLite `data/qns.db`), các API backend (`server/app.js`) và các màn hình giao diện (`src/components/*`), kèm ánh xạ đích **"Sẽ nằm ở mục nào"** trong kiến trúc mới 8 nhóm / 18 mục.
>
> **Ngày kiểm kê:** 19/12/2026 · **Nhánh thực hiện:** `rebuild-dashboard`

---

## 1. Tổng quan nguồn dữ liệu & hiện trạng DB (`data/qns.db`)

| Nguồn / Thành phần | Trạng thái hiện tại | Số lượng ghi nhận trong `data/qns.db` | Ghi chú kỹ thuật phát hiện khi kiểm kê |
| --- | --- | --- | --- |
| **Sheet 1** (`SHEET_ID_MAIN`) — QNS Master Setup & Dữ liệu tổng hợp | Đã đồng bộ (`2026-12-19 05:29:16`) | 9 tabs, tổng 695 dòng trong `dynamic_sheet_tabs` | Chưa có bảng chuẩn hóa riêng; bị đọc lại từ `rows_json` mỗi lần gọi `/api/master-data`; tồn tại 1 số lỗi cột trùng tên/lệch header (xem mục 2). |
| **Sheet 2** (`SHEET_ID_OPERATIONS`) — QNS Sản phẩm Pyjama & Đơn hàng | Đã đồng bộ (`2026-12-19 05:29:17`) | 3 tabs, tổng 18 dòng (`3` SP + `7` đơn + `8` dòng chi tiết SP) | Đã đổ vào `products`, `orders`, `order_items`, `customers`, nhưng thiếu FK, `upsertOrder` ghi đè sửa tay. |
| **Sitemap `quannguyens.com/sitemap.xml`** | Đã đồng bộ | 3 sản phẩm nguồn `website` (`mary-set`, `yellow-set`, `pink-set`) | Chưa có giá, tồn kho, mô tả; cần gắn nhãn *"cần bổ sung chi tiết"*. |
| **Ghi chú seed & đồng bộ (`notes_items`)** | Đang trộn lẫn | 9 dòng (`4` `system_seed`, `5` `sheet1_sync`) | `sheet1_sync` bị xóa/tạo lại mỗi lần sync gây trùng lặp; `system_seed` chứa định vị thương hiệu, quy trình VietQR/COD, voucher `QNS10`, checklist Sheet 1. |
| **Dữ liệu ngoài Sheet chưa có trên UI** | Chưa có trong repo | 0 dòng | Định vị & bản sắc thương hiệu (mới có 1 note ngắn), nội dung các kênh (Fanpage, IG, TikTok), tiến độ Website/Landing page/Shopify theme/Chatbot AI. |

---

## 2. Kiểm kê chi tiết 12 tab & từng cột của 2 Google Sheets

### 2.1. Sheet 1 — Master Setup & Dữ liệu tổng hợp (`1TnpncVKRa66Rjb_IFq_-W5yAWS-Lyvb8sQYBjHQCJec`)

#### Tab 1: `Kế Toán` (24 dòng trong `rows_json`)
> **Phát hiện quan trọng khi kiểm kê:** Tab này gộp 3 vùng dữ liệu ngang trên cùng bảng tính: (A–I) Bảng kê nguyên vật liệu/chi phí, (J) Ô `TẤT TOÁN`, (K–N) Bảng giá vốn từng bộ Pyjama. Do cột `"Số Lượng"` và `"Đơn Giá"` xuất hiện **2 lần** (cột D–E cho NVL và cột L–M cho SP Pyjama), parser cũ ghi `obj[h]` khiến cột L–M ghi đè mất số lượng & đơn giá của cột D–E! Ngoài ra có `Col_15`..`Col_28` trống (0 dữ liệu). Cần mapping theo chỉ số/vùng cột khi migrate & sync.

| STT cột | Tên cột trên Sheet | Số dòng có dữ liệu | Sẽ nằm ở mục nào (UI) | Bảng & cột đích (Schema mới) |
| --- | --- | --- | --- | --- |
| 1 | `Nguyên Vật Liệu` | 24 | Sản phẩm và kho → **Giá vốn và chi phí** | `cost_items.name` (phân loại `material` / `production` / `lookbook` / `ads` / `equipment` / `other`) |
| 2 | `Xưởng` | 24 | Sản phẩm và kho → **Giá vốn và chi phí** | `cost_items.supplier` |
| 3 | `Đơn vị` | 24 | Sản phẩm và kho → **Giá vốn và chi phí** | `cost_items.unit` |
| 4 | `Số Lượng` (vùng NVL, cột D) | *Đang bị cột L ghi đè* | Sản phẩm và kho → **Giá vốn và chi phí** | `cost_items.quantity` |
| 5 | `Đơn Giá` (vùng NVL, cột E) | *Đang bị cột M ghi đè* | Sản phẩm và kho → **Giá vốn và chi phí** | `cost_items.unit_price` (lưu số VNĐ) |
| 6 | `Thành Tiền` | 23 | Sản phẩm và kho → **Giá vốn và chi phí** | `cost_items.total_amount` (lưu số VNĐ) |
| 7 | `Đã Sử Dụng` | 2 | Sản phẩm và kho → **Giá vốn và chi phí** | `cost_items.used_note` |
| 8 | `Tồn Kho` | 7 | Sản phẩm và kho → **Giá vốn và chi phí** | `cost_items.stock_remaining` |
| 9 | `Ghi Chú` | 0 | Sản phẩm và kho → **Giá vốn và chi phí** | `cost_items.notes` |
| 10 | `TẤT TOÁN` | 1 (`35.623.644 đ`) | Sản phẩm và kho → **Giá vốn và chi phí** (thẻ tóm tắt) + Tổng quan | `app_settings` / `cost_settlements` (hoặc view tổng + giá trị đối chiếu từ Sheet) |
| 11 | `Sản Phẩm (Pyjama)` | 4 (`Galaxia (S)`, `Galaxia (M)`, `Feliz (S)`, `Feliz (M)`) | Sản phẩm và kho → **Giá vốn và chi phí** & **Sản phẩm** (tính lãi gộp) | `product_costs.product_id` + `product_costs.size` + `product_costs.variant_label` |
| 12 | `Số Lượng` (vùng SP, cột L) | 4 | Sản phẩm và kho → **Giá vốn và chi phí** | `product_costs.quantity` |
| 13 | `Đơn Giá` (vùng SP, cột M) | 4 | Sản phẩm và kho → **Giá vốn và chi phí** | `product_costs.unit_cost` (lưu số VNĐ) |
| 14 | `Tổng` | 4 | Sản phẩm và kho → **Giá vốn và chi phí** | `product_costs.total_cost` (lưu số VNĐ) |
| 15–28 | `Col_15` .. `Col_28` | 0 | Không hiển thị (bỏ qua cột trống sau khi kiểm tra rỗng) | Mapping khai báo bỏ qua cột rỗng |

#### Tab 2: `telegram_bot_2` (345 dòng trong `rows_json`: 3 dòng chỉ số + 2 dòng tiêu đề con + 155 dòng Khối 7 + 183 dòng Khối 8)
> **Phát hiện quan trọng:** Dòng 0 của tab là banner tiêu đề ghép nhiều ô nên các cột 5–9 trong `headers_json` bị đặt tên `Col_5`..`Col_9`, còn tiêu đề thật của Khối 7 nằm ở dòng index 4 (`Mã ID`...) và Khối 8 ở dòng index 161 (`Mã ID`...). Tên kỹ thuật `"telegram_bot_2"`, `"Khối 7"`, `"Khối 8"` sẽ bị loại bỏ hoàn toàn khỏi giao diện thường.

| Vùng / Cột | Tên cột thực tế trên Sheet | Số dòng có dữ liệu | Sẽ nằm ở mục nào (UI) | Bảng & cột đích (Schema mới) |
| --- | --- | --- | --- | --- |
| Vùng chỉ số (3 dòng đầu) | Banner + chỉ số tổng hợp bot | 3 | Không hiển thị dạng “bot2” ngoài giao diện; thời điểm sync hiện ở **Hệ thống → Nguồn và đồng bộ** | `sync_runs` / `sync_sources` (metadata đối chiếu) |
| **Vùng Insight** (155 dòng) — Cột 1 | `Mã ID` | 155 | Chăm sóc khách hàng → **Insight khách hàng** | `cskh_insights.external_key` |
| Vùng Insight — Cột 2 | `Phân Loại Insight` | 155 | Chăm sóc khách hàng → **Insight khách hàng** (bộ lọc phân loại) | `cskh_insights.category` |
| Vùng Insight — Cột 3 | `Chủ Đề Cốt Lõi` | 155 | Chăm sóc khách hàng → **Insight khách hàng** | `cskh_insights.topic` |
| Vùng Insight — Cột 4 | `Nội Dung Câu Hỏi / Băn Khoăn / Nỗi Đau Thực Tế` | 155 | Chăm sóc khách hàng → **Insight khách hàng** | `cskh_insights.pain_point` |
| Vùng Insight — Cột 5 (`Col_5`) | `Tâm Lý & Cảm Xúc Khách Hàng` | 155 | Chăm sóc khách hàng → **Insight khách hàng** | `cskh_insights.psychology` |
| Vùng Insight — Cột 6 (`Col_6`) | `Tần Suất Bắt Gặp` | 155 | Chăm sóc khách hàng → **Insight khách hàng** (bộ lọc tần suất) | `cskh_insights.frequency` |
| Vùng Insight — Cột 7 (`Col_7`) | `Nền Tảng Thu Thập` | 155 | Chăm sóc khách hàng → **Insight khách hàng** (bộ lọc nền tảng) | `cskh_insights.platform` |
| Vùng Insight — Cột 8 (`Col_8`) | `Mổ Xẻ Động Cơ Ẩn Sâu` | 155 | Chăm sóc khách hàng → **Insight khách hàng** | `cskh_insights.motivation` |
| Vùng Insight — Cột 9 (`Col_9`) | `Giải Pháp & Hướng Tư Vấn Cho Shop` | 155 | Chăm sóc khách hàng → **Insight khách hàng** | `cskh_insights.solution` |
| **Vùng Kịch bản** (183 dòng) — Cột 1 | `Mã ID` | 183 | Chăm sóc khách hàng → **Kịch bản chốt đơn** | `cskh_scripts.external_key` |
| Vùng Kịch bản — Cột 2 | `Phân Loại Kịch Bản` | 183 | Chăm sóc khách hàng → **Kịch bản chốt đơn** (bộ lọc phân loại) | `cskh_scripts.category` |
| Vùng Kịch bản — Cột 3 | `Tình Huống / Bối Cảnh Áp Dụng` | 183 | Chăm sóc khách hàng → **Kịch bản chốt đơn** | `cskh_scripts.situation` |
| Vùng Kịch bản — Cột 4 | `Câu Nói Kích Hoạt Của Khách` | 183 | Chăm sóc khách hàng → **Kịch bản chốt đơn** | `cskh_scripts.customer_trigger` |
| Vùng Kịch bản — Cột 5 (`Col_5`) | `Kịch Bản Tư Vấn & Chốt Đơn (Mẫu Copy Gửi Khách)` | 183 | Chăm sóc khách hàng → **Kịch bản chốt đơn** (nút sao chép) | `cskh_scripts.script_template` |
| Vùng Kịch bản — Cột 6 (`Col_6`) | `Đòn Bẩy Tâm Lý (Psychological Trigger)` | 183 | Chăm sóc khách hàng → **Kịch bản chốt đơn** | `cskh_scripts.psychological_trigger` |
| Vùng Kịch bản — Cột 7 (`Col_7`) | `Mẹo Chốt Đơn Thực Chiến Cho CSKH` | 183 | Chăm sóc khách hàng → **Kịch bản chốt đơn** | `cskh_scripts.closing_tip` |

#### Tab 3: `KOL` (58 dòng)
| STT cột | Tên cột trên Sheet | Số dòng có dữ liệu | Sẽ nằm ở mục nào (UI) | Bảng & cột đích (Schema mới) |
| --- | --- | --- | --- | --- |
| 1 | `STT` | 58 | Marketing và creator → **Creator** (tab KOL) | `creators.external_key` / `creators.sort_order` |
| 2 | `Tên Trong Danh Sách` | 58 | Marketing và creator → **Creator** | `creators.name` (`creator_type = 'KOL'`) |
| 3 | `Instagram` | 46 | Marketing và creator → **Creator** | `creators.instagram_url` |
| 4 | `Tiktok` | 58 | Marketing và creator → **Creator** | `creators.tiktok_url` |
| 5 | `Lĩnh Vực / Nội Dung` | 57 | Marketing và creator → **Creator** (bộ lọc ngành hàng) | `creators.niche` |
| 6 | `Ghi Chú` | 57 | Marketing và creator → **Creator** | `creators.notes` |
| 7–9 | `Col_7`..`Col_9` | 0 | Bỏ qua cột trống | Mapping bỏ qua cột rỗng |

#### Tab 4: `KOC` (107 dòng)
| STT cột | Tên cột trên Sheet | Số dòng có dữ liệu | Sẽ nằm ở mục nào (UI) | Bảng & cột đích (Schema mới) |
| --- | --- | --- | --- | --- |
| 1 | `STT` | 107 | Marketing và creator → **Creator** (tab KOC) | `creators.sort_order` |
| 2 | `Tên kênh` | 107 | Marketing và creator → **Creator** | `creators.name` (`creator_type = 'KOC'`) |
| 3 | `TikTok ID` | 107 | Marketing và creator → **Creator** | `creators.tiktok_id` (làm khóa liên kết creator ↔ form ↔ trả job) |
| 4 | `Link kênh TikTok` | 107 | Marketing và creator → **Creator** | `creators.tiktok_url` |
| 5 | `Followers` | 107 | Marketing và creator → **Creator** | `creators.followers_text` + `creators.followers_count` |
| 6 | `GMV 28 ngày (FastMoss)` | 106 | Marketing và creator → **Creator** | `creators.gmv_28d_text` + `creators.gmv_28d_value` |
| 7 | `Ngành hàng / Sản phẩm chính` | 106 | Marketing và creator → **Creator** (bộ lọc ngành hàng) | `creators.niche` |
| 8 | `Ghi chú` | 106 | Marketing và creator → **Creator** | `creators.notes` |

#### Tab 5: `Mẫu Lookbook` (2 dòng)
| STT cột | Tên cột trên Sheet | Số dòng có dữ liệu | Sẽ nằm ở mục nào (UI) | Bảng & cột đích (Schema mới) |
| --- | --- | --- | --- | --- |
| 1 | `STT` | 2 | Marketing và creator → **Lookbook và studio** | `lookbook_models.external_key` / `sort_order` |
| 2 | `Quản Lý` | 2 | Marketing và creator → **Lookbook và studio** | `lookbook_models.manager_name` |
| 3 | `Liên Hệ` | 1 (`0943395939`, cần chuẩn hóa số `0` đầu) | Marketing và creator → **Lookbook và studio** | `lookbook_models.contact` |
| 4 | `Chi Phí` | 2 | Marketing và creator → **Lookbook và studio** | `lookbook_models.cost_text` + `cost_amount` |
| 5 | `Sản Phẩm` (Link thư mục Drive) | 2 | Marketing và creator → **Lookbook và studio** | `lookbook_models.drive_url` |
| 6–8 | `Col_6`..`Col_8` | 0 | Bỏ qua cột trống | Mapping bỏ qua cột rỗng |

#### Tab 6: `Marketing` (2 dòng)
| STT cột | Tên cột trên Sheet | Số dòng có dữ liệu | Sẽ nằm ở mục nào (UI) | Bảng & cột đích (Schema mới) |
| --- | --- | --- | --- | --- |
| 1 | `Col_1` (Tên bản kế hoạch: `Bản Gốc (Linh)`, `Bản Chỉnh Sửa (Quân)`) | 2 | Marketing và creator → **Kế hoạch marketing** | `marketing_docs.title`, `marketing_docs.owner_name` |
| 2 | `Link` | 2 | Marketing và creator → **Kế hoạch marketing** | `marketing_docs.url` |

#### Tab 7: `Homestay` (40 dòng)
| STT cột | Tên cột trên Sheet | Số dòng có dữ liệu | Sẽ nằm ở mục nào (UI) | Bảng & cột đích (Schema mới) |
| --- | --- | --- | --- | --- |
| 1 | `Tên Homestay` | 40 | Marketing và creator → **Lookbook và studio** | `studios.name` |
| 2 | `Địa Chỉ` | 40 | Marketing và creator → **Lookbook và studio** (bộ lọc khu vực) | `studios.address`, `studios.area` |
| 3 | `Số Điện Thoại` | 40 | Marketing và creator → **Lookbook và studio** | `studios.phone` |
| 4 | `Chi Phí` | 40 | Marketing và creator → **Lookbook và studio** (bộ lọc giá) | `studios.price_text`, `studios.price_min` |
| 5 | `Link Threads` | 40 | Marketing và creator → **Lookbook và studio** | `studios.threads_url` |
| 6 | `Link Instagram` | 7 | Marketing và creator → **Lookbook và studio** | `studios.instagram_url` |
| 7 | `Mô Tả` | 40 | Marketing và creator → **Lookbook và studio** | `studios.description` |
| 8 | `Đã Đi` | 0 | Marketing và creator → **Lookbook và studio** (đánh dấu đã đi + phản hồi) | `studios.visited` + `studios.feedback` |

#### Tab 8: `Trả Job` (11 dòng: 5 creator chính + 6 dòng link bổ sung kế tiếp thuộc các creator đó)
> **Phát hiện quan trọng:** Các dòng chỉ có `Link Tiktok` (dòng 3, 5, 6, 7, 9, 10) là các video bổ sung của creator ngay phía trên (Nguyễn Hảo, Phan Thị Huệ, Hà Hảo An). Khi migrate sang `creator_jobs`, phải kế thừa `creator_id` và `product_id` từ dòng chính liền trước, không tạo creator mồ côi.

| STT cột | Tên cột trên Sheet | Số dòng có dữ liệu | Sẽ nằm ở mục nào (UI) | Bảng & cột đích (Schema mới) |
| --- | --- | --- | --- | --- |
| 1 | `Họ và Tên` | 5 | Marketing và creator → **Creator** (tab Trả job & hồ sơ creator) | `creators.name` + `creator_jobs.creator_id` |
| 2 | `Loại Sản Phẩm` | 5 | Marketing và creator → **Creator** (liên kết sản phẩm) | `creator_jobs.product_id` + `creator_jobs.product_name_raw` |
| 3 | `Địa Chỉ` | 4 | Marketing và creator → **Creator** (hồ sơ creator) | `creators.address` |
| 4 | `Số Điện Thoại` | 5 | Marketing và creator → **Creator** (chuẩn hóa `0` đầu để liên kết) | `creators.phone` |
| 5 | `Facebook` | 1 | Marketing và creator → **Creator** (hồ sơ creator) | `creators.facebook_url` |
| 6 | `Link Fb` | 1 | Marketing và creator → **Creator** (tab Trả job) | `creator_jobs.video_url` (`platform = 'facebook'`) |
| 7 | `Instagram` | 0 | Marketing và creator → **Creator** (hồ sơ creator) | `creators.instagram_url` |
| 8 | `Link ig` | 0 | Marketing và creator → **Creator** (tab Trả job) | `creator_jobs.video_url` (`platform = 'instagram'`) |
| 9 | `Tiktok` | 5 | Marketing và creator → **Creator** (khóa ghép `tiktok_id`) | `creators.tiktok_id` |
| 10 | `Link Tiktok` | 11 | Marketing và creator → **Creator** (tab Trả job) | `creator_jobs.video_url` (`platform = 'tiktok'`) |
| 11–29 | `Col_11`..`Col_29` | 0 | Bỏ qua cột trống | Mapping bỏ qua cột rỗng |

#### Tab 9: `https://forms.gle/A88SRxTZgwE8PWWD7` (106 dòng)
| STT cột | Tên cột trên Sheet | Số dòng có dữ liệu | Sẽ nằm ở mục nào (UI) | Bảng & cột đích (Schema mới) |
| --- | --- | --- | --- | --- |
| 1 | `Dấu thời gian` | 106 | Marketing và creator → **Creator** (tab Đăng ký nhận mẫu) | `creator_sample_requests.submitted_at` |
| 2 | `ID Tikotk của bạn` *(lỗi chính tả gốc trên Form)* | 106 | Marketing và creator → **Creator** | `creators.tiktok_id` + `creator_sample_requests.tiktok_id` |
| 3 | `Link kênh TikTok của bạn` | 106 | Marketing và creator → **Creator** | `creators.tiktok_url` + `creator_sample_requests.tiktok_url` |
| 4 | `Số điện thoại Zalo ( mở công khai )` | 106 | Marketing và creator → **Creator** | `creators.phone` + `creator_sample_requests.zalo_phone` |
| 5 | `GMV 30 ngày gần nhất ( ví dụ: 30.000.000) kèm ảnh minh chứng ở dưới` | 106 | Marketing và creator → **Creator** | `creator_sample_requests.gmv_30d` |
| 6 | `Ảnh minh chứng GMV` | 106 | Marketing và creator → **Creator** | `creator_sample_requests.gmv_proof_url` |
| 7 | `Bạn có thể Reup qua Meta ( Facebook or IG or Thread) không?\nSẼ ĐƯỢC ƯU TIÊN NHẬN MẪU` | 106 | Marketing và creator → **Creator** | `creator_sample_requests.can_reup_meta` |
| 8 | `Chọn sản phẩm trải nghiệm ( có thể chọn 1 trong 2 hoặc cả 2 )` | 106 | Marketing và creator → **Creator** (liên kết sản phẩm) | `creator_sample_requests.product_id` + `product_choice` |
| 9 | `Content của kênh bạn ?` | 106 | Marketing và creator → **Creator** | `creator_sample_requests.channel_content` |
| 10 | `Bạn sẽ sử dụng content nào đối với sản phẩm pyjama của QuanNguyenS? ( brief qua ý tưởng content ở mục khác )` | 106 | Marketing và creator → **Creator** | `creator_sample_requests.content_idea` |
| 11 | `Họ và tên` | 91 | Marketing và creator → **Creator** | `creators.name` + `creator_sample_requests.full_name` |
| 12–21 | `Cột 10`, `Cột 11`, `Cột 12`, `Cột 10` (trùng), `Col_16`..`Col_21` | 0 | Bỏ qua cột trống | Mapping bỏ qua cột rỗng |

---

### 2.2. Sheet 2 — Sản phẩm Pyjama & Đơn hàng (`1nHKbTYU2woXvBaf5m5B7w4N4DO7MLACp0gyb32BQyPg`)

#### Tab 10: `Chi Tiết SP Pyjama` (3 dòng)
| STT cột | Tên cột trên Sheet | Số dòng có dữ liệu | Sẽ nằm ở mục nào (UI) | Bảng & cột đích (Schema mới) |
| --- | --- | --- | --- | --- |
| 1 | `Mã SP` | 3 | Sản phẩm và kho → **Sản phẩm** | `products.id` |
| 2 | `Tên Bộ Pyjama` | 3 | Sản phẩm và kho → **Sản phẩm** | `products.name` |
| 3 | `Phụ Đề / Phong Cách` | 3 | Sản phẩm và kho → **Sản phẩm** | `products.subtitle` |
| 4 | `Bộ Sưu Tập` | 3 | Sản phẩm và kho → **Sản phẩm** | `products.collection` |
| 5 | `Giá Bán (VNĐ)` | 3 | Sản phẩm và kho → **Sản phẩm** | `products.price` |
| 6 | `Giá Gốc (VNĐ)` | 0 | Sản phẩm và kho → **Sản phẩm** | `products.original_price` |
| 7 | `Giảm Giá (%)` | 3 | Sản phẩm và kho → **Sản phẩm** | `products.discount_percent` |
| 8 | `Màu Sắc & Họa Tiết` | 3 | Sản phẩm và kho → **Sản phẩm** | `products.color_pattern` + `product_variants.color` |
| 9 | `Kích Cỡ Khả Dụng` | 3 | Sản phẩm và kho → **Sản phẩm** | `products.sizes` + `product_variants.size` |
| 10 | `Tồn Kho Chi Tiết` | 3 (`Đỏ (Size S): 50 \| Đỏ (Size M): 50`) | Sản phẩm và kho → **Sản phẩm** (tồn theo màu & size) | Parse sang `product_variants` (`product_id`, `color`, `size`, `stock`) + giữ `products.stock_detail` |
| 11 | `Tổng Tồn Kho` | 3 | Sản phẩm và kho → **Sản phẩm** | `products.total_stock` (và đối chiếu tổng `product_variants.stock`) |
| 12 | `Chất Liệu Vải` | 3 | Sản phẩm và kho → **Sản phẩm** | `products.fabric` |
| 13 | `Định Lượng GSM & Tiêu Chuẩn` | 3 | Sản phẩm và kho → **Sản phẩm** | `products.gsm_standard` |
| 14 | `Bản Mệnh Ngũ Hành` | 3 | Sản phẩm và kho → **Sản phẩm** | `products.feng_shui` |
| 15 | `Đánh Giá (Sao)` | 3 | Sản phẩm và kho → **Sản phẩm** | `products.rating` |
| 16 | `Số Lượng Đánh Giá` | 3 | Sản phẩm và kho → **Sản phẩm** | `products.review_count` |
| 17 | `Link Chi Tiết Website` | 3 | Sản phẩm và kho → **Sản phẩm** | `products.website_url` + `products.slug` |

#### Tab 11: `Đơn Hàng` (7 dòng)
| STT cột | Tên cột trên Sheet | Số dòng có dữ liệu | Sẽ nằm ở mục nào (UI) | Bảng & cột đích (Schema mới) |
| --- | --- | --- | --- | --- |
| 1 | `Mã Đơn` | 7 | Bán hàng → **Đơn hàng** | `orders.order_code` |
| 2 | `Ngày Đặt` | 7 | Bán hàng → **Đơn hàng** | `orders.order_date` |
| 3 | `Giờ Đặt` | 7 | Bán hàng → **Đơn hàng** | `orders.order_time` |
| 4 | `Tên Khách` | 7 | Bán hàng → **Đơn hàng** & **Khách hàng** | `orders.customer_name`, `orders.customer_id` → `customers.name` |
| 5 | `Số Điện Thoại` | 7 | Bán hàng → **Đơn hàng** & **Khách hàng** | `orders.phone`, chuẩn hóa sang `customers.phone` |
| 6 | `Email` | 7 | Bán hàng → **Đơn hàng** & **Khách hàng** | `orders.email`, `customers.email` |
| 7 | `Địa Chỉ` | 7 | Bán hàng → **Đơn hàng** | `orders.address` |
| 8 | `Phường/Xã` | 7 | Bán hàng → **Đơn hàng** | `orders.ward` |
| 9 | `Quận/Huyện` | 4 | Bán hàng → **Đơn hàng** | `orders.district` |
| 10 | `Tỉnh/TP` | 7 | Bán hàng → **Đơn hàng** & **Khách hàng** | `orders.province`, `customers.province` |
| 11 | `Địa Chỉ Đầy Đủ` | 7 | Bán hàng → **Đơn hàng** & **Khách hàng** | `orders.full_address`, `customers.full_address` |
| 12 | `Tên Sản Phẩm` | 7 | Bán hàng → **Đơn hàng** | `orders.products_summary` (hiển thị nhanh; liên kết thật qua `order_items`) |
| 13 | `Biến Thể` | 7 | Bán hàng → **Đơn hàng** | `orders.variants_summary` |
| 14 | `Số Lượng` | 7 | Bán hàng → **Đơn hàng** | `orders.quantities_summary` |
| 15 | `Tạm Tính` | 7 | Bán hàng → **Đơn hàng** | `orders.subtotal` |
| 16 | `Phí Ship` | 7 | Bán hàng → **Đơn hàng** | `orders.shipping_fee` |
| 17 | `Giảm Giá` | 7 | Bán hàng → **Đơn hàng** | `orders.discount_amount` |
| 18 | `Mã Voucher` | 1 (`QNS10`) | Bán hàng → **Đơn hàng** & **Voucher và chính sách** | `orders.voucher_code` → liên kết `vouchers.code` |
| 19 | `Tổng Cộng` | 7 | Bán hàng → **Đơn hàng** & **Tổng quan** | `orders.total_amount` |
| 20 | `Phương Thức TT` | 7 | Bán hàng → **Đơn hàng** | `orders.payment_method` |
| 21 | `Trạng Thái TT` | 7 | Bán hàng → **Đơn hàng** | `orders.payment_status` (bảo vệ bằng cờ sửa tay) |
| 22 | `Ghi Chú` | 4 | Bán hàng → **Đơn hàng** | `orders.notes` (bảo vệ bằng cờ sửa tay) |
| 23 | `Trạng Thái ĐH` | 7 | Bán hàng → **Đơn hàng** | `orders.order_status` (bảo vệ bằng cờ sửa tay) |
| 24 | `Nguồn` | 7 | Bán hàng → **Đơn hàng** | `orders.source` |
| 25 | `Mã Vận Đơn` | 0 | Bán hàng → **Đơn hàng** | `orders.tracking_code` (bảo vệ bằng cờ sửa tay) |
| 26 | `Đơn Vị Vận Chuyển` | 7 | Bán hàng → **Đơn hàng** | `orders.carrier` (bảo vệ bằng cờ sửa tay) |

#### Tab 12: `Chi Tiết SP` (8 dòng)
| STT cột | Tên cột trên Sheet | Số dòng có dữ liệu | Sẽ nằm ở mục nào (UI) | Bảng & cột đích (Schema mới) |
| --- | --- | --- | --- | --- |
| 1 | `Mã Đơn` | 8 | Bán hàng → **Đơn hàng** (ngăn chi tiết) | `order_items.order_code` (FK → `orders.order_code`) |
| 2 | `Ngày Đặt` | 8 | Bán hàng → **Đơn hàng** | `order_items.order_date` |
| 3 | `Tên Khách` | 8 | Bán hàng → **Đơn hàng** | `order_items.customer_name` |
| 4 | `Tên Sản Phẩm` | 8 | Bán hàng → **Đơn hàng** → bấm sang **Sản phẩm** | `order_items.product_name` + ánh xạ `order_items.product_id` → `products.id` |
| 5 | `Màu Sắc` | 8 | Bán hàng → **Đơn hàng** & **Sản phẩm** | `order_items.color` + ánh xạ `variant_id` |
| 6 | `Size` | 8 | Bán hàng → **Đơn hàng** & **Sản phẩm** | `order_items.size` + ánh xạ `variant_id` |
| 7 | `Số Lượng` | 8 | Bán hàng → **Đơn hàng** & **Tổng quan** | `order_items.quantity` |
| 8 | `Đơn Giá` | 8 | Bán hàng → **Đơn hàng** | `order_items.unit_price` |
| 9 | `Thành Tiền` | 8 | Bán hàng → **Đơn hàng** & **Sản phẩm** | `order_items.line_total` |

---

## 3. Kiểm kê các bảng SQLite hiện có (`data/qns.db`)

| Bảng hiện có | Số dòng | Các cột hiện tại | Sẽ nằm ở mục nào / Kế hoạch Migration |
| --- | --- | --- | --- |
| `users` | 2 | `id`, `email`, `name`, `role`, `password_hash`, `created_at`, `last_login_at` | **Hệ thống → Người dùng và bảo mật**. Hỗ trợ 3 vai trò (`admin`, `staff`, `viewer`). Bỏ hiển thị giả vai trò admin cho email cụ thể trong `SettingsTab.jsx`. |
| `sessions` | 5 | `token_hash`, `user_id`, `expires_at`, `created_at` | **Bảo mật nội bộ**. Giữ nguyên, bổ sung dọn phiên hết hạn định kỳ và xóa phiên khi đổi mật khẩu. |
| `products` | 6 (`3` sheet + `3` website) | `id`, `slug`, `name`, `subtitle`, `collection`, `price`, `original_price`, `discount_percent`, `color_pattern`, `sizes`, `stock_detail`, `total_stock`, `fabric`, `gsm_standard`, `feng_shui`, `rating`, `review_count`, `website_url`, `status`, `source`, `updated_at` | **Sản phẩm và kho → Sản phẩm**. Bổ sung `external_key`, tách tồn kho theo màu/size sang `product_variants`, liên kết với `product_costs` để tính lãi gộp qua SQL view. |
| `orders` | 7 | `order_code`, `order_date`, `order_time`, `customer_name`, `phone`, `email`, `address`, `ward`, `district`, `province`, `full_address`, `products_summary`, `variants_summary`, `quantities_summary`, `subtotal`, `shipping_fee`, `discount_amount`, `voucher_code`, `total_amount`, `payment_method`, `payment_status`, `notes`, `order_status`, `source`, `tracking_code`, `carrier`, `updated_at` | **Bán hàng → Đơn hàng**. Bổ sung `customer_id` (FK → `customers`), `external_key`, `manual_overrides_json` (cờ các trường sửa tay). Liên kết `voucher_code` → `vouchers`. |
| `order_items` | 8 | `id`, `order_code`, `order_date`, `customer_name`, `product_name`, `color`, `size`, `quantity`, `unit_price`, `line_total` | **Bán hàng → Đơn hàng** (chi tiết). Bổ sung FK `order_code` → `orders`, `product_id` → `products`, `variant_id` → `product_variants`. |
| `customers` | 2 | `id`, `customer_key`, `name`, `phone`, `email`, `province`, `full_address`, `total_orders`, `total_spent`, `last_order_date`, `tags`, `notes`, `updated_at` | **Bán hàng → Khách hàng**. Chuẩn hóa `customer_key` (theo SĐT chuẩn hóa hoặc email), giữ `tags`/`notes` khi dựng lại, hỗ trợ gộp khách trùng, tính tổng đơn/chi tiêu bằng SQL view. |
| `notes_items` | 9 | `id`, `category`, `title`, `content`, `status`, `priority`, `tags`, `source`, `created_at`, `updated_at` | **Tách dứt điểm:** Xóa 5 bản ghi `source = 'sheet1_sync'` (vì dữ liệu đã có bảng gốc riêng). Di chuyển note `brand` sang `brand_items` (**Thương hiệu**); note `marketing` (QNS10 & ship) + `operations` (VietQR/COD) sang `vouchers` & chính sách (**Voucher và chính sách**); note `tech_api` (setup Sheet 1) & các việc hành động sang `tasks` (**Checklist và ghi chú**); ghi chú tự do giữ ở `notes`. |
| `sheet_sources` | 2 | `id`, `spreadsheet_id`, `name`, `url`, `auth_mode`, `last_synced_at`, `last_status`, `last_message`, `row_count`, `auto_sync_enabled` | **Hệ thống → Nguồn và đồng bộ**. Mở rộng thành `sync_sources` (bao gồm cả nguồn sitemap `quannguyens.com`). |
| `dynamic_sheet_tabs` | 12 | `id`, `spreadsheet_id`, `sheet_name`, `headers_json`, `rows_json`, `row_count`, `synced_at` | **Chỉ lưu bản thô để đối chiếu ở Hệ thống**; giao diện nghiệp vụ không còn đọc trực tiếp từ bảng này. |
| `sync_logs` | 43 | `id`, `source_type`, `target`, `status`, `details`, `records_affected`, `created_at` | **Hệ thống → Nguồn và đồng bộ**. Nâng cấp/bổ sung `sync_runs` & `sync_mappings` để lưu chi tiết thêm/sửa/bỏ qua/xung đột/độ phủ cột. |
| `app_settings` | 1 (`webhook_api_key`) | `key`, `value`, `updated_at` | **Hệ thống → API và khoá** (chỉ admin). Chuyển `webhook_api_key` từ plaintext sang bảng `api_keys` lưu dạng băm + hiển thị 1 lần khi tạo, hỗ trợ nhiều hệ thống gọi. |

---

## 4. Kiểm kê toàn bộ API Endpoints hiện có (`server/app.js`)

| Method & Path | Quyền hiện tại | Chức năng hiện tại | Vấn đề tồn đọng & Hướng xử lý ở kiến trúc mới |
| --- | --- | --- | --- |
| `GET /api/health` | Công khai | Kiểm tra server sống | Giữ nguyên công khai theo R2. |
| `POST /api/auth/login` | Công khai | Đăng nhập, cấp cookie `qns_session` | Thêm rate limit (5 lần sai / 15 phút theo IP + email), thông báo lỗi chung. |
| `POST /api/auth/logout` | Công khai | Xóa session hiện tại | Giữ nguyên + kiểm tra CSRF/Origin. |
| `GET /api/auth/me` | Công khai (trả 401 nếu chưa login) | Lấy thông tin user đang đăng nhập | Giữ nguyên. |
| `POST /api/auth/change-password` | `requireAuth` | Đổi mật khẩu user hiện tại | Nâng tối thiểu 10 ký tự; đổi mật khẩu thì thu hồi các phiên thiết bị khác; ghi `audit_log`. |
| `GET /api/users` | `requireAuth` + `requireAdmin` | Danh sách user | **Hệ thống → Người dùng và bảo mật**. Giữ chỉ admin. |
| `POST /api/users` | `requireAuth` + `requireAdmin` | Tạo user (`admin`/`staff`) | Hỗ trợ thêm `viewer`, tối thiểu 10 ký tự mật khẩu, ghi `audit_log`. |
| `DELETE /api/users/:id` | `requireAuth` + `requireAdmin` | Xóa user | Giữ + ghi `audit_log` + hỗ trợ đổi vai trò/khóa user. |
| `POST /api/sync/webhook` | Khoá `x-api-key` / `Bearer` | Nhận push `order`, `product`, `note` | So sánh hash bằng `crypto.timingSafeEqual`, rate limit, `Idempotency-Key`, mở rộng `type` (`order_items`, `customer`, `task`, `creator`, `cost_item`, `cskh_script`, `cskh_insight`, `content_item`), validate schema. |
| `GET /api/dashboard/summary` | `requireAuth` | KPI, biểu đồ, top SP, `sheetSources`, `recentLogs` | Tách rõ doanh thu đã thanh toán vs dự kiến; thêm bộ lọc kỳ, khối “Cần xử lý ngay”, lãi gộp; ẩn `sheetSources`/`recentLogs` chi tiết khỏi `staff`/`viewer` (chỉ trả cảnh báo đồng bộ thân thiện). |
| `GET /api/products` | `requireAuth` | Trả toàn bộ `products` | Thêm phân trang/lọc/sắp xếp server, trả kèm biến thể tồn kho, số đã bán, doanh thu, giá vốn, lãi gộp. |
| `POST /api/products` | `requireAuth` | Thêm/cập nhật sản phẩm | Chặn `viewer`; ghi `audit_log`. |
| `PUT /api/products/:id` | `requireAuth` | Sửa sản phẩm | Chặn `viewer`; ghi `audit_log`. |
| `DELETE /api/products/:id` | `requireAuth` | Xóa sản phẩm | **Lỗ hổng:** hiện nhân viên (`staff`) xóa được → giới hạn chỉ `admin` + ghi `audit_log`. |
| `GET /api/orders` | `requireAuth` | Trả toàn bộ `orders`, lọc ở JS | Chuyển sang phân trang SQL (`page`, `pageSize`, `status`, `paymentStatus`, `from`, `to`, `province`, `voucher`, `source`, `hasTracking`, `q`, `sort`). |
| `GET /api/orders/:orderCode` | `requireAuth` | Chi tiết đơn + `order_items` | Trả thêm thông tin khách hàng (`customer_id`), sản phẩm liên kết (`product_id`), `audit_log` của đơn. |
| `PATCH /api/orders/:orderCode` | `requireAuth` | Sửa trạng thái, thanh toán, vận đơn, ghi chú | Đánh dấu trường đã sửa tay vào `manual_overrides_json` để không bị Sheet ghi đè; ghi `audit_log`; chặn `viewer`. |
| `GET /api/customers` | `requireAuth` | Trả toàn bộ `customers` | Thêm phân trang/lọc/sắp xếp server + endpoint chi tiết `GET /api/customers/:id` kèm danh sách đơn + gộp khách trùng. |
| `PATCH /api/customers/:id` | `requireAuth` | Sửa `tags`, `notes` | Đánh dấu sửa tay, ghi `audit_log`, chặn `viewer`. |
| `GET /api/notes` | `requireAuth` | Trả toàn bộ `notes_items` | Tách thành `/api/tasks` (Checklist) và `/api/notes` (Ghi chú tự do). |
| `POST /api/notes` | `requireAuth` | Tạo note | Chặn `viewer`; ghi `audit_log`. |
| `PATCH /api/notes/:id` | `requireAuth` | Sửa note | Chặn `viewer`; ghi `audit_log`. |
| `DELETE /api/notes/:id` | `requireAuth` | Xóa note | Chặn `viewer`; ghi `audit_log`. |
| `GET /api/master-data` | `requireAuth` | Đọc `dynamic_sheet_tabs` rồi parse runtime | **Bỏ dần/thay bằng API chuẩn hóa theo từng mục:** `/api/costs`, `/api/creators`, `/api/lookbook-models`, `/api/studios`, `/api/marketing-docs`, `/api/cskh/scripts`, `/api/cskh/insights`, `/api/vouchers`, `/api/brand`, `/api/content`, `/api/projects`, `/api/search` (tìm kiếm toàn cục). |
| `GET /api/sheets/tabs` | `requireAuth` | Trả toàn bộ dữ liệu thô `dynamic_sheet_tabs` | **Lỗ hổng R9:** chuyển sang `requireAdmin` (**Hệ thống → Nguồn và đồng bộ**). |
| `POST /api/sheets/sources` | `requireAuth` | Thêm nguồn Google Sheet | Giới hạn `requireAdmin`. |
| `DELETE /api/sheets/sources/:spreadsheetId` | `requireAuth` + `requireAdmin` | Xóa nguồn Google Sheet | Giữ `requireAdmin` + ghi `audit_log`. |
| `GET /api/sync/status` | `requireAuth` | Trả `sources`, `logs`, **`webhookKey` plaintext** | **Lỗ hổng R4/R9 nghiêm trọng:** `staff` đọc được `webhookKey` → giới hạn `requireAdmin`, không trả plaintext key (chỉ metadata key băm ở `/api/api-keys`). |
| `POST /api/sync/sheets` | `requireAuth` | Chạy đồng bộ Google Sheets | Giới hạn `requireAdmin` (hoặc tùy chỉnh theo quyền hệ thống). |
| `POST /api/sync/website` | `requireAuth` | Quét sitemap `quannguyens.com` | Giới hạn `requireAdmin`. |
| `POST /api/sync/upload-xlsx` | `requireAuth` | Nạp file `.xlsx` | Giới hạn `requireAdmin`, kiểm tra định dạng/kích thước file (15MB chỉ cho route này). |
| `POST /api/sync/regenerate-key` | `requireAuth` + `requireAdmin` | Đổi webhook key | Chuyển sang quản lý nhiều API key trong `/api/api-keys`. |

---

## 5. Kiểm kê màn hình hiện có (`src/components/*`) → Kiến trúc 8 nhóm / 18 mục mới

| Component hiện tại | Tên hiển thị cũ | Dữ liệu đang chứa | Đích mới (Nhóm → Mục) | Thay đổi bắt buộc |
| --- | --- | --- | --- | --- |
| `LoginView.jsx` | Đăng nhập hệ thống | Form đăng nhập email + mật khẩu | **Cổng đăng nhập** (ngoài 8 nhóm) | Bỏ placeholder email admin cố định nếu lộ thông tin, hỗ trợ redirect lại đúng URL trước khi hết phiên. |
| `App.jsx` | Shell 8 tab (dùng state `activeTab`, `loadAllData`) | Điều hướng state, nút Đồng bộ | **Layout chung + React Router** (8 nhóm thu gọn được, Ctrl+K tìm kiếm toàn cục, trạng thái đồng bộ thanh trên, breadcrumb) | Có URL cho từng trang/bộ lọc/bản ghi, phân trang server, auto-refresh khi có dữ liệu mới. |
| `OverviewTab.jsx` | Tổng quan | KPI, biểu đồ doanh thu, top SP, đơn gần nhất, banner sync | Tổng quan → **Tổng quan** | Thêm khối “Cần xử lý ngay” (chờ TT, chưa vận đơn, dưới ngưỡng tồn, việc quá hạn, sync lỗi), lọc kỳ, tách doanh thu đã TT vs dự kiến, thêm lãi gộp. |
| `OrdersTab.jsx` | Đơn hàng | Bảng đơn, modal chi tiết + sửa | Bán hàng → **Đơn hàng** (`/don-hang`, `/don-hang/:code`) | Thay modal bằng ngăn chi tiết bên phải, bỏ mã Anh (`CONFIRMED` → `Đã xác nhận`), bấm sang Khách hàng & Sản phẩm, lịch sử sửa, đủ bộ lọc & phân trang server. |
| `CustomersTab.jsx` | Khách hàng CRM | Bảng khách, sửa tag/notes | Bán hàng → **Khách hàng** (`/khach-hang`, `/khach-hang/:id`) | Thêm hồ sơ chi tiết có mọi đơn của khách, bộ lọc theo chi tiêu/khách quen/lâu chưa mua, gộp khách trùng. |
| *(Chưa có màn hình riêng)* | Nằm trong `NotesTab` (note #3, #4) | Voucher `QNS10`, phí ship, quy trình VietQR & COD | Bán hàng → **Voucher và chính sách** | Đếm lượt dùng thật từ `orders.voucher_code`, bấm sang các đơn đã dùng mã. |
| `ProductsTab.jsx` | Sản phẩm Pyjama | Thẻ SP, modal sửa/thêm | Sản phẩm và kho → **Sản phẩm** (`/san-pham`, `/san-pham/:id`) | Bảng/thẻ chuẩn, tồn theo màu & size, cảnh báo tồn thấp, hiển thị đã bán/doanh thu/giá vốn/lãi gộp, nhãn “cần bổ sung chi tiết” cho SP sitemap. |
| `MasterOpsTab.jsx` (`accounting`) | Vận hành & CSKH → Kế Toán & Giá Vốn | Tổng tất toán, giá vốn 4 SP, 24 dòng NVL/chi phí | Sản phẩm và kho → **Giá vốn và chi phí** | Bảng riêng có lọc loại chi phí/xưởng, sửa dòng, nối giá vốn với sản phẩm để tính lãi gộp. |
| `MasterOpsTab.jsx` (`creators`) | Vận hành & CSKH → KOL / KOC / Form / Trả Job | 58 KOL, 107 KOC, 106 Form, 11 Trả Job | Marketing và creator → **Creator** | 4 tab con nhưng hồ sơ creator gom mẫu đã nhận + video trả job + link kênh; lọc trạng thái, ngành hàng; sửa trạng thái/ghi chú. |
| `MasterOpsTab.jsx` (`studio` phần Lookbook & Homestay) | Vận hành & CSKH → Homestay & Lookbook | 2 Mẫu Lookbook, 40 Homestay/Studio | Marketing và creator → **Lookbook và studio** | Thêm lọc đã đi/chưa/khu vực/giá, đánh dấu đã đi, ghi phản hồi sau buổi chụp. |
| `MasterOpsTab.jsx` (`studio` phần Marketing links) | Vận hành & CSKH → Tài liệu Marketing Plans | 2 link Sheet Marketing (`Linh`, `Quân`) | Marketing và creator → **Kế hoạch marketing** | Quản lý tài liệu plan, người phụ trách, ngày cập nhật, thêm mới tài liệu. |
| `MasterOpsTab.jsx` (`bot2` → `scripts`) | Vận hành & CSKH → Bot2 / Khối 8 | 183 kịch bản chốt đơn | Chăm sóc khách hàng → **Kịch bản chốt đơn** | Bỏ chữ `bot2` và `Khối 8`. Thẻ có nút sao chép, sửa kịch bản, đánh dấu hiệu quả. |
| `MasterOpsTab.jsx` (`bot2` → `insights`) | Vận hành & CSKH → Bot2 / Khối 7 | 155 insight khách hàng | Chăm sóc khách hàng → **Insight khách hàng** | Bỏ chữ `bot2` và `Khối 7`. Bấm từ insight sang kịch bản liên quan. |
| *(Chưa có màn hình riêng)* | Nằm trong `NotesTab` (note #1) | Định vị QNS ngắn | Thương hiệu và website → **Thương hiệu** | Bản gốc duy nhất: định vị, tagline, tuyên ngôn, đối tượng khách, bảng màu, chất liệu & tiêu chuẩn. |
| *(Chưa có)* | Chưa có | Chưa có dữ liệu trong repo | Thương hiệu và website → **Nội dung và kênh** | Quản lý bài đăng/sắp đăng Fanpage, Instagram, TikTok, caption đợt mới, gắn sản phẩm. |
| *(Chưa có)* | Chưa có | Chưa có dữ liệu trong repo | Thương hiệu và website → **Website và dự án** | Landing page, tiến độ chuyển Shopify theme, chatbot AI, kênh TikTok; đẩy việc còn lại sang Checklist. |
| `NotesTab.jsx` | Ghi chú & Setup | Trộn seed, `sheet1_sync`, checklist, ghi chú tay | Công việc → **Checklist và ghi chú** | Bỏ `sheet1_sync`; tách rõ Checklist (cần làm/đang làm/xong, kéo thả, gắn vào đơn/SP/creator) và Ghi chú tự do. |
| `SyncSheetsTab.jsx` | Đồng bộ & API | Nguồn Sheet, Upload xlsx, Webhook key, Dynamic Explorer, Sync logs | Hệ thống (chỉ admin) → **Nguồn và đồng bộ** + **API và khoá** | Tách 2 màn hình rõ ràng, chỉ admin vào được, thêm báo cáo độ phủ cột/tab lạ. |
| `SettingsTab.jsx` | Tài khoản & Bảo mật | Đổi mật khẩu, danh sách user | Hệ thống (chỉ admin) → **Người dùng và bảo mật** | Thêm vai trò `viewer`, nhật ký hành động (`audit_log`), bỏ hardcode email hiển thị `admin` trong UI. |

---

## 6. Kiểm kê tệp cấu hình & bảo mật repo

| Tệp | Phát hiện cần xử lý ở Giai đoạn 5 (Bảo mật) |
| --- | --- |
| `.env.example` (dòng 8–9, 13) | Chứa `ADMIN_EMAIL`, `ADMIN_PASSWORD` thật và `QNS_WEBHOOK_API_KEY` mẫu → phải thay toàn bộ bằng placeholder an toàn. |
| `README.md` (dòng 34–35) | Chứa email và mật khẩu admin mặc định → phải xóa, thay bằng hướng dẫn đặt biến môi trường. |
| `server/db.js` (dòng 198–199) | Chứa fallback `admin@quannguyens.com` / `QnsAdmin@2026` trong code → phải bỏ mật khẩu mặc định, bắt buộc đặt biến môi trường khi khởi tạo lần đầu (nếu DB chưa có user mà thiếu `ADMIN_EMAIL` / `ADMIN_PASSWORD` thì từ chối khởi động). |
| `src/components/SettingsTab.jsx` (dòng 127) | Hardcode `u.email === '...' ? 'admin' : u.role` làm hiển thị sai vai trò thật trong DB → phải xóa bỏ, hiển thị đúng `u.role`. |
| Lịch sử Git | Sau khi kiểm tra, các commit cũ trên `main` có chứa mật khẩu mặc định trong `README.md`, `.env.example`, `server/db.js` → phải ghi chú hướng dẫn chủ shop đổi mật khẩu ngay và cách xóa khỏi lịch sử git (BFG / `git filter-repo`) nếu repo là public. |
