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

    const rawHeaders = aoa[headerRowIdx].map((h, i) => (h !== null && h !== undefined && String(h).trim() !== '' ? String(h).trim() : `Col_${i + 1}`));
    const nonEmptyRows = [];

    for (let r = headerRowIdx + 1; r < aoa.length; r++) {
      const row = aoa[r];
      if (!row || !row.some((v) => v !== null && v !== undefined && String(v).trim() !== '')) {
        continue;
      }
      const obj = {};
      rawHeaders.forEach((h, idx) => {
        const val = row[idx];
        if (h.toLowerCase().includes('ngày')) {
          obj[h] = formatExcelDate(val);
        } else if (h.toLowerCase().includes('giờ')) {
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

  return { totalRowsAffected, tabSummaries };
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
