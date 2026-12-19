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
  loadAllServiceAccountCredentials,
  verifySheetAccessWithServiceAccount,
} from './googleSheetsAuth.js';
import { registerModuleRoutes } from './routesModules.js';
import {
  computeDashboardSummary,
  isCancelledOrder,
  isVerifyTransferOrder,
  isCodUnsettledOrder,
  isMissingTrackingOrder,
  classifySkuState,
  classifyProductStockState,
} from './metrics.js';
import { nowVNISO } from './time.js';

function normalizeVNText(str = '') {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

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
        `SELECT u.id, u.email, u.name, u.role, u.job_role, u.is_active, s.expires_at
         FROM sessions s
         JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = ?`
      )
      .get(tokenHash);
    if (!row || row.is_active === 0) return null;
    if (new Date(row.expires_at).getTime() <= Date.now()) {
      db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
      return null;
    }
    return { id: row.id, email: row.email, name: row.name, role: row.role, job_role: row.job_role || '' };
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
      .prepare('SELECT id, email, name, role, job_role, is_active, created_at, last_login_at FROM users ORDER BY id ASC')
      .all();
    res.json({ users });
  });

  app.post('/api/users', requireAuth, requireAdmin, (req, res) => {
    const { email, name, role, job_role, password } = req.body || {};
    if (!email || !name || !password || String(password).length < 10) {
      return res.status(400).json({ error: 'Thiếu thông tin hoặc mật khẩu nhỏ hơn 10 ký tự.' });
    }
    const normalizedEmail = String(email).trim().toLowerCase();
    const safeRole = ['admin', 'staff', 'viewer'].includes(role) ? role : 'staff';
    const safeJobRole = String(job_role || '').trim();
    try {
      const info = db
        .prepare('INSERT INTO users (email, name, role, job_role, password_hash) VALUES (?, ?, ?, ?, ?)')
        .run(normalizedEmail, String(name).trim(), safeRole, safeJobRole, hashPassword(String(password)));
      writeAudit(req, 'create', 'user', String(info.lastInsertRowid), null, { email: normalizedEmail, role: safeRole, job_role: safeJobRole });
      res.status(201).json({
        user: { id: info.lastInsertRowid, email: normalizedEmail, name: String(name).trim(), role: safeRole, job_role: safeJobRole },
      });
    } catch (e) {
      res.status(409).json({ error: 'Email tài khoản đã tồn tại.' });
    }
  });

  app.patch('/api/users/:id', requireAuth, requireAdmin, (req, res) => {
    const targetId = Number(req.params.id);
    const existing = db.prepare('SELECT id, email, name, role, job_role, is_active FROM users WHERE id = ?').get(targetId);
    if (!existing) return res.status(404).json({ error: 'Không tìm thấy tài khoản.' });
    const b = req.body || {};
    const nextRole = b.role && ['admin', 'staff', 'viewer'].includes(b.role) ? b.role : existing.role;
    const nextJobRole = b.job_role !== undefined ? String(b.job_role || '').trim() : existing.job_role;
    const nextActive = b.is_active !== undefined ? (b.is_active ? 1 : 0) : existing.is_active;
    db.prepare('UPDATE users SET role = ?, job_role = ?, is_active = ? WHERE id = ?').run(nextRole, nextJobRole, nextActive, targetId);
    if (!nextActive) {
      db.prepare('DELETE FROM sessions WHERE user_id = ?').run(targetId);
    }
    const updated = db.prepare('SELECT id, email, name, role, job_role, is_active, created_at, last_login_at FROM users WHERE id = ?').get(targetId);
    writeAudit(req, 'update', 'user', String(targetId), existing, updated);
    res.json({ user: updated });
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

  // --- DASHBOARD SUMMARY & UNIFIED QUEUES ---
  app.get('/api/dashboard/summary', requireAuth, (req, res) => {
    const period = (req.query.period || 'all').toString();
    const from = (req.query.from || '').toString().trim();
    const to = (req.query.to || '').toString().trim();
    const summary = computeDashboardSummary(db, { period, from, to });
    res.json(summary);
  });

  app.get('/api/queues/:metric', requireAuth, (req, res) => {
    const metric = String(req.params.metric || '').trim();
    const summary = computeDashboardSummary(db, { period: 'all' });
    const contract = summary.openQueues?.[metric];
    if (!contract) {
      return res.status(404).json({ error: `Không hỗ trợ hàng đợi ${metric}` });
    }
    res.json(contract);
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
    const rawQ = (req.query.q || '').toString().trim();
    if (!rawQ) {
      return res.json({
        orders: [],
        customers: [],
        products: [],
        variants: [],
        creators: [],
        scripts: [],
        policies: [],
        vouchers: [],
        projects: [],
        notes: [],
        screens: [],
      });
    }
    const qNorm = normalizeVNText(rawQ);
    const tokens = qNorm.split(' ').filter(Boolean);
    const matchesAllTokens = (...fields) => {
      const hay = normalizeVNText(fields.filter(Boolean).join(' '));
      return tokens.every((t) => hay.includes(t));
    };
    const isViewer = req.user?.role === 'viewer';
    const isAdmin = req.user?.role === 'admin';

    const orders = db
      .prepare('SELECT order_code, customer_name, phone, products_summary, total_amount, order_status, payment_status, order_date FROM orders ORDER BY order_date DESC, order_time DESC')
      .all()
      .filter((o) => matchesAllTokens(o.order_code, o.customer_name, o.phone, o.products_summary))
      .slice(0, 6)
      .map((o) => (isViewer ? { ...o, phone: o.phone ? `${o.phone.slice(0, 3)}****${o.phone.slice(-3)}` : '' } : o));

    const customers = db
      .prepare('SELECT id, name, phone, email, province, total_orders, total_spent FROM customers ORDER BY total_spent DESC')
      .all()
      .filter((c) => matchesAllTokens(c.name, c.phone, c.email, c.province))
      .slice(0, 6)
      .map((c) =>
        isViewer
          ? { ...c, phone: c.phone ? `${c.phone.slice(0, 3)}****${c.phone.slice(-3)}` : '', email: '' }
          : c
      );

    const products = db
      .prepare('SELECT id, slug, name, collection, price, total_stock, stock_verified, fabric FROM products ORDER BY price DESC')
      .all()
      .filter((p) => matchesAllTokens(p.name, p.id, p.slug, p.collection, p.fabric))
      .slice(0, 6);

    const variants = db
      .prepare(
        `SELECT pv.id, pv.product_id, pv.color, pv.size, pv.stock, pv.reserved_stock, pv.stock_verified, p.name AS product_name, p.price, p.collection
         FROM product_variants pv
         JOIN products p ON p.id = pv.product_id`
      )
      .all()
      .filter((v) => matchesAllTokens(v.product_name, v.product_id, v.color, v.size, `${v.product_name} ${v.color} ${v.size}`))
      .slice(0, 6);

    const creators = db
      .prepare('SELECT id, creator_type, name, tiktok_id, niche FROM creators ORDER BY sort_order ASC, id ASC')
      .all()
      .filter((c) => matchesAllTokens(c.name, c.tiktok_id, c.niche, c.creator_type))
      .slice(0, 6);

    const scripts = db
      .prepare('SELECT id, external_key, category, situation, customer_trigger, script_template, is_effective FROM cskh_scripts WHERE COALESCE(is_archived, 0) = 0')
      .all()
      .filter((s) => matchesAllTokens(s.external_key, s.category, s.situation, s.customer_trigger, s.script_template))
      .slice(0, 6);

    const policies = db
      .prepare('SELECT id, slug, category, title, content, effective_date FROM policies WHERE is_active = 1')
      .all()
      .filter((p) => matchesAllTokens(p.slug, p.title, p.content, p.category))
      .slice(0, 4);

    const vouchers = db
      .prepare('SELECT code, description, conditions, is_active FROM vouchers')
      .all()
      .filter((v) => matchesAllTokens(v.code, v.description, v.conditions))
      .slice(0, 4);

    const projects = db
      .prepare('SELECT id, slug, name, category, status, next_steps FROM projects')
      .all()
      .filter((p) => matchesAllTokens(p.name, p.category, p.summary, p.next_steps))
      .slice(0, 4);

    const notes = db
      .prepare('SELECT id, title, category, content FROM notes')
      .all()
      .filter((n) => matchesAllTokens(n.title, n.category, n.content))
      .slice(0, 4);

    const allScreens = [
      { id: 'overview', label: 'Hôm nay & Tổng quan', path: '/tong-quan', keywords: 'hom nay tong quan bao cao viec can xu ly' },
      { id: 'orders', label: 'Đơn hàng', path: '/don-hang', keywords: 'don hang cho thanh toan van don cod vietqr' },
      { id: 'customers', label: 'Khách hàng', path: '/khach-hang', keywords: 'khach hang crm chi tieu' },
      { id: 'vouchers', label: 'Voucher và chính sách', path: '/voucher-chinh-sach', keywords: 'voucher ma giam gia chinh sach doi size ship' },
      { id: 'products', label: 'Danh mục sản phẩm', path: '/san-pham', keywords: 'san pham pyjama danh muc gia' },
      { id: 'inventory', label: 'Tồn theo SKU', path: '/san-pham?view=inventory', keywords: 'ton kho sku size mau kiem ke' },
      { id: 'costs', label: 'Giá vốn và chi phí', path: '/gia-von-chi-phi', keywords: 'gia von chi phi ke toan loi nhuan' },
      { id: 'scripts', label: 'Kịch bản chốt đơn', path: '/kich-ban-chot-don', keywords: 'kich ban tu van chot don che dat' },
      { id: 'insights', label: 'Nhu cầu khách hàng (Insight)', path: '/insight-khach-hang', keywords: 'insight nhu cau noi dau khach hang' },
      { id: 'creators', label: 'Creator (KOL / KOC / Video)', path: '/creator', keywords: 'creator kol koc video tra job nhan mau' },
      { id: 'lookbook', label: 'Lookbook và studio', path: '/lookbook-studio', keywords: 'lookbook studio homestay chup anh' },
      { id: 'campaigns', label: 'Chiến dịch marketing', path: '/ke-hoach-marketing', keywords: 'chien dich ke hoach marketing' },
      { id: 'content', label: 'Nội dung và kênh', path: '/noi-dung-kenh', keywords: 'noi dung kenh fanpage instagram tiktok' },
      { id: 'brand', label: 'Thương hiệu', path: '/thuong-hieu', keywords: 'thuong hieu slogan dinh vi chat lieu' },
      { id: 'tasks', label: 'Checklist & Ghi chú', path: '/checklist-ghi-chu', keywords: 'cong viec checklist ghi chu qua han' },
      { id: 'projects', label: 'Dự án', path: '/website-du-an', keywords: 'du an website landing page chatbot' },
      ...(isAdmin
        ? [
            { id: 'sync', label: 'Quản trị đồng bộ & nguồn', path: '/he-thong/nguon-dong-bo', keywords: 'dong bo google sheet sitemap loi' },
            { id: 'api', label: 'Tích hợp & khoá API', path: '/he-thong/api-khoa', keywords: 'api webhook khoa tich hop' },
            { id: 'users', label: 'Thành viên & Nhật ký', path: '/he-thong/nguoi-dung-bao-mat', keywords: 'thanh vien phan quyen nhat ky bao mat' },
          ]
        : []),
    ];
    const screens = allScreens.filter((s) => matchesAllTokens(s.label, s.keywords)).slice(0, 4);

    res.json({ orders, customers, products, variants, creators, scripts, policies, vouchers, projects, notes, screens });
  });

  // --- PRODUCTS & SKU INVENTORY ---
  app.get('/api/products', requireAuth, (req, res) => {
    const q = (req.query.q || '').toString().trim().toLowerCase();
    const collection = (req.query.collection || '').toString().trim();
    const source = (req.query.source || '').toString().trim();
    const stockState = (req.query.stockState || '').toString().trim();
    const sortBy = (req.query.sortBy || 'price').toString();
    const sortDir = req.query.sortDir === 'asc' ? 'ASC' : 'DESC';
    const page = Math.max(1, Number(req.query.page) || 1);
    const pageSize = Math.min(200, Math.max(1, Number(req.query.pageSize) || 50));

    const thresh = Number(db.prepare("SELECT value FROM app_settings WHERE key = 'low_stock_threshold'").get()?.value || 5);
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
      const enrichedVar = {
        ...v,
        available_stock: (Number(v.stock) || 0) - (Number(v.reserved_stock) || 0),
        stock_state: classifySkuState(v, thresh),
      };
      if (!variantsByProd.has(v.product_id)) variantsByProd.set(v.product_id, []);
      variantsByProd.get(v.product_id).push(enrichedVar);
    }
    rows = rows.map((r) => {
      const vars = variantsByProd.get(r.id) || [];
      return {
        ...r,
        variants: vars,
        stock_state: classifyProductStockState(r, vars, thresh),
      };
    });

    if (collection) rows = rows.filter((r) => r.collection === collection);
    if (source) rows = rows.filter((r) => r.source === source);
    if (stockState) {
      rows = rows.filter((r) => {
        if (stockState === 'low') return r.stock_state === 'low' || r.stock_state === 'out' || r.stock_state === 'negative';
        return r.stock_state === stockState;
      });
    }
    if (q) {
      const qNorm = normalizeVNText(q);
      rows = rows.filter((r) =>
        normalizeVNText(`${r.name} ${r.id} ${r.collection} ${r.fabric}`).includes(qNorm)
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
      threshold: thresh,
      pagination: { page: safePage, pageSize, total, totalPages },
    });
  });

  app.get('/api/inventory/skus', requireAuth, (req, res) => {
    const stockState = (req.query.stockState || '').toString().trim();
    const q = (req.query.q || '').toString().trim();
    const thresh = Number(db.prepare("SELECT value FROM app_settings WHERE key = 'low_stock_threshold'").get()?.value || 5);

    const variants = db
      .prepare(
        `SELECT pv.*, p.name AS product_name, p.collection, p.price, p.source AS product_source, p.stock_verified AS product_stock_verified
         FROM product_variants pv
         JOIN products p ON p.id = pv.product_id
         ORDER BY p.name ASC, pv.color ASC, pv.size ASC`
      )
      .all()
      .map((v) => ({
        ...v,
        available_stock: (Number(v.stock) || 0) - (Number(v.reserved_stock) || 0),
        stock_state: classifySkuState(v, thresh),
      }));

    // Also include products that have 0 variants (e.g. website-only unverified models)
    const prodWithVars = new Set(variants.map((v) => v.product_id));
    const orphanProducts = db
      .prepare('SELECT * FROM products')
      .all()
      .filter((p) => !prodWithVars.has(p.id))
      .map((p) => ({
        id: `prod-${p.id}`,
        is_virtual: true,
        product_id: p.id,
        product_name: p.name,
        collection: p.collection,
        price: p.price,
        color: p.color_pattern || 'Chưa phân màu',
        size: p.sizes || 'Chưa có size',
        stock: p.total_stock || 0,
        reserved_stock: 0,
        available_stock: p.total_stock || 0,
        stock_verified: p.stock_verified ?? 0,
        stock_state: classifyProductStockState(p, [], thresh),
        updated_at: p.updated_at,
      }));

    let skus = [...variants, ...orphanProducts];
    if (stockState) {
      skus = skus.filter((s) => (stockState === 'low' ? ['low', 'out', 'negative'].includes(s.stock_state) : s.stock_state === stockState));
    }
    if (q) {
      const qNorm = normalizeVNText(q);
      skus = skus.filter((s) => normalizeVNText(`${s.product_name} ${s.product_id} ${s.color} ${s.size}`).includes(qNorm));
    }
    res.json({ skus, threshold: thresh });
  });

  app.put('/api/inventory/skus/:variantId', requireAuth, requireWrite, (req, res) => {
    const id = Number(req.params.variantId);
    const existing = db.prepare('SELECT * FROM product_variants WHERE id = ?').get(id);
    if (!existing) return res.status(404).json({ error: 'Không tìm thấy SKU biến thể.' });
    const b = req.body || {};
    if (b.expectedVersion !== undefined && Number(b.expectedVersion) !== Number(existing.version || 1)) {
      return res.status(409).json({ error: 'SKU vừa được cập nhật bởi người khác.', currentRecord: existing });
    }
    const nextStock = b.stock !== undefined ? Number(b.stock) : existing.stock;
    const nextReserved = b.reserved_stock !== undefined ? Math.max(0, Number(b.reserved_stock) || 0) : (existing.reserved_stock || 0);
    const nextVerified = b.stock_verified !== undefined ? (b.stock_verified ? 1 : 0) : 1;

    db.prepare(`
      UPDATE product_variants
      SET stock = ?, reserved_stock = ?, stock_verified = ?, version = COALESCE(version, 1) + 1, updated_at = datetime('now')
      WHERE id = ?
    `).run(nextStock, nextReserved, nextVerified, id);

    // Recalculate parent product total_stock & stock_detail as single source of truth
    const prodVars = db.prepare('SELECT * FROM product_variants WHERE product_id = ? ORDER BY id ASC').all(existing.product_id);
    const totalStock = prodVars.reduce((s, v) => s + (Number(v.stock) || 0), 0);
    const stockDetail = prodVars.map((v) => `${v.color} (Size ${v.size}): ${v.stock}`).join(' | ');
    db.prepare("UPDATE products SET total_stock = ?, stock_detail = ?, stock_verified = 1, updated_at = datetime('now') WHERE id = ?").run(
      totalStock,
      stockDetail,
      existing.product_id
    );

    const updated = db.prepare('SELECT * FROM product_variants WHERE id = ?').get(id);
    writeAudit(req, 'update', 'product_variant', String(id), existing, updated);
    res.json({ variant: updated, productTotalStock: totalStock, productStockDetail: stockDetail });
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
    const b = req.body || {};
    if (b.expectedVersion !== undefined && Number(b.expectedVersion) !== Number(existing.version || 1)) {
      return res.status(409).json({ error: 'Sản phẩm vừa được cập nhật bởi người khác.', currentRecord: existing });
    }
    const p = { ...existing, ...b };
    const nextStockVerified =
      b.stock_verified !== undefined
        ? b.stock_verified ? 1 : 0
        : Number(p.total_stock) > 0 || Number(p.price) > 0
          ? 1
          : existing.stock_verified;
    db.prepare(`
      UPDATE products SET
        name = ?, subtitle = ?, collection = ?, price = ?, original_price = ?,
        discount_percent = ?, color_pattern = ?, sizes = ?, stock_detail = ?,
        total_stock = ?, stock_verified = ?, cost_price = ?, fabric = ?, gsm_standard = ?, feng_shui = ?,
        website_url = ?, status = ?, version = COALESCE(version, 1) + 1, updated_at = datetime('now')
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
      nextStockVerified,
      Number(p.cost_price) || 0,
      p.fabric,
      p.gsm_standard,
      p.feng_shui,
      p.website_url,
      p.status || 'active',
      req.params.id
    );
    const updated = db.prepare('SELECT * FROM products WHERE id = ?').get(req.params.id);
    writeAudit(req, 'update', 'product', req.params.id, existing, updated);
    res.json({ product: updated });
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
    const queue = (req.query.queue || '').toString().trim();
    const scope = (req.query.scope || '').toString().trim();
    const excludeCancelled = req.query.excludeCancelled === '1' || scope === 'open';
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

    const isViewer = req.user?.role === 'viewer';
    let rows = db.prepare('SELECT * FROM orders ORDER BY order_date DESC, order_time DESC').all();

    if (queue === 'verify_transfer') {
      rows = rows.filter(isVerifyTransferOrder);
    } else if (queue === 'cod_unsettled') {
      rows = rows.filter(isCodUnsettledOrder);
    } else if (queue === 'missing_tracking') {
      rows = rows.filter(isMissingTrackingOrder);
    } else if (queue === 'exceptions') {
      rows = rows.filter((r) => isCancelledOrder(r) || r.transfer_proof_status === 'mismatch' || (Number(r.refunded_amount) || 0) > 0);
    } else if (scope === 'open') {
      rows = rows.filter((r) => isVerifyTransferOrder(r) || isCodUnsettledOrder(r) || isMissingTrackingOrder(r));
    }

    if (excludeCancelled) rows = rows.filter((r) => !isCancelledOrder(r));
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
      const qNorm = normalizeVNText(q);
      rows = rows.filter((r) =>
        normalizeVNText(`${r.order_code} ${r.customer_name} ${r.phone} ${r.products_summary} ${r.email} ${r.tracking_code}`).includes(qNorm)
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
    const pagedRaw = rows.slice((safePage - 1) * pageSize, safePage * pageSize);

    const filteredAmount = rows.reduce((s, r) => s + (Number(r.total_amount) || 0), 0);
    const pageAmount = pagedRaw.reduce((s, r) => s + (Number(r.total_amount) || 0), 0);

    const maskOrder = (r) =>
      isViewer
        ? {
            ...r,
            phone: r.phone ? `${r.phone.slice(0, 3)}****${r.phone.slice(-3)}` : '',
            email: '',
            full_address: r.province || '',
          }
        : r;

    res.json({
      orders: pagedRaw.map(maskOrder),
      pagination: { page: safePage, pageSize, total, totalPages },
      totals: {
        totalCount: total,
        pageCount: totalPages,
        filteredAmount,
        pageAmount,
      },
      meta: {
        queue: queue || null,
        scope: scope || null,
        excludeCancelled,
        asOf: nowVNISO(),
        timezone: 'Asia/Ho_Chi_Minh',
      },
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
    if (b.expectedVersion !== undefined && Number(b.expectedVersion) !== Number(existing.version || 1)) {
      return res.status(409).json({
        error: 'Đơn hàng vừa được cập nhật bởi người khác. Vui lòng xem bản mới nhất trước khi lưu.',
        currentRecord: existing,
      });
    }
    let overrides = {};
    try { overrides = JSON.parse(existing.manual_overrides_json || '{}'); } catch { overrides = {}; }
    for (const f of ['order_status', 'payment_status', 'tracking_code', 'carrier', 'notes', 'transfer_proof_status', 'refunded_amount']) {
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
        transfer_proof_status = COALESCE(?, transfer_proof_status),
        refunded_amount = COALESCE(?, refunded_amount),
        refunded_at = COALESCE(?, refunded_at),
        manual_overrides_json = ?,
        version = COALESCE(version, 1) + 1,
        updated_at = datetime('now')
      WHERE order_code = ?
    `).run(
      b.order_status ?? null,
      b.payment_status ?? null,
      b.tracking_code ?? null,
      b.carrier ?? null,
      b.notes ?? null,
      b.transfer_proof_status ?? null,
      b.refunded_amount !== undefined ? Number(b.refunded_amount) || 0 : null,
      b.refunded_at ?? null,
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
      JSON.stringify({ order_status: existing.order_status, payment_status: existing.payment_status, tracking_code: existing.tracking_code, carrier: existing.carrier, notes: existing.notes, version: existing.version }),
      JSON.stringify({ order_status: updated.order_status, payment_status: updated.payment_status, tracking_code: updated.tracking_code, carrier: updated.carrier, notes: updated.notes, version: updated.version })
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
    const isViewer = req.user?.role === 'viewer';

    let rows = db
      .prepare(
        `SELECT c.*,
                COALESCE(cs.paid_spent, 0) AS paid_spent,
                COALESCE(cs.active_spent, c.total_spent) AS booked_spent
         FROM customers c
         LEFT JOIN v_customer_stats cs ON cs.customer_id = c.id
         ORDER BY c.total_spent DESC, c.total_orders DESC`
      )
      .all();
    if (province) rows = rows.filter((r) => (r.province || '') === province);
    if (tag) rows = rows.filter((r) => (r.tags || '').toLowerCase().includes(tag));
    if (repeatOnly) rows = rows.filter((r) => (Number(r.total_orders) || 0) >= 2);
    if (q) {
      const qNorm = normalizeVNText(q);
      rows = rows.filter((r) => normalizeVNText(`${r.name} ${r.phone} ${r.email} ${r.province} ${r.tags}`).includes(qNorm));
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
    const pagedRaw = rows.slice((safePage - 1) * pageSize, safePage * pageSize);
    const maskCustomer = (c) =>
      isViewer
        ? { ...c, phone: c.phone ? `${c.phone.slice(0, 3)}****${c.phone.slice(-3)}` : '', email: '', full_address: c.province || '' }
        : c;

    const totalBookedAll = rows.reduce((s, r) => s + (Number(r.booked_spent) || 0), 0);
    const totalPaidAll = rows.reduce((s, r) => s + (Number(r.paid_spent) || 0), 0);

    res.json({
      customers: pagedRaw.map(maskCustomer),
      pagination: { page: safePage, pageSize, total, totalPages },
      totals: { totalCount: total, totalBookedAll, totalPaidAll },
    });
  });

  app.get('/api/customers/:id', requireAuth, (req, res) => {
    const id = Number(req.params.id);
    const isViewer = req.user?.role === 'viewer';
    const customer = db
      .prepare(
        `SELECT c.*, COALESCE(cs.paid_spent, 0) AS paid_spent, COALESCE(cs.active_spent, c.total_spent) AS booked_spent
         FROM customers c
         LEFT JOIN v_customer_stats cs ON cs.customer_id = c.id
         WHERE c.id = ?`
      )
      .get(id);
    if (!customer) return res.status(404).json({ error: 'Không tìm thấy khách hàng' });
    const orders = db
      .prepare(
        `SELECT * FROM orders
         WHERE customer_id = ?
            OR (phone IS NOT NULL AND phone = ?)
            OR (email IS NOT NULL AND lower(email) = lower(?))
         ORDER BY order_date DESC, order_time DESC`
      )
      .all(id, customer.phone || '__none__', customer.email || '__none__')
      .map((o) =>
        isViewer
          ? { ...o, phone: o.phone ? `${o.phone.slice(0, 3)}****${o.phone.slice(-3)}` : '', email: '', full_address: o.province || '' }
          : o
      );
    const maskedCustomer = isViewer
      ? { ...customer, phone: customer.phone ? `${customer.phone.slice(0, 3)}****${customer.phone.slice(-3)}` : '', email: '', full_address: customer.province || '' }
      : customer;
    res.json({ customer: maskedCustomer, orders });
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

  app.post('/api/notes/:id/to-task', requireAuth, requireWrite, (req, res) => {
    const id = Number(req.params.id);
    const note = db.prepare('SELECT * FROM notes_items WHERE id = ?').get(id);
    if (!note) return res.status(404).json({ error: 'Không tìm thấy ghi chú' });
    if (note.linked_task_id) {
      const existingTask = db.prepare('SELECT * FROM tasks WHERE id = ?').get(note.linked_task_id);
      if (existingTask) return res.json({ task: existingTask, deduplicated: true });
    }
    const reqId = `note-to-task-${id}`;
    const info = db
      .prepare(
        `INSERT OR IGNORE INTO tasks (title, description, status, priority, group_name, entity_type, entity_id, request_id, source)
         VALUES (?, ?, 'todo', ?, ?, 'note', ?, ?, 'manual')`
      )
      .run(note.title, note.content || '', note.priority || 'medium', note.category || 'general', String(id), reqId);
    const task = info.lastInsertRowid
      ? db.prepare('SELECT * FROM tasks WHERE id = ?').get(info.lastInsertRowid)
      : db.prepare('SELECT * FROM tasks WHERE request_id = ?').get(reqId);
    db.prepare("UPDATE notes_items SET linked_task_id = ?, updated_at = datetime('now') WHERE id = ?").run(task.id, id);
    writeAudit(req, 'create', 'task', String(task.id), null, { from_note_id: id, title: task.title });
    res.status(201).json({ task });
  });

  // --- POLICIES (Shared with Vouchers & CSKH Tư vấn) ---
  app.get('/api/policies', requireAuth, (req, res) => {
    const active = req.query.active;
    let rows = db.prepare('SELECT * FROM policies ORDER BY is_active DESC, id ASC').all();
    if (active === '1') rows = rows.filter((r) => r.is_active === 1);
    res.json({ policies: rows });
  });

  app.post('/api/policies', requireAuth, requireWrite, (req, res) => {
    const b = req.body || {};
    if (!b.title) return res.status(400).json({ error: 'Thiếu tiêu đề chính sách.' });
    const slug =
      b.slug ||
      String(b.title)
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[đĐ]/g, 'd')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') ||
      `policy-${Date.now()}`;
    db.prepare(`
      INSERT INTO policies (slug, category, title, content, effective_date, approved_by, is_active, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))
      ON CONFLICT(slug) DO UPDATE SET
        category = excluded.category,
        title = excluded.title,
        content = excluded.content,
        effective_date = excluded.effective_date,
        approved_by = excluded.approved_by,
        is_active = excluded.is_active,
        version = COALESCE(policies.version, 1) + 1,
        updated_at = datetime('now')
    `).run(
      slug,
      b.category || 'general',
      String(b.title).trim(),
      b.content || '',
      b.effective_date || nowVNISO().slice(0, 10),
      b.approved_by || req.user?.name || 'Chủ shop QNS',
      b.is_active === 0 || b.is_active === false ? 0 : 1
    );
    const saved = db.prepare('SELECT * FROM policies WHERE slug = ?').get(slug);
    writeAudit(req, 'upsert', 'policy', slug, null, saved);
    res.status(201).json({ policy: saved });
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
    const { jsonContent, base64, items } = req.body || {};

    // Multi-file upload: items = [{ fileName, jsonContent }, ...]
    if (Array.isArray(items) && items.length > 0) {
      const savedEmails = [];
      const errors = [];
      let latestStatus = getServiceAccountStatus();

      for (const item of items) {
        const label = item?.fileName || 'file.json';
        const payload = item?.jsonContent !== undefined ? item.jsonContent : item?.base64;
        if (!payload) {
          errors.push({ fileName: label, error: 'Tệp rỗng.' });
          continue;
        }
        try {
          const result = saveServiceAccountCredentialsFile(payload);
          savedEmails.push(...(result.savedEmails || []));
          latestStatus = getServiceAccountStatus();
        } catch (err) {
          errors.push({ fileName: label, error: err.message });
        }
      }

      if (savedEmails.length === 0) {
        return res.status(400).json({
          error: errors.map((e) => `${e.fileName}: ${e.error}`).join(' | ') || 'Không có tệp Service Account hợp lệ.',
          errors,
        });
      }

      const uniqueEmails = [...new Set(savedEmails)];
      writeAudit(req, 'configure', 'google_service_account', uniqueEmails.join(','), null, {
        savedCount: uniqueEmails.length,
        savedEmails: uniqueEmails,
        errorCount: errors.length,
      });
      return res.json({
        ok: true,
        savedCount: uniqueEmails.length,
        savedEmails: uniqueEmails,
        errors,
        status: latestStatus,
      });
    }

    const raw = jsonContent !== undefined ? jsonContent : base64;
    if (!raw) {
      return res.status(400).json({ error: 'Vui lòng cung cấp nội dung file JSON của Google Service Account.' });
    }
    try {
      const result = saveServiceAccountCredentialsFile(raw);
      const uniqueEmails = result.savedEmails || [result.clientEmail];
      writeAudit(req, 'configure', 'google_service_account', uniqueEmails.join(','), null, {
        projectId: result.projectId,
        savedEmails: uniqueEmails,
      });
      res.json({
        ok: true,
        savedCount: uniqueEmails.length,
        savedEmails: uniqueEmails,
        errors: [],
        status: getServiceAccountStatus(),
      });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/sync/google-service-account/test', requireAuth, requireAdmin, async (req, res) => {
    const credsList = loadAllServiceAccountCredentials();
    if (credsList.length === 0) {
      return res.status(400).json({
        error: 'Chưa cấu hình Google Service Account JSON. Hãy tải lên hoặc dán file JSON trước khi kiểm tra.',
      });
    }
    const sources = db.prepare('SELECT * FROM sheet_sources ORDER BY id ASC').all();
    const checks = [];
    for (const src of sources) {
      let matched = null;
      const deniedEmails = [];
      let lastError = '';

      for (const creds of credsList) {
        try {
          const info = await verifySheetAccessWithServiceAccount(src.spreadsheet_id, creds);
          matched = { creds, info };
          break;
        } catch (err) {
          if (err.status === 403 || err.status === 404) {
            deniedEmails.push(creds.client_email);
          } else {
            lastError = `${creds.client_email}: ${err.message}`;
          }
        }
      }

      if (matched) {
        db.prepare('UPDATE sheet_sources SET auth_mode = ? WHERE spreadsheet_id = ?').run('service_account', src.spreadsheet_id);
        db.prepare("UPDATE sync_sources SET auth_mode = ?, updated_at = datetime('now') WHERE source_key = ?").run(
          'service_account',
          src.spreadsheet_id
        );
        checks.push({
          spreadsheetId: src.spreadsheet_id,
          name: src.name,
          ok: true,
          matchedEmail: matched.creds.client_email,
          title: matched.info.title,
          tabCount: matched.info.tabNames.length,
          tabNames: matched.info.tabNames,
        });
      } else {
        checks.push({
          spreadsheetId: src.spreadsheet_id,
          name: src.name,
          ok: false,
          error:
            deniedEmails.length > 0
              ? `Chưa chia sẻ quyền Xem cho ${deniedEmails.join(', ')}`
              : lastError || 'Không thể kiểm tra quyền truy cập',
        });
      }
    }
    res.json({
      ok: checks.every((c) => c.ok),
      clientEmail: credsList[0].client_email,
      checkedEmails: credsList.map((c) => c.client_email),
      projectId: credsList[0].project_id,
      checks,
    });
  });

  app.delete('/api/sync/google-service-account', requireAuth, requireAdmin, (req, res) => {
    const clientEmail = (req.query.email || req.body?.clientEmail || '').toString().trim();
    const result = deleteServiceAccountCredentialsFile(clientEmail ? { clientEmail } : {});
    writeAudit(req, 'delete', 'google_service_account', clientEmail || 'all', null, {
      removed: result.removed,
      removedEmails: result.removedEmails,
    });
    res.json({ ok: true, ...result });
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
