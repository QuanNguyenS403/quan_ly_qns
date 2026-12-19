import express from 'express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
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
  triggerSheetSignalSync,
  rebuildCustomersFromOrders,
  extractMasterSheetData,
  syncEvents,
} from './sync.js';
import {
  getServiceAccountStatus,
  saveServiceAccountCredentialsFile,
  deleteServiceAccountCredentialsFile,
  loadServiceAccountCredentials,
  verifySheetAccessWithServiceAccount,
} from './googleSheetsAuth.js';
import { registerModuleRoutes } from './routesModules.js';

const SESSION_COOKIE = 'qns_session';
const SESSION_TTL_DAYS = 7;

export function createApp(db) {
  const app = express();
  const trustProxy = process.env.TRUST_PROXY === '0' ? false : Number(process.env.TRUST_PROXY || 1);
  app.set('trust proxy', trustProxy);

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'", "'unsafe-inline'"],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
          imgSrc: ["'self'", 'data:', 'https:'],
          connectSrc: ["'self'"],
        },
      },
      crossOriginEmbedderPolicy: false,
    })
  );

  // Route-level JSON body limits: 15MB only for xlsx upload, 1MB everywhere else
  const uploadJsonParser = express.json({ limit: '15mb' });
  const defaultJsonParser = express.json({ limit: '1mb' });
  app.use((req, res, next) => {
    if (req.path === '/api/sync/upload-xlsx') {
      return uploadJsonParser(req, res, next);
    }
    return defaultJsonParser(req, res, next);
  });
  app.use(cookieParser());

  // Periodic expired session cleanup
  const cleanupSessions = () => {
    try {
      db.prepare("DELETE FROM sessions WHERE expires_at <= datetime('now')").run();
    } catch {
      // ignore if DB closed in tests
    }
  };
  setInterval(cleanupSessions, 15 * 60 * 1000).unref();

  // CSRF Origin / Referer verification for browser-authenticated mutating requests
  app.use('/api', (req, res, next) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
    if (req.path === '/sync/webhook') return next(); // Uses API key auth
    const origin = req.headers.origin;
    if (origin) {
      try {
        const originHost = new URL(origin).hostname.toLowerCase();
        const reqHost = (req.hostname || '').toLowerCase();
        const appDomain = (process.env.APP_DOMAIN || '').toLowerCase();
        const allowed = new Set(['localhost', '127.0.0.1', reqHost, appDomain].filter(Boolean));
        if (!allowed.has(originHost)) {
          return res.status(403).json({ error: 'Yêu cầu bị từ chối do nguồn gốc không hợp lệ (CSRF).' });
        }
      } catch {
        return res.status(403).json({ error: 'Origin header không hợp lệ.' });
      }
    }
    next();
  });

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

  function requireWrite(req, res, next) {
    if (!req.user || req.user.role === 'viewer') {
      return res.status(403).json({ error: 'Tài khoản chỉ xem không có quyền chỉnh sửa dữ liệu.' });
    }
    next();
  }

  function writeAudit(req, action, entityType, entityId, oldVal, newVal) {
    db.prepare(
      'INSERT INTO audit_log (user_id, user_email, action, entity_type, entity_id, old_value_json, new_value_json) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(
      req.user?.id || null,
      req.user?.email || '',
      action,
      entityType,
      String(entityId),
      oldVal ? JSON.stringify(oldVal) : null,
      newVal ? JSON.stringify(newVal) : null
    );
  }

  // Public health check
  app.get('/api/health', (req, res) => {
    res.json({ ok: true, service: 'quan-ly-qns', timestamp: new Date().toISOString() });
  });

  // --- AUTH ---
  const loginFailMap = new Map();
  const LOGIN_WINDOW_MS = 15 * 60 * 1000;
  const LOGIN_MAX_FAILS = 5;

  app.post('/api/auth/login', (req, res) => {
    const { email, password } = req.body || {};
    if (!email || !password) {
      return res.status(400).json({ error: 'Vui lòng nhập đầy đủ email và mật khẩu.' });
    }
    const normalizedEmail = String(email).trim().toLowerCase();
    const clientIp = req.ip || req.socket?.remoteAddress || 'unknown';
    const failKey = `${clientIp}:${normalizedEmail}`;
    const now = Date.now();
    const recentFails = (loginFailMap.get(failKey) || []).filter((ts) => now - ts < LOGIN_WINDOW_MS);

    if (recentFails.length >= LOGIN_MAX_FAILS) {
      return res.status(429).json({
        error: 'Quá nhiều lần đăng nhập thất bại. Vui lòng thử lại sau 15 phút.',
      });
    }

    const user = db.prepare('SELECT * FROM users WHERE email = ?').get(normalizedEmail);
    if (!user || user.is_active === 0 || !verifyPassword(String(password), user.password_hash)) {
      recentFails.push(now);
      loginFailMap.set(failKey, recentFails);
      return res.status(401).json({ error: 'Email hoặc mật khẩu không chính xác.' });
    }

    loginFailMap.delete(failKey);
    cleanupSessions();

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
    if (!currentPassword || !newPassword || String(newPassword).length < 10) {
      return res.status(400).json({ error: 'Mật khẩu mới phải có ít nhất 10 ký tự.' });
    }
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
    if (!user || !verifyPassword(String(currentPassword), user.password_hash)) {
      return res.status(400).json({ error: 'Mật khẩu hiện tại không đúng.' });
    }
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(String(newPassword)), user.id);

    // Log out all other devices/sessions for this user
    const currentRaw = req.cookies?.[SESSION_COOKIE];
    if (currentRaw) {
      db.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?').run(user.id, hashToken(currentRaw));
    } else {
      db.prepare('DELETE FROM sessions WHERE user_id = ?').run(user.id);
    }
    writeAudit(req, 'change_password', 'user', String(user.id), null, { sessions_revoked: true });
    res.json({ ok: true });
  });

  // --- USERS (Admin) ---
  app.get('/api/users', requireAuth, requireAdmin, (req, res) => {
    const users = db
      .prepare('SELECT id, email, name, role, is_active, created_at, last_login_at FROM users ORDER BY id ASC')
      .all();
    res.json({ users });
  });

  app.post('/api/users', requireAuth, requireAdmin, (req, res) => {
    const { email, name, role, password } = req.body || {};
    if (!email || !name || !password || String(password).length < 10) {
      return res.status(400).json({ error: 'Thiếu thông tin hoặc mật khẩu nhỏ hơn 10 ký tự.' });
    }
    const normalizedEmail = String(email).trim().toLowerCase();
    const safeRole = ['admin', 'staff', 'viewer'].includes(role) ? role : 'staff';
    try {
      const info = db
        .prepare('INSERT INTO users (email, name, role, password_hash) VALUES (?, ?, ?, ?)')
        .run(normalizedEmail, String(name).trim(), safeRole, hashPassword(String(password)));
      writeAudit(req, 'create', 'user', String(info.lastInsertRowid), null, { email: normalizedEmail, role: safeRole });
      res.status(201).json({
        user: { id: info.lastInsertRowid, email: normalizedEmail, name: String(name).trim(), role: safeRole },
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
  const webhookRateMap = new Map();

  function verifyApiKeyTimingSafe(rawKey) {
    if (!rawKey || typeof rawKey !== 'string') return null;
    const candidateBuf = Buffer.from(hashToken(rawKey), 'utf8');
    const activeKeys = db.prepare('SELECT id, key_hash, system_name FROM api_keys WHERE is_active = 1').all();
    let matched = null;
    for (const k of activeKeys) {
      const storedBuf = Buffer.from(k.key_hash, 'utf8');
      if (candidateBuf.length === storedBuf.length && crypto.timingSafeEqual(candidateBuf, storedBuf)) {
        matched = k;
      }
    }
    return matched;
  }

  app.post('/api/sync/webhook', async (req, res) => {
    const headerKey =
      req.headers['x-api-key'] ||
      (req.headers.authorization && req.headers.authorization.startsWith('Bearer ')
        ? req.headers.authorization.slice(7).trim()
        : '');
    const matchedKey = verifyApiKeyTimingSafe(headerKey);
    if (!matchedKey) {
      return res.status(401).json({ error: 'Khoá API không hợp lệ hoặc đã bị thu hồi.' });
    }

    // Rate limit 120 requests/minute per key
    const now = Date.now();
    const rateKey = `wh:${matchedKey.id}`;
    const bucket = (webhookRateMap.get(rateKey) || []).filter((ts) => now - ts < 60000);
    if (bucket.length >= 120) {
      return res.status(429).json({ error: 'Quá giới hạn tần suất gọi webhook (120 lần/phút).' });
    }
    bucket.push(now);
    webhookRateMap.set(rateKey, bucket);

    db.prepare("UPDATE api_keys SET last_used_at = datetime('now') WHERE id = ?").run(matchedKey.id);

    const runWebhookAction = async () => {
      const payloadType = String(req.body?.type || '').trim();
      if (payloadType === 'trigger_sync' || payloadType === 'sheet_signal') {
        return await triggerSheetSignalSync(db, req.body);
      }
      return processWebhookPush(db, req.body);
    };

    // Optional Idempotency-Key support
    const idempotencyKey = req.headers['idempotency-key'] ? String(req.headers['idempotency-key']).trim() : '';
    if (idempotencyKey) {
      const keyHash = hashToken(`${matchedKey.id}:${idempotencyKey}`);
      const existing = db.prepare('SELECT response_json FROM idempotency_keys WHERE key_hash = ?').get(keyHash);
      if (existing) {
        return res.json({ ...JSON.parse(existing.response_json), idempotentReplay: true });
      }
      try {
        const result = await runWebhookAction();
        db.prepare('INSERT OR IGNORE INTO idempotency_keys (key_hash, response_json) VALUES (?, ?)').run(
          keyHash,
          JSON.stringify(result)
        );
        return res.json(result);
      } catch (err) {
        return res.status(400).json({ error: err.message });
      }
    }

    try {
      const result = await runWebhookAction();
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  // --- DASHBOARD SUMMARY ---
  app.get('/api/dashboard/summary', requireAuth, (req, res) => {
    const period = (req.query.period || 'all').toString();
    let from = (req.query.from || '').toString().trim();
    const to = (req.query.to || '').toString().trim();

    if (!from && period !== 'all') {
      const now = new Date();
      if (period === 'today') {
        from = now.toISOString().slice(0, 10);
      } else if (period === '7d') {
        now.setDate(now.getDate() - 6);
        from = now.toISOString().slice(0, 10);
      } else if (period === '30d') {
        now.setDate(now.getDate() - 29);
        from = now.toISOString().slice(0, 10);
      }
    }

    let orders = db.prepare('SELECT * FROM orders ORDER BY order_date DESC, order_time DESC').all();
    if (from) orders = orders.filter((o) => (o.order_date || '') >= from);
    if (to) orders = orders.filter((o) => (o.order_date || '') <= to);

    const products = db.prepare('SELECT * FROM products').all();
    const customersCount = db.prepare('SELECT COUNT(*) AS cnt FROM customers').get().cnt;
    const tasksPending = db.prepare("SELECT COUNT(*) AS cnt FROM tasks WHERE status IN ('todo', 'in_progress')").get().cnt;
    const overdueTasksCount = db
      .prepare("SELECT COUNT(*) AS cnt FROM tasks WHERE status != 'done' AND due_date IS NOT NULL AND due_date < date('now')")
      .get().cnt;
    const notesTotal = db.prepare('SELECT COUNT(*) AS cnt FROM notes').get().cnt;
    const sources = db.prepare('SELECT name, last_synced_at, last_status, last_message, row_count FROM sheet_sources ORDER BY id ASC').all();
    const threshold = Number(db.prepare("SELECT value FROM app_settings WHERE key = 'low_stock_threshold'").get()?.value || 5);
    const lowStockVariantsCount = db.prepare('SELECT COUNT(*) AS cnt FROM product_variants WHERE stock < ?').get(threshold).cnt;

    let paidRevenue = 0;
    let expectedRevenue = 0;
    let confirmedRevenue = 0;
    let cancelledCount = 0;
    let pendingPaymentCount = 0;
    let missingTrackingCount = 0;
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
        if (o.payment_status === 'PAID') {
          paidRevenue += amt;
        } else {
          expectedRevenue += amt;
        }
        if (st === 'CONFIRMED' || st === 'COMPLETED' || st === 'DELIVERED') {
          confirmedRevenue += amt;
        }
        if (!(o.tracking_code || '').trim()) {
          missingTrackingCount += 1;
        }
      }

      if (o.payment_status === 'AWAITING_PAYMENT' || o.payment_status === 'UNPAID') {
        if (st !== 'CANCELLED') pendingPaymentCount += 1;
      }

      const d = o.order_date || 'N/A';
      if (!dateMap[d]) dateMap[d] = { date: d, revenue: 0, expected: 0, orders: 0 };
      if (st !== 'CANCELLED') {
        if (o.payment_status === 'PAID') dateMap[d].revenue += amt;
        else dateMap[d].expected += amt;
      }
      dateMap[d].orders += 1;

      const prov = o.province || 'Khác';
      provinceMap[prov] = (provinceMap[prov] || 0) + 1;
    }

    const totalStock = products.reduce((sum, p) => sum + (Number(p.total_stock) || 0), 0);
    const inventoryValue = products.reduce((sum, p) => sum + (Number(p.total_stock) || 0) * (Number(p.price) || 0), 0);
    const activeOrdersCount = orders.length - cancelledCount;
    const avgOrderValue = activeOrdersCount > 0 ? Math.round((paidRevenue + expectedRevenue) / activeOrdersCount) : 0;

    // Gross profit from sold order_items matched with product_costs
    const gpRow = db
      .prepare(
        `SELECT COALESCE(SUM(
           CASE WHEN pm.unit_cost > 0 THEN (oi.line_total - (pm.unit_cost * oi.quantity)) ELSE 0 END
         ), 0) AS est_gross_profit
         FROM order_items oi
         JOIN orders o ON o.order_code = oi.order_code
         LEFT JOIN v_product_metrics pm ON pm.product_id = oi.product_id
         WHERE COALESCE(o.order_status, '') != 'CANCELLED'`
      )
      .get();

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

    const syncErrors = sources.filter((s) => s.last_status !== 'success');

    res.json({
      kpis: {
        totalRevenue: paidRevenue,
        paidRevenue,
        expectedRevenue,
        confirmedRevenue,
        grossProfit: gpRow?.est_gross_profit || 0,
        avgOrderValue,
        totalOrders: orders.length,
        activeOrders: activeOrdersCount,
        cancelledCount,
        pendingPaymentCount,
        missingTrackingCount,
        lowStockVariantsCount,
        lowStockThreshold: threshold,
        overdueTasksCount,
        syncErrorCount: syncErrors.length,
        totalProducts: products.length,
        totalStock,
        inventoryValue,
        customersCount,
        notesPending: tasksPending,
        notesTotal: notesTotal + tasksPending,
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
    });
  });

  // --- META & GLOBAL SEARCH ---
  app.get('/api/meta/sync-brief', requireAuth, (req, res) => {
    const sources = db.prepare('SELECT last_synced_at, last_status FROM sheet_sources').all();
    const lastSyncedAt = sources
      .map((s) => s.last_synced_at)
      .filter(Boolean)
      .sort()
      .pop() || null;
    const issueCount = sources.filter((s) => s.last_status !== 'success').length;
    res.json({
      lastSyncedAt,
      hasIssues: issueCount > 0,
      issueCount,
    });
  });

  app.get('/api/search', requireAuth, (req, res) => {
    const q = (req.query.q || '').toString().trim().toLowerCase();
    if (!q) {
      return res.json({ orders: [], customers: [], products: [], creators: [] });
    }
    const like = `%${q}%`;
    const orders = db
      .prepare(
        `SELECT order_code, customer_name, phone, products_summary, total_amount, order_status, order_date
         FROM orders
         WHERE lower(COALESCE(order_code,'')) LIKE ?
            OR lower(COALESCE(customer_name,'')) LIKE ?
            OR lower(COALESCE(phone,'')) LIKE ?
            OR lower(COALESCE(products_summary,'')) LIKE ?
         ORDER BY order_date DESC, order_time DESC
         LIMIT 6`
      )
      .all(like, like, like, like);

    const customers = db
      .prepare(
        `SELECT id, name, phone, email, province, total_orders, total_spent
         FROM customers
         WHERE lower(COALESCE(name,'')) LIKE ?
            OR lower(COALESCE(phone,'')) LIKE ?
            OR lower(COALESCE(email,'')) LIKE ?
         ORDER BY total_spent DESC
         LIMIT 6`
      )
      .all(like, like, like);

    const products = db
      .prepare(
        `SELECT id, slug, name, collection, price, total_stock, fabric
         FROM products
         WHERE lower(COALESCE(name,'')) LIKE ?
            OR lower(COALESCE(id,'')) LIKE ?
            OR lower(COALESCE(collection,'')) LIKE ?
            OR lower(COALESCE(fabric,'')) LIKE ?
         ORDER BY price DESC
         LIMIT 6`
      )
      .all(like, like, like, like);

    // Search creators (temporary fallback to dynamic_sheet_tabs until Stage 2 normalized creators table)
    const creators = [];
    const hasCreatorsTable = db
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='creators'")
      .get();
    if (hasCreatorsTable) {
      const cRows = db
        .prepare(
          `SELECT id, creator_type, name, tiktok_id, niche
           FROM creators
           WHERE lower(COALESCE(name,'')) LIKE ?
              OR lower(COALESCE(tiktok_id,'')) LIKE ?
              OR lower(COALESCE(niche,'')) LIKE ?
           LIMIT 6`
        )
        .all(like, like, like);
      creators.push(...cRows);
    } else {
      const master = extractMasterSheetData(db);
      for (const k of master.kols || []) {
        const name = k['Tên Trong Danh Sách'] || '';
        const niche = k['Lĩnh Vực / Nội Dung'] || '';
        if (name.toLowerCase().includes(q) || niche.toLowerCase().includes(q)) {
          creators.push({ creator_type: 'KOL', name, tiktok_id: k['Tiktok'] || '', niche });
          if (creators.length >= 6) break;
        }
      }
      if (creators.length < 6) {
        for (const k of master.kocs || []) {
          const name = k['Tên kênh'] || '';
          const tid = k['TikTok ID'] || '';
          const niche = k['Ngành hàng / Sản phẩm chính'] || '';
          if (name.toLowerCase().includes(q) || tid.toLowerCase().includes(q) || niche.toLowerCase().includes(q)) {
            creators.push({ creator_type: 'KOC', name, tiktok_id: tid, niche });
            if (creators.length >= 6) break;
          }
        }
      }
    }

    res.json({ orders, customers, products, creators });
  });

  // --- PRODUCTS ---
  app.get('/api/products', requireAuth, (req, res) => {
    const q = (req.query.q || '').toString().trim().toLowerCase();
    const collection = (req.query.collection || '').toString().trim();
    const source = (req.query.source || '').toString().trim();
    const stockState = (req.query.stockState || '').toString().trim();
    const sortBy = (req.query.sortBy || 'price').toString();
    const sortDir = req.query.sortDir === 'asc' ? 'ASC' : 'DESC';
    const page = Math.max(1, Number(req.query.page) || 1);
    const pageSize = Math.min(200, Math.max(1, Number(req.query.pageSize) || 50));

    let rows = db
      .prepare(
        `SELECT p.*, COALESCE(pm.sold_qty, 0) AS sold_qty, COALESCE(pm.sold_revenue, 0) AS sold_revenue,
                COALESCE(pm.unit_cost, 0) AS unit_cost, pm.gross_profit
         FROM products p
         LEFT JOIN v_product_metrics pm ON pm.product_id = p.id`
      )
      .all();
    const collections = [...new Set(rows.map((r) => r.collection).filter(Boolean))];
    const variantsByProd = new Map();
    for (const v of db.prepare('SELECT * FROM product_variants ORDER BY id ASC').all()) {
      if (!variantsByProd.has(v.product_id)) variantsByProd.set(v.product_id, []);
      variantsByProd.get(v.product_id).push(v);
    }
    rows = rows.map((r) => ({ ...r, variants: variantsByProd.get(r.id) || [] }));

    if (collection) rows = rows.filter((r) => r.collection === collection);
    if (source) rows = rows.filter((r) => r.source === source);
    if (stockState === 'out') rows = rows.filter((r) => (Number(r.total_stock) || 0) <= 0);
    if (stockState === 'low') {
      const thresh = Number(db.prepare("SELECT value FROM app_settings WHERE key = 'low_stock_threshold'").get()?.value || 5);
      rows = rows.filter((r) => {
        const s = Number(r.total_stock) || 0;
        const hasLowVar = (r.variants || []).some((v) => v.stock > 0 && v.stock < thresh);
        return (s > 0 && s < thresh * 2) || hasLowVar;
      });
    }
    if (q) {
      rows = rows.filter(
        (r) =>
          (r.name || '').toLowerCase().includes(q) ||
          (r.id || '').toLowerCase().includes(q) ||
          (r.collection || '').toLowerCase().includes(q) ||
          (r.fabric || '').toLowerCase().includes(q)
      );
    }

    rows.sort((a, b) => {
      const mul = sortDir === 'ASC' ? 1 : -1;
      if (sortBy === 'name') return mul * String(a.name || '').localeCompare(String(b.name || ''), 'vi');
      if (sortBy === 'total_stock') return mul * ((Number(a.total_stock) || 0) - (Number(b.total_stock) || 0));
      if (sortBy === 'updated_at') return mul * String(a.updated_at || '').localeCompare(String(b.updated_at || ''));
      return mul * ((Number(a.price) || 0) - (Number(b.price) || 0));
    });

    const total = rows.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const safePage = Math.min(page, totalPages);
    const paged = rows.slice((safePage - 1) * pageSize, safePage * pageSize);

    res.json({
      products: paged,
      collections,
      pagination: { page: safePage, pageSize, total, totalPages },
    });
  });

  app.get('/api/products/:id', requireAuth, (req, res) => {
    const product = db
      .prepare(
        `SELECT p.*, COALESCE(pm.sold_qty, 0) AS sold_qty, COALESCE(pm.sold_revenue, 0) AS sold_revenue,
                COALESCE(pm.unit_cost, 0) AS unit_cost, pm.gross_profit
         FROM products p
         LEFT JOIN v_product_metrics pm ON pm.product_id = p.id
         WHERE p.id = ?`
      )
      .get(req.params.id);
    if (!product) return res.status(404).json({ error: 'Không tìm thấy sản phẩm' });
    const variants = db.prepare('SELECT * FROM product_variants WHERE product_id = ? ORDER BY id ASC').all(req.params.id);
    res.json({ product: { ...product, variants } });
  });

  app.post('/api/products', requireAuth, requireWrite, (req, res) => {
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

  app.put('/api/products/:id', requireAuth, requireWrite, (req, res) => {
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

  app.delete('/api/products/:id', requireAuth, requireAdmin, (req, res) => {
    const existing = db.prepare('SELECT * FROM products WHERE id = ?').get(req.params.id);
    db.prepare('DELETE FROM products WHERE id = ?').run(req.params.id);
    if (existing) writeAudit(req, 'delete', 'product', req.params.id, existing, null);
    res.json({ ok: true });
  });

  // --- ORDERS ---
  app.get('/api/orders', requireAuth, (req, res) => {
    const q = (req.query.q || '').toString().trim().toLowerCase();
    const status = (req.query.status || '').toString().trim();
    const paymentStatus = (req.query.paymentStatus || '').toString().trim();
    const province = (req.query.province || '').toString().trim();
    const voucher = (req.query.voucher || '').toString().trim();
    const source = (req.query.source || '').toString().trim();
    const hasTracking = (req.query.hasTracking || '').toString().trim();
    const from = (req.query.from || '').toString().trim();
    const to = (req.query.to || '').toString().trim();
    const sortBy = (req.query.sortBy || 'order_date').toString();
    const sortDir = req.query.sortDir === 'asc' ? 'ASC' : 'DESC';
    const page = Math.max(1, Number(req.query.page) || 1);
    const pageSize = Math.min(200, Math.max(1, Number(req.query.pageSize) || 25));

    let rows = db.prepare('SELECT * FROM orders ORDER BY order_date DESC, order_time DESC').all();
    if (status) rows = rows.filter((r) => r.order_status === status);
    if (paymentStatus) rows = rows.filter((r) => r.payment_status === paymentStatus);
    if (province) rows = rows.filter((r) => (r.province || '') === province);
    if (voucher) rows = rows.filter((r) => (r.voucher_code || '') === voucher);
    if (source) rows = rows.filter((r) => (r.source || '') === source);
    if (hasTracking === 'yes') rows = rows.filter((r) => Boolean((r.tracking_code || '').trim()));
    if (hasTracking === 'no') rows = rows.filter((r) => !(r.tracking_code || '').trim());
    if (from) rows = rows.filter((r) => (r.order_date || '') >= from);
    if (to) rows = rows.filter((r) => (r.order_date || '') <= to);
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

    rows.sort((a, b) => {
      const mul = sortDir === 'ASC' ? 1 : -1;
      if (sortBy === 'total_amount') return mul * ((Number(a.total_amount) || 0) - (Number(b.total_amount) || 0));
      if (sortBy === 'customer_name') return mul * String(a.customer_name || '').localeCompare(String(b.customer_name || ''), 'vi');
      if (sortBy === 'order_code') return mul * String(a.order_code || '').localeCompare(String(b.order_code || ''));
      const da = `${a.order_date || ''} ${a.order_time || ''}`;
      const dbStr = `${b.order_date || ''} ${b.order_time || ''}`;
      return mul * da.localeCompare(dbStr);
    });

    const total = rows.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const safePage = Math.min(page, totalPages);
    const paged = rows.slice((safePage - 1) * pageSize, safePage * pageSize);

    res.json({
      orders: paged,
      pagination: { page: safePage, pageSize, total, totalPages },
    });
  });

  app.get('/api/orders/facets', requireAuth, (req, res) => {
    const provinces = db
      .prepare("SELECT DISTINCT province FROM orders WHERE province IS NOT NULL AND TRIM(province) != '' ORDER BY province ASC")
      .all()
      .map((r) => r.province);
    const vouchers = db
      .prepare("SELECT DISTINCT voucher_code FROM orders WHERE voucher_code IS NOT NULL AND TRIM(voucher_code) != '' ORDER BY voucher_code ASC")
      .all()
      .map((r) => r.voucher_code);
    const sources = db
      .prepare("SELECT DISTINCT source FROM orders WHERE source IS NOT NULL AND TRIM(source) != '' ORDER BY source ASC")
      .all()
      .map((r) => r.source);
    res.json({ provinces, vouchers, sources });
  });

  app.get('/api/orders/:orderCode', requireAuth, (req, res) => {
    const order = db.prepare('SELECT * FROM orders WHERE order_code = ?').get(req.params.orderCode);
    if (!order) return res.status(404).json({ error: 'Không tìm thấy đơn hàng' });
    const items = db.prepare('SELECT * FROM order_items WHERE order_code = ?').all(req.params.orderCode);
    const customer = order.customer_id
      ? db.prepare('SELECT id, name, phone, email, province, total_orders, total_spent FROM customers WHERE id = ?').get(order.customer_id)
      : null;
    const auditHistory = db
      .prepare("SELECT id, user_email, action, old_value_json, new_value_json, created_at FROM audit_log WHERE entity_type = 'order' AND entity_id = ? ORDER BY id DESC LIMIT 20")
      .all(req.params.orderCode);
    res.json({ order, items, customer, auditHistory });
  });

  app.patch('/api/orders/:orderCode', requireAuth, requireWrite, (req, res) => {
    const existing = db.prepare('SELECT * FROM orders WHERE order_code = ?').get(req.params.orderCode);
    if (!existing) return res.status(404).json({ error: 'Không tìm thấy đơn hàng' });
    const b = req.body || {};
    let overrides = {};
    try { overrides = JSON.parse(existing.manual_overrides_json || '{}'); } catch { overrides = {}; }
    for (const f of ['order_status', 'payment_status', 'tracking_code', 'carrier', 'notes']) {
      if (b[f] !== undefined && b[f] !== existing[f]) {
        overrides[f] = true;
      }
    }

    db.prepare(`
      UPDATE orders SET
        order_status = COALESCE(?, order_status),
        payment_status = COALESCE(?, payment_status),
        tracking_code = COALESCE(?, tracking_code),
        carrier = COALESCE(?, carrier),
        notes = COALESCE(?, notes),
        manual_overrides_json = ?,
        updated_at = datetime('now')
      WHERE order_code = ?
    `).run(
      b.order_status ?? null,
      b.payment_status ?? null,
      b.tracking_code ?? null,
      b.carrier ?? null,
      b.notes ?? null,
      JSON.stringify(overrides),
      req.params.orderCode
    );
    const updated = db.prepare('SELECT * FROM orders WHERE order_code = ?').get(req.params.orderCode);
    db.prepare(
      'INSERT INTO audit_log (user_id, user_email, action, entity_type, entity_id, old_value_json, new_value_json) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(
      req.user.id,
      req.user.email,
      'update',
      'order',
      req.params.orderCode,
      JSON.stringify({ order_status: existing.order_status, payment_status: existing.payment_status, tracking_code: existing.tracking_code, carrier: existing.carrier, notes: existing.notes }),
      JSON.stringify({ order_status: updated.order_status, payment_status: updated.payment_status, tracking_code: updated.tracking_code, carrier: updated.carrier, notes: updated.notes })
    );
    rebuildCustomersFromOrders(db);
    res.json({ order: updated });
  });

  // --- CUSTOMERS ---
  app.get('/api/customers', requireAuth, (req, res) => {
    const q = (req.query.q || '').toString().trim().toLowerCase();
    const province = (req.query.province || '').toString().trim();
    const tag = (req.query.tag || '').toString().trim().toLowerCase();
    const repeatOnly = req.query.repeatOnly === '1';
    const sortBy = (req.query.sortBy || 'total_spent').toString();
    const sortDir = req.query.sortDir === 'asc' ? 'ASC' : 'DESC';
    const page = Math.max(1, Number(req.query.page) || 1);
    const pageSize = Math.min(200, Math.max(1, Number(req.query.pageSize) || 25));

    let rows = db.prepare('SELECT * FROM customers ORDER BY total_spent DESC, total_orders DESC').all();
    if (province) rows = rows.filter((r) => (r.province || '') === province);
    if (tag) rows = rows.filter((r) => (r.tags || '').toLowerCase().includes(tag));
    if (repeatOnly) rows = rows.filter((r) => (Number(r.total_orders) || 0) >= 2);
    if (q) {
      rows = rows.filter(
        (r) =>
          (r.name || '').toLowerCase().includes(q) ||
          (r.phone || '').toLowerCase().includes(q) ||
          (r.email || '').toLowerCase().includes(q) ||
          (r.province || '').toLowerCase().includes(q) ||
          (r.tags || '').toLowerCase().includes(q)
      );
    }

    rows.sort((a, b) => {
      const mul = sortDir === 'ASC' ? 1 : -1;
      if (sortBy === 'total_orders') return mul * ((Number(a.total_orders) || 0) - (Number(b.total_orders) || 0));
      if (sortBy === 'last_order_date') return mul * String(a.last_order_date || '').localeCompare(String(b.last_order_date || ''));
      if (sortBy === 'name') return mul * String(a.name || '').localeCompare(String(b.name || ''), 'vi');
      return mul * ((Number(a.total_spent) || 0) - (Number(b.total_spent) || 0));
    });

    const total = rows.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const safePage = Math.min(page, totalPages);
    const paged = rows.slice((safePage - 1) * pageSize, safePage * pageSize);

    res.json({
      customers: paged,
      pagination: { page: safePage, pageSize, total, totalPages },
    });
  });

  app.get('/api/customers/:id', requireAuth, (req, res) => {
    const id = Number(req.params.id);
    const customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(id);
    if (!customer) return res.status(404).json({ error: 'Không tìm thấy khách hàng' });
    const orders = db
      .prepare(
        `SELECT * FROM orders
         WHERE (phone IS NOT NULL AND phone = ?)
            OR (email IS NOT NULL AND lower(email) = lower(?))
         ORDER BY order_date DESC, order_time DESC`
      )
      .all(customer.phone || '__none__', customer.email || '__none__');
    res.json({ customer, orders });
  });

  app.patch('/api/customers/:id', requireAuth, requireWrite, (req, res) => {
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

  app.post('/api/notes', requireAuth, requireWrite, (req, res) => {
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

  app.patch('/api/notes/:id', requireAuth, requireWrite, (req, res) => {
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

  app.delete('/api/notes/:id', requireAuth, requireWrite, (req, res) => {
    db.prepare('DELETE FROM notes_items WHERE id = ?').run(Number(req.params.id));
    res.json({ ok: true });
  });

  // --- SHEET SOURCES & DYNAMIC TABS ---
  app.get('/api/master-data', requireAuth, (req, res) => {
    res.json(extractMasterSheetData(db));
  });

  app.get('/api/sheets/tabs', requireAuth, requireAdmin, (req, res) => {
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

  app.post('/api/sheets/sources', requireAuth, requireAdmin, (req, res) => {
    const { urlOrId, name } = req.body || {};
    if (!urlOrId) return res.status(400).json({ error: 'Thiếu URL hoặc Spreadsheet ID' });
    const match = String(urlOrId).match(/\/d\/([a-zA-Z0-9-_]+)/);
    const spreadsheetId = match ? match[1] : String(urlOrId).trim();
    const url = `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit?usp=sharing`;
    const displayName = name || `Google Sheet (${spreadsheetId.slice(0, 8)}...)`;
    db.prepare(`
      INSERT INTO sheet_sources (spreadsheet_id, name, url, auth_mode, last_status, last_message)
      VALUES (?, ?, ?, 'public_export', 'pending', 'Mới thêm, chưa đồng bộ')
      ON CONFLICT(spreadsheet_id) DO UPDATE SET name = excluded.name
    `).run(spreadsheetId, displayName, url);
    db.prepare(`
      INSERT INTO sync_sources (source_key, source_type, name, url, auth_mode, last_status, last_message)
      VALUES (?, 'google_sheet', ?, ?, 'public_export', 'pending', 'Mới thêm, chưa đồng bộ')
      ON CONFLICT(source_key) DO UPDATE SET name = excluded.name
    `).run(spreadsheetId, displayName, url);
    res.status(201).json({ sources: db.prepare('SELECT * FROM sheet_sources ORDER BY id ASC').all() });
  });

  app.delete('/api/sheets/sources/:spreadsheetId', requireAuth, requireAdmin, (req, res) => {
    db.prepare('DELETE FROM sheet_sources WHERE spreadsheet_id = ?').run(req.params.spreadsheetId);
    db.prepare('DELETE FROM sync_sources WHERE source_key = ?').run(req.params.spreadsheetId);
    db.prepare('DELETE FROM dynamic_sheet_tabs WHERE spreadsheet_id = ?').run(req.params.spreadsheetId);
    res.json({ ok: true });
  });

  // --- SYNC CENTER (Admin only) & SSE ---
  app.get('/api/sync/events', requireAuth, (req, res) => {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    });
    res.write('event: connected\ndata: {"ok":true}\n\n');
    const onUpdate = (payload) => {
      res.write(`event: data_updated\ndata: ${JSON.stringify(payload)}\n\n`);
    };
    const keepAlive = setInterval(() => {
      res.write(': keepalive\n\n');
    }, 30000);
    syncEvents.on('data_updated', onUpdate);
    req.on('close', () => {
      clearInterval(keepAlive);
      syncEvents.off('data_updated', onUpdate);
    });
  });

  app.get('/api/sync/status', requireAuth, requireAdmin, (req, res) => {
    const sources = db.prepare('SELECT * FROM sheet_sources ORDER BY id ASC').all();
    const syncSources = db.prepare('SELECT * FROM sync_sources ORDER BY id ASC').all();
    const logs = db.prepare('SELECT * FROM sync_logs ORDER BY id DESC LIMIT 30').all();
    const runs = db.prepare('SELECT * FROM sync_runs ORDER BY id DESC LIMIT 20').all().map((r) => ({
      ...r,
      coverage: JSON.parse(r.coverage_json || '{}'),
    }));
    const mappings = db.prepare('SELECT * FROM sync_mappings ORDER BY tab_name ASC').all().map((m) => ({
      ...m,
      required_columns: JSON.parse(m.required_columns_json || '[]'),
      mapped_columns: JSON.parse(m.mapped_columns_json || '[]'),
      unmapped_columns: JSON.parse(m.unmapped_columns_json || '[]'),
    }));
    const apiKeys = db
      .prepare('SELECT id, name, system_name, key_prefix, is_active, last_used_at, created_at, revoked_at FROM api_keys ORDER BY id DESC')
      .all();
    const serviceAccount = getServiceAccountStatus();
    res.json({ sources, syncSources, logs, runs, mappings, apiKeys, serviceAccount });
  });

  // --- GOOGLE SERVICE ACCOUNT (Private Sheets API v4) ---
  app.get('/api/sync/google-service-account', requireAuth, requireAdmin, (req, res) => {
    res.json({ status: getServiceAccountStatus() });
  });

  app.post('/api/sync/google-service-account', requireAuth, requireAdmin, (req, res) => {
    const { jsonContent, base64 } = req.body || {};
    const raw = jsonContent !== undefined ? jsonContent : base64;
    if (!raw) {
      return res.status(400).json({ error: 'Vui lòng cung cấp nội dung file JSON của Google Service Account.' });
    }
    try {
      const status = saveServiceAccountCredentialsFile(raw);
      writeAudit(req, 'configure', 'google_service_account', status.clientEmail, null, {
        projectId: status.projectId,
        clientEmail: status.clientEmail,
      });
      res.json({ ok: true, status });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/sync/google-service-account/test', requireAuth, requireAdmin, async (req, res) => {
    const creds = loadServiceAccountCredentials();
    if (!creds) {
      return res.status(400).json({
        error: 'Chưa cấu hình Google Service Account JSON. Hãy tải lên hoặc dán file JSON trước khi kiểm tra.',
      });
    }
    const sources = db.prepare('SELECT * FROM sheet_sources ORDER BY id ASC').all();
    const checks = [];
    for (const src of sources) {
      try {
        const info = await verifySheetAccessWithServiceAccount(src.spreadsheet_id, creds);
        db.prepare('UPDATE sheet_sources SET auth_mode = ? WHERE spreadsheet_id = ?').run('service_account', src.spreadsheet_id);
        db.prepare("UPDATE sync_sources SET auth_mode = ?, updated_at = datetime('now') WHERE source_key = ?").run(
          'service_account',
          src.spreadsheet_id
        );
        checks.push({
          spreadsheetId: src.spreadsheet_id,
          name: src.name,
          ok: true,
          title: info.title,
          tabCount: info.tabNames.length,
          tabNames: info.tabNames,
        });
      } catch (err) {
        checks.push({
          spreadsheetId: src.spreadsheet_id,
          name: src.name,
          ok: false,
          status: err.status || 0,
          error:
            err.status === 403 || err.status === 404
              ? `Chưa chia sẻ quyền Xem cho ${creds.client_email} (HTTP ${err.status})`
              : err.message,
        });
      }
    }
    res.json({
      ok: checks.every((c) => c.ok),
      clientEmail: creds.client_email,
      projectId: creds.project_id,
      checks,
    });
  });

  app.delete('/api/sync/google-service-account', requireAuth, requireAdmin, (req, res) => {
    const result = deleteServiceAccountCredentialsFile();
    writeAudit(req, 'delete', 'google_service_account', 'default', null, result);
    res.json({ ok: true, ...result, status: getServiceAccountStatus() });
  });

  app.post('/api/sync/sheets', requireAuth, requireAdmin, async (req, res) => {
    const { spreadsheetId } = req.body || {};
    const sources = spreadsheetId
      ? db.prepare('SELECT * FROM sheet_sources WHERE spreadsheet_id = ?').all(spreadsheetId)
      : db.prepare('SELECT * FROM sheet_sources WHERE auto_sync_enabled = 1').all();

    const results = [];
    for (const src of sources) {
      const r = await syncGoogleSheetSource(db, src, 'manual');
      results.push(r);
    }
    res.json({ results });
  });

  app.post('/api/sync/website', requireAuth, requireAdmin, async (req, res) => {
    const result = await syncWebsiteSitemap(db, 'manual');
    res.json(result);
  });

  app.post('/api/sync/upload-xlsx', requireAuth, requireAdmin, (req, res) => {
    const { spreadsheetId, fileName, base64 } = req.body || {};
    if (!base64) return res.status(400).json({ error: 'Thiếu dữ liệu file .xlsx' });
    if (fileName && !/\.(xlsx|xls)$/i.test(String(fileName))) {
      return res.status(400).json({ error: 'Chỉ chấp nhận tệp định dạng .xlsx hoặc .xls' });
    }
    const targetId = spreadsheetId || process.env.SHEET_ID_MAIN || '1TnpncVKRa66Rjb_IFq_-W5yAWS-Lyvb8sQYBjHQCJec';
    try {
      const buf = Buffer.from(base64, 'base64');
      if (buf.length > 15 * 1024 * 1024) {
        return res.status(400).json({ error: 'Dung lượng tệp vượt quá 15MB' });
      }
      const ingestRes = ingestWorkbookBuffer(db, targetId, buf, 'manual_upload');
      const summaryText = `Upload thủ công (${fileName || 'file.xlsx'}): ${ingestRes.tabSummaries.map((t) => `${t.sheetName} (${t.rows})`).join(', ')}`;
      db.prepare(`
        UPDATE sheet_sources
        SET last_synced_at = datetime('now'), last_status = ?, last_message = ?, row_count = ?
        WHERE spreadsheet_id = ?
      `).run(ingestRes.status, summaryText, ingestRes.totalRowsAffected, targetId);
      db.prepare(`
        UPDATE sync_sources
        SET last_synced_at = datetime('now'), last_status = ?, last_message = ?, row_count = ?, updated_at = datetime('now')
        WHERE source_key = ?
      `).run(ingestRes.status, summaryText, ingestRes.totalRowsAffected, targetId);
      db.prepare(`
        INSERT INTO sync_logs (source_type, target, status, details, records_affected)
        VALUES ('google_sheets', ?, ?, ?, ?)
      `).run(targetId, ingestRes.status, summaryText, ingestRes.totalRowsAffected);
      res.json({ ok: true, ...ingestRes });
    } catch (err) {
      res.status(400).json({ error: `Không thể đọc file Excel: ${err.message}` });
    }
  });

  // --- API KEYS (Admin only, hashed) ---
  app.get('/api/api-keys', requireAuth, requireAdmin, (req, res) => {
    const keys = db
      .prepare('SELECT id, name, system_name, key_prefix, is_active, last_used_at, created_at, revoked_at FROM api_keys ORDER BY id DESC')
      .all();
    res.json({ keys });
  });

  app.post('/api/api-keys', requireAuth, requireAdmin, (req, res) => {
    const { name, system_name } = req.body || {};
    const rawKey = `qns_${crypto.randomBytes(18).toString('hex')}`;
    const info = db
      .prepare('INSERT INTO api_keys (name, system_name, key_prefix, key_hash, created_by) VALUES (?, ?, ?, ?, ?)')
      .run(
        String(name || 'Khoá API mới').trim(),
        String(system_name || 'external').trim(),
        rawKey.slice(0, 10),
        hashToken(rawKey),
        req.user.id
      );
    db.prepare(
      'INSERT INTO audit_log (user_id, user_email, action, entity_type, entity_id, new_value_json) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(req.user.id, req.user.email, 'create', 'api_key', String(info.lastInsertRowid), JSON.stringify({ name: name || 'Khoá API mới', system_name: system_name || 'external' }));
    res.status(201).json({
      key: db
        .prepare('SELECT id, name, system_name, key_prefix, is_active, created_at FROM api_keys WHERE id = ?')
        .get(info.lastInsertRowid),
      rawKey,
    });
  });

  app.post('/api/api-keys/:id/revoke', requireAuth, requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    db.prepare("UPDATE api_keys SET is_active = 0, revoked_at = datetime('now') WHERE id = ?").run(id);
    db.prepare(
      'INSERT INTO audit_log (user_id, user_email, action, entity_type, entity_id) VALUES (?, ?, ?, ?, ?)'
    ).run(req.user.id, req.user.email, 'revoke', 'api_key', String(id));
    res.json({ ok: true });
  });

  app.post('/api/sync/regenerate-key', requireAuth, requireAdmin, (req, res) => {
    const newKey = `qns_${crypto.randomBytes(18).toString('hex')}`;
    db.prepare("UPDATE api_keys SET is_active = 0, revoked_at = datetime('now') WHERE system_name = 'apps_script' AND is_active = 1").run();
    db.prepare(
      'INSERT INTO api_keys (name, system_name, key_prefix, key_hash, created_by) VALUES (?, ?, ?, ?, ?)'
    ).run('Khoá đồng bộ chính', 'apps_script', newKey.slice(0, 10), hashToken(newKey), req.user.id);
    res.json({ webhookKey: newKey });
  });

  registerModuleRoutes(app, db, { requireAuth, requireAdmin, requireWrite, writeAudit });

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
