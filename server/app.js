import express from 'express';
import cookieParser from 'cookie-parser';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { hashPassword, verifyPassword, hashToken } from './db.js';
import {
  ingestWorkbookBuffer,
  syncGoogleSheetSource,
  syncWebsiteSitemap,
  processWebhookPush,
  rebuildCustomersFromOrders,
  extractMasterSheetData,
} from './sync.js';

const SESSION_COOKIE = 'qns_session';
const SESSION_TTL_DAYS = 7;

export function createApp(db) {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '15mb' }));
  app.use(cookieParser());

  function getSessionCookieOptions(req) {
    return {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production' && req.secure,
      path: '/',
    };
  }

  // Clean expired sessions occasionally
  function getSessionUser(req) {
    const rawToken = req.cookies?.[SESSION_COOKIE];
    if (!rawToken) return null;
    const tokenHash = hashToken(rawToken);
    const row = db
      .prepare(
        `SELECT u.id, u.email, u.name, u.role, s.expires_at
         FROM sessions s
         JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = ?`
      )
      .get(tokenHash);
    if (!row) return null;
    if (new Date(row.expires_at).getTime() <= Date.now()) {
      db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
      return null;
    }
    return { id: row.id, email: row.email, name: row.name, role: row.role };
  }

  function requireAuth(req, res, next) {
    const user = getSessionUser(req);
    if (!user) {
      return res.status(401).json({ error: 'Vui lòng đăng nhập để tiếp tục.' });
    }
    req.user = user;
    next();
  }

  function requireAdmin(req, res, next) {
    if (!req.user || req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Chỉ quản trị viên mới có quyền thực hiện thao tác này.' });
    }
    next();
  }

  // Public health check
  app.get('/api/health', (req, res) => {
    res.json({ ok: true, service: 'quan-ly-qns', timestamp: new Date().toISOString() });
  });

  // --- AUTH ---
  app.post('/api/auth/login', (req, res) => {
    const { email, password } = req.body || {};
    if (!email || !password) {
      return res.status(400).json({ error: 'Vui lòng nhập đầy đủ email và mật khẩu.' });
    }
    const normalizedEmail = String(email).trim().toLowerCase();
    const user = db.prepare('SELECT * FROM users WHERE email = ?').get(normalizedEmail);
    if (!user || !verifyPassword(String(password), user.password_hash)) {
      return res.status(401).json({ error: 'Email hoặc mật khẩu không chính xác.' });
    }

    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = hashToken(rawToken);
    const expiresAt = new Date(Date.now() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000).toISOString();

    db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)').run(
      tokenHash,
      user.id,
      expiresAt
    );
    db.prepare("UPDATE users SET last_login_at = datetime('now') WHERE id = ?").run(user.id);

    res.cookie(SESSION_COOKIE, rawToken, {
      ...getSessionCookieOptions(req),
      maxAge: SESSION_TTL_DAYS * 24 * 60 * 60 * 1000,
    });

    res.json({
      user: { id: user.id, email: user.email, name: user.name, role: user.role },
    });
  });

  app.post('/api/auth/logout', (req, res) => {
    const rawToken = req.cookies?.[SESSION_COOKIE];
    if (rawToken) {
      db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(rawToken));
    }
    res.clearCookie(SESSION_COOKIE, getSessionCookieOptions(req));
    res.json({ ok: true });
  });

  app.get('/api/auth/me', (req, res) => {
    const user = getSessionUser(req);
    if (!user) return res.status(401).json({ error: 'Chưa đăng nhập' });
    res.json({ user });
  });

  app.post('/api/auth/change-password', requireAuth, (req, res) => {
    const { currentPassword, newPassword } = req.body || {};
    if (!currentPassword || !newPassword || String(newPassword).length < 6) {
      return res.status(400).json({ error: 'Mật khẩu mới phải có ít nhất 6 ký tự.' });
    }
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
    if (!user || !verifyPassword(String(currentPassword), user.password_hash)) {
      return res.status(400).json({ error: 'Mật khẩu hiện tại không đúng.' });
    }
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(String(newPassword)), user.id);
    res.json({ ok: true });
  });

  // --- USERS (Admin) ---
  app.get('/api/users', requireAuth, requireAdmin, (req, res) => {
    const users = db
      .prepare('SELECT id, email, name, role, created_at, last_login_at FROM users ORDER BY id ASC')
      .all();
    res.json({ users });
  });

  app.post('/api/users', requireAuth, requireAdmin, (req, res) => {
    const { email, name, role, password } = req.body || {};
    if (!email || !name || !password || String(password).length < 6) {
      return res.status(400).json({ error: 'Thiếu thông tin hoặc mật khẩu < 6 ký tự.' });
    }
    const normalizedEmail = String(email).trim().toLowerCase();
    try {
      const info = db
        .prepare('INSERT INTO users (email, name, role, password_hash) VALUES (?, ?, ?, ?)')
        .run(normalizedEmail, String(name).trim(), role === 'admin' ? 'admin' : 'staff', hashPassword(String(password)));
      res.status(201).json({
        user: { id: info.lastInsertRowid, email: normalizedEmail, name: String(name).trim(), role: role === 'admin' ? 'admin' : 'staff' },
      });
    } catch (e) {
      res.status(409).json({ error: 'Email tài khoản đã tồn tại.' });
    }
  });

  app.delete('/api/users/:id', requireAuth, requireAdmin, (req, res) => {
    const targetId = Number(req.params.id);
    if (targetId === req.user.id) {
      return res.status(400).json({ error: 'Không thể tự xóa tài khoản đang đăng nhập.' });
    }
    db.prepare('DELETE FROM users WHERE id = ?').run(targetId);
    res.json({ ok: true });
  });

  // --- WEBHOOK PUSH API (External / Google Apps Script / Website) ---
  app.post('/api/sync/webhook', (req, res) => {
    const headerKey =
      req.headers['x-api-key'] ||
      (req.headers.authorization && req.headers.authorization.startsWith('Bearer ')
        ? req.headers.authorization.slice(7).trim()
        : '');
    const storedKey = db.prepare("SELECT value FROM app_settings WHERE key = 'webhook_api_key'").get()?.value;
    if (!storedKey || headerKey !== storedKey) {
      return res.status(401).json({ error: 'Invalid webhook API key' });
    }
    try {
      const result = processWebhookPush(db, req.body);
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  // --- DASHBOARD SUMMARY ---
  app.get('/api/dashboard/summary', requireAuth, (req, res) => {
    const orders = db.prepare('SELECT * FROM orders ORDER BY order_date DESC, order_time DESC').all();
    const products = db.prepare('SELECT * FROM products').all();
    const customersCount = db.prepare('SELECT COUNT(*) AS cnt FROM customers').get().cnt;
    const notesPending = db.prepare("SELECT COUNT(*) AS cnt FROM notes_items WHERE status IN ('todo', 'in_progress')").get().cnt;
    const notesTotal = db.prepare('SELECT COUNT(*) AS cnt FROM notes_items').get().cnt;
    const sources = db.prepare('SELECT * FROM sheet_sources ORDER BY id ASC').all();
    const recentLogs = db.prepare('SELECT * FROM sync_logs ORDER BY id DESC LIMIT 8').all();

    let totalRevenue = 0;
    let confirmedRevenue = 0;
    let cancelledCount = 0;
    let pendingPaymentCount = 0;
    const statusMap = {};
    const dateMap = {};
    const provinceMap = {};

    for (const o of orders) {
      const amt = Number(o.total_amount) || 0;
      const st = o.order_status || 'UNKNOWN';
      statusMap[st] = (statusMap[st] || 0) + 1;

      if (st === 'CANCELLED') {
        cancelledCount += 1;
      } else {
        totalRevenue += amt;
        if (st === 'CONFIRMED' || st === 'COMPLETED' || st === 'DELIVERED') {
          confirmedRevenue += amt;
        }
      }

      if (o.payment_status === 'AWAITING_PAYMENT' || o.payment_status === 'UNPAID') {
        if (st !== 'CANCELLED') pendingPaymentCount += 1;
      }

      const d = o.order_date || 'N/A';
      if (!dateMap[d]) dateMap[d] = { date: d, revenue: 0, orders: 0 };
      if (st !== 'CANCELLED') dateMap[d].revenue += amt;
      dateMap[d].orders += 1;

      const prov = o.province || 'Khác';
      provinceMap[prov] = (provinceMap[prov] || 0) + 1;
    }

    const totalStock = products.reduce((sum, p) => sum + (Number(p.total_stock) || 0), 0);
    const inventoryValue = products.reduce((sum, p) => sum + (Number(p.total_stock) || 0) * (Number(p.price) || 0), 0);

    const topProducts = db
      .prepare(
        `SELECT oi.product_name, SUM(oi.quantity) AS total_qty, SUM(oi.line_total) AS total_sales
         FROM order_items oi
         LEFT JOIN orders o ON o.order_code = oi.order_code
         WHERE COALESCE(o.order_status, '') != 'CANCELLED'
         GROUP BY oi.product_name
         ORDER BY total_sales DESC
         LIMIT 6`
      )
      .all();

    res.json({
      kpis: {
        totalRevenue,
        confirmedRevenue,
        totalOrders: orders.length,
        activeOrders: orders.length - cancelledCount,
        cancelledCount,
        pendingPaymentCount,
        totalProducts: products.length,
        totalStock,
        inventoryValue,
        customersCount,
        notesPending,
        notesTotal,
      },
      revenueByDate: Object.values(dateMap).sort((a, b) => a.date.localeCompare(b.date)),
      orderStatusBreakdown: Object.entries(statusMap).map(([status, count]) => ({ status, count })),
      provinceBreakdown: Object.entries(provinceMap)
        .map(([province, count]) => ({ province, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 6),
      topProducts,
      recentOrders: orders.slice(0, 6),
      sheetSources: sources,
      recentLogs,
    });
  });

  // --- PRODUCTS ---
  app.get('/api/products', requireAuth, (req, res) => {
    const q = (req.query.q || '').toString().trim().toLowerCase();
    let rows = db.prepare('SELECT * FROM products ORDER BY price DESC, name ASC').all();
    if (q) {
      rows = rows.filter(
        (r) =>
          (r.name || '').toLowerCase().includes(q) ||
          (r.id || '').toLowerCase().includes(q) ||
          (r.collection || '').toLowerCase().includes(q) ||
          (r.fabric || '').toLowerCase().includes(q)
      );
    }
    res.json({ products: rows });
  });

  app.post('/api/products', requireAuth, (req, res) => {
    const p = req.body || {};
    if (!p.name) return res.status(400).json({ error: 'Thiếu tên sản phẩm' });
    const id =
      p.id ||
      p.slug ||
      String(p.name)
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[đĐ]/g, 'd')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') ||
      `sp-${Date.now()}`;
    const slug = p.slug || id;
    db.prepare(`
      INSERT INTO products (
        id, slug, name, subtitle, collection, price, original_price, discount_percent,
        color_pattern, sizes, stock_detail, total_stock, fabric, gsm_standard,
        feng_shui, rating, review_count, website_url, status, source, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'manual', datetime('now'))
      ON CONFLICT(id) DO UPDATE SET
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
        website_url = excluded.website_url,
        status = excluded.status,
        updated_at = datetime('now')
    `).run(
      id,
      slug,
      p.name,
      p.subtitle || '',
      p.collection || 'Thu Đông 2026',
      Number(p.price) || 0,
      p.original_price ? Number(p.original_price) : null,
      Number(p.discount_percent) || 0,
      p.color_pattern || '',
      p.sizes || 'S, M',
      p.stock_detail || '',
      Number(p.total_stock) || 0,
      p.fabric || '',
      p.gsm_standard || '',
      p.feng_shui || '',
      Number(p.rating) || 5.0,
      Number(p.review_count) || 0,
      p.website_url || `https://quannguyens.com/san-pham/${slug}`,
      p.status || 'active'
    );
    const saved = db.prepare('SELECT * FROM products WHERE id = ?').get(id);
    res.status(201).json({ product: saved });
  });

  app.put('/api/products/:id', requireAuth, (req, res) => {
    const existing = db.prepare('SELECT * FROM products WHERE id = ?').get(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Không tìm thấy sản phẩm' });
    const p = { ...existing, ...(req.body || {}) };
    db.prepare(`
      UPDATE products SET
        name = ?, subtitle = ?, collection = ?, price = ?, original_price = ?,
        discount_percent = ?, color_pattern = ?, sizes = ?, stock_detail = ?,
        total_stock = ?, fabric = ?, gsm_standard = ?, feng_shui = ?,
        website_url = ?, status = ?, updated_at = datetime('now')
      WHERE id = ?
    `).run(
      p.name,
      p.subtitle,
      p.collection,
      Number(p.price) || 0,
      p.original_price ? Number(p.original_price) : null,
      Number(p.discount_percent) || 0,
      p.color_pattern,
      p.sizes,
      p.stock_detail,
      Number(p.total_stock) || 0,
      p.fabric,
      p.gsm_standard,
      p.feng_shui,
      p.website_url,
      p.status || 'active',
      req.params.id
    );
    res.json({ product: db.prepare('SELECT * FROM products WHERE id = ?').get(req.params.id) });
  });

  app.delete('/api/products/:id', requireAuth, (req, res) => {
    db.prepare('DELETE FROM products WHERE id = ?').run(req.params.id);
    res.json({ ok: true });
  });

  // --- ORDERS ---
  app.get('/api/orders', requireAuth, (req, res) => {
    const q = (req.query.q || '').toString().trim().toLowerCase();
    const status = (req.query.status || '').toString().trim();
    const paymentStatus = (req.query.paymentStatus || '').toString().trim();

    let rows = db.prepare('SELECT * FROM orders ORDER BY order_date DESC, order_time DESC').all();
    if (status) rows = rows.filter((r) => r.order_status === status);
    if (paymentStatus) rows = rows.filter((r) => r.payment_status === paymentStatus);
    if (q) {
      rows = rows.filter(
        (r) =>
          (r.order_code || '').toLowerCase().includes(q) ||
          (r.customer_name || '').toLowerCase().includes(q) ||
          (r.phone || '').toLowerCase().includes(q) ||
          (r.products_summary || '').toLowerCase().includes(q) ||
          (r.email || '').toLowerCase().includes(q)
      );
    }
    res.json({ orders: rows });
  });

  app.get('/api/orders/:orderCode', requireAuth, (req, res) => {
    const order = db.prepare('SELECT * FROM orders WHERE order_code = ?').get(req.params.orderCode);
    if (!order) return res.status(404).json({ error: 'Không tìm thấy đơn hàng' });
    const items = db.prepare('SELECT * FROM order_items WHERE order_code = ?').all(req.params.orderCode);
    res.json({ order, items });
  });

  app.patch('/api/orders/:orderCode', requireAuth, (req, res) => {
    const existing = db.prepare('SELECT * FROM orders WHERE order_code = ?').get(req.params.orderCode);
    if (!existing) return res.status(404).json({ error: 'Không tìm thấy đơn hàng' });
    const b = req.body || {};
    db.prepare(`
      UPDATE orders SET
        order_status = COALESCE(?, order_status),
        payment_status = COALESCE(?, payment_status),
        tracking_code = COALESCE(?, tracking_code),
        carrier = COALESCE(?, carrier),
        notes = COALESCE(?, notes),
        updated_at = datetime('now')
      WHERE order_code = ?
    `).run(
      b.order_status ?? null,
      b.payment_status ?? null,
      b.tracking_code ?? null,
      b.carrier ?? null,
      b.notes ?? null,
      req.params.orderCode
    );
    rebuildCustomersFromOrders(db);
    res.json({ order: db.prepare('SELECT * FROM orders WHERE order_code = ?').get(req.params.orderCode) });
  });

  // --- CUSTOMERS ---
  app.get('/api/customers', requireAuth, (req, res) => {
    const q = (req.query.q || '').toString().trim().toLowerCase();
    let rows = db.prepare('SELECT * FROM customers ORDER BY total_spent DESC, total_orders DESC').all();
    if (q) {
      rows = rows.filter(
        (r) =>
          (r.name || '').toLowerCase().includes(q) ||
          (r.phone || '').toLowerCase().includes(q) ||
          (r.email || '').toLowerCase().includes(q) ||
          (r.province || '').toLowerCase().includes(q)
      );
    }
    res.json({ customers: rows });
  });

  app.patch('/api/customers/:id', requireAuth, (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM customers WHERE id = ?').get(id);
    if (!existing) return res.status(404).json({ error: 'Không tìm thấy khách hàng' });
    const { tags, notes } = req.body || {};
    db.prepare("UPDATE customers SET tags = COALESCE(?, tags), notes = COALESCE(?, notes), updated_at = datetime('now') WHERE id = ?").run(
      tags ?? null,
      notes ?? null,
      id
    );
    res.json({ customer: db.prepare('SELECT * FROM customers WHERE id = ?').get(id) });
  });

  // --- NOTES & SETUP CHECKLIST ---
  app.get('/api/notes', requireAuth, (req, res) => {
    const category = (req.query.category || '').toString().trim();
    const q = (req.query.q || '').toString().trim().toLowerCase();
    let rows = db.prepare('SELECT * FROM notes_items ORDER BY updated_at DESC, id DESC').all();
    if (category) rows = rows.filter((r) => r.category === category);
    if (q) {
      rows = rows.filter(
        (r) =>
          (r.title || '').toLowerCase().includes(q) ||
          (r.content || '').toLowerCase().includes(q) ||
          (r.tags || '').toLowerCase().includes(q)
      );
    }
    res.json({ notes: rows });
  });

  app.post('/api/notes', requireAuth, (req, res) => {
    const { category, title, content, status, priority, tags } = req.body || {};
    if (!title) return res.status(400).json({ error: 'Thiếu tiêu đề ghi chú' });
    const info = db
      .prepare(
        'INSERT INTO notes_items (category, title, content, status, priority, tags, source) VALUES (?, ?, ?, ?, ?, ?, ?)'
      )
      .run(
        category || 'general',
        String(title).trim(),
        String(content || ''),
        status || 'reference',
        priority || 'medium',
        String(tags || ''),
        'manual'
      );
    res.status(201).json({ note: db.prepare('SELECT * FROM notes_items WHERE id = ?').get(info.lastInsertRowid) });
  });

  app.patch('/api/notes/:id', requireAuth, (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM notes_items WHERE id = ?').get(id);
    if (!existing) return res.status(404).json({ error: 'Không tìm thấy ghi chú' });
    const b = req.body || {};
    db.prepare(`
      UPDATE notes_items SET
        category = COALESCE(?, category),
        title = COALESCE(?, title),
        content = COALESCE(?, content),
        status = COALESCE(?, status),
        priority = COALESCE(?, priority),
        tags = COALESCE(?, tags),
        updated_at = datetime('now')
      WHERE id = ?
    `).run(
      b.category ?? null,
      b.title ?? null,
      b.content ?? null,
      b.status ?? null,
      b.priority ?? null,
      b.tags ?? null,
      id
    );
    res.json({ note: db.prepare('SELECT * FROM notes_items WHERE id = ?').get(id) });
  });

  app.delete('/api/notes/:id', requireAuth, (req, res) => {
    db.prepare('DELETE FROM notes_items WHERE id = ?').run(Number(req.params.id));
    res.json({ ok: true });
  });

  // --- SHEET SOURCES & DYNAMIC TABS ---
  app.get('/api/master-data', requireAuth, (req, res) => {
    res.json(extractMasterSheetData(db));
  });

  app.get('/api/sheets/tabs', requireAuth, (req, res) => {
    const tabs = db
      .prepare(
        `SELECT d.*, s.name AS source_name
         FROM dynamic_sheet_tabs d
         LEFT JOIN sheet_sources s ON s.spreadsheet_id = d.spreadsheet_id
         ORDER BY d.spreadsheet_id, d.id`
      )
      .all()
      .map((t) => ({
        id: t.id,
        spreadsheet_id: t.spreadsheet_id,
        source_name: t.source_name,
        sheet_name: t.sheet_name,
        headers: JSON.parse(t.headers_json || '[]'),
        rows: JSON.parse(t.rows_json || '[]'),
        row_count: t.row_count,
        synced_at: t.synced_at,
      }));
    res.json({ tabs });
  });

  app.post('/api/sheets/sources', requireAuth, (req, res) => {
    const { urlOrId, name } = req.body || {};
    if (!urlOrId) return res.status(400).json({ error: 'Thiếu URL hoặc Spreadsheet ID' });
    const match = String(urlOrId).match(/\/d\/([a-zA-Z0-9-_]+)/);
    const spreadsheetId = match ? match[1] : String(urlOrId).trim();
    const url = `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit?usp=sharing`;
    db.prepare(`
      INSERT INTO sheet_sources (spreadsheet_id, name, url, auth_mode, last_status, last_message)
      VALUES (?, ?, ?, 'public_export', 'pending', 'Mới thêm, chưa đồng bộ')
      ON CONFLICT(spreadsheet_id) DO UPDATE SET name = excluded.name
    `).run(spreadsheetId, name || `Google Sheet (${spreadsheetId.slice(0, 8)}...)`, url);
    res.status(201).json({ sources: db.prepare('SELECT * FROM sheet_sources ORDER BY id ASC').all() });
  });

  app.delete('/api/sheets/sources/:spreadsheetId', requireAuth, requireAdmin, (req, res) => {
    db.prepare('DELETE FROM sheet_sources WHERE spreadsheet_id = ?').run(req.params.spreadsheetId);
    db.prepare('DELETE FROM dynamic_sheet_tabs WHERE spreadsheet_id = ?').run(req.params.spreadsheetId);
    res.json({ ok: true });
  });

  // --- SYNC CENTER ---
  app.get('/api/sync/status', requireAuth, (req, res) => {
    const sources = db.prepare('SELECT * FROM sheet_sources ORDER BY id ASC').all();
    const logs = db.prepare('SELECT * FROM sync_logs ORDER BY id DESC LIMIT 30').all();
    const webhookKey = db.prepare("SELECT value FROM app_settings WHERE key = 'webhook_api_key'").get()?.value || '';
    res.json({ sources, logs, webhookKey });
  });

  app.post('/api/sync/sheets', requireAuth, async (req, res) => {
    const { spreadsheetId } = req.body || {};
    const sources = spreadsheetId
      ? db.prepare('SELECT * FROM sheet_sources WHERE spreadsheet_id = ?').all(spreadsheetId)
      : db.prepare('SELECT * FROM sheet_sources WHERE auto_sync_enabled = 1').all();

    const results = [];
    for (const src of sources) {
      const r = await syncGoogleSheetSource(db, src);
      results.push(r);
    }
    res.json({ results });
  });

  app.post('/api/sync/website', requireAuth, async (req, res) => {
    const result = await syncWebsiteSitemap(db);
    res.json(result);
  });

  app.post('/api/sync/upload-xlsx', requireAuth, (req, res) => {
    const { spreadsheetId, fileName, base64 } = req.body || {};
    if (!base64) return res.status(400).json({ error: 'Thiếu dữ liệu file .xlsx' });
    const targetId = spreadsheetId || process.env.SHEET_ID_MAIN || '1TnpncVKRa66Rjb_IFq_-W5yAWS-Lyvb8sQYBjHQCJec';
    try {
      const buf = Buffer.from(base64, 'base64');
      const { totalRowsAffected, tabSummaries } = ingestWorkbookBuffer(db, targetId, buf);
      const summaryText = `Upload thủ công (${fileName || 'file.xlsx'}): ${tabSummaries.map((t) => `${t.sheetName} (${t.rows})`).join(', ')}`;
      db.prepare(`
        UPDATE sheet_sources
        SET last_synced_at = datetime('now'), last_status = 'success', last_message = ?, row_count = ?
        WHERE spreadsheet_id = ?
      `).run(summaryText, totalRowsAffected, targetId);
      db.prepare(`
        INSERT INTO sync_logs (source_type, target, status, details, records_affected)
        VALUES ('google_sheets', ?, 'success', ?, ?)
      `).run(targetId, summaryText, totalRowsAffected);
      res.json({ ok: true, totalRowsAffected, tabSummaries });
    } catch (err) {
      res.status(400).json({ error: `Không thể đọc file Excel: ${err.message}` });
    }
  });

  app.post('/api/sync/regenerate-key', requireAuth, requireAdmin, (req, res) => {
    const newKey = `qns_${crypto.randomBytes(18).toString('hex')}`;
    db.prepare("INSERT OR REPLACE INTO app_settings (key, value, updated_at) VALUES ('webhook_api_key', ?, datetime('now'))").run(newKey);
    res.json({ webhookKey: newKey });
  });

  // Always block search engine indexing even before/without dist build
  const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const distDir = path.join(appRoot, 'dist');
  const publicRobotsPath = path.join(appRoot, 'public', 'robots.txt');

  app.get('/robots.txt', (req, res) => {
    const distRobotsPath = path.join(distDir, 'robots.txt');
    if (fs.existsSync(distRobotsPath)) {
      return res.sendFile(distRobotsPath);
    }
    if (fs.existsSync(publicRobotsPath)) {
      return res.sendFile(publicRobotsPath);
    }
    return res.type('text/plain').send('User-agent: *\nDisallow: /\n');
  });

  app.get('/favicon.ico', (req, res) => {
    const distLogoPath = path.join(distDir, 'logo.jpg');
    const publicLogoPath = path.join(appRoot, 'public', 'logo.jpg');
    if (fs.existsSync(distLogoPath)) {
      return res.type('image/jpeg').sendFile(distLogoPath);
    }
    if (fs.existsSync(publicLogoPath)) {
      return res.type('image/jpeg').sendFile(publicLogoPath);
    }
    return res.status(404).end();
  });

  // Serve built frontend in production (or whenever dist/ exists)
  if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) return next();
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  return app;
}
