import * as XLSX from 'xlsx';

function normalizeCell(val) {
  if (val === undefined || val === null) return null;
  if (val instanceof Date) {
    return val.toISOString();
  }
  if (typeof val === 'string') {
    const trimmed = val.trim();
    return trimmed === '' ? null : trimmed;
  }
  return val;
}

function formatExcelDate(val) {
  if (val === null || val === undefined || val === '') return null;
  if (val instanceof Date) {
    // Round to nearest minute to avoid SheetJS LMT 30s drift
    const rounded = new Date(Math.round(val.getTime() / 60000) * 60000);
    const y = rounded.getFullYear();
    const m = String(rounded.getMonth() + 1).padStart(2, '0');
    const d = String(rounded.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  if (typeof val === 'number') {
    const utcMs = (Math.floor(val) - 25569) * 86400000;
    const d = new Date(utcMs);
    if (!Number.isNaN(d.getTime())) {
      return d.toISOString().slice(0, 10);
    }
  }
  return String(val).trim();
}

function formatExcelTime(val) {
  if (val === null || val === undefined || val === '') return null;
  if (val instanceof Date) {
    const rounded = new Date(Math.round(val.getTime() / 60000) * 60000);
    return `${String(rounded.getHours()).padStart(2, '0')}:${String(rounded.getMinutes()).padStart(2, '0')}`;
  }
  if (typeof val === 'number') {
    const totalMinutes = Math.round((val % 1) * 24 * 60);
    const h = Math.floor(totalMinutes / 60) % 24;
    const m = totalMinutes % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }
  return String(val).trim();
}

function formatExcelDateTime(val) {
  if (val === null || val === undefined || val === '') return null;
  if (typeof val === 'number' && val > 25569) {
    const datePart = formatExcelDate(val);
    const timePart = formatExcelTime(val);
    return timePart ? `${datePart} ${timePart}` : datePart;
  }
  return normalizeCell(val);
}

function toNumber(val, fallback = 0) {
  if (val === null || val === undefined || val === '') return fallback;
  if (typeof val === 'number') return Number.isFinite(val) ? val : fallback;
  let str = String(val).trim().replace(/[^\d.,-]/g, '');
  if (!str) return fallback;
  // Handle Vietnamese thousands separator with dots (e.g. "698.000" or "1.200.000")
  if (/^-?\d{1,3}(\.\d{3})+$/.test(str)) {
    str = str.replace(/\./g, '');
  } else if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(str)) {
    str = str.replace(/,/g, '');
  } else {
    str = str.replace(/,/g, '');
  }
  const n = Number(str);
  return Number.isFinite(n) ? n : fallback;
}

function extractSlugFromUrl(url, fallbackId) {
  if (url && typeof url === 'string') {
    const match = url.match(/\/san-pham\/([^/?#]+)/i);
    if (match) return match[1].toLowerCase();
  }
  return String(fallbackId || '').toLowerCase();
}

export function rebuildCustomersFromOrders(db) {
  const orders = db.prepare('SELECT * FROM orders ORDER BY order_date DESC, order_time DESC').all();
  const map = new Map();

  for (const o of orders) {
    const phone = (o.phone || '').trim();
    const email = (o.email || '').trim().toLowerCase();
    const key = phone || email || o.customer_name || o.order_code;
    if (!key) continue;

    if (!map.has(key)) {
      map.set(key, {
        customer_key: key,
        name: o.customer_name || 'Khách lẻ',
        phone: phone || null,
        email: email || null,
        province: o.province || null,
        full_address: o.full_address || o.address || null,
        total_orders: 0,
        total_spent: 0,
        last_order_date: o.order_date || null,
      });
    }

    const entry = map.get(key);
    entry.total_orders += 1;
    if (o.order_status !== 'CANCELLED') {
      entry.total_spent += toNumber(o.total_amount, 0);
    }
    if (o.order_date && (!entry.last_order_date || o.order_date > entry.last_order_date)) {
      entry.last_order_date = o.order_date;
    }
  }

  const upsert = db.prepare(`
    INSERT INTO customers (customer_key, name, phone, email, province, full_address, total_orders, total_spent, last_order_date, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
    ON CONFLICT(customer_key) DO UPDATE SET
      name = COALESCE(excluded.name, customers.name),
      phone = COALESCE(excluded.phone, customers.phone),
      email = COALESCE(excluded.email, customers.email),
      province = COALESCE(excluded.province, customers.province),
      full_address = COALESCE(excluded.full_address, customers.full_address),
      total_orders = excluded.total_orders,
      total_spent = excluded.total_spent,
      last_order_date = excluded.last_order_date,
      updated_at = datetime('now')
  `);

  for (const c of map.values()) {
    upsert.run(
      c.customer_key,
      c.name,
      c.phone,
      c.email,
      c.province,
      c.full_address,
      c.total_orders,
      c.total_spent,
      c.last_order_date
    );
  }
  return map.size;
}

export function ingestWorkbookBuffer(db, spreadsheetId, buffer) {
  const wb = XLSX.read(buffer, { type: 'buffer', cellDates: false });
  const tabs = wb.SheetNames.map((sheetName) => ({
    sheetName,
    aoa: XLSX.utils.sheet_to_json(wb.Sheets[sheetName], { header: 1, raw: true, defval: null }),
  }));
  return ingestTabsAoa(db, spreadsheetId, tabs);
}

export function ingestTabsAoa(db, spreadsheetId, tabs) {
  let totalRowsAffected = 0;
  const tabSummaries = [];

  const upsertTab = db.prepare(`
    INSERT INTO dynamic_sheet_tabs (spreadsheet_id, sheet_name, headers_json, rows_json, row_count, synced_at)
    VALUES (?, ?, ?, ?, ?, datetime('now'))
    ON CONFLICT(spreadsheet_id, sheet_name) DO UPDATE SET
      headers_json = excluded.headers_json,
      rows_json = excluded.rows_json,
      row_count = excluded.row_count,
      synced_at = datetime('now')
  `);

  const upsertProduct = db.prepare(`
    INSERT INTO products (
      id, slug, name, subtitle, collection, price, original_price, discount_percent,
      color_pattern, sizes, stock_detail, total_stock, fabric, gsm_standard,
      feng_shui, rating, review_count, website_url, status, source, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', 'sheet', datetime('now'))
    ON CONFLICT(id) DO UPDATE SET
      slug = excluded.slug,
      name = excluded.name,
      subtitle = excluded.subtitle,
      collection = excluded.collection,
      price = excluded.price,
      original_price = excluded.original_price,
      discount_percent = excluded.discount_percent,
      color_pattern = excluded.color_pattern,
      sizes = excluded.sizes,
      stock_detail = excluded.stock_detail,
      total_stock = excluded.total_stock,
      fabric = excluded.fabric,
      gsm_standard = excluded.gsm_standard,
      feng_shui = excluded.feng_shui,
      rating = excluded.rating,
      review_count = excluded.review_count,
      website_url = excluded.website_url,
      source = 'sheet',
      updated_at = datetime('now')
  `);

  const upsertOrder = db.prepare(`
    INSERT INTO orders (
      order_code, order_date, order_time, customer_name, phone, email, address,
      ward, district, province, full_address, products_summary, variants_summary,
      quantities_summary, subtotal, shipping_fee, discount_amount, voucher_code,
      total_amount, payment_method, payment_status, notes, order_status, source,
      tracking_code, carrier, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
    ON CONFLICT(order_code) DO UPDATE SET
      order_date = excluded.order_date,
      order_time = excluded.order_time,
      customer_name = excluded.customer_name,
      phone = excluded.phone,
      email = excluded.email,
      address = excluded.address,
      ward = excluded.ward,
      district = excluded.district,
      province = excluded.province,
      full_address = excluded.full_address,
      products_summary = excluded.products_summary,
      variants_summary = excluded.variants_summary,
      quantities_summary = excluded.quantities_summary,
      subtotal = excluded.subtotal,
      shipping_fee = excluded.shipping_fee,
      discount_amount = excluded.discount_amount,
      voucher_code = excluded.voucher_code,
      total_amount = excluded.total_amount,
      payment_method = excluded.payment_method,
      payment_status = excluded.payment_status,
      notes = excluded.notes,
      order_status = excluded.order_status,
      source = excluded.source,
      tracking_code = COALESCE(excluded.tracking_code, orders.tracking_code),
      carrier = COALESCE(excluded.carrier, orders.carrier),
      updated_at = datetime('now')
  `);

  const upsertOrderItem = db.prepare(`
    INSERT INTO order_items (
      order_code, order_date, customer_name, product_name, color, size, quantity, unit_price, line_total
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(order_code, product_name, color, size) DO UPDATE SET
      order_date = excluded.order_date,
      customer_name = excluded.customer_name,
      quantity = excluded.quantity,
      unit_price = excluded.unit_price,
      line_total = excluded.line_total
  `);

  for (const { sheetName, aoa } of tabs) {
    if (!aoa || aoa.length === 0) continue;

    // Find first non-empty row as header row
    const headerRowIdx = aoa.findIndex((row) => Array.isArray(row) && row.some((v) => v !== null && v !== undefined && String(v).trim() !== ''));
    if (headerRowIdx === -1) continue;

    // Determine max column count across all non-empty rows so multi-section sheets (e.g. telegram_bot_2) never drop trailing columns
    let maxCols = aoa[headerRowIdx].length;
    for (let r = headerRowIdx + 1; r < aoa.length; r++) {
      const row = aoa[r];
      if (!row) continue;
      for (let c = row.length - 1; c >= maxCols; c--) {
        if (row[c] !== null && row[c] !== undefined && String(row[c]).trim() !== '') {
          maxCols = c + 1;
          break;
        }
      }
    }

    const rawHeaders = Array.from({ length: maxCols }, (_, i) => {
      const h = aoa[headerRowIdx][i];
      return h !== null && h !== undefined && String(h).trim() !== '' ? String(h).trim() : `Col_${i + 1}`;
    });
    const nonEmptyRows = [];

    for (let r = headerRowIdx + 1; r < aoa.length; r++) {
      const row = aoa[r];
      if (!row || !row.some((v) => v !== null && v !== undefined && String(v).trim() !== '')) {
        continue;
      }
      const obj = {};
      rawHeaders.forEach((h, idx) => {
        const val = row[idx];
        const lower = h.toLowerCase();
        if (lower.includes('dấu thời gian') || lower.includes('timestamp')) {
          obj[h] = formatExcelDateTime(val);
        } else if (lower.includes('ngày')) {
          obj[h] = formatExcelDate(val);
        } else if (lower.includes('giờ')) {
          obj[h] = formatExcelTime(val);
        } else {
          obj[h] = normalizeCell(val);
        }
      });
      nonEmptyRows.push(obj);
    }

    upsertTab.run(
      spreadsheetId,
      sheetName,
      JSON.stringify(rawHeaders),
      JSON.stringify(nonEmptyRows),
      nonEmptyRows.length
    );
    tabSummaries.push({ sheetName, rows: nonEmptyRows.length });

    // Structured ingestion for known sheets
    if (sheetName === 'Chi Tiết SP Pyjama') {
      for (const row of nonEmptyRows) {
        const id = row['Mã SP'] || row['Tên Bộ Pyjama'];
        if (!id) continue;
        const url = row['Link Chi Tiết Website'] || null;
        const slug = extractSlugFromUrl(url, id);
        upsertProduct.run(
          String(id),
          slug,
          String(row['Tên Bộ Pyjama'] || id),
          row['Phụ Đề / Phong Cách'] ?? null,
          row['Bộ Sưu Tập'] ?? null,
          toNumber(row['Giá Bán (VNĐ)'], 0),
          row['Giá Gốc (VNĐ)'] != null ? toNumber(row['Giá Gốc (VNĐ)'], null) : null,
          toNumber(row['Giảm Giá (%)'], 0),
          row['Màu Sắc & Họa Tiết'] ?? null,
          row['Kích Cỡ Khả Dụng'] ?? null,
          row['Tồn Kho Chi Tiết'] ?? null,
          toNumber(row['Tổng Tồn Kho'], 0),
          row['Chất Liệu Vải'] ?? null,
          row['Định Lượng GSM & Tiêu Chuẩn'] ?? null,
          row['Bản Mệnh Ngũ Hành'] ?? null,
          toNumber(row['Đánh Giá (Sao)'], 5),
          toNumber(row['Số Lượng Đánh Giá'], 0),
          url ?? null
        );
        totalRowsAffected += 1;
      }
    } else if (sheetName === 'Đơn Hàng') {
      for (const row of nonEmptyRows) {
        const code = row['Mã Đơn'];
        if (!code) continue;
        upsertOrder.run(
          String(code),
          row['Ngày Đặt'] ?? null,
          row['Giờ Đặt'] ?? null,
          row['Tên Khách'] ?? null,
          row['Số Điện Thoại'] ? String(row['Số Điện Thoại']) : null,
          row['Email'] ?? null,
          row['Địa Chỉ'] ?? null,
          row['Phường/Xã'] ?? null,
          row['Quận/Huyện'] ?? null,
          row['Tỉnh/TP'] ?? null,
          row['Địa Chỉ Đầy Đủ'] ?? null,
          row['Tên Sản Phẩm'] ?? null,
          row['Biến Thể'] ?? null,
          row['Số Lượng'] != null ? String(row['Số Lượng']) : null,
          toNumber(row['Tạm Tính'], 0),
          toNumber(row['Phí Ship'], 0),
          toNumber(row['Giảm Giá'], 0),
          row['Mã Voucher'] ?? null,
          toNumber(row['Tổng Cộng'], 0),
          row['Phương Thức TT'] ?? null,
          row['Trạng Thái TT'] ?? null,
          row['Ghi Chú'] ?? null,
          row['Trạng Thái ĐH'] ?? null,
          row['Nguồn'] || 'website',
          row['Mã Vận Đơn'] ?? null,
          row['Đơn Vị Vận Chuyển'] ?? null
        );
        totalRowsAffected += 1;
      }
      rebuildCustomersFromOrders(db);
    } else if (sheetName === 'Chi Tiết SP') {
      for (const row of nonEmptyRows) {
        const code = row['Mã Đơn'];
        const productName = row['Tên Sản Phẩm'];
        if (!code || !productName) continue;
        upsertOrderItem.run(
          String(code),
          row['Ngày Đặt'] ?? null,
          row['Tên Khách'] ?? null,
          String(productName),
          String(row['Màu Sắc'] || ''),
          String(row['Size'] || ''),
          toNumber(row['Số Lượng'], 1),
          toNumber(row['Đơn Giá'], 0),
          toNumber(row['Thành Tiền'], 0)
        );
        totalRowsAffected += 1;
      }
    } else {
      totalRowsAffected += nonEmptyRows.length;
    }
  }

  syncSheet1NotesIfPresent(db, tabs);
  return { totalRowsAffected, tabSummaries };
}

function syncSheet1NotesIfPresent(db, tabs) {
  const sheetNames = new Set(tabs.map((t) => t.sheetName));
  const isSheet1 =
    sheetNames.has('Kế Toán') ||
    sheetNames.has('telegram_bot_2') ||
    sheetNames.has('KOL') ||
    sheetNames.has('Homestay');

  if (!isSheet1) return;

  // Mark the initial Sheet 1 setup todo note as done
  db.prepare(`
    UPDATE notes_items
    SET status = 'done',
        content = 'Đã cấp quyền và đồng bộ thành công toàn bộ 9 tab từ Sheet 1 (Kế Toán, telegram_bot_2, KOL, KOC, Mẫu Lookbook, Marketing, Homestay, Trả Job, Form đăng ký mẫu).',
        updated_at = datetime('now')
    WHERE source = 'system_seed' AND title LIKE '%Google Sheet 1%'
  `).run();

  // Refresh sheet1_sync notes idempotently
  db.prepare("DELETE FROM notes_items WHERE source = 'sheet1_sync'").run();

  const insertNote = db.prepare(`
    INSERT INTO notes_items (category, title, content, status, priority, tags, source)
    VALUES (?, ?, ?, ?, ?, ?, 'sheet1_sync')
  `);

  const storedTabs = db
    .prepare('SELECT sheet_name, headers_json, rows_json, row_count FROM dynamic_sheet_tabs')
    .all();
  const byName = new Map(storedTabs.map((t) => [t.sheet_name, { ...t, headers: JSON.parse(t.headers_json || '[]'), rows: JSON.parse(t.rows_json || '[]') }]));

  const keToan = byName.get('Kế Toán');
  if (keToan && keToan.rows.length > 0) {
    const settlement = keToan.rows.find((r) => r['TẤT TOÁN'])?.['TẤT TOÁN'] || 'N/A';
    const unitCosts = keToan.rows
      .filter((r) => r['Sản Phẩm (Pyjama)'])
      .map((r) => `• ${r['Sản Phẩm (Pyjama)']}: ${r['Số Lượng']} bộ × ${r['Đơn Giá']} = ${r['Tổng']}`)
      .join('\n');
    insertNote.run(
      'operations',
      `Kế Toán & Giá Vốn Sản Xuất (Tất toán: ${settlement})`,
      `Tổng tất toán ghi nhận: ${settlement} (${keToan.row_count} hạng mục nguyên vật liệu, gia công, lookbook, ads).\n\nGiá vốn sản phẩm Pyjama:\n${unitCosts || 'Đang cập nhật'}`,
      'reference',
      'high',
      'ketoan,cost,pyjama,sheet1'
    );
  }

  const bot2 = byName.get('telegram_bot_2');
  if (bot2 && bot2.rows.length > 0) {
    const firstHeader = bot2.headers[0] || '';
    const statusLines = bot2.rows
      .slice(0, 3)
      .map((r) => {
        const vals = bot2.headers.slice(0, 4).map((h) => r[h]).filter(Boolean);
        return `• ${vals.join(' — ')}`;
      })
      .join('\n');
    insertNote.run(
      'tech_api',
      'Setup Telegram Bot 2 — Kho Insight (Khối 7) & Kịch Bản CSKH (Khối 8)',
      `${firstHeader}\n\nChỉ số vận hành:\n${statusLines}`,
      'reference',
      'high',
      'telegram-bot,cskh,insight,sheet1'
    );
  }

  const marketing = byName.get('Marketing');
  if (marketing && marketing.rows.length > 0) {
    const links = marketing.rows
      .map((r) => {
        const label = r[marketing.headers[0]] || 'Link';
        const url = r['Link'] || r[marketing.headers[1]] || '';
        return `• ${label}: ${url}`;
      })
      .join('\n');
    insertNote.run(
      'marketing',
      'Tài liệu Marketing Plans (Bản Gốc Linh & Bản Chỉnh Sửa Quân)',
      links,
      'reference',
      'high',
      'marketing,sheets,links,sheet1'
    );
  }

  const lookbook = byName.get('Mẫu Lookbook');
  if (lookbook && lookbook.rows.length > 0) {
    const models = lookbook.rows
      .map((r) => `• ${r['Quản Lý']} (${r['Liên Hệ'] || 'Không SĐT'}) — Chi phí: ${r['Chi Phí']} — Drive: ${r['Sản Phẩm']}`)
      .join('\n');
    insertNote.run(
      'marketing',
      `Danh sách Mẫu Lookbook (${lookbook.row_count} mẫu)`,
      models,
      'reference',
      'medium',
      'lookbook,model,drive,sheet1'
    );
  }

  const kol = byName.get('KOL');
  const koc = byName.get('KOC');
  const homestay = byName.get('Homestay');
  const traJob = byName.get('Trả Job');
  const formTab = [...byName.values()].find((t) => t.sheet_name.includes('forms.gle'));

  const opsSummary = [
    kol ? `• KOL: ${kol.row_count} creator` : null,
    koc ? `• KOC (FastMoss): ${koc.row_count} kênh` : null,
    homestay ? `• Homestay / Studio chụp hình: ${homestay.row_count} địa điểm tại Hà Nội` : null,
    traJob ? `• Trả Job: ${traJob.row_count} dòng nghiệm thu video` : null,
    formTab ? `• Form đăng ký mẫu Affiliate (${formTab.sheet_name}): ${formTab.row_count} lượt đăng ký` : null,
  ]
    .filter(Boolean)
    .join('\n');

  if (opsSummary) {
    insertNote.run(
      'setup',
      'Tổng hợp Vận hành KOL / KOC / Homestay / Affiliate (Sheet 1)',
      opsSummary,
      'reference',
      'medium',
      'kol,koc,homestay,affiliate,sheet1'
    );
  }
}

export function extractMasterSheetData(db) {
  const rows = db
    .prepare('SELECT spreadsheet_id, sheet_name, headers_json, rows_json, row_count, synced_at FROM dynamic_sheet_tabs ORDER BY id ASC')
    .all();

  const tabs = rows.map((t) => ({
    spreadsheet_id: t.spreadsheet_id,
    sheet_name: t.sheet_name,
    headers: JSON.parse(t.headers_json || '[]'),
    rows: JSON.parse(t.rows_json || '[]'),
    row_count: t.row_count,
    synced_at: t.synced_at,
  }));

  const findTab = (predicate) => tabs.find((t) => predicate(t.sheet_name));

  // 1. Kế Toán
  const keToanTab = findTab((n) => n === 'Kế Toán');
  const accounting = {
    totalSettlement: null,
    materials: [],
    unitCosts: [],
    syncedAt: keToanTab?.synced_at || null,
  };
  if (keToanTab) {
    for (const r of keToanTab.rows) {
      if (r['TẤT TOÁN'] && !accounting.totalSettlement) {
        accounting.totalSettlement = r['TẤT TOÁN'];
      }
      if (r['Nguyên Vật Liệu']) {
        accounting.materials.push({
          item: r['Nguyên Vật Liệu'],
          supplier: r['Xưởng'] || '',
          unit: r['Đơn vị'] || '',
          qty: r['Số Lượng'] ?? '',
          unitPrice: r['Đơn Giá'] || '',
          amount: r['Thành Tiền'] || '',
          used: r['Đã Sử Dụng'] || '',
          stock: r['Tồn Kho'] ?? '',
          note: r['Ghi Chú'] || '',
        });
      }
      if (r['Sản Phẩm (Pyjama)']) {
        accounting.unitCosts.push({
          product: r['Sản Phẩm (Pyjama)'],
          qty: r['Số Lượng'] ?? '',
          unitPrice: r['Đơn Giá'] || '',
          total: r['Tổng'] || '',
        });
      }
    }
  }

  // 2. telegram_bot_2 (Multi-section: Metrics + Khối 7 Insights + Khối 8 Scripts)
  const bot2Tab = findTab((n) => n === 'telegram_bot_2');
  const bot2 = {
    banner: bot2Tab?.headers?.[0] || '',
    lastSync: bot2Tab?.headers?.[1] || '',
    statusBanner: bot2Tab?.headers?.[3] || '',
    metrics: [],
    insights: [],
    scripts: [],
    syncedAt: bot2Tab?.synced_at || null,
  };
  if (bot2Tab) {
    const h = bot2Tab.headers;
    let mode = 'metrics';
    let subHeaders = [];

    for (const r of bot2Tab.rows) {
      const vals = h.map((col) => r[col]);
      const c0 = vals[0] != null ? String(vals[0]).trim() : '';

      if (c0.includes('KHỐI 7')) {
        mode = 'insights_header';
        continue;
      }
      if (c0.includes('KHỐI 8')) {
        mode = 'scripts_header';
        continue;
      }
      if (mode === 'insights_header' && c0 === 'Mã ID') {
        subHeaders = vals.map((v, i) => (v ? String(v).trim() : `Col_${i + 1}`));
        mode = 'insights';
        continue;
      }
      if (mode === 'scripts_header' && c0 === 'Mã ID') {
        subHeaders = vals.map((v, i) => (v ? String(v).trim() : `Col_${i + 1}`));
        mode = 'scripts';
        continue;
      }

      if (mode === 'metrics' && c0) {
        bot2.metrics.push({
          label: c0,
          value: vals[1] ?? '',
          unit: vals[2] ?? '',
          status: vals[3] ?? '',
        });
      } else if (mode === 'insights' && c0) {
        const item = {};
        subHeaders.forEach((sh, idx) => {
          item[sh] = vals[idx] ?? '';
        });
        bot2.insights.push(item);
      } else if (mode === 'scripts' && c0) {
        const item = {};
        subHeaders.forEach((sh, idx) => {
          item[sh] = vals[idx] ?? '';
        });
        bot2.scripts.push(item);
      }
    }
  }

  // 3. Simple tabular tabs
  const kolTab = findTab((n) => n === 'KOL');
  const kocTab = findTab((n) => n === 'KOC');
  const lookbookTab = findTab((n) => n === 'Mẫu Lookbook');
  const marketingTab = findTab((n) => n === 'Marketing');
  const homestayTab = findTab((n) => n === 'Homestay');
  const traJobTab = findTab((n) => n === 'Trả Job');
  const formTab = findTab((n) => n.includes('forms.gle'));

  const marketingLinks = (marketingTab?.rows || []).map((r) => ({
    label: r[marketingTab.headers[0]] || 'Tài liệu',
    url: r['Link'] || r[marketingTab.headers[1]] || '',
  }));

  return {
    accounting,
    bot2,
    kols: kolTab?.rows || [],
    kocs: kocTab?.rows || [],
    lookbookModels: lookbookTab?.rows || [],
    marketingLinks,
    homestays: homestayTab?.rows || [],
    jobDeliverables: traJobTab?.rows || [],
    sampleRegistrations: formTab?.rows || [],
    sampleFormUrl: formTab?.sheet_name || 'https://forms.gle/A88SRxTZgwE8PWWD7',
  };
}

async function fetchViaHtmlviewAndGviz(spreadsheetId) {
  const htmlRes = await fetch(`https://docs.google.com/spreadsheets/d/${spreadsheetId}/htmlview`, {
    headers: { 'User-Agent': 'QNS-Dashboard-Sync/1.0' },
    redirect: 'follow',
  });
  if (!htmlRes.ok) {
    return null;
  }
  const html = await htmlRes.text();
  const matches = [...html.matchAll(/items\.push\(\{name:\s*"([^"]+)"[^}]*gid:\s*"(\d+)"/g)];
  const tabDefs =
    matches.length > 0
      ? matches.map((m) => ({
          name: m[1].replace(/\\\//g, '/').replace(/\\"/g, '"'),
          gid: m[2],
        }))
      : [{ name: 'Sheet1', gid: '0' }];

  const tabs = [];
  for (const def of tabDefs) {
    const csvRes = await fetch(
      `https://docs.google.com/spreadsheets/d/${spreadsheetId}/gviz/tq?tqx=out:csv&gid=${def.gid}`,
      {
        headers: { 'User-Agent': 'QNS-Dashboard-Sync/1.0' },
        redirect: 'follow',
      }
    );
    const contentType = csvRes.headers.get('content-type') || '';
    if (!csvRes.ok || !contentType.includes('text/csv')) {
      return null;
    }
    const csvText = await csvRes.text();
    const wb = XLSX.read(csvText, { type: 'string' });
    const aoa = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: null });
    tabs.push({ sheetName: def.name, aoa });
  }
  return tabs;
}

export async function syncGoogleSheetSource(db, source) {
  const exportUrl = `https://docs.google.com/spreadsheets/d/${source.spreadsheet_id}/export?format=xlsx`;
  try {
    const res = await fetch(exportUrl, {
      headers: { 'User-Agent': 'QNS-Dashboard-Sync/1.0' },
      redirect: 'follow',
    });

    if (!res.ok) {
      // Optional fallback to Google Sheets API v4 if GOOGLE_SHEETS_API_KEY is configured
      const apiKey = process.env.GOOGLE_SHEETS_API_KEY;
      if ((res.status === 401 || res.status === 403) && apiKey) {
        const apiUrl = `https://sheets.googleapis.com/v4/spreadsheets/${source.spreadsheet_id}?includeGridData=true&key=${encodeURIComponent(apiKey)}`;
        const apiRes = await fetch(apiUrl, { headers: { 'User-Agent': 'QNS-Dashboard-Sync/1.0' } });
        if (apiRes.ok) {
          const json = await apiRes.json();
          const tabs = (json.sheets || []).map((s) => {
            const grid = s.data?.[0]?.rowData || [];
            const aoa = grid.map((r) => (r.values || []).map((c) => c.effectiveValue?.numberValue ?? c.effectiveValue?.stringValue ?? c.formattedValue ?? null));
            return { sheetName: s.properties?.title || 'Sheet', aoa };
          });
          const { totalRowsAffected, tabSummaries } = ingestTabsAoa(db, source.spreadsheet_id, tabs);
          const summaryText = tabSummaries.map((t) => `${t.sheetName} (${t.rows} dòng)`).join(', ');
          db.prepare(`
            UPDATE sheet_sources
            SET last_synced_at = datetime('now'), last_status = 'success', last_message = ?, row_count = ?
            WHERE spreadsheet_id = ?
          `).run(`Đã đồng bộ (API v4): ${summaryText}`, totalRowsAffected, source.spreadsheet_id);
          db.prepare(`
            INSERT INTO sync_logs (source_type, target, status, details, records_affected)
            VALUES ('google_sheets_api', ?, 'success', ?, ?)
          `).run(source.spreadsheet_id, summaryText, totalRowsAffected);
          return {
            ok: true,
            spreadsheetId: source.spreadsheet_id,
            status: 'success',
            message: summaryText,
            recordsAffected: totalRowsAffected,
            tabs: tabSummaries,
          };
        }
      }

      // Optional fallback 2: Google Sheets htmlview + gviz/tq CSV (works when Viewer access is granted even if xlsx export is blocked)
      const gvizTabs = await fetchViaHtmlviewAndGviz(source.spreadsheet_id);
      if (gvizTabs && gvizTabs.length > 0) {
        const { totalRowsAffected, tabSummaries } = ingestTabsAoa(db, source.spreadsheet_id, gvizTabs);
        const summaryText = tabSummaries.map((t) => `${t.sheetName} (${t.rows} dòng)`).join(', ');
        db.prepare(`
          UPDATE sheet_sources
          SET last_synced_at = datetime('now'), last_status = 'success', last_message = ?, row_count = ?
          WHERE spreadsheet_id = ?
        `).run(`Đã đồng bộ (GViz): ${summaryText}`, totalRowsAffected, source.spreadsheet_id);
        db.prepare(`
          INSERT INTO sync_logs (source_type, target, status, details, records_affected)
          VALUES ('google_sheets_gviz', ?, 'success', ?, ?)
        `).run(source.spreadsheet_id, summaryText, totalRowsAffected);
        return {
          ok: true,
          spreadsheetId: source.spreadsheet_id,
          status: 'success',
          message: summaryText,
          recordsAffected: totalRowsAffected,
          tabs: tabSummaries,
        };
      }

      const statusLabel = res.status === 401 || res.status === 403 ? 'unauthorized' : 'error';
      const msg =
        res.status === 401 || res.status === 403
          ? `HTTP ${res.status}: Google Sheet đang ở chế độ riêng tư. Hãy bật "Bất kỳ ai có đường liên kết đều có thể xem" hoặc upload file .xlsx / dùng Apps Script Webhook.`
          : `HTTP ${res.status} ${res.statusText}`;

      db.prepare(`
        UPDATE sheet_sources
        SET last_synced_at = datetime('now'), last_status = ?, last_message = ?
        WHERE spreadsheet_id = ?
      `).run(statusLabel, msg, source.spreadsheet_id);

      db.prepare(`
        INSERT INTO sync_logs (source_type, target, status, details, records_affected)
        VALUES ('google_sheets', ?, 'error', ?, 0)
      `).run(source.spreadsheet_id, msg);

      return { ok: false, spreadsheetId: source.spreadsheet_id, status: statusLabel, message: msg };
    }

    const arrayBuf = await res.arrayBuffer();
    const buffer = Buffer.from(arrayBuf);
    const { totalRowsAffected, tabSummaries } = ingestWorkbookBuffer(db, source.spreadsheet_id, buffer);
    const summaryText = tabSummaries.map((t) => `${t.sheetName} (${t.rows} dòng)`).join(', ');

    db.prepare(`
      UPDATE sheet_sources
      SET last_synced_at = datetime('now'), last_status = 'success', last_message = ?, row_count = ?
      WHERE spreadsheet_id = ?
    `).run(`Đã đồng bộ: ${summaryText}`, totalRowsAffected, source.spreadsheet_id);

    db.prepare(`
      INSERT INTO sync_logs (source_type, target, status, details, records_affected)
      VALUES ('google_sheets', ?, 'success', ?, ?)
    `).run(source.spreadsheet_id, summaryText, totalRowsAffected);

    return {
      ok: true,
      spreadsheetId: source.spreadsheet_id,
      status: 'success',
      message: summaryText,
      recordsAffected: totalRowsAffected,
      tabs: tabSummaries,
    };
  } catch (err) {
    const msg = err?.message || 'Lỗi kết nối Google Sheets';
    db.prepare(`
      UPDATE sheet_sources
      SET last_synced_at = datetime('now'), last_status = 'error', last_message = ?
      WHERE spreadsheet_id = ?
    `).run(msg, source.spreadsheet_id);

    db.prepare(`
      INSERT INTO sync_logs (source_type, target, status, details, records_affected)
      VALUES ('google_sheets', ?, 'error', ?, 0)
    `).run(source.spreadsheet_id, msg);

    return { ok: false, spreadsheetId: source.spreadsheet_id, status: 'error', message: msg };
  }
}

export async function syncWebsiteSitemap(db) {
  const sitemapUrl = 'https://quannguyens.com/sitemap.xml';
  try {
    const res = await fetch(sitemapUrl, {
      headers: { 'User-Agent': 'QNS-Dashboard-Sync/1.0' },
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} khi tải ${sitemapUrl}`);
    }
    const xml = await res.text();
    const urlMatches = [...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1].trim());
    const productUrls = urlMatches.filter((u) => u.includes('/san-pham/'));

    let added = 0;
    const findExisting = db.prepare('SELECT id FROM products WHERE slug = ? OR website_url = ?');
    const insertWebProduct = db.prepare(`
      INSERT INTO products (id, slug, name, subtitle, collection, price, status, source, website_url, updated_at)
      VALUES (?, ?, ?, 'Đồng bộ từ sitemap quannguyens.com (cần bổ sung chi tiết)', 'QuanNguyenS Live', 0, 'active', 'website', ?, datetime('now'))
    `);

    for (const url of productUrls) {
      const slug = extractSlugFromUrl(url, url);
      const existing = findExisting.get(slug, url);
      if (!existing) {
        const title = slug
          .split('-')
          .map((w) => w.toUpperCase())
          .join(' ');
        insertWebProduct.run(slug, slug, title, url);
        added += 1;
      }
    }

    const details = `Phát hiện ${urlMatches.length} URL trên quannguyens.com (${productUrls.length} sản phẩm, thêm mới ${added} SP từ sitemap)`;
    db.prepare(`
      INSERT INTO sync_logs (source_type, target, status, details, records_affected)
      VALUES ('website_sitemap', 'quannguyens.com', 'success', ?, ?)
    `).run(details, added);

    return { ok: true, totalUrls: urlMatches.length, productUrls, added, details };
  } catch (err) {
    const msg = err?.message || 'Lỗi đồng bộ sitemap quannguyens.com';
    db.prepare(`
      INSERT INTO sync_logs (source_type, target, status, details, records_affected)
      VALUES ('website_sitemap', 'quannguyens.com', 'error', ?, 0)
    `).run(msg);
    return { ok: false, message: msg };
  }
}

export function processWebhookPush(db, payload) {
  if (!payload || typeof payload !== 'object') {
    throw new Error('Payload JSON không hợp lệ');
  }
  const type = payload.type || 'note';
  let affected = 0;

  if (type === 'order' && payload.data) {
    const d = payload.data;
    const code = d.order_code || d['Mã Đơn'];
    if (!code) throw new Error('Thiếu order_code');
    db.prepare(`
      INSERT INTO orders (
        order_code, order_date, order_time, customer_name, phone, email, full_address,
        products_summary, variants_summary, quantities_summary, subtotal, shipping_fee,
        discount_amount, voucher_code, total_amount, payment_method, payment_status,
        notes, order_status, source, tracking_code, carrier, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
      ON CONFLICT(order_code) DO UPDATE SET
        payment_status = COALESCE(excluded.payment_status, orders.payment_status),
        order_status = COALESCE(excluded.order_status, orders.order_status),
        notes = COALESCE(excluded.notes, orders.notes),
        tracking_code = COALESCE(excluded.tracking_code, orders.tracking_code),
        total_amount = COALESCE(excluded.total_amount, orders.total_amount),
        updated_at = datetime('now')
    `).run(
      String(code),
      d.order_date || new Date().toISOString().slice(0, 10),
      d.order_time || new Date().toTimeString().slice(0, 5),
      d.customer_name || 'Khách mới',
      d.phone || null,
      d.email || null,
      d.full_address || d.address || null,
      d.products_summary || '',
      d.variants_summary || '',
      String(d.quantities_summary || '1'),
      toNumber(d.subtotal, 0),
      toNumber(d.shipping_fee, 0),
      toNumber(d.discount_amount, 0),
      d.voucher_code || null,
      toNumber(d.total_amount, 0),
      d.payment_method || 'COD',
      d.payment_status || 'UNPAID',
      d.notes || null,
      d.order_status || 'PROCESSING',
      d.source || 'webhook',
      d.tracking_code || null,
      d.carrier || 'Viettel Post'
    );
    rebuildCustomersFromOrders(db);
    affected = 1;
  } else if (type === 'product' && payload.data) {
    const p = payload.data;
    const id = p.id || p.slug;
    if (!id) throw new Error('Thiếu product id/slug');
    db.prepare(`
      INSERT INTO products (id, slug, name, subtitle, collection, price, total_stock, status, source, website_url, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'webhook', ?, datetime('now'))
      ON CONFLICT(id) DO UPDATE SET
        name = COALESCE(excluded.name, products.name),
        price = COALESCE(excluded.price, products.price),
        total_stock = COALESCE(excluded.total_stock, products.total_stock),
        status = COALESCE(excluded.status, products.status),
        updated_at = datetime('now')
    `).run(
      String(id),
      p.slug || String(id),
      p.name || String(id),
      p.subtitle || '',
      p.collection || 'QuanNguyenS',
      toNumber(p.price, 0),
      toNumber(p.total_stock, 0),
      p.status || 'active',
      p.website_url || `https://quannguyens.com/san-pham/${p.slug || id}`
    );
    affected = 1;
  } else if (type === 'note' && payload.data) {
    const n = payload.data;
    if (!n.title) throw new Error('Thiếu title cho note');
    db.prepare(`
      INSERT INTO notes_items (category, title, content, status, priority, tags, source)
      VALUES (?, ?, ?, ?, ?, ?, 'webhook')
    `).run(
      n.category || 'general',
      n.title,
      n.content || '',
      n.status || 'reference',
      n.priority || 'medium',
      n.tags || ''
    );
    affected = 1;
  } else {
    throw new Error(`Loại webhook không được hỗ trợ: ${type}`);
  }

  db.prepare(`
    INSERT INTO sync_logs (source_type, target, status, details, records_affected)
    VALUES ('webhook_push', ?, 'success', ?, ?)
  `).run(type, `Nhận dữ liệu push qua API (${type})`, affected);

  return { ok: true, type, affected };
}
