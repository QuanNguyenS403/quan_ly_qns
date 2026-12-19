import * as XLSX from 'xlsx';
import { EventEmitter } from 'node:events';
import {
  normalizePhoneVN,
  normalizeTiktokId,
  parseVndNumber,
  parseFollowersCount,
  parseGmvMillion,
  resolveProductId,
  parseStockDetailToVariants,
} from './migrations.js';
import { findTabMapping, resolveFieldFromRow, analyzeTabCoverage } from './sheetMapping.js';
import {
  loadAllServiceAccountCredentials,
  fetchSpreadsheetTabsWithServiceAccount,
} from './googleSheetsAuth.js';

export const syncEvents = new EventEmitter();

export function emitSyncEvent(eventPayload) {
  syncEvents.emit('data_updated', {
    ...eventPayload,
    timestamp: new Date().toISOString(),
  });
}

function normalizeCell(val) {
  if (val === undefined || val === null) return null;
  if (val instanceof Date) return val.toISOString();
  if (typeof val === 'string') {
    const trimmed = val.trim();
    return trimmed === '' ? null : trimmed;
  }
  return val;
}

function formatExcelDate(val) {
  if (val === null || val === undefined || val === '') return null;
  if (val instanceof Date) {
    const rounded = new Date(Math.round(val.getTime() / 60000) * 60000);
    const y = rounded.getFullYear();
    const m = String(rounded.getMonth() + 1).padStart(2, '0');
    const d = String(rounded.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  if (typeof val === 'number') {
    const utcMs = (Math.floor(val) - 25569) * 86400000;
    const d = new Date(utcMs);
    if (!Number.isNaN(d.getTime())) return d.toISOString().slice(0, 10);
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
  const res = parseVndNumber(val, fallback);
  return res === null ? fallback : res;
}

function extractSlugFromUrl(url, fallbackId) {
  if (url && typeof url === 'string') {
    const match = url.match(/\/san-pham\/([^/?#]+)/i);
    if (match) return match[1].toLowerCase();
  }
  return String(fallbackId || '').toLowerCase();
}

function classifyCostCategory(name = '', supplier = '') {
  const s = `${name} ${supplier}`.toLowerCase();
  if (s.includes('ads') || s.includes('facebook') || s.includes('tiktok')) return 'ads';
  if (s.includes('lookbook') || s.includes('loobook') || s.includes('feedback') || s.includes('quay video')) return 'lookbook';
  if (s.includes('cắt') || s.includes('may') || s.includes('rập') || s.includes('in mẫu') || s.includes('in chuyển')) return 'production';
  if (s.includes('đèn') || s.includes('điện thoại') || s.includes('sim')) return 'equipment';
  return 'material';
}

function extractArea(address = '') {
  const s = String(address || '');
  const m = s.match(/\[([^\]]+)\]/);
  if (m) return m[1].trim();
  const known = ['Ba Đình', 'Cầu Giấy', 'Thanh Xuân', 'Đống Đa', 'Hoàn Kiếm', 'Hai Bà Trưng', 'Tây Hồ', 'Nam Từ Liêm', 'Long Biên', 'Hoàng Mai', 'Hà Nội'];
  for (const k of known) {
    if (s.toLowerCase().includes(k.toLowerCase())) return k;
  }
  return 'Hà Nội';
}

export function rebuildCustomersFromOrders(db) {
  const orders = db.prepare('SELECT * FROM orders ORDER BY order_date DESC, order_time DESC').all();
  const map = new Map();

  for (const o of orders) {
    const normPhone = normalizePhoneVN(o.phone);
    const email = (o.email || '').trim().toLowerCase();
    const key = normPhone || email || (o.customer_name || '').trim() || o.order_code;
    if (!key) continue;

    if (!map.has(key)) {
      map.set(key, {
        customer_key: key,
        normalized_phone: normPhone || null,
        name: o.customer_name || 'Khách lẻ',
        phone: normPhone || (o.phone ? String(o.phone).trim() : null),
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
    INSERT INTO customers (customer_key, normalized_phone, name, phone, email, province, full_address, total_orders, total_spent, last_order_date, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
    ON CONFLICT(customer_key) DO UPDATE SET
      normalized_phone = COALESCE(excluded.normalized_phone, customers.normalized_phone),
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
      c.normalized_phone,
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

  // Link orders.customer_id
  const updateOrderCust = db.prepare('UPDATE orders SET customer_id = ? WHERE order_code = ?');
  const findByKey = db.prepare('SELECT id FROM customers WHERE customer_key = ?');
  for (const o of orders) {
    const normPhone = normalizePhoneVN(o.phone);
    const email = (o.email || '').trim().toLowerCase();
    const key = normPhone || email || (o.customer_name || '').trim() || o.order_code;
    const cust = key ? findByKey.get(key) : null;
    if (cust) {
      updateOrderCust.run(cust.id, o.order_code);
    }
  }

  return map.size;
}

export function ingestWorkbookBuffer(db, spreadsheetId, buffer, triggerType = 'manual') {
  const wb = XLSX.read(buffer, { type: 'buffer', cellDates: false });
  const tabs = wb.SheetNames.map((sheetName) => ({
    sheetName,
    aoa: XLSX.utils.sheet_to_json(wb.Sheets[sheetName], { header: 1, raw: true, defval: null }),
  }));
  return ingestTabsAoa(db, spreadsheetId, tabs, triggerType);
}

function findOrCreateCreator(db, { name, tiktokId, tiktokUrl, phone, address, facebookUrl, instagramUrl, niche, status }) {
  const normTid = normalizeTiktokId(tiktokId || tiktokUrl);
  const normPhone = normalizePhoneVN(phone);
  let existing = null;
  if (normTid) {
    existing = db.prepare('SELECT id FROM creators WHERE lower(tiktok_id) = ? LIMIT 1').get(normTid.toLowerCase());
  }
  if (!existing && normPhone) {
    existing = db.prepare('SELECT id FROM creators WHERE phone = ? LIMIT 1').get(normPhone);
  }
  if (existing) {
    db.prepare(`
      UPDATE creators SET
        phone = CASE WHEN phone = '' THEN ? ELSE phone END,
        address = CASE WHEN address = '' THEN ? ELSE address END,
        facebook_url = CASE WHEN facebook_url = '' THEN ? ELSE facebook_url END,
        instagram_url = CASE WHEN instagram_url = '' THEN ? ELSE instagram_url END,
        status = CASE WHEN ? != '' THEN ? ELSE status END,
        updated_at = datetime('now')
      WHERE id = ?
    `).run(normPhone, address || '', facebookUrl || '', instagramUrl || '', status || '', status || '', existing.id);
    return existing.id;
  }
  if (!name && !normTid && !normPhone) return null;
  const key = `aff-${normTid || normPhone || String(name).toLowerCase()}`;
  db.prepare(`
    INSERT INTO creators (
      creator_type, name, tiktok_id, tiktok_url, instagram_url, facebook_url,
      phone, address, niche, status, sort_order, source, external_key, updated_at
    ) VALUES ('AFFILIATE', ?, ?, ?, ?, ?, ?, ?, ?, ?, 999, 'sheet', ?, datetime('now'))
    ON CONFLICT(external_key) DO UPDATE SET
      name = excluded.name,
      tiktok_id = CASE WHEN excluded.tiktok_id != '' THEN excluded.tiktok_id ELSE creators.tiktok_id END,
      updated_at = datetime('now')
  `).run(
    name || normTid || normPhone,
    normTid,
    tiktokUrl || '',
    instagramUrl || '',
    facebookUrl || '',
    normPhone,
    address || '',
    niche || '',
    status || 'not_contacted',
    key
  );
  return db.prepare('SELECT id FROM creators WHERE external_key = ?').get(key)?.id || null;
}

export function ingestTabsAoa(db, spreadsheetId, tabs, triggerType = 'manual') {
  let totalRowsAffected = 0;
  let addedCount = 0;
  let updatedCount = 0;
  let skippedCount = 0;
  let conflictCount = 0;
  const tabSummaries = [];
  const coverageTabs = [];
  const unmappedTabs = [];
  const missingRequiredColumns = [];

  db.exec('BEGIN IMMEDIATE;');
  try {
    const upsertTab = db.prepare(`
      INSERT INTO dynamic_sheet_tabs (spreadsheet_id, sheet_name, headers_json, rows_json, row_count, synced_at)
      VALUES (?, ?, ?, ?, ?, datetime('now'))
      ON CONFLICT(spreadsheet_id, sheet_name) DO UPDATE SET
        headers_json = excluded.headers_json,
        rows_json = excluded.rows_json,
        row_count = excluded.row_count,
        synced_at = datetime('now')
    `);

    const upsertMapping = db.prepare(`
      INSERT INTO sync_mappings (tab_name, target_table, required_columns_json, mapped_columns_json, unmapped_columns_json, last_coverage_pct, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, datetime('now'))
      ON CONFLICT(tab_name) DO UPDATE SET
        target_table = excluded.target_table,
        required_columns_json = excluded.required_columns_json,
        mapped_columns_json = excluded.mapped_columns_json,
        unmapped_columns_json = excluded.unmapped_columns_json,
        last_coverage_pct = excluded.last_coverage_pct,
        updated_at = datetime('now')
    `);

    // Ensure no duplicate sheet1_sync notes remain (R5)
    db.prepare("DELETE FROM notes_items WHERE source = 'sheet1_sync'").run();

    for (const { sheetName, aoa } of tabs) {
      if (!aoa || aoa.length === 0) continue;

      const headerRowIdx = aoa.findIndex((row) => Array.isArray(row) && row.some((v) => v !== null && v !== undefined && String(v).trim() !== ''));
      if (headerRowIdx === -1) continue;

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
      const rawNonEmptyRows = [];

      for (let r = headerRowIdx + 1; r < aoa.length; r++) {
        const row = aoa[r];
        if (!row || !row.some((v) => v !== null && v !== undefined && String(v).trim() !== '')) {
          continue;
        }
        rawNonEmptyRows.push(row);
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

      // Coverage tracking
      const cov = analyzeTabCoverage(sheetName, rawHeaders, nonEmptyRows);
      coverageTabs.push(cov);
      if (!cov.mapped) {
        unmappedTabs.push(sheetName);
      }
      if (cov.missingRequired.length > 0) {
        missingRequiredColumns.push({ sheetName, missing: cov.missingRequired });
      }
      upsertMapping.run(
        sheetName,
        cov.targetTable || 'unmapped',
        JSON.stringify(cov.missingRequired),
        JSON.stringify(rawHeaders.filter((h) => !cov.unmappedColumns.includes(h) && !h.startsWith('Col_'))),
        JSON.stringify(cov.unmappedColumns),
        cov.coveragePct
      );

      const mapping = findTabMapping(sheetName);
      const tabId = mapping?.id || 'unmapped';

      if (tabId === 'products') {
        const upsertProd = db.prepare(`
          INSERT INTO products (
            id, slug, name, subtitle, collection, price, original_price, discount_percent,
            color_pattern, sizes, stock_detail, total_stock, fabric, gsm_standard,
            feng_shui, rating, review_count, website_url, status, source, external_key, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', 'sheet', ?, datetime('now'))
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
            external_key = excluded.external_key,
            updated_at = datetime('now')
        `);
        const upsertVar = db.prepare(`
          INSERT INTO product_variants (product_id, color, size, stock, standard_stock, source, external_key, updated_at)
          VALUES (?, ?, ?, ?, 50, 'sheet', ?, datetime('now'))
          ON CONFLICT(product_id, color, size) DO UPDATE SET
            stock = excluded.stock,
            updated_at = datetime('now')
        `);
        for (const row of nonEmptyRows) {
          const id = resolveFieldFromRow(row, mapping.columns.id.aliases) || resolveFieldFromRow(row, mapping.columns.name.aliases);
          if (!id) { skippedCount += 1; continue; }
          const existing = db.prepare('SELECT id FROM products WHERE id = ?').get(String(id));
          const url = resolveFieldFromRow(row, mapping.columns.website_url.aliases) || null;
          const slug = extractSlugFromUrl(url, id);
          const colorPat = resolveFieldFromRow(row, mapping.columns.color_pattern.aliases) ?? null;
          const sizes = resolveFieldFromRow(row, mapping.columns.sizes.aliases) ?? null;
          const stockDetail = resolveFieldFromRow(row, mapping.columns.stock_detail.aliases) ?? null;
          upsertProd.run(
            String(id),
            slug,
            String(resolveFieldFromRow(row, mapping.columns.name.aliases) || id),
            resolveFieldFromRow(row, mapping.columns.subtitle.aliases) ?? null,
            resolveFieldFromRow(row, mapping.columns.collection.aliases) ?? null,
            toNumber(resolveFieldFromRow(row, mapping.columns.price.aliases), 0),
            resolveFieldFromRow(row, mapping.columns.original_price.aliases) != null
              ? toNumber(resolveFieldFromRow(row, mapping.columns.original_price.aliases), null)
              : null,
            toNumber(resolveFieldFromRow(row, mapping.columns.discount_percent.aliases), 0),
            colorPat,
            sizes,
            stockDetail,
            toNumber(resolveFieldFromRow(row, mapping.columns.total_stock.aliases), 0),
            resolveFieldFromRow(row, mapping.columns.fabric.aliases) ?? null,
            resolveFieldFromRow(row, mapping.columns.gsm_standard.aliases) ?? null,
            resolveFieldFromRow(row, mapping.columns.feng_shui.aliases) ?? null,
            toNumber(resolveFieldFromRow(row, mapping.columns.rating.aliases), 5),
            toNumber(resolveFieldFromRow(row, mapping.columns.review_count.aliases), 0),
            url ?? null,
            String(id)
          );
          const vars = parseStockDetailToVariants(stockDetail, colorPat, sizes);
          for (const v of vars) {
            upsertVar.run(String(id), v.color, v.size, v.stock, `${id}:${v.color}:${v.size}`);
          }
          totalRowsAffected += 1;
          if (existing) updatedCount += 1; else addedCount += 1;
        }
      } else if (tabId === 'orders') {
        // Sheet wins conflict rule per owner direction (#1 in Mục 12)
        const upsertOrder = db.prepare(`
          INSERT INTO orders (
            order_code, order_date, order_time, customer_name, phone, email, address,
            ward, district, province, full_address, products_summary, variants_summary,
            quantities_summary, subtotal, shipping_fee, discount_amount, voucher_code,
            total_amount, payment_method, payment_status, notes, order_status, source,
            tracking_code, carrier, external_key, manual_overrides_json, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '{}', datetime('now'))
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
            manual_overrides_json = '{}',
            updated_at = datetime('now')
        `);
        const insertAudit = db.prepare(`
          INSERT INTO audit_log (user_email, action, entity_type, entity_id, old_value_json, new_value_json)
          VALUES ('system_sync', 'sheet_overwrite', 'order', ?, ?, ?)
        `);

        for (const row of nonEmptyRows) {
          const code = resolveFieldFromRow(row, mapping.columns.order_code.aliases);
          if (!code) { skippedCount += 1; continue; }
          const orderCode = String(code);
          const existing = db.prepare('SELECT * FROM orders WHERE order_code = ?').get(orderCode);

          const nextPaymentStatus = resolveFieldFromRow(row, mapping.columns.payment_status.aliases) ?? null;
          const nextOrderStatus = resolveFieldFromRow(row, mapping.columns.order_status.aliases) ?? null;
          const nextNotes = resolveFieldFromRow(row, mapping.columns.notes.aliases) ?? null;
          const nextTracking = resolveFieldFromRow(row, mapping.columns.tracking_code.aliases) ?? null;
          const nextCarrier = resolveFieldFromRow(row, mapping.columns.carrier.aliases) ?? null;

          if (existing) {
            let overrides = {};
            try { overrides = JSON.parse(existing.manual_overrides_json || '{}'); } catch { overrides = {}; }
            const hasManualFields = Object.keys(overrides).length > 0;
            if (
              hasManualFields &&
              (existing.order_status !== nextOrderStatus ||
                existing.payment_status !== nextPaymentStatus ||
                existing.notes !== nextNotes)
            ) {
              conflictCount += 1;
              insertAudit.run(
                orderCode,
                JSON.stringify({
                  order_status: existing.order_status,
                  payment_status: existing.payment_status,
                  tracking_code: existing.tracking_code,
                  notes: existing.notes,
                }),
                JSON.stringify({
                  order_status: nextOrderStatus,
                  payment_status: nextPaymentStatus,
                  tracking_code: nextTracking,
                  notes: nextNotes,
                })
              );
            }
          }

          const rawPhone = resolveFieldFromRow(row, mapping.columns.phone.aliases);
          upsertOrder.run(
            orderCode,
            resolveFieldFromRow(row, mapping.columns.order_date.aliases) ?? null,
            resolveFieldFromRow(row, mapping.columns.order_time.aliases) ?? null,
            resolveFieldFromRow(row, mapping.columns.customer_name.aliases) ?? null,
            rawPhone ? String(rawPhone) : null,
            resolveFieldFromRow(row, mapping.columns.email.aliases) ?? null,
            resolveFieldFromRow(row, mapping.columns.address.aliases) ?? null,
            resolveFieldFromRow(row, mapping.columns.ward.aliases) ?? null,
            resolveFieldFromRow(row, mapping.columns.district.aliases) ?? null,
            resolveFieldFromRow(row, mapping.columns.province.aliases) ?? null,
            resolveFieldFromRow(row, mapping.columns.full_address.aliases) ?? null,
            resolveFieldFromRow(row, mapping.columns.products_summary.aliases) ?? null,
            resolveFieldFromRow(row, mapping.columns.variants_summary.aliases) ?? null,
            resolveFieldFromRow(row, mapping.columns.quantities_summary.aliases) != null
              ? String(resolveFieldFromRow(row, mapping.columns.quantities_summary.aliases))
              : null,
            toNumber(resolveFieldFromRow(row, mapping.columns.subtotal.aliases), 0),
            toNumber(resolveFieldFromRow(row, mapping.columns.shipping_fee.aliases), 0),
            toNumber(resolveFieldFromRow(row, mapping.columns.discount_amount.aliases), 0),
            resolveFieldFromRow(row, mapping.columns.voucher_code.aliases) ?? null,
            toNumber(resolveFieldFromRow(row, mapping.columns.total_amount.aliases), 0),
            resolveFieldFromRow(row, mapping.columns.payment_method.aliases) ?? null,
            nextPaymentStatus,
            nextNotes,
            nextOrderStatus,
            resolveFieldFromRow(row, mapping.columns.source.aliases) || 'website',
            nextTracking,
            nextCarrier,
            orderCode
          );
          totalRowsAffected += 1;
          if (existing) updatedCount += 1; else addedCount += 1;
        }
        rebuildCustomersFromOrders(db);
      } else if (tabId === 'order_items') {
        const upsertOrderItem = db.prepare(`
          INSERT INTO order_items (
            order_code, order_date, customer_name, product_name, color, size, quantity, unit_price, line_total, product_id, variant_id
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(order_code, product_name, color, size) DO UPDATE SET
            order_date = excluded.order_date,
            customer_name = excluded.customer_name,
            quantity = excluded.quantity,
            unit_price = excluded.unit_price,
            line_total = excluded.line_total,
            product_id = COALESCE(excluded.product_id, order_items.product_id),
            variant_id = COALESCE(excluded.variant_id, order_items.variant_id)
        `);
        for (const row of nonEmptyRows) {
          const code = resolveFieldFromRow(row, mapping.columns.order_code.aliases);
          const productName = resolveFieldFromRow(row, mapping.columns.product_name.aliases);
          if (!code || !productName) { skippedCount += 1; continue; }
          const color = String(resolveFieldFromRow(row, mapping.columns.color.aliases) || '');
          const size = String(resolveFieldFromRow(row, mapping.columns.size.aliases) || '');
          const pid = resolveProductId(db, productName);
          const vid = pid
            ? db.prepare('SELECT id FROM product_variants WHERE product_id = ? AND upper(size) = upper(?) LIMIT 1').get(pid, size)?.id || null
            : null;
          upsertOrderItem.run(
            String(code),
            resolveFieldFromRow(row, mapping.columns.order_date.aliases) ?? null,
            resolveFieldFromRow(row, mapping.columns.customer_name.aliases) ?? null,
            String(productName),
            color,
            size,
            toNumber(resolveFieldFromRow(row, mapping.columns.quantity.aliases), 1),
            toNumber(resolveFieldFromRow(row, mapping.columns.unit_price.aliases), 0),
            toNumber(resolveFieldFromRow(row, mapping.columns.line_total.aliases), 0),
            pid,
            vid
          );
          totalRowsAffected += 1;
          addedCount += 1;
        }
      } else if (tabId === 'accounting') {
        // Parse by exact column indices so duplicate "Số Lượng"/"Đơn Giá" never overwrite NVL!
        const idxMap = {
          matName: rawHeaders.indexOf('Nguyên Vật Liệu'),
          supplier: rawHeaders.indexOf('Xưởng'),
          unit: rawHeaders.indexOf('Đơn vị'),
          matQty: rawHeaders.indexOf('Số Lượng'),
          matPrice: rawHeaders.indexOf('Đơn Giá'),
          matTotal: rawHeaders.indexOf('Thành Tiền'),
          used: rawHeaders.indexOf('Đã Sử Dụng'),
          stock: rawHeaders.indexOf('Tồn Kho'),
          notes: rawHeaders.indexOf('Ghi Chú'),
          settlement: rawHeaders.indexOf('TẤT TOÁN'),
          prodLabel: rawHeaders.indexOf('Sản Phẩm (Pyjama)'),
          prodQty: rawHeaders.lastIndexOf('Số Lượng'),
          prodPrice: rawHeaders.lastIndexOf('Đơn Giá'),
          prodTotal: rawHeaders.indexOf('Tổng'),
        };
        const upsertCost = db.prepare(`
          INSERT INTO cost_items (product_id, category, name, supplier, unit, quantity, unit_price, total_amount, used_note, stock_remaining, notes, source, external_key, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'sheet', ?, datetime('now'))
          ON CONFLICT(external_key) DO UPDATE SET
            supplier = excluded.supplier,
            unit = excluded.unit,
            quantity = COALESCE(excluded.quantity, cost_items.quantity),
            unit_price = COALESCE(excluded.unit_price, cost_items.unit_price),
            total_amount = excluded.total_amount,
            used_note = excluded.used_note,
            stock_remaining = excluded.stock_remaining,
            notes = excluded.notes,
            updated_at = datetime('now')
        `);
        const upsertProdCost = db.prepare(`
          INSERT INTO product_costs (product_id, variant_label, size, batch_qty, unit_cost, total_cost, source, external_key, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, 'sheet', ?, datetime('now'))
          ON CONFLICT(external_key) DO UPDATE SET
            product_id = COALESCE(excluded.product_id, product_costs.product_id),
            batch_qty = excluded.batch_qty,
            unit_cost = excluded.unit_cost,
            total_cost = excluded.total_cost,
            updated_at = datetime('now')
        `);

        rawNonEmptyRows.forEach((rawRow, rIdx) => {
          const getAt = (colIdx) => (colIdx >= 0 ? normalizeCell(rawRow[colIdx]) : null);
          const settleVal = getAt(idxMap.settlement);
          if (settleVal) {
            db.prepare("INSERT OR REPLACE INTO app_settings (key, value, updated_at) VALUES ('ketoan_settlement_text', ?, datetime('now'))").run(String(settleVal));
          }
          const matName = getAt(idxMap.matName);
          if (matName) {
            const name = String(matName);
            const supplier = String(getAt(idxMap.supplier) || '');
            const qty = idxMap.matQty >= 0 && idxMap.matQty !== idxMap.prodQty ? parseVndNumber(getAt(idxMap.matQty), null) : null;
            const unitPrice = idxMap.matPrice >= 0 && idxMap.matPrice !== idxMap.prodPrice ? parseVndNumber(getAt(idxMap.matPrice), null) : null;
            upsertCost.run(
              null,
              classifyCostCategory(name, supplier),
              name,
              supplier,
              String(getAt(idxMap.unit) || ''),
              qty,
              unitPrice,
              parseVndNumber(getAt(idxMap.matTotal), 0) || 0,
              String(getAt(idxMap.used) || ''),
              getAt(idxMap.stock) !== null ? parseVndNumber(getAt(idxMap.stock), null) : null,
              String(getAt(idxMap.notes) || ''),
              `ketoan-item-${rIdx}`
            );
            totalRowsAffected += 1;
            addedCount += 1;
          }
          const prodLabel = getAt(idxMap.prodLabel);
          if (prodLabel) {
            const label = String(prodLabel);
            const sizeMatch = label.match(/\(([^)]+)\)/);
            const size = sizeMatch ? sizeMatch[1].trim().toUpperCase() : '';
            const pid = resolveProductId(db, label);
            upsertProdCost.run(
              pid,
              label,
              size,
              parseVndNumber(getAt(idxMap.prodQty), 0) || 0,
              parseVndNumber(getAt(idxMap.prodPrice), 0) || 0,
              parseVndNumber(getAt(idxMap.prodTotal), 0) || 0,
              `ketoan-prod-${label.toLowerCase()}`
            );
          }
        });
      } else if (tabId === 'cskh_bot2') {
        let mode = 'metrics';
        let subHeaders = [];
        const upsertInsight = db.prepare(`
          INSERT INTO cskh_insights (external_key, category, topic, pain_point, psychology, frequency, platform, motivation, solution, source, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'sheet', datetime('now'))
          ON CONFLICT(external_key) DO UPDATE SET
            category = excluded.category,
            topic = excluded.topic,
            pain_point = excluded.pain_point,
            psychology = excluded.psychology,
            frequency = excluded.frequency,
            platform = excluded.platform,
            motivation = excluded.motivation,
            solution = excluded.solution,
            updated_at = datetime('now')
        `);
        const upsertScript = db.prepare(`
          INSERT INTO cskh_scripts (external_key, category, situation, customer_trigger, script_template, psychological_trigger, closing_tip, source, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, 'sheet', datetime('now'))
          ON CONFLICT(external_key) DO UPDATE SET
            category = excluded.category,
            situation = excluded.situation,
            customer_trigger = excluded.customer_trigger,
            script_template = excluded.script_template,
            psychological_trigger = excluded.psychological_trigger,
            closing_tip = excluded.closing_tip,
            updated_at = datetime('now')
        `);

        for (const r of nonEmptyRows) {
          const vals = rawHeaders.map((col) => r[col]);
          const c0 = vals[0] != null ? String(vals[0]).trim() : '';
          if (c0.includes('KHỐI 7')) { mode = 'insights_header'; continue; }
          if (c0.includes('KHỐI 8')) { mode = 'scripts_header'; continue; }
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
          if (mode === 'insights' && c0) {
            const obj = {};
            subHeaders.forEach((sh, idx) => { obj[sh] = vals[idx] != null ? String(vals[idx]).trim() : ''; });
            upsertInsight.run(
              c0,
              obj['Phân Loại Insight'] || '',
              obj['Chủ Đề Cốt Lõi'] || '',
              obj['Nội Dung Câu Hỏi / Băn Khoăn / Nỗi Đau Thực Tế'] || '',
              obj['Tâm Lý & Cảm Xúc Khách Hàng'] || '',
              obj['Tần Suất Bắt Gặp'] || '',
              obj['Nền Tảng Thu Thập'] || '',
              obj['Mổ Xẻ Động Cơ Ẩn Sâu'] || '',
              obj['Giải Pháp & Hướng Tư Vấn Cho Shop'] || ''
            );
            totalRowsAffected += 1;
            addedCount += 1;
          } else if (mode === 'scripts' && c0) {
            const obj = {};
            subHeaders.forEach((sh, idx) => { obj[sh] = vals[idx] != null ? String(vals[idx]).trim() : ''; });
            upsertScript.run(
              c0,
              obj['Phân Loại Kịch Bản'] || '',
              obj['Tình Huống / Bối Cảnh Áp Dụng'] || '',
              obj['Câu Nói Kích Hoạt Của Khách'] || '',
              obj['Kịch Bản Tư Vấn & Chốt Đơn (Mẫu Copy Gửi Khách)'] || '',
              obj['Đòn Bẩy Tâm Lý (Psychological Trigger)'] || '',
              obj['Mẹo Chốt Đơn Thực Chiến Cho CSKH'] || ''
            );
            totalRowsAffected += 1;
            addedCount += 1;
          }
        }
      } else if (tabId === 'kol' || tabId === 'koc') {
        const isKoc = tabId === 'koc';
        const upsertCreator = db.prepare(`
          INSERT INTO creators (
            creator_type, name, tiktok_id, tiktok_url, instagram_url, facebook_url,
            phone, address, niche, followers_text, followers_count, gmv_28d_text, gmv_28d_value,
            status, notes, sort_order, source, external_key, updated_at
          ) VALUES (?, ?, ?, ?, ?, '', '', '', ?, ?, ?, ?, ?, 'not_contacted', ?, ?, 'sheet', ?, datetime('now'))
          ON CONFLICT(external_key) DO UPDATE SET
            name = excluded.name,
            tiktok_id = CASE WHEN excluded.tiktok_id != '' THEN excluded.tiktok_id ELSE creators.tiktok_id END,
            tiktok_url = CASE WHEN excluded.tiktok_url != '' THEN excluded.tiktok_url ELSE creators.tiktok_url END,
            instagram_url = CASE WHEN excluded.instagram_url != '' THEN excluded.instagram_url ELSE creators.instagram_url END,
            niche = excluded.niche,
            followers_text = excluded.followers_text,
            followers_count = excluded.followers_count,
            gmv_28d_text = excluded.gmv_28d_text,
            gmv_28d_value = excluded.gmv_28d_value,
            notes = excluded.notes,
            updated_at = datetime('now')
        `);
        nonEmptyRows.forEach((r, idx) => {
          const name = String(resolveFieldFromRow(r, mapping.columns.name.aliases) || '').trim();
          if (!name) { skippedCount += 1; return; }
          const tUrl = String(resolveFieldFromRow(r, mapping.columns.tiktok_url.aliases) || '').trim();
          const tId = normalizeTiktokId(
            (isKoc ? resolveFieldFromRow(r, mapping.columns.tiktok_id.aliases) : '') || tUrl
          );
          const fText = isKoc ? String(resolveFieldFromRow(r, mapping.columns.followers_text.aliases) || '').trim() : '';
          const gText = isKoc ? String(resolveFieldFromRow(r, mapping.columns.gmv_28d_text.aliases) || '').trim() : '';
          const stt = Number(resolveFieldFromRow(r, mapping.columns.sort_order.aliases)) || idx + 1;
          const key = isKoc ? `koc-${tId || stt}` : `kol-${stt}-${name.toLowerCase().slice(0, 30)}`;
          upsertCreator.run(
            isKoc ? 'KOC' : 'KOL',
            name,
            tId,
            tUrl,
            isKoc ? '' : String(resolveFieldFromRow(r, mapping.columns.instagram_url.aliases) || '').trim(),
            String(resolveFieldFromRow(r, mapping.columns.niche.aliases) || '').trim(),
            fText,
            parseFollowersCount(fText),
            gText,
            parseGmvMillion(gText),
            String(resolveFieldFromRow(r, mapping.columns.notes.aliases) || '').trim(),
            stt,
            key
          );
          totalRowsAffected += 1;
          addedCount += 1;
        });
      } else if (tabId === 'lookbook_models') {
        const upsertModel = db.prepare(`
          INSERT INTO lookbook_models (sort_order, manager_name, contact, cost_text, cost_amount, drive_url, source, external_key, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, 'sheet', ?, datetime('now'))
          ON CONFLICT(external_key) DO UPDATE SET
            contact = excluded.contact,
            cost_text = excluded.cost_text,
            cost_amount = excluded.cost_amount,
            drive_url = excluded.drive_url,
            updated_at = datetime('now')
        `);
        nonEmptyRows.forEach((r, idx) => {
          const manager = String(resolveFieldFromRow(r, mapping.columns.manager_name.aliases) || '').trim();
          if (!manager) return;
          const rawContact = resolveFieldFromRow(r, mapping.columns.contact.aliases);
          const contact = normalizePhoneVN(rawContact) || String(rawContact || '').trim();
          const costText = String(resolveFieldFromRow(r, mapping.columns.cost_text.aliases) || '').trim();
          const stt = Number(resolveFieldFromRow(r, mapping.columns.sort_order.aliases)) || idx + 1;
          upsertModel.run(
            stt,
            manager,
            contact,
            costText,
            parseVndNumber(costText, 0) || 0,
            String(resolveFieldFromRow(r, mapping.columns.drive_url.aliases) || '').trim(),
            `lookbook-${stt}-${manager.toLowerCase()}`
          );
          totalRowsAffected += 1;
          addedCount += 1;
        });
      } else if (tabId === 'marketing_docs') {
        const upsertDoc = db.prepare(`
          INSERT INTO marketing_docs (title, doc_type, owner_name, url, source, external_key, updated_at)
          VALUES (?, 'plan', ?, ?, 'sheet', ?, datetime('now'))
          ON CONFLICT(external_key) DO UPDATE SET
            url = excluded.url,
            updated_at = datetime('now')
        `);
        nonEmptyRows.forEach((r, idx) => {
          const label = String(r[rawHeaders[0]] || 'Kế hoạch Marketing').trim();
          const url = String(resolveFieldFromRow(r, mapping.columns.url.aliases) || r[rawHeaders[1]] || '').trim();
          if (!url) return;
          const ownerMatch = label.match(/\(([^)]+)\)/);
          upsertDoc.run(label, ownerMatch ? ownerMatch[1] : '', url, `mkt-doc-${idx}-${label.toLowerCase()}`);
          totalRowsAffected += 1;
          addedCount += 1;
        });
      } else if (tabId === 'studios') {
        const upsertStudio = db.prepare(`
          INSERT INTO studios (name, address, area, phone, price_text, price_min, threads_url, instagram_url, description, visited, source, external_key, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'sheet', ?, datetime('now'))
          ON CONFLICT(external_key) DO UPDATE SET
            address = excluded.address,
            phone = excluded.phone,
            price_text = excluded.price_text,
            description = excluded.description,
            updated_at = datetime('now')
        `);
        nonEmptyRows.forEach((r, idx) => {
          const name = String(resolveFieldFromRow(r, mapping.columns.name.aliases) || '').trim();
          if (!name) return;
          const addr = String(resolveFieldFromRow(r, mapping.columns.address.aliases) || '').trim();
          const priceText = String(resolveFieldFromRow(r, mapping.columns.price_text.aliases) || '').trim();
          const visitedRaw = String(resolveFieldFromRow(r, mapping.columns.visited.aliases) || '').trim();
          upsertStudio.run(
            name,
            addr,
            extractArea(addr),
            String(resolveFieldFromRow(r, mapping.columns.phone.aliases) || '').trim(),
            priceText,
            parseVndNumber(priceText.split(/[–-]/)[0], 0) || 0,
            String(resolveFieldFromRow(r, mapping.columns.threads_url.aliases) || '').trim(),
            String(resolveFieldFromRow(r, mapping.columns.instagram_url.aliases) || '').trim(),
            String(resolveFieldFromRow(r, mapping.columns.description.aliases) || '').trim(),
            visitedRaw ? 1 : 0,
            `studio-${idx}-${name.toLowerCase().slice(0, 35)}`
          );
          totalRowsAffected += 1;
          addedCount += 1;
        });
      } else if (tabId === 'creator_jobs') {
        const upsertJob = db.prepare(`
          INSERT INTO creator_jobs (creator_id, product_id, product_name_raw, platform, video_url, source, external_key, updated_at)
          VALUES (?, ?, ?, ?, ?, 'sheet', ?, datetime('now'))
          ON CONFLICT(external_key) DO UPDATE SET
            creator_id = COALESCE(excluded.creator_id, creator_jobs.creator_id),
            product_id = COALESCE(excluded.product_id, creator_jobs.product_id),
            updated_at = datetime('now')
        `);
        let lastCreatorId = null;
        let lastProductId = null;
        let lastProductRaw = '';
        nonEmptyRows.forEach((r, idx) => {
          const name = String(resolveFieldFromRow(r, mapping.columns.name.aliases) || '').trim();
          const prodRaw = String(resolveFieldFromRow(r, mapping.columns.product_name.aliases) || '').trim();
          if (name) {
            lastCreatorId = findOrCreateCreator(db, {
              name,
              tiktokId: resolveFieldFromRow(r, mapping.columns.tiktok_id.aliases),
              phone: resolveFieldFromRow(r, mapping.columns.phone.aliases),
              address: String(resolveFieldFromRow(r, mapping.columns.address.aliases) || '').trim(),
              facebookUrl: String(resolveFieldFromRow(r, mapping.columns.facebook_url.aliases) || '').trim(),
              instagramUrl: String(resolveFieldFromRow(r, mapping.columns.instagram_url.aliases) || '').trim(),
              status: 'video_posted',
            });
            lastProductRaw = prodRaw;
            lastProductId = resolveProductId(db, prodRaw);
          }
          const links = [
            { platform: 'tiktok', url: resolveFieldFromRow(r, mapping.columns.tiktok_link.aliases) },
            { platform: 'facebook', url: resolveFieldFromRow(r, mapping.columns.fb_link.aliases) },
            { platform: 'instagram', url: resolveFieldFromRow(r, mapping.columns.ig_link.aliases) },
          ].filter((l) => l.url && String(l.url).trim());
          links.forEach((lk, lIdx) => {
            upsertJob.run(lastCreatorId, lastProductId, lastProductRaw, lk.platform, String(lk.url).trim(), `trajob-${idx}-${lk.platform}-${lIdx}`);
            totalRowsAffected += 1;
            addedCount += 1;
          });
        });
      } else if (tabId === 'sample_form') {
        const upsertForm = db.prepare(`
          INSERT INTO creator_sample_requests (
            creator_id, product_id, submitted_at, full_name, tiktok_id, tiktok_url,
            zalo_phone, gmv_30d, gmv_proof_url, can_reup_meta, product_choice,
            channel_content, content_idea, status, source, external_key, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 'sheet', ?, datetime('now'))
          ON CONFLICT(external_key) DO UPDATE SET
            creator_id = COALESCE(excluded.creator_id, creator_sample_requests.creator_id),
            product_id = COALESCE(excluded.product_id, creator_sample_requests.product_id),
            updated_at = datetime('now')
        `);
        nonEmptyRows.forEach((r, idx) => {
          const tUrl = String(resolveFieldFromRow(r, mapping.columns.tiktok_url.aliases) || '').trim();
          const tid = normalizeTiktokId(resolveFieldFromRow(r, mapping.columns.tiktok_id.aliases) || tUrl);
          const phone = normalizePhoneVN(resolveFieldFromRow(r, mapping.columns.zalo_phone.aliases));
          const fullName = String(resolveFieldFromRow(r, mapping.columns.full_name.aliases) || '').trim();
          const choice = String(resolveFieldFromRow(r, mapping.columns.product_choice.aliases) || '').trim();
          const cid = findOrCreateCreator(db, {
            name: fullName || tid,
            tiktokId: tid,
            tiktokUrl: tUrl,
            phone,
            niche: String(resolveFieldFromRow(r, mapping.columns.channel_content.aliases) || '').trim(),
          });
          upsertForm.run(
            cid,
            resolveProductId(db, choice),
            String(resolveFieldFromRow(r, mapping.columns.submitted_at.aliases) || '').trim(),
            fullName,
            tid,
            tUrl,
            phone,
            String(resolveFieldFromRow(r, mapping.columns.gmv_30d.aliases) || '').trim(),
            String(resolveFieldFromRow(r, mapping.columns.gmv_proof_url.aliases) || '').trim(),
            String(resolveFieldFromRow(r, mapping.columns.can_reup_meta.aliases) || '').trim(),
            choice,
            String(resolveFieldFromRow(r, mapping.columns.channel_content.aliases) || '').trim(),
            String(resolveFieldFromRow(r, mapping.columns.content_idea.aliases) || '').trim(),
            `form-${idx}-${tid || phone || 'row'}`
          );
          totalRowsAffected += 1;
          addedCount += 1;
        });
      } else {
        totalRowsAffected += nonEmptyRows.length;
      }
    }

    const runStatus = missingRequiredColumns.length > 0 ? 'partial' : 'success';
    const coverageObj = {
      tabs: coverageTabs,
      unmappedTabs,
      missingRequiredColumns,
    };
    const runInfo = db.prepare(`
      INSERT INTO sync_runs (
        source_key, trigger_type, status, added_count, updated_count, skipped_count, conflict_count, error_count, details, coverage_json, finished_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
    `).run(
      spreadsheetId,
      triggerType,
      runStatus,
      addedCount,
      updatedCount,
      skippedCount,
      conflictCount,
      missingRequiredColumns.length,
      tabSummaries.map((t) => `${t.sheetName} (${t.rows})`).join(', '),
      JSON.stringify(coverageObj)
    );

    db.exec('COMMIT;');
    emitSyncEvent({ kind: 'sheet_sync', spreadsheetId, status: runStatus, totalRowsAffected });

    return {
      runId: runInfo.lastInsertRowid,
      status: runStatus,
      totalRowsAffected,
      addedCount,
      updatedCount,
      skippedCount,
      conflictCount,
      tabSummaries,
      coverage: coverageObj,
    };
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}

export function extractMasterSheetData(db) {
  const settlementSetting = db.prepare("SELECT value FROM app_settings WHERE key = 'ketoan_settlement_text'").get();
  const costItems = db.prepare('SELECT * FROM cost_items ORDER BY id ASC').all();
  const productCosts = db.prepare('SELECT * FROM product_costs ORDER BY id ASC').all();

  const insights = db.prepare('SELECT * FROM cskh_insights ORDER BY id ASC').all();
  const scripts = db.prepare('SELECT * FROM cskh_scripts ORDER BY id ASC').all();
  const kols = db.prepare("SELECT * FROM creators WHERE creator_type = 'KOL' ORDER BY sort_order ASC, id ASC").all();
  const kocs = db.prepare("SELECT * FROM creators WHERE creator_type = 'KOC' ORDER BY sort_order ASC, id ASC").all();
  const lookbookModels = db.prepare('SELECT * FROM lookbook_models ORDER BY sort_order ASC, id ASC').all();
  const marketingDocs = db.prepare('SELECT * FROM marketing_docs ORDER BY id ASC').all();
  const studios = db.prepare('SELECT * FROM studios ORDER BY id ASC').all();
  const jobs = db
    .prepare(
      `SELECT j.*, c.name AS creator_name, c.phone AS creator_phone, c.address AS creator_address, c.tiktok_id AS creator_tiktok_id, c.facebook_url AS creator_fb_url, c.instagram_url AS creator_ig_url
       FROM creator_jobs j
       LEFT JOIN creators c ON c.id = j.creator_id
       ORDER BY j.id ASC`
    )
    .all();
  const forms = db.prepare('SELECT * FROM creator_sample_requests ORDER BY id ASC').all();

  const bot2Meta = db
    .prepare("SELECT headers_json, synced_at FROM dynamic_sheet_tabs WHERE sheet_name = 'telegram_bot_2' LIMIT 1")
    .get();
  const bot2Headers = bot2Meta ? JSON.parse(bot2Meta.headers_json || '[]') : [];

  // Group creator_jobs by sheet row index (trajob-<idx>-...) when preserving legacy jobDeliverables shape
  const groupedJobs = [];
  const rowBucket = new Map();
  for (const j of jobs) {
    const m = String(j.external_key || '').match(/^trajob-(\d+)-/);
    const bucketKey = m ? `row-${m[1]}` : `single-${j.id}`;
    if (!rowBucket.has(bucketKey)) {
      const entry = {
        id: j.id,
        creator_id: j.creator_id,
        'Họ và Tên': j.creator_name || '',
        'Loại Sản Phẩm': j.product_name_raw,
        'Địa Chỉ': j.creator_address || '',
        'Số Điện Thoại': j.creator_phone || '',
        Facebook: j.creator_fb_url || '',
        'Link Fb': '',
        Instagram: j.creator_ig_url || '',
        'Link ig': '',
        Tiktok: j.creator_tiktok_id || '',
        'Link Tiktok': '',
      };
      rowBucket.set(bucketKey, entry);
      groupedJobs.push(entry);
    }
    const target = rowBucket.get(bucketKey);
    if (j.platform === 'facebook') target['Link Fb'] = j.video_url;
    else if (j.platform === 'instagram') target['Link ig'] = j.video_url;
    else target['Link Tiktok'] = j.video_url;
  }

  return {
    accounting: {
      totalSettlement: settlementSetting?.value || null,
      materials: costItems.map((m) => ({
        id: m.id,
        category: m.category,
        item: m.name,
        supplier: m.supplier,
        unit: m.unit,
        qty: m.quantity ?? '',
        unitPrice: m.unit_price != null ? m.unit_price : '',
        amount: m.total_amount,
        used: m.used_note,
        stock: m.stock_remaining ?? '',
        note: m.notes,
      })),
      unitCosts: productCosts.map((u) => ({
        id: u.id,
        product_id: u.product_id,
        product: u.variant_label,
        qty: u.batch_qty,
        unitPrice: u.unit_cost,
        total: u.total_cost,
      })),
      syncedAt: costItems[0]?.updated_at || null,
    },
    bot2: {
      banner: bot2Headers[0] || '',
      lastSync: bot2Headers[1] || '',
      statusBanner: bot2Headers[3] || '',
      metrics: [],
      insights: insights.map((i) => ({
        id: i.id,
        'Mã ID': i.external_key,
        'Phân Loại Insight': i.category,
        'Chủ Đề Cốt Lõi': i.topic,
        'Nội Dung Câu Hỏi / Băn Khoăn / Nỗi Đau Thực Tế': i.pain_point,
        'Tâm Lý & Cảm Xúc Khách Hàng': i.psychology,
        'Tần Suất Bắt Gặp': i.frequency,
        'Nền Tảng Thu Thập': i.platform,
        'Mổ Xẻ Động Cơ Ẩn Sâu': i.motivation,
        'Giải Pháp & Hướng Tư Vấn Cho Shop': i.solution,
      })),
      scripts: scripts.map((s) => ({
        id: s.id,
        is_effective: s.is_effective,
        'Mã ID': s.external_key,
        'Phân Loại Kịch Bản': s.category,
        'Tình Huống / Bối Cảnh Áp Dụng': s.situation,
        'Câu Nói Kích Hoạt Của Khách': s.customer_trigger,
        'Kịch Bản Tư Vấn & Chốt Đơn (Mẫu Copy Gửi Khách)': s.script_template,
        'Đòn Bẩy Tâm Lý (Psychological Trigger)': s.psychological_trigger,
        'Mẹo Chốt Đơn Thực Chiến Cho CSKH': s.closing_tip,
      })),
      syncedAt: bot2Meta?.synced_at || null,
    },
    kols: kols.map((k) => ({
      id: k.id,
      STT: k.sort_order,
      'Tên Trong Danh Sách': k.name,
      Instagram: k.instagram_url,
      Tiktok: k.tiktok_url,
      'Lĩnh Vực / Nội Dung': k.niche,
      'Ghi Chú': k.notes,
      status: k.status,
    })),
    kocs: kocs.map((k) => ({
      id: k.id,
      STT: k.sort_order,
      'Tên kênh': k.name,
      'TikTok ID': k.tiktok_id,
      'Link kênh TikTok': k.tiktok_url,
      Followers: k.followers_text,
      'GMV 28 ngày (FastMoss)': k.gmv_28d_text,
      'Ngành hàng / Sản phẩm chính': k.niche,
      'Ghi chú': k.notes,
      status: k.status,
    })),
    lookbookModels: lookbookModels.map((m) => ({
      id: m.id,
      STT: m.sort_order,
      'Quản Lý': m.manager_name,
      'Liên Hệ': m.contact,
      'Chi Phí': m.cost_text,
      'Sản Phẩm': m.drive_url,
    })),
    marketingLinks: marketingDocs.map((d) => ({
      id: d.id,
      label: d.title,
      url: d.url,
      owner_name: d.owner_name,
      updated_at: d.updated_at,
    })),
    homestays: studios.map((s) => ({
      id: s.id,
      'Tên Homestay': s.name,
      'Địa Chỉ': s.address,
      'Số Điện Thoại': s.phone,
      'Chi Phí': s.price_text,
      'Link Threads': s.threads_url,
      'Link Instagram': s.instagram_url,
      'Mô Tả': s.description,
      'Đã Đi': s.visited ? s.visited_date || 'Đã đi' : '',
      feedback: s.feedback,
    })),
    jobDeliverables: groupedJobs,
    sampleRegistrations: forms.map((f) => ({
      id: f.id,
      creator_id: f.creator_id,
      'Dấu thời gian': f.submitted_at,
      'ID Tikotk của bạn': f.tiktok_id,
      'Link kênh TikTok của bạn': f.tiktok_url,
      'Họ và tên': f.full_name,
      'Số điện thoại Zalo ( mở công khai )': f.zalo_phone,
      'GMV 30 ngày gần nhất ( ví dụ: 30.000.000) kèm ảnh minh chứng ở dưới': f.gmv_30d,
      'Chọn sản phẩm trải nghiệm ( có thể chọn 1 trong 2 hoặc cả 2 )': f.product_choice,
      'Content của kênh bạn ?': f.channel_content,
      'Bạn sẽ sử dụng content nào đối với sản phẩm pyjama của QuanNguyenS? ( brief qua ý tưởng content ở mục khác )': f.content_idea,
      'Bạn có thể Reup qua Meta ( Facebook or IG or Thread) không? \nSẼ ĐƯỢC ƯU TIÊN NHẬN MẪU': f.can_reup_meta,
      'Ảnh minh chứng GMV': f.gmv_proof_url,
      status: f.status,
    })),
    sampleFormUrl: 'https://forms.gle/A88SRxTZgwE8PWWD7',
  };
}

async function fetchViaHtmlviewAndGviz(spreadsheetId, fetchFn = fetch) {
  const htmlRes = await fetchFn(`https://docs.google.com/spreadsheets/d/${spreadsheetId}/htmlview`, {
    headers: { 'User-Agent': 'QNS-Dashboard-Sync/1.0' },
    redirect: 'follow',
  });
  if (!htmlRes.ok) return null;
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
    const csvRes = await fetchFn(
      `https://docs.google.com/spreadsheets/d/${spreadsheetId}/gviz/tq?tqx=out:csv&gid=${def.gid}`,
      { headers: { 'User-Agent': 'QNS-Dashboard-Sync/1.0' }, redirect: 'follow' }
    );
    const contentType = csvRes.headers.get('content-type') || '';
    if (!csvRes.ok || !contentType.includes('text/csv')) return null;
    const csvText = await csvRes.text();
    const wb = XLSX.read(csvText, { type: 'string' });
    const aoa = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: null });
    tabs.push({ sheetName: def.name, aoa });
  }
  return tabs;
}

function updateSourceAuthMode(db, sourceId, authMode) {
  db.prepare('UPDATE sheet_sources SET auth_mode = ? WHERE spreadsheet_id = ?').run(authMode, sourceId);
  db.prepare('UPDATE sync_sources SET auth_mode = ?, updated_at = datetime(\'now\') WHERE source_key = ?').run(
    authMode,
    sourceId
  );
}

function recordSyncFailure(db, sourceId, triggerType, statusLabel, msg) {
  db.prepare(`
    UPDATE sheet_sources SET last_synced_at = datetime('now'), last_status = ?, last_message = ? WHERE spreadsheet_id = ?
  `).run(statusLabel, msg, sourceId);
  db.prepare(`
    UPDATE sync_sources SET last_synced_at = datetime('now'), last_status = ?, last_message = ?, updated_at = datetime('now') WHERE source_key = ?
  `).run(statusLabel, msg, sourceId);
  db.prepare(`
    INSERT INTO sync_runs (source_key, trigger_type, status, error_count, details, finished_at)
    VALUES (?, ?, 'error', 1, ?, datetime('now'))
  `).run(sourceId, triggerType, msg);
  db.prepare(`
    INSERT INTO sync_logs (source_type, target, status, details, records_affected)
    VALUES ('google_sheets', ?, 'error', ?, 0)
  `).run(sourceId, msg);
}

function recordSyncSuccess(db, sourceId, sourceType, summaryPrefix, ingestResult) {
  const summaryText = ingestResult.tabSummaries.map((t) => `${t.sheetName} (${t.rows} dòng)`).join(', ');
  const msg =
    ingestResult.status === 'partial'
      ? `Lỗi một phần (thiếu cột bắt buộc): ${ingestResult.coverage.missingRequiredColumns
          .map((m) => `${m.sheetName}: ${m.missing.join(', ')}`)
          .join('; ')}`
      : `${summaryPrefix}: ${summaryText}`;

  db.prepare(`
    UPDATE sheet_sources
    SET last_synced_at = datetime('now'), last_status = ?, last_message = ?, row_count = ?
    WHERE spreadsheet_id = ?
  `).run(ingestResult.status, msg, ingestResult.totalRowsAffected, sourceId);

  db.prepare(`
    UPDATE sync_sources
    SET last_synced_at = datetime('now'), last_status = ?, last_message = ?, row_count = ?, updated_at = datetime('now')
    WHERE source_key = ?
  `).run(ingestResult.status, msg, ingestResult.totalRowsAffected, sourceId);

  db.prepare(`
    INSERT INTO sync_logs (source_type, target, status, details, records_affected)
    VALUES (?, ?, ?, ?, ?)
  `).run(sourceType, sourceId, ingestResult.status, msg, ingestResult.totalRowsAffected);

  return {
    ok: true,
    spreadsheetId: sourceId,
    status: ingestResult.status,
    message: msg,
    recordsAffected: ingestResult.totalRowsAffected,
    tabs: ingestResult.tabSummaries,
    coverage: ingestResult.coverage,
  };
}

export async function syncGoogleSheetSource(db, source, triggerType = 'manual', options = {}) {
  const fetchFn = options.fetchFn || fetch;
  const credsList =
    options.credentials !== undefined
      ? (Array.isArray(options.credentials) ? options.credentials : options.credentials ? [options.credentials] : [])
      : loadAllServiceAccountCredentials();
  let serviceAccountDeniedMsg = '';

  // 1. Preferred for Private/Restricted Google Sheets: try all configured Service Accounts (OAuth2 JWT -> Google Sheets API v4)
  if (credsList.length > 0) {
    const deniedEmails = [];
    const otherErrors = [];
    for (const creds of credsList) {
      try {
        const apiData = await fetchSpreadsheetTabsWithServiceAccount(source.spreadsheet_id, creds, { fetchFn });
        updateSourceAuthMode(db, source.spreadsheet_id, 'service_account');
        const ingestRes = ingestTabsAoa(db, source.spreadsheet_id, apiData.tabs, triggerType);
        return recordSyncSuccess(
          db,
          source.spreadsheet_id,
          'google_sheets_service_account',
          `Đã đồng bộ (Service Account API v4: ${creds.client_email})`,
          ingestRes
        );
      } catch (saErr) {
        const status = saErr?.status || 0;
        if (status === 403 || status === 404) {
          deniedEmails.push(creds.client_email);
        } else {
          otherErrors.push(`${creds.client_email}: ${saErr?.message || `HTTP ${status}`}`);
        }
      }
    }

    if (deniedEmails.length > 0) {
      serviceAccountDeniedMsg = `HTTP 403: Tài khoản dịch vụ (${deniedEmails.join(', ')}) chưa được cấp quyền Xem trên Google Sheet này. Mở Google Sheet -> Chia sẻ -> thêm email trên với quyền Người xem (Viewer).`;
    } else if (otherErrors.length > 0) {
      serviceAccountDeniedMsg = `Lỗi Service Account API v4: ${otherErrors.join(' | ')}`;
    }

    if (options.allowPublicFallback === false) {
      const statusLabel = deniedEmails.length > 0 ? 'unauthorized' : 'error';
      recordSyncFailure(db, source.spreadsheet_id, triggerType, statusLabel, serviceAccountDeniedMsg);
      return { ok: false, spreadsheetId: source.spreadsheet_id, status: statusLabel, message: serviceAccountDeniedMsg };
    }
  }

  // 2. Fallback for Public Sheets (or transition period before Sheet is restricted)
  const exportUrl = `https://docs.google.com/spreadsheets/d/${source.spreadsheet_id}/export?format=xlsx`;
  try {
    const res = await fetchFn(exportUrl, {
      headers: { 'User-Agent': 'QNS-Dashboard-Sync/1.0' },
      redirect: 'follow',
    });

    if (!res.ok) {
      const apiKey = process.env.GOOGLE_SHEETS_API_KEY;
      if ((res.status === 401 || res.status === 403) && apiKey) {
        const apiUrl = `https://sheets.googleapis.com/v4/spreadsheets/${source.spreadsheet_id}?includeGridData=true&key=${encodeURIComponent(apiKey)}`;
        const apiRes = await fetchFn(apiUrl, { headers: { 'User-Agent': 'QNS-Dashboard-Sync/1.0' } });
        if (apiRes.ok) {
          const json = await apiRes.json();
          const tabs = (json.sheets || []).map((s) => {
            const grid = s.data?.[0]?.rowData || [];
            const aoa = grid.map((r) => (r.values || []).map((c) => c.effectiveValue?.numberValue ?? c.effectiveValue?.stringValue ?? c.formattedValue ?? null));
            return { sheetName: s.properties?.title || 'Sheet', aoa };
          });
          const ingestRes = ingestTabsAoa(db, source.spreadsheet_id, tabs, triggerType);
          return recordSyncSuccess(db, source.spreadsheet_id, 'google_sheets_api', 'Đã đồng bộ (API v4 Key)', ingestRes);
        }
      }

      const gvizTabs = await fetchViaHtmlviewAndGviz(source.spreadsheet_id, fetchFn);
      if (gvizTabs && gvizTabs.length > 0) {
        const ingestRes = ingestTabsAoa(db, source.spreadsheet_id, gvizTabs, triggerType);
        const prefix = serviceAccountDeniedMsg
          ? `Đã đồng bộ (GViz - Lưu ý: ${serviceAccountDeniedMsg})`
          : 'Đã đồng bộ (GViz)';
        return recordSyncSuccess(db, source.spreadsheet_id, 'google_sheets_gviz', prefix, ingestRes);
      }

      const statusLabel = res.status === 401 || res.status === 403 ? 'unauthorized' : 'error';
      const msg =
        serviceAccountDeniedMsg ||
        (res.status === 401 || res.status === 403
          ? `HTTP ${res.status}: Google Sheet đang ở chế độ giới hạn người truy cập. Hãy cấu hình Google Service Account JSON ở mục Hệ thống → Nguồn và đồng bộ và chia sẻ quyền Xem cho email tài khoản dịch vụ.`
          : `HTTP ${res.status} ${res.statusText}`);

      recordSyncFailure(db, source.spreadsheet_id, triggerType, statusLabel, msg);
      return { ok: false, spreadsheetId: source.spreadsheet_id, status: statusLabel, message: msg };
    }

    const buffer = Buffer.from(await res.arrayBuffer());
    const ingestRes = ingestWorkbookBuffer(db, source.spreadsheet_id, buffer, triggerType);
    const prefix = serviceAccountDeniedMsg
      ? `Đã đồng bộ (Public Export - Lưu ý: ${serviceAccountDeniedMsg})`
      : 'Đã đồng bộ';
    return recordSyncSuccess(db, source.spreadsheet_id, 'google_sheets', prefix, ingestRes);
  } catch (err) {
    const msg = serviceAccountDeniedMsg || err?.message || 'Lỗi kết nối Google Sheets';
    recordSyncFailure(db, source.spreadsheet_id, triggerType, 'error', msg);
    return { ok: false, spreadsheetId: source.spreadsheet_id, status: 'error', message: msg };
  }
}

const inFlightSignalSyncs = new Map();

export async function triggerSheetSignalSync(db, payload = {}, options = {}) {
  const data = payload?.data && typeof payload.data === 'object' ? payload.data : {};
  const rawId = String(data.spreadsheet_id || data.spreadsheetId || '').trim();
  const alias = String(data.sheet_alias || data.alias || '').trim().toLowerCase();

  let targetId = rawId;
  if (!targetId && alias === 'main') {
    targetId = process.env.SHEET_ID_MAIN || '1TnpncVKRa66Rjb_IFq_-W5yAWS-Lyvb8sQYBjHQCJec';
  } else if (!targetId && (alias === 'operations' || alias === 'ops')) {
    targetId = process.env.SHEET_ID_OPERATIONS || '1nHKbTYU2woXvBaf5m5B7w4N4DO7MLACp0gyb32BQyPg';
  }

  const sources = targetId
    ? db.prepare('SELECT * FROM sheet_sources WHERE spreadsheet_id = ?').all(targetId)
    : db.prepare('SELECT * FROM sheet_sources WHERE auto_sync_enabled = 1').all();

  if (sources.length === 0) {
    throw new Error(targetId ? `Không tìm thấy nguồn Google Sheet: ${targetId}` : 'Không có nguồn Google Sheet nào được bật.');
  }

  const results = [];
  for (const src of sources) {
    const key = src.spreadsheet_id;
    let promise = inFlightSignalSyncs.get(key);
    if (!promise) {
      promise = syncGoogleSheetSource(db, src, 'webhook_signal', options).finally(() => {
        inFlightSignalSyncs.delete(key);
      });
      inFlightSignalSyncs.set(key, promise);
    }
    results.push(await promise);
  }

  emitSyncEvent({ kind: 'webhook_signal', spreadsheetId: targetId || 'all', results });
  return {
    ok: results.every((r) => r.ok),
    type: 'trigger_sync',
    sheetName: data.sheet_name || data.sheetName || null,
    results,
  };
}

export async function syncWebsiteSitemap(db, triggerType = 'manual') {
  const sitemapUrl = 'https://quannguyens.com/sitemap.xml';
  try {
    const res = await fetch(sitemapUrl, { headers: { 'User-Agent': 'QNS-Dashboard-Sync/1.0' } });
    if (!res.ok) throw new Error(`HTTP ${res.status} khi tải ${sitemapUrl}`);

    const xml = await res.text();
    const urlMatches = [...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1].trim());
    const productUrls = urlMatches.filter((u) => u.includes('/san-pham/'));

    let added = 0;
    const findExisting = db.prepare('SELECT id FROM products WHERE slug = ? OR website_url = ?');
    const insertWebProduct = db.prepare(`
      INSERT INTO products (id, slug, name, subtitle, collection, price, stock_verified, status, source, website_url, external_key, updated_at)
      VALUES (?, ?, ?, 'Đồng bộ từ sitemap quannguyens.com (cần bổ sung chi tiết)', 'QuanNguyenS Live', 0, 0, 'active', 'website', ?, ?, datetime('now'))
    `);

    for (const url of productUrls) {
      const slug = extractSlugFromUrl(url, url);
      const existing = findExisting.get(slug, url);
      if (!existing) {
        const title = slug.split('-').map((w) => w.toUpperCase()).join(' ');
        insertWebProduct.run(slug, slug, title, url, slug);
        added += 1;
      }
    }

    const details = `Phát hiện ${urlMatches.length} URL trên quannguyens.com (${productUrls.length} sản phẩm, thêm mới ${added} SP từ sitemap)`;
    db.prepare(`
      UPDATE sync_sources SET last_synced_at = datetime('now'), last_status = 'success', last_message = ?, row_count = ?, updated_at = datetime('now')
      WHERE source_key = 'quannguyens-sitemap'
    `).run(details, productUrls.length);
    db.prepare(`INSERT INTO sync_runs (source_key, trigger_type, status, added_count, details, finished_at) VALUES ('quannguyens-sitemap', ?, 'success', ?, ?, datetime('now'))`).run(
      triggerType,
      added,
      details
    );
    db.prepare(`INSERT INTO sync_logs (source_type, target, status, details, records_affected) VALUES ('website_sitemap', 'quannguyens.com', 'success', ?, ?)`).run(
      details,
      added
    );
    emitSyncEvent({ kind: 'website_sitemap', added });
    return { ok: true, totalUrls: urlMatches.length, productUrls, added, details };
  } catch (err) {
    const msg = err?.message || 'Lỗi đồng bộ sitemap quannguyens.com';
    db.prepare(`UPDATE sync_sources SET last_synced_at = datetime('now'), last_status = 'error', last_message = ?, updated_at = datetime('now') WHERE source_key = 'quannguyens-sitemap'`).run(msg);
    db.prepare(`INSERT INTO sync_runs (source_key, trigger_type, status, error_count, details, finished_at) VALUES ('quannguyens-sitemap', ?, 'error', 1, ?, datetime('now'))`).run(triggerType, msg);
    db.prepare(`INSERT INTO sync_logs (source_type, target, status, details, records_affected) VALUES ('website_sitemap', 'quannguyens.com', 'error', ?, 0)`).run(msg);
    return { ok: false, message: msg };
  }
}

export function processWebhookPush(db, payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('Payload JSON không hợp lệ');
  }
  const type = String(payload.type || 'note').trim();
  const data = payload.data;
  if (!data || (typeof data !== 'object')) {
    throw new Error('Thiếu trường data trong payload');
  }

  let affected = 0;

  db.exec('BEGIN IMMEDIATE;');
  try {
    if (type === 'order') {
      const d = data;
      const code = d.order_code || d['Mã Đơn'];
      if (!code || typeof code !== 'string') throw new Error('Thiếu order_code hợp lệ cho type=order');
      db.prepare(`
        INSERT INTO orders (
          order_code, order_date, order_time, customer_name, phone, email, full_address,
          products_summary, variants_summary, quantities_summary, subtotal, shipping_fee,
          discount_amount, voucher_code, total_amount, payment_method, payment_status,
          notes, order_status, source, tracking_code, carrier, external_key, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
        ON CONFLICT(order_code) DO UPDATE SET
          payment_status = COALESCE(excluded.payment_status, orders.payment_status),
          order_status = COALESCE(excluded.order_status, orders.order_status),
          notes = COALESCE(excluded.notes, orders.notes),
          tracking_code = COALESCE(excluded.tracking_code, orders.tracking_code),
          carrier = COALESCE(excluded.carrier, orders.carrier),
          total_amount = COALESCE(excluded.total_amount, orders.total_amount),
          updated_at = datetime('now')
      `).run(
        String(code).trim(),
        d.order_date || new Date().toISOString().slice(0, 10),
        d.order_time || new Date().toTimeString().slice(0, 5),
        d.customer_name || 'Khách mới',
        d.phone ? String(d.phone) : null,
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
        d.carrier || 'Viettel Post',
        String(code).trim()
      );
      rebuildCustomersFromOrders(db);
      affected = 1;
    } else if (type === 'order_items') {
      const items = Array.isArray(data) ? data : Array.isArray(data.items) ? data.items : [data];
      const stmt = db.prepare(`
        INSERT INTO order_items (order_code, order_date, customer_name, product_name, color, size, quantity, unit_price, line_total, product_id)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(order_code, product_name, color, size) DO UPDATE SET
          quantity = excluded.quantity,
          unit_price = excluded.unit_price,
          line_total = excluded.line_total,
          product_id = COALESCE(excluded.product_id, order_items.product_id)
      `);
      for (const it of items) {
        if (!it?.order_code || !it?.product_name) throw new Error('Mỗi order_item cần order_code và product_name');
        stmt.run(
          String(it.order_code),
          it.order_date || new Date().toISOString().slice(0, 10),
          it.customer_name || '',
          String(it.product_name),
          String(it.color || ''),
          String(it.size || ''),
          toNumber(it.quantity, 1),
          toNumber(it.unit_price, 0),
          toNumber(it.line_total, 0),
          it.product_id || resolveProductId(db, it.product_name)
        );
        affected += 1;
      }
    } else if (type === 'product') {
      const p = data;
      const id = p.id || p.slug;
      if (!id) throw new Error('Thiếu id hoặc slug cho type=product');
      db.prepare(`
        INSERT INTO products (id, slug, name, subtitle, collection, price, total_stock, status, source, website_url, external_key, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'webhook', ?, ?, datetime('now'))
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
        p.website_url || `https://quannguyens.com/san-pham/${p.slug || id}`,
        String(id)
      );
      affected = 1;
    } else if (type === 'customer') {
      const c = data;
      const phone = normalizePhoneVN(c.phone);
      const email = (c.email || '').trim().toLowerCase();
      const key = c.customer_key || phone || email;
      if (!key) throw new Error('Thiếu customer_key, phone hoặc email cho type=customer');
      db.prepare(`
        INSERT INTO customers (customer_key, normalized_phone, name, phone, email, province, full_address, tags, notes, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
        ON CONFLICT(customer_key) DO UPDATE SET
          name = COALESCE(excluded.name, customers.name),
          province = COALESCE(excluded.province, customers.province),
          tags = COALESCE(excluded.tags, customers.tags),
          notes = COALESCE(excluded.notes, customers.notes),
          updated_at = datetime('now')
      `).run(key, phone || null, c.name || 'Khách mới', phone || null, email || null, c.province || null, c.full_address || null, c.tags || '', c.notes || '');
      affected = 1;
    } else if (type === 'task') {
      const t = data;
      if (!t.title) throw new Error('Thiếu title cho type=task');
      const extKey = t.external_key || `wh-task-${t.title.slice(0, 40)}-${Date.now()}`;
      db.prepare(`
        INSERT INTO tasks (title, description, status, priority, group_name, due_date, entity_type, entity_id, source, external_key, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'webhook', ?, datetime('now'))
        ON CONFLICT(external_key) DO UPDATE SET
          status = excluded.status,
          priority = excluded.priority,
          description = excluded.description,
          updated_at = datetime('now')
      `).run(
        String(t.title),
        String(t.description || ''),
        t.status || 'todo',
        t.priority || 'medium',
        t.group_name || 'setup',
        t.due_date || null,
        t.entity_type || '',
        t.entity_id || '',
        extKey
      );
      affected = 1;
    } else if (type === 'note') {
      const n = data;
      if (!n.title) throw new Error('Thiếu title cho type=note');
      db.prepare(`
        INSERT INTO notes_items (category, title, content, status, priority, tags, source)
        VALUES (?, ?, ?, ?, ?, ?, 'webhook')
      `).run(n.category || 'general', n.title, n.content || '', n.status || 'reference', n.priority || 'medium', n.tags || '');
      db.prepare(`
        INSERT INTO notes (category, title, content, status, priority, tags, source)
        VALUES (?, ?, ?, ?, ?, ?, 'webhook')
      `).run(n.category || 'general', n.title, n.content || '', n.status || 'reference', n.priority || 'medium', n.tags || '');
      affected = 1;
    } else if (type === 'creator') {
      const cr = data;
      if (!cr.name) throw new Error('Thiếu name cho type=creator');
      const tId = normalizeTiktokId(cr.tiktok_id || cr.tiktok_url);
      const extKey = cr.external_key || `wh-creator-${tId || cr.name.toLowerCase()}`;
      db.prepare(`
        INSERT INTO creators (creator_type, name, tiktok_id, tiktok_url, instagram_url, phone, niche, followers_text, gmv_28d_text, status, notes, source, external_key, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'webhook', ?, datetime('now'))
        ON CONFLICT(external_key) DO UPDATE SET
          status = excluded.status,
          notes = excluded.notes,
          updated_at = datetime('now')
      `).run(
        cr.creator_type || 'KOC',
        String(cr.name),
        tId,
        cr.tiktok_url || '',
        cr.instagram_url || '',
        normalizePhoneVN(cr.phone),
        cr.niche || '',
        cr.followers_text || '',
        cr.gmv_28d_text || '',
        cr.status || 'not_contacted',
        cr.notes || '',
        extKey
      );
      affected = 1;
    } else if (type === 'cost_item') {
      const ci = data;
      if (!ci.name) throw new Error('Thiếu name cho type=cost_item');
      const extKey = ci.external_key || `wh-cost-${ci.name.toLowerCase()}-${Date.now()}`;
      db.prepare(`
        INSERT INTO cost_items (product_id, category, name, supplier, unit, quantity, unit_price, total_amount, notes, source, external_key, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'webhook', ?, datetime('now'))
        ON CONFLICT(external_key) DO UPDATE SET
          total_amount = excluded.total_amount,
          updated_at = datetime('now')
      `).run(
        ci.product_id || null,
        ci.category || classifyCostCategory(ci.name, ci.supplier),
        String(ci.name),
        ci.supplier || '',
        ci.unit || '',
        ci.quantity != null ? Number(ci.quantity) : null,
        ci.unit_price != null ? Number(ci.unit_price) : null,
        toNumber(ci.total_amount, 0),
        ci.notes || '',
        extKey
      );
      affected = 1;
    } else if (type === 'cskh_script') {
      const sc = data;
      if (!sc.external_key || !sc.script_template) throw new Error('Thiếu external_key và script_template cho type=cskh_script');
      db.prepare(`
        INSERT INTO cskh_scripts (external_key, category, situation, customer_trigger, script_template, psychological_trigger, closing_tip, source, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, 'webhook', datetime('now'))
        ON CONFLICT(external_key) DO UPDATE SET
          script_template = excluded.script_template,
          updated_at = datetime('now')
      `).run(
        String(sc.external_key),
        sc.category || '',
        sc.situation || '',
        sc.customer_trigger || '',
        String(sc.script_template),
        sc.psychological_trigger || '',
        sc.closing_tip || ''
      );
      affected = 1;
    } else if (type === 'cskh_insight') {
      const ins = data;
      if (!ins.external_key || !ins.pain_point) throw new Error('Thiếu external_key và pain_point cho type=cskh_insight');
      db.prepare(`
        INSERT INTO cskh_insights (external_key, category, topic, pain_point, psychology, frequency, platform, motivation, solution, source, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'webhook', datetime('now'))
        ON CONFLICT(external_key) DO UPDATE SET
          pain_point = excluded.pain_point,
          solution = excluded.solution,
          updated_at = datetime('now')
      `).run(
        String(ins.external_key),
        ins.category || '',
        ins.topic || '',
        String(ins.pain_point),
        ins.psychology || '',
        ins.frequency || '',
        ins.platform || '',
        ins.motivation || '',
        ins.solution || ''
      );
      affected = 1;
    } else if (type === 'content_item') {
      const ct = data;
      if (!ct.title) throw new Error('Thiếu title cho type=content_item');
      const extKey = ct.external_key || `wh-content-${ct.title.slice(0, 30)}-${Date.now()}`;
      db.prepare(`
        INSERT INTO content_items (channel, title, caption, status, scheduled_date, product_id, post_url, notes, source, external_key, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'webhook', ?, datetime('now'))
        ON CONFLICT(external_key) DO UPDATE SET
          caption = excluded.caption,
          status = excluded.status,
          updated_at = datetime('now')
      `).run(
        ct.channel || 'fanpage',
        String(ct.title),
        ct.caption || '',
        ct.status || 'idea',
        ct.scheduled_date || null,
        ct.product_id || null,
        ct.post_url || '',
        ct.notes || '',
        extKey
      );
      affected = 1;
    } else {
      throw new Error(`Loại webhook không được hỗ trợ: ${type}`);
    }

    db.prepare(`
      INSERT INTO sync_runs (source_key, trigger_type, status, added_count, details, finished_at)
      VALUES ('webhook', 'webhook', 'success', ?, ?, datetime('now'))
    `).run(affected, `Nhận dữ liệu qua API (${type})`);

    db.prepare(`
      INSERT INTO sync_logs (source_type, target, status, details, records_affected)
      VALUES ('webhook_push', ?, 'success', ?, ?)
    `).run(type, `Nhận dữ liệu push qua API (${type})`, affected);

    db.exec('COMMIT;');
    emitSyncEvent({ kind: 'webhook_push', type, affected });
    return { ok: true, type, affected };
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}
