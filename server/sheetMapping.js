/**
 * Declarative mapping configuration for Google Sheet tabs -> SQLite tables.
 * Preserves existing Vietnamese column headers as aliases and detects unmapped tabs/columns.
 */

export const TAB_MAPPINGS = [
  {
    id: 'products',
    match: (name) => name === 'Chi Tiết SP Pyjama',
    targetTable: 'products',
    requiredFields: ['id_or_name', 'price'],
    columns: {
      id: { aliases: ['Mã SP'], required: false },
      name: { aliases: ['Tên Bộ Pyjama'], required: true },
      subtitle: { aliases: ['Phụ Đề / Phong Cách'] },
      collection: { aliases: ['Bộ Sưu Tập'] },
      price: { aliases: ['Giá Bán (VNĐ)'], required: true },
      original_price: { aliases: ['Giá Gốc (VNĐ)'] },
      discount_percent: { aliases: ['Giảm Giá (%)'] },
      color_pattern: { aliases: ['Màu Sắc & Họa Tiết'] },
      sizes: { aliases: ['Kích Cỡ Khả Dụng'] },
      stock_detail: { aliases: ['Tồn Kho Chi Tiết'] },
      total_stock: { aliases: ['Tổng Tồn Kho'] },
      fabric: { aliases: ['Chất Liệu Vải'] },
      gsm_standard: { aliases: ['Định Lượng GSM & Tiêu Chuẩn'] },
      feng_shui: { aliases: ['Bản Mệnh Ngũ Hành'] },
      rating: { aliases: ['Đánh Giá (Sao)'] },
      review_count: { aliases: ['Số Lượng Đánh Giá'] },
      website_url: { aliases: ['Link Chi Tiết Website'] },
    },
  },
  {
    id: 'orders',
    match: (name) => name === 'Đơn Hàng',
    targetTable: 'orders',
    requiredFields: ['order_code', 'total_amount'],
    columns: {
      order_code: { aliases: ['Mã Đơn'], required: true },
      order_date: { aliases: ['Ngày Đặt'] },
      order_time: { aliases: ['Giờ Đặt'] },
      customer_name: { aliases: ['Tên Khách'] },
      phone: { aliases: ['Số Điện Thoại'] },
      email: { aliases: ['Email'] },
      address: { aliases: ['Địa Chỉ'] },
      ward: { aliases: ['Phường/Xã'] },
      district: { aliases: ['Quận/Huyện'] },
      province: { aliases: ['Tỉnh/TP'] },
      full_address: { aliases: ['Địa Chỉ Đầy Đủ'] },
      products_summary: { aliases: ['Tên Sản Phẩm'] },
      variants_summary: { aliases: ['Biến Thể'] },
      quantities_summary: { aliases: ['Số Lượng'] },
      subtotal: { aliases: ['Tạm Tính'] },
      shipping_fee: { aliases: ['Phí Ship'] },
      discount_amount: { aliases: ['Giảm Giá'] },
      voucher_code: { aliases: ['Mã Voucher'] },
      total_amount: { aliases: ['Tổng Cộng'], required: true },
      payment_method: { aliases: ['Phương Thức TT'] },
      payment_status: { aliases: ['Trạng Thái TT'] },
      notes: { aliases: ['Ghi Chú'] },
      order_status: { aliases: ['Trạng Thái ĐH'] },
      source: { aliases: ['Nguồn'] },
      tracking_code: { aliases: ['Mã Vận Đơn'] },
      carrier: { aliases: ['Đơn Vị Vận Chuyển'] },
    },
  },
  {
    id: 'order_items',
    match: (name) => name === 'Chi Tiết SP',
    targetTable: 'order_items',
    requiredFields: ['order_code', 'product_name'],
    columns: {
      order_code: { aliases: ['Mã Đơn'], required: true },
      order_date: { aliases: ['Ngày Đặt'] },
      customer_name: { aliases: ['Tên Khách'] },
      product_name: { aliases: ['Tên Sản Phẩm'], required: true },
      color: { aliases: ['Màu Sắc'] },
      size: { aliases: ['Size'] },
      quantity: { aliases: ['Số Lượng'] },
      unit_price: { aliases: ['Đơn Giá'] },
      line_total: { aliases: ['Thành Tiền'] },
    },
  },
  {
    id: 'accounting',
    match: (name) => name === 'Kế Toán',
    targetTable: 'cost_items, product_costs',
    requiredFields: ['material_name'],
    columns: {
      material_name: { aliases: ['Nguyên Vật Liệu'], required: true },
      supplier: { aliases: ['Xưởng'] },
      unit: { aliases: ['Đơn vị'] },
      quantity: { aliases: ['Số Lượng'] },
      unit_price: { aliases: ['Đơn Giá'] },
      total_amount: { aliases: ['Thành Tiền'] },
      used_note: { aliases: ['Đã Sử Dụng'] },
      stock_remaining: { aliases: ['Tồn Kho'] },
      notes: { aliases: ['Ghi Chú'] },
      settlement: { aliases: ['TẤT TOÁN'] },
      product_label: { aliases: ['Sản Phẩm (Pyjama)'] },
      product_total: { aliases: ['Tổng'] },
    },
  },
  {
    id: 'cskh_bot2',
    match: (name) => name === 'telegram_bot_2',
    targetTable: 'cskh_insights, cskh_scripts',
    requiredFields: [],
    multiSection: true,
    columns: {},
  },
  {
    id: 'kol',
    match: (name) => name === 'KOL',
    targetTable: 'creators',
    requiredFields: ['name'],
    columns: {
      sort_order: { aliases: ['STT'] },
      name: { aliases: ['Tên Trong Danh Sách'], required: true },
      instagram_url: { aliases: ['Instagram'] },
      tiktok_url: { aliases: ['Tiktok'] },
      niche: { aliases: ['Lĩnh Vực / Nội Dung'] },
      notes: { aliases: ['Ghi Chú'] },
    },
  },
  {
    id: 'koc',
    match: (name) => name === 'KOC',
    targetTable: 'creators',
    requiredFields: ['name'],
    columns: {
      sort_order: { aliases: ['STT'] },
      name: { aliases: ['Tên kênh'], required: true },
      tiktok_id: { aliases: ['TikTok ID'] },
      tiktok_url: { aliases: ['Link kênh TikTok'] },
      followers_text: { aliases: ['Followers'] },
      gmv_28d_text: { aliases: ['GMV 28 ngày (FastMoss)'] },
      niche: { aliases: ['Ngành hàng / Sản phẩm chính'] },
      notes: { aliases: ['Ghi chú'] },
    },
  },
  {
    id: 'lookbook_models',
    match: (name) => name === 'Mẫu Lookbook',
    targetTable: 'lookbook_models',
    requiredFields: ['manager_name'],
    columns: {
      sort_order: { aliases: ['STT'] },
      manager_name: { aliases: ['Quản Lý'], required: true },
      contact: { aliases: ['Liên Hệ'] },
      cost_text: { aliases: ['Chi Phí'] },
      drive_url: { aliases: ['Sản Phẩm'] },
    },
  },
  {
    id: 'marketing_docs',
    match: (name) => name === 'Marketing',
    targetTable: 'marketing_docs',
    requiredFields: ['url'],
    columns: {
      title: { aliases: ['Col_1', 'Tên tài liệu', 'Tài liệu'] },
      url: { aliases: ['Link'], required: true },
    },
  },
  {
    id: 'studios',
    match: (name) => name === 'Homestay',
    targetTable: 'studios',
    requiredFields: ['name'],
    columns: {
      name: { aliases: ['Tên Homestay'], required: true },
      address: { aliases: ['Địa Chỉ'] },
      phone: { aliases: ['Số Điện Thoại'] },
      price_text: { aliases: ['Chi Phí'] },
      threads_url: { aliases: ['Link Threads'] },
      instagram_url: { aliases: ['Link Instagram'] },
      description: { aliases: ['Mô Tả'] },
      visited: { aliases: ['Đã Đi'] },
    },
  },
  {
    id: 'creator_jobs',
    match: (name) => name === 'Trả Job',
    targetTable: 'creator_jobs',
    requiredFields: ['tiktok_link'],
    columns: {
      name: { aliases: ['Họ và Tên'] },
      product_name: { aliases: ['Loại Sản Phẩm'] },
      address: { aliases: ['Địa Chỉ'] },
      phone: { aliases: ['Số Điện Thoại'] },
      facebook_url: { aliases: ['Facebook'] },
      fb_link: { aliases: ['Link Fb'] },
      instagram_url: { aliases: ['Instagram'] },
      ig_link: { aliases: ['Link ig'] },
      tiktok_id: { aliases: ['Tiktok'] },
      tiktok_link: { aliases: ['Link Tiktok'], required: true },
    },
  },
  {
    id: 'sample_form',
    match: (name) => name.includes('forms.gle') || name.toLowerCase().includes('đăng ký mẫu'),
    targetTable: 'creator_sample_requests',
    requiredFields: ['tiktok_id'],
    columns: {
      submitted_at: { aliases: ['Dấu thời gian'] },
      tiktok_id: { aliases: ['ID Tikotk của bạn', 'ID TikTok của bạn'], required: true },
      tiktok_url: { aliases: ['Link kênh TikTok của bạn'] },
      zalo_phone: { aliases: ['Số điện thoại Zalo ( mở công khai )'] },
      gmv_30d: { aliases: ['GMV 30 ngày gần nhất ( ví dụ: 30.000.000) kèm ảnh minh chứng ở dưới'] },
      gmv_proof_url: { aliases: ['Ảnh minh chứng GMV'] },
      can_reup_meta: { aliases: ['Bạn có thể Reup qua Meta ( Facebook or IG or Thread) không?\nSẼ ĐƯỢC ƯU TIÊN NHẬN MẪU', 'Bạn có thể Reup qua Meta'] },
      product_choice: { aliases: ['Chọn sản phẩm trải nghiệm ( có thể chọn 1 trong 2 hoặc cả 2 )'] },
      channel_content: { aliases: ['Content của kênh bạn ?'] },
      content_idea: { aliases: ['Bạn sẽ sử dụng content nào đối với sản phẩm pyjama của QuanNguyenS? ( brief qua ý tưởng content ở mục khác )'] },
      full_name: { aliases: ['Họ và tên'] },
    },
  },
];

export function findTabMapping(sheetName) {
  return TAB_MAPPINGS.find((m) => m.match(sheetName)) || null;
}

export function resolveFieldFromRow(row, aliases = []) {
  for (const alias of aliases) {
    if (alias in row && row[alias] !== undefined) return row[alias];
  }
  // Prefix / fuzzy match fallback for multiline Google Form headers
  const keys = Object.keys(row);
  for (const alias of aliases) {
    const foundKey = keys.find((k) => k.trim().toLowerCase().startsWith(alias.trim().toLowerCase()));
    if (foundKey) return row[foundKey];
  }
  return undefined;
}

export function analyzeTabCoverage(sheetName, rawHeaders, rows) {
  const mapping = findTabMapping(sheetName);
  if (!mapping) {
    return {
      mapped: false,
      sheetName,
      targetTable: null,
      missingRequired: [],
      unmappedColumns: rawHeaders.filter((h) => !h.startsWith('Col_')),
      coveragePct: 0,
    };
  }

  if (mapping.multiSection) {
    return {
      mapped: true,
      sheetName,
      targetTable: mapping.targetTable,
      missingRequired: [],
      unmappedColumns: [],
      coveragePct: 100,
    };
  }

  const allAliases = new Set();
  const missingRequired = [];

  for (const [fieldKey, cfg] of Object.entries(mapping.columns)) {
    for (const a of cfg.aliases) allAliases.add(a.trim().toLowerCase());
    if (cfg.required) {
      const present = rawHeaders.some((h) =>
        cfg.aliases.some((a) => h.trim().toLowerCase().startsWith(a.trim().toLowerCase()))
      );
      if (!present) {
        missingRequired.push(cfg.aliases[0] || fieldKey);
      }
    }
  }

  // Only flag columns that actually have non-empty data and are not mapped
  const nonEmptyHeaders = rawHeaders.filter((h) =>
    rows.some((r) => r[h] !== null && r[h] !== undefined && String(r[h]).trim() !== '')
  );
  const unmappedColumns = nonEmptyHeaders.filter((h) => {
    const norm = h.trim().toLowerCase();
    if (allAliases.has(norm)) return false;
    return ![...allAliases].some((a) => norm.startsWith(a));
  });

  const mappedCount = nonEmptyHeaders.length - unmappedColumns.length;
  const coveragePct = nonEmptyHeaders.length > 0 ? Math.round((mappedCount / nonEmptyHeaders.length) * 100) : 100;

  return {
    mapped: true,
    sheetName,
    targetTable: mapping.targetTable,
    missingRequired,
    unmappedColumns,
    coveragePct,
  };
}
