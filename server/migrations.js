import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export function normalizePhoneVN(raw) {
  if (raw === null || raw === undefined) return '';
  let digits = String(raw).replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('84') && digits.length >= 10) {
    digits = '0' + digits.slice(2);
  } else if (digits.length === 9 && /^[35789]/.test(digits)) {
    digits = '0' + digits;
  }
  return digits;
}

export function normalizeTiktokId(raw) {
  if (!raw) return '';
  const s = String(raw).trim().toLowerCase();
  if (!s) return '';
  const m = s.match(/tiktok\.com\/@([a-z0-9._-]+)/i);
  if (m) return '@' + m[1].toLowerCase();
  return s.startsWith('@') ? s : '@' + s.replace(/^@+/, '');
}

export function parseVndNumber(val, fallback = null) {
  if (val === null || val === undefined || val === '') return fallback;
  if (typeof val === 'number') return Number.isFinite(val) ? val : fallback;
  let str = String(val).trim().replace(/[^\d.,-]/g, '');
  if (!str) return fallback;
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

export function parseFollowersCount(raw) {
  if (!raw) return 0;
  const s = String(raw).trim().toUpperCase().replace(/,/g, '.');
  const m = s.match(/([\d.]+)\s*([KM]?)/);
  if (!m) return 0;
  const num = Number(m[1]) || 0;
  if (m[2] === 'M') return Math.round(num * 1000000);
  if (m[2] === 'K') return Math.round(num * 1000);
  return Math.round(num);
}

export function parseGmvMillion(raw) {
  if (!raw) return 0;
  const s = String(raw).trim().toUpperCase().replace(/\./g, '').replace(/,/g, '.');
  const m = s.match(/([\d.]+)\s*(TR|M|K)?/);
  if (!m) return 0;
  const num = Number(m[1]) || 0;
  if (m[2] === 'TR' || m[2] === 'M') return Math.round(num * 1000000);
  if (m[2] === 'K') return Math.round(num * 1000);
  return Math.round(num);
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

function hasColumn(db, table, colName) {
  const cols = db.prepare(`PRAGMA table_info("${table}")`).all();
  return cols.some((c) => c.name === colName);
}

function ensureColumn(db, table, colName, definition) {
  if (!hasColumn(db, table, colName)) {
    db.exec(`ALTER TABLE "${table}" ADD COLUMN ${colName} ${definition};`);
  }
}

function backupDatabaseFile(dbPath) {
  if (!dbPath || dbPath === ':memory:' || !fs.existsSync(dbPath)) return null;
  const stat = fs.statSync(dbPath);
  if (stat.size === 0) return null;
  const backupDir = path.join(path.dirname(dbPath), 'backups');
  fs.mkdirSync(backupDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupPath = path.join(backupDir, `qns-pre-migration-${stamp}.db`);
  fs.copyFileSync(dbPath, backupPath);
  return backupPath;
}

export function resolveProductId(db, rawName) {
  if (!rawName) return null;
  const s = String(rawName).trim().toLowerCase();
  const products = db.prepare('SELECT id, slug, name FROM products').all();
  for (const p of products) {
    const pName = (p.name || '').toLowerCase();
    const pBase = pName.replace(/\s+set$/i, '').trim();
    if (s === p.id.toLowerCase() || s === (p.slug || '').toLowerCase() || s === pName) {
      return p.id;
    }
    if (pBase && (s.includes(pBase) || pName.includes(s))) {
      return p.id;
    }
  }
  return null;
}

export function parseStockDetailToVariants(stockDetail = '', fallbackColor = '', fallbackSizes = '') {
  const results = [];
  if (stockDetail) {
    const parts = String(stockDetail).split('|');
    for (const part of parts) {
      const m = part.trim().match(/^(.+?)\s*\((?:Size\s*)?([^)]+)\)\s*:\s*(\d+)/i);
      if (m) {
        results.push({
          color: m[1].trim(),
          size: m[2].trim().toUpperCase(),
          stock: Number(m[3]) || 0,
        });
      }
    }
  }
  if (results.length === 0 && fallbackSizes) {
    const sizes = String(fallbackSizes)
      .split(',')
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean);
    const color = String(fallbackColor || 'Mặc định').trim();
    for (const sz of sizes) {
      results.push({ color, size: sz, stock: 0 });
    }
  }
  return results;
}

/**
 * Run idempotent database migrations and backfill from legacy tables / dynamic_sheet_tabs.
 */
export function runMigrations(db, dbPath) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  const applied = new Set(db.prepare('SELECT version FROM schema_migrations').all().map((r) => r.version));

  if (!applied.has(1)) {
    backupDatabaseFile(dbPath);

    db.exec('BEGIN IMMEDIATE;');
    try {
      // 1. Extend existing tables safely
      ensureColumn(db, 'users', 'is_active', 'INTEGER NOT NULL DEFAULT 1');
      ensureColumn(db, 'products', 'external_key', 'TEXT');
      ensureColumn(db, 'products', 'standard_size_stock', 'INTEGER NOT NULL DEFAULT 50');
      ensureColumn(db, 'orders', 'customer_id', 'INTEGER REFERENCES customers(id) ON DELETE SET NULL');
      ensureColumn(db, 'orders', 'external_key', 'TEXT');
      ensureColumn(db, 'orders', 'manual_overrides_json', "TEXT NOT NULL DEFAULT '{}'");
      ensureColumn(db, 'order_items', 'product_id', 'TEXT REFERENCES products(id) ON DELETE SET NULL');
      ensureColumn(db, 'order_items', 'variant_id', 'INTEGER');
      ensureColumn(db, 'customers', 'normalized_phone', 'TEXT');
      ensureColumn(db, 'customers', 'merged_into_id', 'INTEGER');

      // 2. Create normalized tables
      db.exec(`
        CREATE TABLE IF NOT EXISTS product_variants (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
          color TEXT NOT NULL DEFAULT '',
          size TEXT NOT NULL DEFAULT '',
          stock INTEGER NOT NULL DEFAULT 0,
          standard_stock INTEGER NOT NULL DEFAULT 50,
          source TEXT NOT NULL DEFAULT 'sheet',
          external_key TEXT,
          updated_at TEXT NOT NULL DEFAULT (datetime('now')),
          UNIQUE(product_id, color, size)
        );

        CREATE TABLE IF NOT EXISTS vouchers (
          code TEXT PRIMARY KEY,
          description TEXT NOT NULL DEFAULT '',
          discount_type TEXT NOT NULL DEFAULT 'percent',
          discount_value REAL NOT NULL DEFAULT 0,
          min_order_amount REAL NOT NULL DEFAULT 0,
          conditions TEXT NOT NULL DEFAULT '',
          valid_from TEXT,
          valid_to TEXT,
          is_active INTEGER NOT NULL DEFAULT 1,
          policy_note TEXT NOT NULL DEFAULT '',
          source TEXT NOT NULL DEFAULT 'manual',
          external_key TEXT,
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS cost_items (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          product_id TEXT REFERENCES products(id) ON DELETE SET NULL,
          category TEXT NOT NULL DEFAULT 'material',
          name TEXT NOT NULL,
          supplier TEXT NOT NULL DEFAULT '',
          unit TEXT NOT NULL DEFAULT '',
          quantity REAL,
          unit_price REAL,
          total_amount REAL NOT NULL DEFAULT 0,
          used_note TEXT NOT NULL DEFAULT '',
          stock_remaining REAL,
          notes TEXT NOT NULL DEFAULT '',
          source TEXT NOT NULL DEFAULT 'sheet',
          external_key TEXT UNIQUE,
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS product_costs (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          product_id TEXT REFERENCES products(id) ON DELETE SET NULL,
          variant_label TEXT NOT NULL,
          size TEXT NOT NULL DEFAULT '',
          batch_qty INTEGER NOT NULL DEFAULT 0,
          unit_cost REAL NOT NULL DEFAULT 0,
          total_cost REAL NOT NULL DEFAULT 0,
          effective_date TEXT NOT NULL DEFAULT (date('now')),
          source TEXT NOT NULL DEFAULT 'sheet',
          external_key TEXT UNIQUE,
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS creators (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          creator_type TEXT NOT NULL DEFAULT 'KOC',
          name TEXT NOT NULL,
          tiktok_id TEXT NOT NULL DEFAULT '',
          tiktok_url TEXT NOT NULL DEFAULT '',
          instagram_url TEXT NOT NULL DEFAULT '',
          facebook_url TEXT NOT NULL DEFAULT '',
          phone TEXT NOT NULL DEFAULT '',
          address TEXT NOT NULL DEFAULT '',
          niche TEXT NOT NULL DEFAULT '',
          followers_text TEXT NOT NULL DEFAULT '',
          followers_count INTEGER NOT NULL DEFAULT 0,
          gmv_28d_text TEXT NOT NULL DEFAULT '',
          gmv_28d_value REAL NOT NULL DEFAULT 0,
          status TEXT NOT NULL DEFAULT 'not_contacted',
          notes TEXT NOT NULL DEFAULT '',
          sort_order INTEGER NOT NULL DEFAULT 0,
          source TEXT NOT NULL DEFAULT 'sheet',
          external_key TEXT UNIQUE,
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS creator_sample_requests (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          creator_id INTEGER REFERENCES creators(id) ON DELETE SET NULL,
          product_id TEXT REFERENCES products(id) ON DELETE SET NULL,
          submitted_at TEXT,
          full_name TEXT NOT NULL DEFAULT '',
          tiktok_id TEXT NOT NULL DEFAULT '',
          tiktok_url TEXT NOT NULL DEFAULT '',
          zalo_phone TEXT NOT NULL DEFAULT '',
          gmv_30d TEXT NOT NULL DEFAULT '',
          gmv_proof_url TEXT NOT NULL DEFAULT '',
          can_reup_meta TEXT NOT NULL DEFAULT '',
          product_choice TEXT NOT NULL DEFAULT '',
          channel_content TEXT NOT NULL DEFAULT '',
          content_idea TEXT NOT NULL DEFAULT '',
          status TEXT NOT NULL DEFAULT 'pending',
          source TEXT NOT NULL DEFAULT 'sheet',
          external_key TEXT UNIQUE,
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS creator_jobs (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          creator_id INTEGER REFERENCES creators(id) ON DELETE SET NULL,
          product_id TEXT REFERENCES products(id) ON DELETE SET NULL,
          product_name_raw TEXT NOT NULL DEFAULT '',
          platform TEXT NOT NULL DEFAULT 'tiktok',
          video_url TEXT NOT NULL,
          deliverable_date TEXT,
          notes TEXT NOT NULL DEFAULT '',
          source TEXT NOT NULL DEFAULT 'sheet',
          external_key TEXT UNIQUE,
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS lookbook_models (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          sort_order INTEGER NOT NULL DEFAULT 0,
          manager_name TEXT NOT NULL,
          contact TEXT NOT NULL DEFAULT '',
          cost_text TEXT NOT NULL DEFAULT '',
          cost_amount REAL NOT NULL DEFAULT 0,
          drive_url TEXT NOT NULL DEFAULT '',
          notes TEXT NOT NULL DEFAULT '',
          source TEXT NOT NULL DEFAULT 'sheet',
          external_key TEXT UNIQUE,
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS studios (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL,
          address TEXT NOT NULL DEFAULT '',
          area TEXT NOT NULL DEFAULT '',
          phone TEXT NOT NULL DEFAULT '',
          price_text TEXT NOT NULL DEFAULT '',
          price_min REAL NOT NULL DEFAULT 0,
          threads_url TEXT NOT NULL DEFAULT '',
          instagram_url TEXT NOT NULL DEFAULT '',
          description TEXT NOT NULL DEFAULT '',
          visited INTEGER NOT NULL DEFAULT 0,
          visited_date TEXT NOT NULL DEFAULT '',
          feedback TEXT NOT NULL DEFAULT '',
          source TEXT NOT NULL DEFAULT 'sheet',
          external_key TEXT UNIQUE,
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS marketing_docs (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          title TEXT NOT NULL,
          doc_type TEXT NOT NULL DEFAULT 'plan',
          owner_name TEXT NOT NULL DEFAULT '',
          url TEXT NOT NULL,
          notes TEXT NOT NULL DEFAULT '',
          source TEXT NOT NULL DEFAULT 'sheet',
          external_key TEXT UNIQUE,
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS cskh_insights (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          external_key TEXT UNIQUE NOT NULL,
          category TEXT NOT NULL DEFAULT '',
          topic TEXT NOT NULL DEFAULT '',
          pain_point TEXT NOT NULL DEFAULT '',
          psychology TEXT NOT NULL DEFAULT '',
          frequency TEXT NOT NULL DEFAULT '',
          platform TEXT NOT NULL DEFAULT '',
          motivation TEXT NOT NULL DEFAULT '',
          solution TEXT NOT NULL DEFAULT '',
          source TEXT NOT NULL DEFAULT 'sheet',
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS cskh_scripts (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          external_key TEXT UNIQUE NOT NULL,
          category TEXT NOT NULL DEFAULT '',
          situation TEXT NOT NULL DEFAULT '',
          customer_trigger TEXT NOT NULL DEFAULT '',
          script_template TEXT NOT NULL DEFAULT '',
          psychological_trigger TEXT NOT NULL DEFAULT '',
          closing_tip TEXT NOT NULL DEFAULT '',
          is_effective INTEGER NOT NULL DEFAULT 0,
          source TEXT NOT NULL DEFAULT 'sheet',
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS cskh_insight_scripts (
          insight_id INTEGER NOT NULL REFERENCES cskh_insights(id) ON DELETE CASCADE,
          script_id INTEGER NOT NULL REFERENCES cskh_scripts(id) ON DELETE CASCADE,
          PRIMARY KEY (insight_id, script_id)
        );

        CREATE TABLE IF NOT EXISTS brand_items (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          section_key TEXT UNIQUE NOT NULL,
          title TEXT NOT NULL,
          content TEXT NOT NULL DEFAULT '',
          metadata_json TEXT NOT NULL DEFAULT '{}',
          source TEXT NOT NULL DEFAULT 'manual',
          external_key TEXT,
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS content_items (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          channel TEXT NOT NULL DEFAULT 'fanpage',
          title TEXT NOT NULL,
          caption TEXT NOT NULL DEFAULT '',
          status TEXT NOT NULL DEFAULT 'idea',
          scheduled_date TEXT,
          product_id TEXT REFERENCES products(id) ON DELETE SET NULL,
          post_url TEXT NOT NULL DEFAULT '',
          notes TEXT NOT NULL DEFAULT '',
          source TEXT NOT NULL DEFAULT 'manual',
          external_key TEXT UNIQUE,
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS projects (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          slug TEXT UNIQUE NOT NULL,
          name TEXT NOT NULL,
          category TEXT NOT NULL DEFAULT 'website',
          status TEXT NOT NULL DEFAULT 'in_progress',
          repo_url TEXT NOT NULL DEFAULT '',
          live_url TEXT NOT NULL DEFAULT '',
          summary TEXT NOT NULL DEFAULT '',
          next_steps TEXT NOT NULL DEFAULT '',
          source TEXT NOT NULL DEFAULT 'manual',
          external_key TEXT,
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS tasks (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          title TEXT NOT NULL,
          description TEXT NOT NULL DEFAULT '',
          status TEXT NOT NULL DEFAULT 'todo',
          priority TEXT NOT NULL DEFAULT 'medium',
          group_name TEXT NOT NULL DEFAULT 'setup',
          due_date TEXT,
          entity_type TEXT NOT NULL DEFAULT '',
          entity_id TEXT NOT NULL DEFAULT '',
          source TEXT NOT NULL DEFAULT 'manual',
          external_key TEXT UNIQUE,
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS notes (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          category TEXT NOT NULL DEFAULT 'general',
          title TEXT NOT NULL,
          content TEXT NOT NULL DEFAULT '',
          status TEXT NOT NULL DEFAULT 'reference',
          priority TEXT NOT NULL DEFAULT 'medium',
          tags TEXT NOT NULL DEFAULT '',
          source TEXT NOT NULL DEFAULT 'manual',
          external_key TEXT UNIQUE,
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS audit_log (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
          user_email TEXT NOT NULL DEFAULT '',
          action TEXT NOT NULL,
          entity_type TEXT NOT NULL,
          entity_id TEXT NOT NULL,
          old_value_json TEXT,
          new_value_json TEXT,
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS sync_sources (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          source_key TEXT UNIQUE NOT NULL,
          source_type TEXT NOT NULL DEFAULT 'google_sheet',
          name TEXT NOT NULL,
          url TEXT NOT NULL DEFAULT '',
          config_json TEXT NOT NULL DEFAULT '{}',
          auth_mode TEXT NOT NULL DEFAULT 'public_export',
          last_synced_at TEXT,
          last_status TEXT NOT NULL DEFAULT 'pending',
          last_message TEXT NOT NULL DEFAULT '',
          row_count INTEGER NOT NULL DEFAULT 0,
          auto_sync_enabled INTEGER NOT NULL DEFAULT 1,
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS sync_runs (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          source_key TEXT NOT NULL,
          trigger_type TEXT NOT NULL DEFAULT 'manual',
          status TEXT NOT NULL DEFAULT 'success',
          added_count INTEGER NOT NULL DEFAULT 0,
          updated_count INTEGER NOT NULL DEFAULT 0,
          skipped_count INTEGER NOT NULL DEFAULT 0,
          conflict_count INTEGER NOT NULL DEFAULT 0,
          error_count INTEGER NOT NULL DEFAULT 0,
          details TEXT NOT NULL DEFAULT '',
          coverage_json TEXT NOT NULL DEFAULT '{}',
          started_at TEXT NOT NULL DEFAULT (datetime('now')),
          finished_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS sync_mappings (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          tab_name TEXT UNIQUE NOT NULL,
          target_table TEXT NOT NULL,
          required_columns_json TEXT NOT NULL DEFAULT '[]',
          mapped_columns_json TEXT NOT NULL DEFAULT '[]',
          unmapped_columns_json TEXT NOT NULL DEFAULT '[]',
          last_coverage_pct REAL NOT NULL DEFAULT 100,
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS api_keys (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL,
          system_name TEXT NOT NULL,
          key_prefix TEXT NOT NULL,
          key_hash TEXT UNIQUE NOT NULL,
          is_active INTEGER NOT NULL DEFAULT 1,
          last_used_at TEXT,
          created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          revoked_at TEXT
        );

        CREATE TABLE IF NOT EXISTS idempotency_keys (
          key_hash TEXT PRIMARY KEY,
          response_json TEXT NOT NULL,
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
      `);

      // 3. Indexes for fast joins & lookups
      db.exec(`
        CREATE INDEX IF NOT EXISTS idx_orders_customer_id ON orders(customer_id);
        CREATE INDEX IF NOT EXISTS idx_orders_date ON orders(order_date);
        CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items(order_code);
        CREATE INDEX IF NOT EXISTS idx_order_items_product ON order_items(product_id);
        CREATE INDEX IF NOT EXISTS idx_creators_tiktok ON creators(tiktok_id);
        CREATE INDEX IF NOT EXISTS idx_creators_phone ON creators(phone);
        CREATE INDEX IF NOT EXISTS idx_audit_entity ON audit_log(entity_type, entity_id);
        CREATE INDEX IF NOT EXISTS idx_tasks_entity ON tasks(entity_type, entity_id);
      `);

      // 4. SQL Views for derived metrics
      db.exec(`
        DROP VIEW IF EXISTS v_customer_stats;
        CREATE VIEW v_customer_stats AS
        SELECT
          c.id AS customer_id,
          COUNT(o.order_code) AS total_orders,
          COALESCE(SUM(CASE WHEN COALESCE(o.order_status, '') != 'CANCELLED' AND o.payment_status = 'PAID' THEN o.total_amount ELSE 0 END), 0) AS paid_spent,
          COALESCE(SUM(CASE WHEN COALESCE(o.order_status, '') != 'CANCELLED' THEN o.total_amount ELSE 0 END), 0) AS active_spent,
          MAX(o.order_date) AS last_order_date
        FROM customers c
        LEFT JOIN orders o ON o.customer_id = c.id
        GROUP BY c.id;

        DROP VIEW IF EXISTS v_product_metrics;
        CREATE VIEW v_product_metrics AS
        SELECT
          p.id AS product_id,
          COALESCE(sales.sold_qty, 0) AS sold_qty,
          COALESCE(sales.sold_revenue, 0) AS sold_revenue,
          COALESCE(costs.avg_unit_cost, 0) AS unit_cost,
          CASE WHEN costs.avg_unit_cost IS NOT NULL AND p.price > 0 THEN (p.price - costs.avg_unit_cost) ELSE NULL END AS gross_profit,
          COALESCE(vars.variant_count, 0) AS variant_count,
          COALESCE(vars.variant_stock, p.total_stock) AS variant_stock_total
        FROM products p
        LEFT JOIN (
          SELECT
            oi.product_id,
            SUM(oi.quantity) AS sold_qty,
            SUM(oi.line_total) AS sold_revenue
          FROM order_items oi
          JOIN orders o ON o.order_code = oi.order_code
          WHERE COALESCE(o.order_status, '') != 'CANCELLED' AND oi.product_id IS NOT NULL
          GROUP BY oi.product_id
        ) sales ON sales.product_id = p.id
        LEFT JOIN (
          SELECT product_id, AVG(unit_cost) AS avg_unit_cost
          FROM product_costs
          WHERE product_id IS NOT NULL
          GROUP BY product_id
        ) costs ON costs.product_id = p.id
        LEFT JOIN (
          SELECT product_id, COUNT(*) AS variant_count, SUM(stock) AS variant_stock
          FROM product_variants
          GROUP BY product_id
        ) vars ON vars.product_id = p.id;

        DROP VIEW IF EXISTS v_voucher_usage;
        CREATE VIEW v_voucher_usage AS
        SELECT
          v.code,
          COUNT(o.order_code) AS used_count,
          COALESCE(SUM(o.discount_amount), 0) AS total_discount_amount,
          COALESCE(SUM(CASE WHEN COALESCE(o.order_status, '') != 'CANCELLED' THEN o.total_amount ELSE 0 END), 0) AS total_order_amount
        FROM vouchers v
        LEFT JOIN orders o ON UPPER(TRIM(COALESCE(o.voucher_code, ''))) = UPPER(v.code)
        GROUP BY v.code;
      `);

      // 5. Backfill existing operational data
      backfillFromExistingData(db);

      db.prepare("INSERT INTO schema_migrations (version, name) VALUES (1, 'normalized_schema_views_and_backfill')").run();
      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    }
  }

  if (!applied.has(2)) {
    db.exec('BEGIN IMMEDIATE;');
    try {
      ensureColumn(db, 'users', 'job_role', "TEXT NOT NULL DEFAULT ''");
      ensureColumn(db, 'orders', 'version', 'INTEGER NOT NULL DEFAULT 1');
      ensureColumn(db, 'orders', 'transfer_proof_status', "TEXT NOT NULL DEFAULT 'none'");
      ensureColumn(db, 'orders', 'refunded_amount', 'INTEGER NOT NULL DEFAULT 0');
      ensureColumn(db, 'orders', 'refunded_at', 'TEXT');
      ensureColumn(db, 'products', 'version', 'INTEGER NOT NULL DEFAULT 1');
      ensureColumn(db, 'products', 'stock_verified', 'INTEGER NOT NULL DEFAULT 1');
      ensureColumn(db, 'products', 'cost_price', 'INTEGER NOT NULL DEFAULT 0');
      ensureColumn(db, 'product_variants', 'version', 'INTEGER NOT NULL DEFAULT 1');
      ensureColumn(db, 'product_variants', 'reserved_stock', 'INTEGER NOT NULL DEFAULT 0');
      ensureColumn(db, 'product_variants', 'stock_verified', 'INTEGER NOT NULL DEFAULT 1');
      ensureColumn(db, 'tasks', 'version', 'INTEGER NOT NULL DEFAULT 1');
      ensureColumn(db, 'tasks', 'assignee_name', "TEXT NOT NULL DEFAULT ''");
      ensureColumn(db, 'tasks', 'request_id', 'TEXT');
      ensureColumn(db, 'notes_items', 'linked_task_id', 'INTEGER');
      ensureColumn(db, 'notes_items', 'entity_type', "TEXT NOT NULL DEFAULT ''");
      ensureColumn(db, 'notes_items', 'entity_id', "TEXT NOT NULL DEFAULT ''");
      ensureColumn(db, 'notes', 'linked_task_id', 'INTEGER');
      ensureColumn(db, 'notes', 'entity_type', "TEXT NOT NULL DEFAULT ''");
      ensureColumn(db, 'notes', 'entity_id', "TEXT NOT NULL DEFAULT ''");
      ensureColumn(db, 'cskh_scripts', 'version', 'INTEGER NOT NULL DEFAULT 1');
      ensureColumn(db, 'cskh_scripts', 'is_approved', 'INTEGER NOT NULL DEFAULT 1');
      ensureColumn(db, 'cskh_scripts', 'is_pinned', 'INTEGER NOT NULL DEFAULT 0');
      ensureColumn(db, 'cskh_scripts', 'is_archived', 'INTEGER NOT NULL DEFAULT 0');
      ensureColumn(db, 'creator_jobs', 'due_date', 'TEXT');
      ensureColumn(db, 'creator_jobs', 'approval_status', "TEXT NOT NULL DEFAULT 'pending'");
      ensureColumn(db, 'creator_jobs', 'ad_permission', 'INTEGER NOT NULL DEFAULT 0');
      ensureColumn(db, 'creator_jobs', 'ad_permission_expiry', 'TEXT');
      ensureColumn(db, 'creator_jobs', 'assignee_name', "TEXT NOT NULL DEFAULT ''");
      ensureColumn(db, 'creator_jobs', 'sample_request_id', 'INTEGER');
      ensureColumn(db, 'marketing_docs', 'is_current', 'INTEGER NOT NULL DEFAULT 0');
      ensureColumn(db, 'marketing_docs', 'campaign_name', "TEXT NOT NULL DEFAULT ''");
      ensureColumn(db, 'marketing_docs', 'channel_scope', "TEXT NOT NULL DEFAULT ''");
      ensureColumn(db, 'marketing_docs', 'product_ids', "TEXT NOT NULL DEFAULT ''");
      ensureColumn(db, 'marketing_docs', 'start_date', 'TEXT');
      ensureColumn(db, 'marketing_docs', 'end_date', 'TEXT');
      ensureColumn(db, 'studios', 'price_hourly', 'INTEGER NOT NULL DEFAULT 0');
      ensureColumn(db, 'studios', 'price_overnight', 'INTEGER NOT NULL DEFAULT 0');
      ensureColumn(db, 'brand_items', 'version', 'INTEGER NOT NULL DEFAULT 1');
      ensureColumn(db, 'brand_items', 'approved_by', "TEXT NOT NULL DEFAULT ''");
      ensureColumn(db, 'brand_items', 'effective_date', 'TEXT');
      ensureColumn(db, 'brand_items', 'usage_places', "TEXT NOT NULL DEFAULT ''");

      db.exec(`
        CREATE UNIQUE INDEX IF NOT EXISTS idx_tasks_request_id
        ON tasks(request_id)
        WHERE request_id IS NOT NULL AND TRIM(request_id) != '';

        CREATE TABLE IF NOT EXISTS policies (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          slug TEXT UNIQUE NOT NULL,
          category TEXT NOT NULL DEFAULT 'general',
          title TEXT NOT NULL,
          content TEXT NOT NULL DEFAULT '',
          effective_date TEXT NOT NULL DEFAULT '2026-12-01',
          approved_by TEXT NOT NULL DEFAULT 'Chủ shop QNS',
          is_active INTEGER NOT NULL DEFAULT 1,
          version INTEGER NOT NULL DEFAULT 1,
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
      `);

      // Mark unverified website products (no variants, no price, 0 stock) as stock_verified = 0
      db.prepare(`
        UPDATE products
        SET stock_verified = 0
        WHERE source = 'website'
          AND (price IS NULL OR price <= 0)
          AND (total_stock IS NULL OR total_stock <= 0)
          AND id NOT IN (SELECT DISTINCT product_id FROM product_variants)
      `).run();

      // Mark latest marketing doc as current if none marked yet
      const hasCurrentDoc = db.prepare('SELECT COUNT(*) AS c FROM marketing_docs WHERE is_current = 1').get().c;
      if (hasCurrentDoc === 0) {
        db.prepare('UPDATE marketing_docs SET is_current = 1 WHERE id = (SELECT MAX(id) FROM marketing_docs)').run();
      }

      // Separate hourly vs overnight pricing on studios
      const allStudios = db.prepare('SELECT id, price_text, price_min FROM studios').all();
      const updStudioPrice = db.prepare('UPDATE studios SET price_hourly = ?, price_overnight = ? WHERE id = ?');
      for (const st of allStudios) {
        const txt = String(st.price_text || '').toLowerCase();
        const hourlyMatch = txt.match(/([\d.,]+)\s*(?:k|000)?\s*\/\s*(?:h|giờ)/i);
        const nightMatch = txt.match(/([\d.,]+)\s*(?:k|000)?\s*\/\s*(?:đêm|ngày|night)/i);
        const parseUnit = (m) => {
          if (!m) return 0;
          const raw = m[1];
          const num = parseVndNumber(raw, 0) || 0;
          return num > 0 && num < 5000 ? num * 1000 : num;
        };
        const pH = parseUnit(hourlyMatch);
        const pN = parseUnit(nightMatch) || (!pH && (txt.includes('đêm') || txt.includes('ngày')) ? (st.price_min || 0) : 0);
        updStudioPrice.run(pH, pN, st.id);
      }

      // Seed standard shop policies
      const policySeeds = [
        [
          'shipping-policy',
          'shipping',
          'Chính sách vận chuyển & Freeship',
          'Đơn vị vận chuyển mặc định: Viettel Post. Miễn phí vận chuyển toàn quốc cho đơn từ 500.000 ₫; phí giao tiêu chuẩn nội thành Hà Nội 10.000 ₫ – 30.000 ₫. Thời gian giao dự kiến: nội thành Hà Nội 1–2 ngày, các tỉnh khác 2–4 ngày.',
          '2026-12-01',
        ],
        [
          'payment-vietqr-cod',
          'payment',
          'Quy trình xác nhận VietQR & COD',
          'Đơn VietQR chờ kiểm tra giao dịch thực nhận khớp mã đơn và số tiền trước khi chuyển Đã xác nhận / đóng gói (mốc kiểm tra 24h cần chủ shop chốt ngoại lệ). Đơn COD có thể đi đóng gói theo quy định và giữ trạng thái Chờ thu cho tới khi đối soát tiền về từ Viettel Post.',
          '2026-12-01',
        ],
        [
          'exchange-size-policy',
          'exchange',
          'Chính sách đổi size & đổi trả sản phẩm',
          'Hỗ trợ đổi size trong vòng 7 ngày kể từ ngày nhận hàng với sản phẩm còn nguyên tem mác, chưa qua giặt ủi hoặc sử dụng. Liên hệ CSKH kèm mã đơn và size muốn đổi để kiểm tra tồn khả dụng thực tế theo màu/size.',
          '2026-12-01',
        ],
        [
          'fabric-oeko-tex',
          'quality',
          'Tiêu chuẩn chất liệu & An toàn OEKO-TEX',
          'Các dòng Cotton-Modal, Modal Spandex, Tencel Lyocell định lượng 165 GSM thoáng khí 4 mùa, chọn lọc theo tiêu chuẩn an toàn dệt may OEKO-TEX Standard 100. Chỉ sử dụng các khẳng định đã được duyệt gắn với đúng mẫu.',
          '2026-12-01',
        ],
      ];
      const insPolicy = db.prepare(`
        INSERT OR IGNORE INTO policies (slug, category, title, content, effective_date, approved_by, is_active)
        VALUES (?, ?, ?, ?, ?, 'Chủ shop QNS', 1)
      `);
      for (const [slug, cat, title, content, eff] of policySeeds) {
        insPolicy.run(slug, cat, title, content, eff);
      }

      db.prepare("INSERT INTO schema_migrations (version, name) VALUES (2, 'restructure_v1_columns_policies_versions')").run();
      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    }
  }

  if (!applied.has(3)) {
    db.exec('BEGIN IMMEDIATE;');
    try {
      db.prepare(
        `DELETE FROM tasks WHERE entity_type = 'project' AND entity_id IN (
          SELECT CAST(id AS TEXT) FROM projects WHERE slug = 'shopify-theme-migration' OR LOWER(category) = 'shopify' OR LOWER(name) LIKE '%shopify%'
        )`
      ).run();
      db.prepare(
        "DELETE FROM projects WHERE slug = 'shopify-theme-migration' OR LOWER(category) = 'shopify' OR LOWER(name) LIKE '%shopify%'"
      ).run();
      db.prepare("INSERT INTO schema_migrations (version, name) VALUES (3, 'remove_shopify_project_data')").run();
      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    }
  }
}

/**
 * Backfill normalized tables idempotently from dynamic_sheet_tabs and legacy tables.
 */
export function backfillFromExistingData(db) {
  // A. Low stock threshold setting (default 5 per size, standard 50/size = 100/model)
  db.prepare("INSERT OR IGNORE INTO app_settings (key, value) VALUES ('low_stock_threshold', '5')").run();
  db.prepare("INSERT OR IGNORE INTO app_settings (key, value) VALUES ('standard_size_stock', '50')").run();
  db.prepare("INSERT OR IGNORE INTO app_settings (key, value) VALUES ('auto_sync_interval_minutes', '15')").run();

  // Migrate legacy plaintext webhook_api_key -> hashed api_keys and remove plaintext
  const legacyKey = db.prepare("SELECT value FROM app_settings WHERE key = 'webhook_api_key'").get();
  if (legacyKey?.value) {
    const raw = String(legacyKey.value).trim();
    const hash = crypto.createHash('sha256').update(raw).digest('hex');
    db.prepare(
      `INSERT OR IGNORE INTO api_keys (name, system_name, key_prefix, key_hash, is_active)
       VALUES ('Khoá đồng bộ mặc định', 'apps_script', ?, ?, 1)`
    ).run(raw.slice(0, 10), hash);
    db.prepare("DELETE FROM app_settings WHERE key = 'webhook_api_key'").run();
  }

  // B. Sync sources from sheet_sources + website sitemap
  const sheetSources = db.prepare('SELECT * FROM sheet_sources').all();
  const upsertSyncSrc = db.prepare(`
    INSERT INTO sync_sources (source_key, source_type, name, url, auth_mode, last_synced_at, last_status, last_message, row_count, auto_sync_enabled)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(source_key) DO UPDATE SET
      name = excluded.name,
      url = excluded.url,
      last_synced_at = COALESCE(excluded.last_synced_at, sync_sources.last_synced_at),
      last_status = excluded.last_status,
      last_message = excluded.last_message,
      row_count = excluded.row_count
  `);
  for (const s of sheetSources) {
    upsertSyncSrc.run(
      s.spreadsheet_id,
      'google_sheet',
      s.name,
      s.url,
      s.auth_mode || 'public_export',
      s.last_synced_at,
      s.last_status || 'pending',
      s.last_message || '',
      s.row_count || 0,
      s.auto_sync_enabled ?? 1
    );
  }
  upsertSyncSrc.run(
    'quannguyens-sitemap',
    'website_sitemap',
    'Sitemap quannguyens.com',
    'https://quannguyens.com/sitemap.xml',
    'public',
    null,
    'pending',
    'Tự động quét sản phẩm từ sitemap',
    0,
    1
  );

  // C. Product variants from products.stock_detail
  const products = db.prepare('SELECT * FROM products').all();
  const upsertVar = db.prepare(`
    INSERT INTO product_variants (product_id, color, size, stock, standard_stock, source, external_key, updated_at)
    VALUES (?, ?, ?, ?, 50, ?, ?, datetime('now'))
    ON CONFLICT(product_id, color, size) DO UPDATE SET
      stock = excluded.stock,
      updated_at = datetime('now')
  `);
  for (const p of products) {
    const vars = parseStockDetailToVariants(p.stock_detail, p.color_pattern, p.sizes);
    for (const v of vars) {
      upsertVar.run(p.id, v.color, v.size, v.stock, p.source || 'sheet', `${p.id}:${v.color}:${v.size}`);
    }
  }

  // D. Link orders -> customers & order_items -> products/variants
  const customers = db.prepare('SELECT * FROM customers').all();
  for (const c of customers) {
    const norm = normalizePhoneVN(c.phone);
    if (norm) {
      db.prepare('UPDATE customers SET normalized_phone = ? WHERE id = ?').run(norm, c.id);
    }
  }
  const orders = db.prepare('SELECT * FROM orders').all();
  for (const o of orders) {
    if (!o.external_key) {
      db.prepare('UPDATE orders SET external_key = ? WHERE order_code = ?').run(o.order_code, o.order_code);
    }
    if (!o.customer_id) {
      const norm = normalizePhoneVN(o.phone);
      const email = (o.email || '').trim().toLowerCase();
      let cust = null;
      if (norm) {
        cust = db.prepare('SELECT id FROM customers WHERE normalized_phone = ? OR phone = ? LIMIT 1').get(norm, o.phone);
      }
      if (!cust && email) {
        cust = db.prepare('SELECT id FROM customers WHERE lower(email) = ? LIMIT 1').get(email);
      }
      if (!cust && o.customer_name) {
        cust = db.prepare('SELECT id FROM customers WHERE customer_key = ? LIMIT 1').get(o.customer_name);
      }
      if (cust) {
        db.prepare('UPDATE orders SET customer_id = ? WHERE order_code = ?').run(cust.id, o.order_code);
      }
    }
  }
  const orderItems = db.prepare('SELECT * FROM order_items').all();
  for (const it of orderItems) {
    const pid = it.product_id || resolveProductId(db, it.product_name);
    if (pid) {
      const vRow = db
        .prepare('SELECT id FROM product_variants WHERE product_id = ? AND upper(size) = upper(?) LIMIT 1')
        .get(pid, it.size || '');
      db.prepare('UPDATE order_items SET product_id = ?, variant_id = ? WHERE id = ?').run(
        pid,
        vRow?.id || null,
        it.id
      );
    }
  }

  // E. Backfill Sheet 1 tabs from dynamic_sheet_tabs
  const tabs = db.prepare('SELECT * FROM dynamic_sheet_tabs').all();
  const byName = new Map(
    tabs.map((t) => [
      t.sheet_name,
      {
        ...t,
        headers: JSON.parse(t.headers_json || '[]'),
        rows: JSON.parse(t.rows_json || '[]'),
      },
    ])
  );

  // E1. Kế Toán -> cost_items & product_costs
  const keToan = byName.get('Kế Toán');
  if (keToan) {
    const upsertCost = db.prepare(`
      INSERT INTO cost_items (product_id, category, name, supplier, unit, quantity, unit_price, total_amount, used_note, stock_remaining, notes, source, external_key, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'sheet', ?, datetime('now'))
      ON CONFLICT(external_key) DO UPDATE SET
        total_amount = excluded.total_amount,
        supplier = excluded.supplier,
        updated_at = datetime('now')
    `);
    const upsertProdCost = db.prepare(`
      INSERT INTO product_costs (product_id, variant_label, size, batch_qty, unit_cost, total_cost, source, external_key, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, 'sheet', ?, datetime('now'))
      ON CONFLICT(external_key) DO UPDATE SET
        unit_cost = excluded.unit_cost,
        total_cost = excluded.total_cost,
        batch_qty = excluded.batch_qty,
        updated_at = datetime('now')
    `);

    keToan.rows.forEach((r, idx) => {
      if (r['TẤT TOÁN']) {
        db.prepare("INSERT OR REPLACE INTO app_settings (key, value, updated_at) VALUES ('ketoan_settlement_text', ?, datetime('now'))").run(String(r['TẤT TOÁN']));
      }
      if (r['Nguyên Vật Liệu']) {
        const name = String(r['Nguyên Vật Liệu']).trim();
        const supplier = String(r['Xưởng'] || '').trim();
        const totalAmt = parseVndNumber(r['Thành Tiền'], 0) || 0;
        const stockRem = r['Tồn Kho'] !== null && r['Tồn Kho'] !== undefined ? parseVndNumber(r['Tồn Kho'], null) : null;
        // Note: if row also has Sản Phẩm (Pyjama), Số Lượng/Đơn Giá in legacy rows_json belonged to product_costs
        const hasProdCostOnSameRow = Boolean(r['Sản Phẩm (Pyjama)']);
        const qty = hasProdCostOnSameRow ? null : parseVndNumber(r['Số Lượng'], null);
        const unitPrice = hasProdCostOnSameRow ? null : parseVndNumber(r['Đơn Giá'], null);
        upsertCost.run(
          null,
          classifyCostCategory(name, supplier),
          name,
          supplier,
          String(r['Đơn vị'] || '').trim(),
          qty,
          unitPrice,
          totalAmt,
          String(r['Đã Sử Dụng'] || '').trim(),
          stockRem,
          String(r['Ghi Chú'] || '').trim(),
          `ketoan-item-${idx}`
        );
      }
      if (r['Sản Phẩm (Pyjama)']) {
        const label = String(r['Sản Phẩm (Pyjama)']).trim();
        const sizeMatch = label.match(/\(([^)]+)\)/);
        const size = sizeMatch ? sizeMatch[1].trim().toUpperCase() : '';
        const pid = resolveProductId(db, label);
        upsertProdCost.run(
          pid,
          label,
          size,
          parseVndNumber(r['Số Lượng'], 0) || 0,
          parseVndNumber(r['Đơn Giá'], 0) || 0,
          parseVndNumber(r['Tổng'], 0) || 0,
          `ketoan-prod-${label.toLowerCase()}`
        );
      }
    });
  }

  // E2. KOL & KOC -> creators
  const upsertCreator = db.prepare(`
    INSERT INTO creators (
      creator_type, name, tiktok_id, tiktok_url, instagram_url, facebook_url,
      phone, address, niche, followers_text, followers_count, gmv_28d_text, gmv_28d_value,
      status, notes, sort_order, source, external_key, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'sheet', ?, datetime('now'))
    ON CONFLICT(external_key) DO UPDATE SET
      name = excluded.name,
      tiktok_id = CASE WHEN excluded.tiktok_id != '' THEN excluded.tiktok_id ELSE creators.tiktok_id END,
      tiktok_url = CASE WHEN excluded.tiktok_url != '' THEN excluded.tiktok_url ELSE creators.tiktok_url END,
      followers_text = CASE WHEN excluded.followers_text != '' THEN excluded.followers_text ELSE creators.followers_text END,
      gmv_28d_text = CASE WHEN excluded.gmv_28d_text != '' THEN excluded.gmv_28d_text ELSE creators.gmv_28d_text END,
      updated_at = datetime('now')
  `);

  const kolTab = byName.get('KOL');
  if (kolTab) {
    kolTab.rows.forEach((r, idx) => {
      const name = String(r['Tên Trong Danh Sách'] || '').trim();
      if (!name) return;
      const tiktokUrl = String(r['Tiktok'] || '').trim();
      const tiktokId = normalizeTiktokId(tiktokUrl);
      const key = `kol-${r['STT'] ?? idx + 1}-${name.toLowerCase().slice(0, 30)}`;
      upsertCreator.run(
        'KOL',
        name,
        tiktokId,
        tiktokUrl,
        String(r['Instagram'] || '').trim(),
        '',
        '',
        '',
        String(r['Lĩnh Vực / Nội Dung'] || '').trim(),
        '',
        0,
        '',
        0,
        'not_contacted',
        String(r['Ghi Chú'] || '').trim(),
        Number(r['STT']) || idx + 1,
        key
      );
    });
  }

  const kocTab = byName.get('KOC');
  if (kocTab) {
    kocTab.rows.forEach((r, idx) => {
      const name = String(r['Tên kênh'] || '').trim();
      if (!name) return;
      const tiktokId = normalizeTiktokId(r['TikTok ID'] || r['Link kênh TikTok'] || '');
      const fText = String(r['Followers'] || '').trim();
      const gmvText = String(r['GMV 28 ngày (FastMoss)'] || '').trim();
      const key = `koc-${tiktokId || (r['STT'] ?? idx + 1)}`;
      upsertCreator.run(
        'KOC',
        name,
        tiktokId,
        String(r['Link kênh TikTok'] || '').trim(),
        '',
        '',
        '',
        '',
        String(r['Ngành hàng / Sản phẩm chính'] || '').trim(),
        fText,
        parseFollowersCount(fText),
        gmvText,
        parseGmvMillion(gmvText),
        'not_contacted',
        String(r['Ghi chú'] || '').trim(),
        Number(r['STT']) || idx + 1,
        key
      );
    });
  }

  // Helper to find/create creator by tiktok_id or phone
  function findOrCreateCreator({ name, tiktokId, tiktokUrl, phone, address, facebookUrl, instagramUrl, niche, status }) {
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
          status = CASE WHEN ? != '' THEN ? ELSE status END
        WHERE id = ?
      `).run(normPhone, address || '', facebookUrl || '', instagramUrl || '', status || '', status || '', existing.id);
      return existing.id;
    }
    if (!name && !normTid && !normPhone) return null;
    const key = `aff-${normTid || normPhone || String(name).toLowerCase()}`;
    upsertCreator.run(
      'AFFILIATE',
      name || normTid || normPhone,
      normTid,
      tiktokUrl || '',
      instagramUrl || '',
      facebookUrl || '',
      normPhone,
      address || '',
      niche || '',
      '',
      0,
      '',
      0,
      status || 'not_contacted',
      '',
      999,
      key
    );
    const row = db.prepare('SELECT id FROM creators WHERE external_key = ?').get(key);
    return row?.id || null;
  }

  // E3. Form đăng ký mẫu -> creator_sample_requests
  const formTab = [...byName.values()].find((t) => t.sheet_name.includes('forms.gle'));
  if (formTab) {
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

    formTab.rows.forEach((r, idx) => {
      const tid = normalizeTiktokId(r['ID Tikotk của bạn'] || r['Link kênh TikTok của bạn']);
      const phone = normalizePhoneVN(r['Số điện thoại Zalo ( mở công khai )']);
      const fullName = String(r['Họ và tên'] || '').trim();
      const tUrl = String(r['Link kênh TikTok của bạn'] || '').trim();
      const choice = String(r['Chọn sản phẩm trải nghiệm ( có thể chọn 1 trong 2 hoặc cả 2 )'] || '').trim();
      const contentIdeaKey = Object.keys(r).find((k) => k.includes('sử dụng content nào'));
      const reupKey = Object.keys(r).find((k) => k.includes('Reup qua Meta'));
      const cid = findOrCreateCreator({
        name: fullName || tid,
        tiktokId: tid,
        tiktokUrl: tUrl,
        phone,
        niche: String(r['Content của kênh bạn ?'] || '').trim(),
      });
      const pid = resolveProductId(db, choice);
      upsertForm.run(
        cid,
        pid,
        String(r['Dấu thời gian'] || '').trim(),
        fullName,
        tid,
        tUrl,
        phone,
        String(r['GMV 30 ngày gần nhất ( ví dụ: 30.000.000) kèm ảnh minh chứng ở dưới'] || '').trim(),
        String(r['Ảnh minh chứng GMV'] || '').trim(),
        String((reupKey ? r[reupKey] : '') || '').trim(),
        choice,
        String(r['Content của kênh bạn ?'] || '').trim(),
        String((contentIdeaKey ? r[contentIdeaKey] : '') || '').trim(),
        `form-${idx}-${tid || phone || 'row'}`
      );
    });
  }

  // E4. Trả Job -> creator_jobs (handle continuation rows without Họ và Tên)
  const traJobTab = byName.get('Trả Job');
  if (traJobTab) {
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

    traJobTab.rows.forEach((r, idx) => {
      const name = String(r['Họ và Tên'] || '').trim();
      const prodRaw = String(r['Loại Sản Phẩm'] || '').trim();
      if (name) {
        lastCreatorId = findOrCreateCreator({
          name,
          tiktokId: r['Tiktok'],
          phone: r['Số Điện Thoại'],
          address: String(r['Địa Chỉ'] || '').trim(),
          facebookUrl: String(r['Facebook'] || '').trim(),
          instagramUrl: String(r['Instagram'] || '').trim(),
          status: 'video_posted',
        });
        lastProductRaw = prodRaw;
        lastProductId = resolveProductId(db, prodRaw);
      }

      const links = [
        { platform: 'tiktok', url: r['Link Tiktok'] },
        { platform: 'facebook', url: r['Link Fb'] },
        { platform: 'instagram', url: r['Link ig'] },
      ].filter((l) => l.url && String(l.url).trim());

      links.forEach((lk, lIdx) => {
        upsertJob.run(
          lastCreatorId,
          lastProductId,
          lastProductRaw,
          lk.platform,
          String(lk.url).trim(),
          `trajob-${idx}-${lk.platform}-${lIdx}`
        );
      });
    });
  }

  // E5. Mẫu Lookbook -> lookbook_models
  const lookbookTab = byName.get('Mẫu Lookbook');
  if (lookbookTab) {
    const upsertModel = db.prepare(`
      INSERT INTO lookbook_models (sort_order, manager_name, contact, cost_text, cost_amount, drive_url, source, external_key, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, 'sheet', ?, datetime('now'))
      ON CONFLICT(external_key) DO UPDATE SET
        cost_text = excluded.cost_text,
        drive_url = excluded.drive_url,
        updated_at = datetime('now')
    `);
    lookbookTab.rows.forEach((r, idx) => {
      const manager = String(r['Quản Lý'] || '').trim();
      if (!manager) return;
      const contact = normalizePhoneVN(r['Liên Hệ']) || String(r['Liên Hệ'] || '').trim();
      const costText = String(r['Chi Phí'] || '').trim();
      upsertModel.run(
        Number(r['STT']) || idx + 1,
        manager,
        contact,
        costText,
        parseVndNumber(costText, 0) || 0,
        String(r['Sản Phẩm'] || '').trim(),
        `lookbook-${r['STT'] ?? idx + 1}-${manager.toLowerCase()}`
      );
    });
  }

  // E6. Homestay -> studios
  const homestayTab = byName.get('Homestay');
  if (homestayTab) {
    const upsertStudio = db.prepare(`
      INSERT INTO studios (name, address, area, phone, price_text, price_min, threads_url, instagram_url, description, visited, source, external_key, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'sheet', ?, datetime('now'))
      ON CONFLICT(external_key) DO UPDATE SET
        address = excluded.address,
        price_text = excluded.price_text,
        description = excluded.description,
        updated_at = datetime('now')
    `);
    homestayTab.rows.forEach((r, idx) => {
      const name = String(r['Tên Homestay'] || '').trim();
      if (!name) return;
      const addr = String(r['Địa Chỉ'] || '').trim();
      const priceText = String(r['Chi Phí'] || '').trim();
      const visitedRaw = String(r['Đã Đi'] || '').trim();
      upsertStudio.run(
        name,
        addr,
        extractArea(addr),
        String(r['Số Điện Thoại'] || '').trim(),
        priceText,
        parseVndNumber(priceText.split(/[–-]/)[0], 0) || 0,
        String(r['Link Threads'] || '').trim(),
        String(r['Link Instagram'] || '').trim(),
        String(r['Mô Tả'] || '').trim(),
        visitedRaw ? 1 : 0,
        `studio-${idx}-${name.toLowerCase().slice(0, 35)}`
      );
    });
  }

  // E7. Marketing -> marketing_docs
  const marketingTab = byName.get('Marketing');
  if (marketingTab) {
    const upsertDoc = db.prepare(`
      INSERT INTO marketing_docs (title, doc_type, owner_name, url, source, external_key, updated_at)
      VALUES (?, 'plan', ?, ?, 'sheet', ?, datetime('now'))
      ON CONFLICT(external_key) DO UPDATE SET
        url = excluded.url,
        updated_at = datetime('now')
    `);
    marketingTab.rows.forEach((r, idx) => {
      const label = String(r[marketingTab.headers[0]] || 'Kế hoạch Marketing').trim();
      const url = String(r['Link'] || r[marketingTab.headers[1]] || '').trim();
      if (!url) return;
      const ownerMatch = label.match(/\(([^)]+)\)/);
      upsertDoc.run(label, ownerMatch ? ownerMatch[1] : '', url, `mkt-doc-${idx}-${label.toLowerCase()}`);
    });
  }

  // E8. telegram_bot_2 -> cskh_insights + cskh_scripts + cskh_insight_scripts
  const bot2Tab = byName.get('telegram_bot_2');
  if (bot2Tab) {
    const h = bot2Tab.headers;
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

    for (const r of bot2Tab.rows) {
      const vals = h.map((col) => r[col]);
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
      }
    }

    // Link insights <-> scripts by shared topic keywords
    const allInsights = db.prepare('SELECT id, topic, pain_point FROM cskh_insights').all();
    const allScripts = db.prepare('SELECT id, situation, customer_trigger, category FROM cskh_scripts').all();
    const linkStmt = db.prepare('INSERT OR IGNORE INTO cskh_insight_scripts (insight_id, script_id) VALUES (?, ?)');
    for (const ins of allInsights) {
      const keywords = `${ins.topic} ${ins.pain_point}`
        .toLowerCase()
        .split(/\s+/)
        .filter((w) => w.length >= 4)
        .slice(0, 6);
      let linked = 0;
      for (const scr of allScripts) {
        const hay = `${scr.situation} ${scr.customer_trigger} ${scr.category}`.toLowerCase();
        if (keywords.some((kw) => hay.includes(kw))) {
          linkStmt.run(ins.id, scr.id);
          linked += 1;
          if (linked >= 3) break;
        }
      }
    }
  }

  // F. Remove sheet1_sync duplicate notes (R5) and migrate seed notes to proper tables
  db.prepare("DELETE FROM notes_items WHERE source = 'sheet1_sync'").run();

  const existingNotes = db.prepare('SELECT * FROM notes_items').all();
  for (const n of existingNotes) {
    if (n.category === 'brand' && n.source === 'system_seed') {
      db.prepare(`
        INSERT OR IGNORE INTO brand_items (section_key, title, content, source, external_key)
        VALUES ('positioning', ?, ?, 'manual', 'seed-brand')
      `).run(n.title, n.content);
    } else if (n.status === 'todo' || n.status === 'in_progress' || n.category === 'setup' || n.category === 'tech_api') {
      db.prepare(`
        INSERT OR IGNORE INTO tasks (title, description, status, priority, group_name, source, external_key)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(
        n.title,
        n.content,
        n.status === 'reference' ? 'done' : n.status,
        n.priority || 'medium',
        n.category || 'setup',
        n.source || 'manual',
        `migrated-note-${n.id}`
      );
    } else {
      db.prepare(`
        INSERT OR IGNORE INTO notes (category, title, content, status, priority, tags, source, external_key)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        n.category || 'general',
        n.title,
        n.content || '',
        n.status || 'reference',
        n.priority || 'medium',
        n.tags || '',
        n.source || 'manual',
        `migrated-note-${n.id}`
      );
    }
  }

  // G. Seed Vouchers & Policies (only insert if empty)
  db.prepare(`
    INSERT OR IGNORE INTO vouchers (code, description, discount_type, discount_value, min_order_amount, conditions, is_active, policy_note, source, external_key)
    VALUES (
      'QNS10',
      'Giảm 10% giá trị đơn hàng trên quannguyens.com',
      'percent',
      10,
      0,
      'Áp dụng cho đơn hàng đặt tại quannguyens.com; freeship từ 500.000 đ, phí ship tiêu chuẩn 10.000 đ – 30.000 đ (Hà Nội). Thanh toán VietQR chờ xác nhận chứng từ trong 24h hoặc COD qua Viettel Post.',
      1,
      'Đơn VietQR ở trạng thái Chờ thanh toán: kiểm tra ảnh chứng từ -> xác nhận Đã thanh toán & Đã xác nhận. Đơn vị vận chuyển mặc định: Viettel Post.',
      'manual',
      'voucher-qns10'
    )
  `).run();

  // H. Seed Brand sections if absent
  const brandSeeds = [
    ['tagline', 'Slogan & Tuyên ngôn thương hiệu', 'Style To Be Lived In — Đồ ngủ sleepwear cao cấp phong cách châu Âu, thanh lịch từ nhà ra phố.'],
    ['audience', 'Đối tượng khách hàng mục tiêu', 'Phụ nữ hiện đại từ 22–38 tuổi yêu thích sự tinh tế, thoải mái khi ở nhà, chú trọng chất liệu tự nhiên an toàn cho da và form dáng che khuyết điểm tốt.'],
    ['materials', 'Chất liệu & Tiêu chuẩn sản xuất', '100% sợi tự nhiên tuyển chọn (Cotton-Modal, Modal Spandex, Tencel Lyocell, Lụa Satin), định lượng 165 GSM thoáng khí 4 mùa, chuẩn an toàn OEKO-TEX Standard 100, gắn bản mệnh Ngũ Hành.'],
    ['palette', 'Bảng màu nhận diện & Phong cách hình ảnh', 'Tông chủ đạo: Đen Obsidian (#0B0D11) phối Vàng Hổ Phách (#FBBF24) và Kem Ngà. Font chữ: Cormorant Garamond (tiêu đề) & Plus Jakarta Sans (nội dung).'],
  ];
  for (const [key, title, content] of brandSeeds) {
    db.prepare('INSERT OR IGNORE INTO brand_items (section_key, title, content, source, external_key) VALUES (?, ?, ?, \'manual\', ?)').run(
      key,
      title,
      content,
      `brand-${key}`
    );
  }

  // I. Seed Website & Projects (independent records in quan_ly_qns; never modifies D:\QNS Clothes)
  const projectSeeds = [
    [
      'quannguyens-store',
      'Website quannguyens.com (Landing Page & Storefront)',
      'website',
      'in_progress',
      '',
      'https://quannguyens.com',
      'Cửa hàng trực tuyến chính thức tích hợp đặt hàng, VietQR / COD, voucher QNS10 và đồng bộ Google Sheet.',
      'Theo dõi tồn kho chuẩn 50 bộ/size (100 bộ/mẫu) và đồng bộ trạng thái đơn hàng.',
    ],
    [
      'qns-ai-chatbot',
      'Chatbot AI tư vấn khách hàng QNS',
      'chatbot',
      'in_progress',
      '',
      '',
      'Trợ lý AI tư vấn chất liệu, chọn size theo chiều cao/cân nặng và xử lý băn khoăn khách hàng dựa trên kho Insight & Kịch bản CSKH.',
      'Kết nối bộ kịch bản chốt đơn và theo dõi chất lượng câu trả lời thực tế.',
    ],
    [
      'qns-tiktok-channel',
      'Kênh TikTok & Affiliate Creator QuanNguyen·S',
      'social',
      'in_progress',
      '',
      '',
      'Phát triển kênh TikTok thương hiệu và vận hành chiến dịch gửi mẫu cho KOC/KOL.',
      'Rà soát form đăng ký nhận mẫu mới và nhắc trả job đúng hạn.',
    ],
  ];
  for (const [slug, name, cat, st, repo, live, sum, next] of projectSeeds) {
    db.prepare(`
      INSERT OR IGNORE INTO projects (slug, name, category, status, repo_url, live_url, summary, next_steps, source, external_key)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'manual', ?)
    `).run(slug, name, cat, st, repo, live, sum, next, `proj-${slug}`);
  }
}
