import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { runMigrations } from './migrations.js';

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, key] = storedHash.split(':');
  const keyBuf = Buffer.from(key, 'hex');
  const derived = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derived.length) return false;
  return crypto.timingSafeEqual(keyBuf, derived);
}

export function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function createDatabase(dbPath) {
  const resolvedPath = dbPath || process.env.DB_PATH || path.join(process.cwd(), 'data', 'qns.db');
  if (resolvedPath !== ':memory:') {
    fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });
  }

  const db = new DatabaseSync(resolvedPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'staff',
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      last_login_at TEXT
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS products (
      id TEXT PRIMARY KEY,
      slug TEXT,
      name TEXT NOT NULL,
      subtitle TEXT,
      collection TEXT,
      price REAL DEFAULT 0,
      original_price REAL,
      discount_percent REAL DEFAULT 0,
      color_pattern TEXT,
      sizes TEXT,
      stock_detail TEXT,
      total_stock INTEGER DEFAULT 0,
      fabric TEXT,
      gsm_standard TEXT,
      feng_shui TEXT,
      rating REAL DEFAULT 5.0,
      review_count INTEGER DEFAULT 0,
      website_url TEXT,
      status TEXT NOT NULL DEFAULT 'active',
      source TEXT NOT NULL DEFAULT 'sheet',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS orders (
      order_code TEXT PRIMARY KEY,
      order_date TEXT,
      order_time TEXT,
      customer_name TEXT,
      phone TEXT,
      email TEXT,
      address TEXT,
      ward TEXT,
      district TEXT,
      province TEXT,
      full_address TEXT,
      products_summary TEXT,
      variants_summary TEXT,
      quantities_summary TEXT,
      subtotal REAL DEFAULT 0,
      shipping_fee REAL DEFAULT 0,
      discount_amount REAL DEFAULT 0,
      voucher_code TEXT,
      total_amount REAL DEFAULT 0,
      payment_method TEXT,
      payment_status TEXT,
      notes TEXT,
      order_status TEXT,
      source TEXT,
      tracking_code TEXT,
      carrier TEXT,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS order_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_code TEXT NOT NULL,
      order_date TEXT,
      customer_name TEXT,
      product_name TEXT,
      color TEXT,
      size TEXT,
      quantity INTEGER DEFAULT 1,
      unit_price REAL DEFAULT 0,
      line_total REAL DEFAULT 0,
      UNIQUE(order_code, product_name, color, size)
    );

    CREATE TABLE IF NOT EXISTS customers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      customer_key TEXT UNIQUE NOT NULL,
      name TEXT,
      phone TEXT,
      email TEXT,
      province TEXT,
      full_address TEXT,
      total_orders INTEGER DEFAULT 0,
      total_spent REAL DEFAULT 0,
      last_order_date TEXT,
      tags TEXT DEFAULT '',
      notes TEXT DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS notes_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      category TEXT NOT NULL DEFAULT 'general',
      title TEXT NOT NULL,
      content TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'reference',
      priority TEXT NOT NULL DEFAULT 'medium',
      tags TEXT DEFAULT '',
      source TEXT DEFAULT 'manual',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sheet_sources (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      spreadsheet_id TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      url TEXT NOT NULL,
      auth_mode TEXT NOT NULL DEFAULT 'public_export',
      last_synced_at TEXT,
      last_status TEXT NOT NULL DEFAULT 'pending',
      last_message TEXT DEFAULT '',
      row_count INTEGER DEFAULT 0,
      auto_sync_enabled INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS dynamic_sheet_tabs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      spreadsheet_id TEXT NOT NULL,
      sheet_name TEXT NOT NULL,
      headers_json TEXT NOT NULL,
      rows_json TEXT NOT NULL,
      row_count INTEGER DEFAULT 0,
      synced_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(spreadsheet_id, sheet_name)
    );

    CREATE TABLE IF NOT EXISTS sync_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      source_type TEXT NOT NULL,
      target TEXT NOT NULL,
      status TEXT NOT NULL,
      details TEXT,
      records_affected INTEGER DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  seedInitialData(db);
  runMigrations(db, resolvedPath);
  ensureDefaultApiKey(db);
  return db;
}

function ensureDefaultApiKey(db) {
  const activeCount = db.prepare('SELECT COUNT(*) AS cnt FROM api_keys WHERE is_active = 1').get().cnt;
  if (activeCount === 0 && process.env.QNS_WEBHOOK_API_KEY) {
    const rawKey = process.env.QNS_WEBHOOK_API_KEY.trim();
    db.prepare(
      `INSERT OR IGNORE INTO api_keys (name, system_name, key_prefix, key_hash, is_active)
       VALUES ('Khoá đồng bộ mặc định', 'apps_script', ?, ?, 1)`
    ).run(rawKey.slice(0, 10), hashToken(rawKey));
  }
}

function seedInitialData(db) {
  // 1. Seed initial admin user ONLY from environment variables (never hardcoded credentials)
  const adminEmail = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const adminPass = process.env.ADMIN_PASSWORD || '';
  const adminName = process.env.ADMIN_NAME || 'Quản trị viên QNS';
  const userCount = db.prepare('SELECT COUNT(*) AS cnt FROM users').get().cnt;
  if (userCount === 0) {
    if (!adminEmail || adminPass.length < 10) {
      throw new Error(
        'Khởi tạo DB lần đầu bắt buộc phải đặt biến môi trường ADMIN_EMAIL và ADMIN_PASSWORD (tối thiểu 10 ký tự).'
      );
    }
    db.prepare(
      'INSERT INTO users (email, name, role, password_hash) VALUES (?, ?, ?, ?)'
    ).run(adminEmail, adminName, 'admin', hashPassword(adminPass));
  } else if (adminEmail && adminPass.length >= 10) {
    const existingAdmin = db.prepare('SELECT id FROM users WHERE email = ?').get(adminEmail);
    if (!existingAdmin) {
      db.prepare(
        'INSERT INTO users (email, name, role, password_hash) VALUES (?, ?, ?, ?)'
      ).run(adminEmail, adminName, 'admin', hashPassword(adminPass));
    }
  }

  // 2. Legacy webhook_api_key setting is migrated into hashed api_keys during runMigrations()
  // (no plaintext key stored in app_settings).

  // 3. Seed the two Google Sheet sources from user request
  const mainSheetId = process.env.SHEET_ID_MAIN || '1TnpncVKRa66Rjb_IFq_-W5yAWS-Lyvb8sQYBjHQCJec';
  const opsSheetId = process.env.SHEET_ID_OPERATIONS || '1nHKbTYU2woXvBaf5m5B7w4N4DO7MLACp0gyb32BQyPg';

  const insertSheet = db.prepare(`
    INSERT OR IGNORE INTO sheet_sources (spreadsheet_id, name, url, auth_mode, last_status, last_message)
    VALUES (?, ?, ?, ?, 'pending', 'Chưa đồng bộ')
  `);

  insertSheet.run(
    mainSheetId,
    'QNS Master Setup & Dữ liệu tổng hợp (Sheet 1)',
    `https://docs.google.com/spreadsheets/d/${mainSheetId}/edit?usp=sharing`,
    'public_export'
  );
  insertSheet.run(
    opsSheetId,
    'QNS Sản phẩm Pyjama & Đơn hàng (Sheet 2)',
    `https://docs.google.com/spreadsheets/d/${opsSheetId}/edit?usp=sharing`,
    'public_export'
  );

  // 4. Seed baseline QuanNguyenS operational notes if empty
  const notesCount = db.prepare('SELECT COUNT(*) AS cnt FROM notes_items').get().cnt;
  if (notesCount === 0) {
    const insertNote = db.prepare(`
      INSERT INTO notes_items (category, title, content, status, priority, tags, source)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);

    insertNote.run(
      'brand',
      'Định vị thương hiệu QuanNguyenS (QNS)',
      'Slogan: "Style To Be Lived In". Phân khúc: Đồ ngủ sleepwear cao cấp phong cách châu Âu, chất liệu sợi tự nhiên tuyển chọn (Cotton-Modal, Modal Spandex, Tencel Lyocell), tiêu chuẩn OEKO-TEX Standard 100, thoáng mát 4 mùa, thanh lịch từ nhà ra phố. Gắn yếu tố Ngũ Hành (Hỏa, Thủy, Kim...) cho từng bộ sưu tập.',
      'reference',
      'high',
      'brand,positioning,sleepwear',
      'system_seed'
    );

    insertNote.run(
      'tech_api',
      'Đồng bộ Google Sheet 1 (Master Setup)',
      `Sheet ID: ${mainSheetId}. Hiện tại sheet này đang để chế độ riêng tư (HTTP 401 khi export). Để đồng bộ tự động: mở Google Sheet -> Chia sẻ (Share) -> "Bất kỳ ai có đường liên kết đều có thể xem" HOẶC nhập Google Sheets API Key trong mục Đồng bộ & API, HOẶC upload trực tiếp file .xlsx tại đây.`,
      'todo',
      'high',
      'google-sheets,sync,setup',
      'system_seed'
    );

    insertNote.run(
      'operations',
      'Quy trình xác nhận thanh toán VietQR & COD',
      'Đơn chuyển khoản (VietQR) ở trạng thái AWAITING_PAYMENT: kiểm tra ảnh chứng từ chuyển khoản -> đánh dấu [ADMIN_MARK_PAID] và chuyển CONFIRMED. Đơn VietQR bỏ dở quá 24h chưa tải ảnh chứng từ sẽ tự động hủy (CANCELLED). Đơn vị vận chuyển mặc định: Viettel Post.',
      'reference',
      'high',
      'payment,vietqr,cod,viettel-post',
      'system_seed'
    );

    insertNote.run(
      'marketing',
      'Mã giảm giá & Chính sách Ship website quannguyens.com',
      'Voucher đang ghi nhận trong đơn hàng: QNS10 (giảm 10%). Miễn phí ship với đơn hàng đạt ngưỡng hoặc chương trình ưu đãi; phí ship tiêu chuẩn 10.000đ - 30.000đ (Hà Nội). Trang chính sách: https://quannguyens.com/chinh-sach.',
      'reference',
      'medium',
      'voucher,shipping,policy',
      'system_seed'
    );
  }
}
