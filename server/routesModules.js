/**
 * Normalized business API routes for all 8 dashboard groups.
 */

export function registerModuleRoutes(app, db, { requireAuth, requireAdmin, requireWrite, writeAudit }) {
  // --- ORDERS ENHANCEMENTS ---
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

  // --- CUSTOMERS MERGE ---
  app.post('/api/customers/merge', requireAuth, requireWrite, (req, res) => {
    const { primaryId, duplicateId } = req.body || {};
    const pId = Number(primaryId);
    const dId = Number(duplicateId);
    if (!pId || !dId || pId === dId) {
      return res.status(400).json({ error: 'Vui lòng chọn hai hồ sơ khách hàng khác nhau để gộp.' });
    }
    const primary = db.prepare('SELECT * FROM customers WHERE id = ?').get(pId);
    const dup = db.prepare('SELECT * FROM customers WHERE id = ?').get(dId);
    if (!primary || !dup) {
      return res.status(404).json({ error: 'Không tìm thấy hồ sơ khách hàng cần gộp.' });
    }

    db.exec('BEGIN IMMEDIATE;');
    try {
      db.prepare('UPDATE orders SET customer_id = ? WHERE customer_id = ?').run(pId, dId);
      const mergedTags = [...new Set(`${primary.tags || ''},${dup.tags || ''}`.split(',').map((s) => s.trim()).filter(Boolean))].join(', ');
      const mergedNotes = [primary.notes, dup.notes].filter(Boolean).join('\n---\n');
      const stats = db.prepare('SELECT * FROM v_customer_stats WHERE customer_id = ?').get(pId);
      db.prepare(`
        UPDATE customers SET
          phone = COALESCE(phone, ?),
          email = COALESCE(email, ?),
          province = COALESCE(province, ?),
          full_address = COALESCE(full_address, ?),
          tags = ?,
          notes = ?,
          total_orders = ?,
          total_spent = ?,
          last_order_date = COALESCE(?, last_order_date),
          updated_at = datetime('now')
        WHERE id = ?
      `).run(
        dup.phone,
        dup.email,
        dup.province,
        dup.full_address,
        mergedTags,
        mergedNotes,
        stats?.total_orders ?? primary.total_orders,
        stats?.active_spent ?? primary.total_spent,
        stats?.last_order_date ?? primary.last_order_date,
        pId
      );
      db.prepare('DELETE FROM customers WHERE id = ?').run(dId);
      writeAudit(req, 'merge', 'customer', String(pId), dup, { merged_into: pId });
      db.exec('COMMIT;');
      res.json({ customer: db.prepare('SELECT * FROM customers WHERE id = ?').get(pId) });
    } catch (err) {
      db.exec('ROLLBACK;');
      res.status(500).json({ error: err.message });
    }
  });

  // --- VOUCHERS & POLICIES ---
  app.get('/api/vouchers', requireAuth, (req, res) => {
    const active = req.query.active;
    let rows = db
      .prepare(
        `SELECT v.*, COALESCE(vu.used_count, 0) AS used_count,
                COALESCE(vu.total_discount_amount, 0) AS total_discount_amount,
                COALESCE(vu.total_order_amount, 0) AS total_order_amount
         FROM vouchers v
         LEFT JOIN v_voucher_usage vu ON UPPER(vu.code) = UPPER(v.code)
         ORDER BY v.is_active DESC, v.updated_at DESC`
      )
      .all();
    if (active === '1') rows = rows.filter((r) => r.is_active === 1);
    if (active === '0') rows = rows.filter((r) => r.is_active === 0);
    res.json({ vouchers: rows });
  });

  app.post('/api/vouchers', requireAuth, requireWrite, (req, res) => {
    const v = req.body || {};
    const code = String(v.code || '').trim().toUpperCase();
    if (!code) return res.status(400).json({ error: 'Thiếu mã voucher.' });
    db.prepare(`
      INSERT INTO vouchers (code, description, discount_type, discount_value, min_order_amount, conditions, valid_from, valid_to, is_active, policy_note, source, external_key, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'manual', ?, datetime('now'))
      ON CONFLICT(code) DO UPDATE SET
        description = excluded.description,
        discount_type = excluded.discount_type,
        discount_value = excluded.discount_value,
        min_order_amount = excluded.min_order_amount,
        conditions = excluded.conditions,
        valid_from = excluded.valid_from,
        valid_to = excluded.valid_to,
        is_active = excluded.is_active,
        policy_note = excluded.policy_note,
        updated_at = datetime('now')
    `).run(
      code,
      v.description || '',
      v.discount_type || 'percent',
      Number(v.discount_value) || 0,
      Number(v.min_order_amount) || 0,
      v.conditions || '',
      v.valid_from || null,
      v.valid_to || null,
      v.is_active === 0 || v.is_active === false ? 0 : 1,
      v.policy_note || '',
      `voucher-${code}`
    );
    writeAudit(req, 'upsert', 'voucher', code, null, v);
    res.status(201).json({ voucher: db.prepare('SELECT * FROM vouchers WHERE code = ?').get(code) });
  });

  // --- COSTS & PRODUCT COSTS ---
  app.get('/api/costs', requireAuth, (req, res) => {
    const category = (req.query.category || '').toString().trim();
    const supplier = (req.query.supplier || '').toString().trim();
    const q = (req.query.q || '').toString().trim().toLowerCase();

    const settlement = db.prepare("SELECT value FROM app_settings WHERE key = 'ketoan_settlement_text'").get()?.value || '';
    let costItems = db.prepare('SELECT * FROM cost_items ORDER BY id ASC').all();
    const suppliers = [...new Set(costItems.map((c) => c.supplier).filter(Boolean))];

    if (category) costItems = costItems.filter((c) => c.category === category);
    if (supplier) costItems = costItems.filter((c) => c.supplier === supplier);
    if (q) {
      costItems = costItems.filter(
        (c) =>
          (c.name || '').toLowerCase().includes(q) ||
          (c.supplier || '').toLowerCase().includes(q) ||
          (c.notes || '').toLowerCase().includes(q)
      );
    }

    const productCosts = db
      .prepare(
        `SELECT pc.*, p.name AS product_name, p.price AS selling_price,
                CASE WHEN p.price IS NOT NULL AND p.price > 0 THEN (p.price - pc.unit_cost) ELSE NULL END AS gross_profit
         FROM product_costs pc
         LEFT JOIN products p ON p.id = pc.product_id
         ORDER BY pc.id ASC`
      )
      .all();

    res.json({
      settlementText: settlement,
      costItems,
      productCosts,
      suppliers,
      totalCostSum: costItems.reduce((s, c) => s + (Number(c.total_amount) || 0), 0),
    });
  });

  app.patch('/api/costs/items/:id', requireAuth, requireWrite, (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM cost_items WHERE id = ?').get(id);
    if (!existing) return res.status(404).json({ error: 'Không tìm thấy khoản chi phí.' });
    const b = req.body || {};
    db.prepare(`
      UPDATE cost_items SET
        category = COALESCE(?, category),
        name = COALESCE(?, name),
        supplier = COALESCE(?, supplier),
        unit = COALESCE(?, unit),
        quantity = COALESCE(?, quantity),
        unit_price = COALESCE(?, unit_price),
        total_amount = COALESCE(?, total_amount),
        used_note = COALESCE(?, used_note),
        stock_remaining = COALESCE(?, stock_remaining),
        notes = COALESCE(?, notes),
        updated_at = datetime('now')
      WHERE id = ?
    `).run(
      b.category ?? null,
      b.name ?? null,
      b.supplier ?? null,
      b.unit ?? null,
      b.quantity !== undefined && b.quantity !== '' ? Number(b.quantity) : null,
      b.unit_price !== undefined && b.unit_price !== '' ? Number(b.unit_price) : null,
      b.total_amount !== undefined ? Number(b.total_amount) : null,
      b.used_note ?? null,
      b.stock_remaining !== undefined && b.stock_remaining !== '' ? Number(b.stock_remaining) : null,
      b.notes ?? null,
      id
    );
    const updated = db.prepare('SELECT * FROM cost_items WHERE id = ?').get(id);
    writeAudit(req, 'update', 'cost_item', String(id), existing, updated);
    res.json({ item: updated });
  });

  // --- CREATORS, SAMPLE REQUESTS, JOBS ---
  app.get('/api/creators', requireAuth, (req, res) => {
    const type = (req.query.type || '').toString().trim();
    const status = (req.query.status || '').toString().trim();
    const niche = (req.query.niche || '').toString().trim().toLowerCase();
    const q = (req.query.q || '').toString().trim().toLowerCase();
    const page = Math.max(1, Number(req.query.page) || 1);
    const pageSize = Math.min(200, Math.max(1, Number(req.query.pageSize) || 25));

    let rows = db
      .prepare(
        `SELECT c.*,
                (SELECT COUNT(*) FROM creator_sample_requests sr WHERE sr.creator_id = c.id) AS sample_count,
                (SELECT COUNT(*) FROM creator_jobs cj WHERE cj.creator_id = c.id) AS job_count
         FROM creators c
         ORDER BY c.sort_order ASC, c.id ASC`
      )
      .all();

    if (type) rows = rows.filter((r) => r.creator_type === type);
    if (status) rows = rows.filter((r) => r.status === status);
    if (niche) rows = rows.filter((r) => (r.niche || '').toLowerCase().includes(niche));
    if (q) {
      rows = rows.filter(
        (r) =>
          (r.name || '').toLowerCase().includes(q) ||
          (r.tiktok_id || '').toLowerCase().includes(q) ||
          (r.niche || '').toLowerCase().includes(q) ||
          (r.phone || '').toLowerCase().includes(q)
      );
    }

    const total = rows.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const safePage = Math.min(page, totalPages);
    res.json({
      creators: rows.slice((safePage - 1) * pageSize, safePage * pageSize),
      pagination: { page: safePage, pageSize, total, totalPages },
    });
  });

  app.get('/api/creators/sample-requests', requireAuth, (req, res) => {
    const q = (req.query.q || '').toString().trim().toLowerCase();
    const status = (req.query.status || '').toString().trim();
    const page = Math.max(1, Number(req.query.page) || 1);
    const pageSize = Math.min(200, Math.max(1, Number(req.query.pageSize) || 25));

    let rows = db
      .prepare(
        `SELECT sr.*, p.name AS product_name, c.name AS creator_name
         FROM creator_sample_requests sr
         LEFT JOIN products p ON p.id = sr.product_id
         LEFT JOIN creators c ON c.id = sr.creator_id
         ORDER BY sr.id DESC`
      )
      .all();
    if (status) rows = rows.filter((r) => r.status === status);
    if (q) {
      rows = rows.filter(
        (r) =>
          (r.full_name || '').toLowerCase().includes(q) ||
          (r.tiktok_id || '').toLowerCase().includes(q) ||
          (r.zalo_phone || '').toLowerCase().includes(q) ||
          (r.product_choice || '').toLowerCase().includes(q)
      );
    }
    const total = rows.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const safePage = Math.min(page, totalPages);
    res.json({
      requests: rows.slice((safePage - 1) * pageSize, safePage * pageSize),
      pagination: { page: safePage, pageSize, total, totalPages },
    });
  });

  app.get('/api/creators/jobs', requireAuth, (req, res) => {
    const q = (req.query.q || '').toString().trim().toLowerCase();
    const platform = (req.query.platform || '').toString().trim();
    const page = Math.max(1, Number(req.query.page) || 1);
    const pageSize = Math.min(200, Math.max(1, Number(req.query.pageSize) || 25));

    let rows = db
      .prepare(
        `SELECT j.*, c.name AS creator_name, c.tiktok_id, c.phone AS creator_phone, p.name AS product_name
         FROM creator_jobs j
         LEFT JOIN creators c ON c.id = j.creator_id
         LEFT JOIN products p ON p.id = j.product_id
         ORDER BY j.id ASC`
      )
      .all();
    if (platform) rows = rows.filter((r) => r.platform === platform);
    if (q) {
      rows = rows.filter(
        (r) =>
          (r.creator_name || '').toLowerCase().includes(q) ||
          (r.tiktok_id || '').toLowerCase().includes(q) ||
          (r.product_name_raw || '').toLowerCase().includes(q) ||
          (r.video_url || '').toLowerCase().includes(q)
      );
    }
    const total = rows.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const safePage = Math.min(page, totalPages);
    res.json({
      jobs: rows.slice((safePage - 1) * pageSize, safePage * pageSize),
      pagination: { page: safePage, pageSize, total, totalPages },
    });
  });

  app.get('/api/creators/:id', requireAuth, (req, res) => {
    const id = Number(req.params.id);
    const creator = db.prepare('SELECT * FROM creators WHERE id = ?').get(id);
    if (!creator) return res.status(404).json({ error: 'Không tìm thấy creator.' });
    const sampleRequests = db
      .prepare(
        `SELECT sr.*, p.name AS product_name
         FROM creator_sample_requests sr
         LEFT JOIN products p ON p.id = sr.product_id
         WHERE sr.creator_id = ?
         ORDER BY sr.id DESC`
      )
      .all(id);
    const jobs = db
      .prepare(
        `SELECT j.*, p.name AS product_name
         FROM creator_jobs j
         LEFT JOIN products p ON p.id = j.product_id
         WHERE j.creator_id = ?
         ORDER BY j.id DESC`
      )
      .all(id);
    res.json({ creator, sampleRequests, jobs });
  });

  app.patch('/api/creators/:id', requireAuth, requireWrite, (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM creators WHERE id = ?').get(id);
    if (!existing) return res.status(404).json({ error: 'Không tìm thấy creator.' });
    const b = req.body || {};
    db.prepare(`
      UPDATE creators SET
        status = COALESCE(?, status),
        notes = COALESCE(?, notes),
        updated_at = datetime('now')
      WHERE id = ?
    `).run(b.status ?? null, b.notes ?? null, id);
    const updated = db.prepare('SELECT * FROM creators WHERE id = ?').get(id);
    writeAudit(req, 'update', 'creator', String(id), existing, updated);
    res.json({ creator: updated });
  });

  app.patch('/api/creators/sample-requests/:id', requireAuth, requireWrite, (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM creator_sample_requests WHERE id = ?').get(id);
    if (!existing) return res.status(404).json({ error: 'Không tìm thấy đơn đăng ký.' });
    const { status } = req.body || {};
    db.prepare("UPDATE creator_sample_requests SET status = COALESCE(?, status), updated_at = datetime('now') WHERE id = ?").run(
      status ?? null,
      id
    );
    const updated = db.prepare('SELECT * FROM creator_sample_requests WHERE id = ?').get(id);
    writeAudit(req, 'update', 'creator_sample_request', String(id), existing, updated);
    res.json({ request: updated });
  });

  // --- LOOKBOOK MODELS, STUDIOS, MARKETING DOCS ---
  app.get('/api/lookbook/models', requireAuth, (req, res) => {
    res.json({ models: db.prepare('SELECT * FROM lookbook_models ORDER BY sort_order ASC, id ASC').all() });
  });

  app.patch('/api/lookbook/models/:id', requireAuth, requireWrite, (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM lookbook_models WHERE id = ?').get(id);
    if (!existing) return res.status(404).json({ error: 'Không tìm thấy mẫu lookbook.' });
    const b = req.body || {};
    db.prepare(`
      UPDATE lookbook_models SET
        manager_name = COALESCE(?, manager_name),
        contact = COALESCE(?, contact),
        cost_text = COALESCE(?, cost_text),
        drive_url = COALESCE(?, drive_url),
        notes = COALESCE(?, notes),
        updated_at = datetime('now')
      WHERE id = ?
    `).run(b.manager_name ?? null, b.contact ?? null, b.cost_text ?? null, b.drive_url ?? null, b.notes ?? null, id);
    const updated = db.prepare('SELECT * FROM lookbook_models WHERE id = ?').get(id);
    writeAudit(req, 'update', 'lookbook_model', String(id), existing, updated);
    res.json({ model: updated });
  });

  app.get('/api/studios', requireAuth, (req, res) => {
    const q = (req.query.q || '').toString().trim().toLowerCase();
    const visited = req.query.visited;
    const area = (req.query.area || '').toString().trim();
    const maxPrice = Number(req.query.maxPrice) || 0;

    let rows = db.prepare('SELECT * FROM studios ORDER BY id ASC').all();
    const areas = [...new Set(rows.map((r) => r.area).filter(Boolean))];
    if (visited === '1') rows = rows.filter((r) => r.visited === 1);
    if (visited === '0') rows = rows.filter((r) => r.visited === 0);
    if (area) rows = rows.filter((r) => r.area === area);
    if (maxPrice > 0) rows = rows.filter((r) => (r.price_min || 0) <= maxPrice);
    if (q) {
      rows = rows.filter(
        (r) =>
          (r.name || '').toLowerCase().includes(q) ||
          (r.address || '').toLowerCase().includes(q) ||
          (r.description || '').toLowerCase().includes(q)
      );
    }
    res.json({ studios: rows, areas });
  });

  app.patch('/api/studios/:id', requireAuth, requireWrite, (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM studios WHERE id = ?').get(id);
    if (!existing) return res.status(404).json({ error: 'Không tìm thấy studio.' });
    const b = req.body || {};
    db.prepare(`
      UPDATE studios SET
        visited = COALESCE(?, visited),
        visited_date = COALESCE(?, visited_date),
        feedback = COALESCE(?, feedback),
        updated_at = datetime('now')
      WHERE id = ?
    `).run(
      b.visited !== undefined ? (b.visited ? 1 : 0) : null,
      b.visited_date ?? null,
      b.feedback ?? null,
      id
    );
    const updated = db.prepare('SELECT * FROM studios WHERE id = ?').get(id);
    writeAudit(req, 'update', 'studio', String(id), existing, updated);
    res.json({ studio: updated });
  });

  app.get('/api/marketing-docs', requireAuth, (req, res) => {
    const docType = (req.query.docType || '').toString().trim();
    let rows = db.prepare('SELECT * FROM marketing_docs ORDER BY id ASC').all();
    if (docType) rows = rows.filter((r) => r.doc_type === docType);
    res.json({ docs: rows });
  });

  app.post('/api/marketing-docs', requireAuth, requireWrite, (req, res) => {
    const b = req.body || {};
    if (!b.title || !b.url) return res.status(400).json({ error: 'Thiếu tiêu đề hoặc liên kết tài liệu.' });
    const info = db
      .prepare('INSERT INTO marketing_docs (title, doc_type, owner_name, url, notes, source, external_key) VALUES (?, ?, ?, ?, ?, \'manual\', ?)')
      .run(String(b.title).trim(), b.doc_type || 'plan', b.owner_name || '', String(b.url).trim(), b.notes || '', `mkt-manual-${Date.now()}`);
    const doc = db.prepare('SELECT * FROM marketing_docs WHERE id = ?').get(info.lastInsertRowid);
    writeAudit(req, 'create', 'marketing_doc', String(doc.id), null, doc);
    res.status(201).json({ doc });
  });

  // --- CSKH SCRIPTS & INSIGHTS ---
  app.get('/api/cskh/scripts', requireAuth, (req, res) => {
    const category = (req.query.category || '').toString().trim();
    const effectiveOnly = req.query.effectiveOnly === '1';
    const q = (req.query.q || '').toString().trim().toLowerCase();
    const page = Math.max(1, Number(req.query.page) || 1);
    const pageSize = Math.min(200, Math.max(1, Number(req.query.pageSize) || 24));

    let rows = db.prepare('SELECT * FROM cskh_scripts ORDER BY is_effective DESC, id ASC').all();
    const categories = [...new Set(rows.map((r) => r.category).filter(Boolean))];
    if (category) rows = rows.filter((r) => r.category === category);
    if (effectiveOnly) rows = rows.filter((r) => r.is_effective === 1);
    if (q) {
      rows = rows.filter(
        (r) =>
          (r.situation || '').toLowerCase().includes(q) ||
          (r.customer_trigger || '').toLowerCase().includes(q) ||
          (r.script_template || '').toLowerCase().includes(q) ||
          (r.closing_tip || '').toLowerCase().includes(q)
      );
    }
    const total = rows.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const safePage = Math.min(page, totalPages);
    res.json({
      scripts: rows.slice((safePage - 1) * pageSize, safePage * pageSize),
      categories,
      pagination: { page: safePage, pageSize, total, totalPages },
    });
  });

  app.patch('/api/cskh/scripts/:id', requireAuth, requireWrite, (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM cskh_scripts WHERE id = ?').get(id);
    if (!existing) return res.status(404).json({ error: 'Không tìm thấy kịch bản.' });
    const b = req.body || {};
    db.prepare(`
      UPDATE cskh_scripts SET
        script_template = COALESCE(?, script_template),
        psychological_trigger = COALESCE(?, psychological_trigger),
        closing_tip = COALESCE(?, closing_tip),
        is_effective = COALESCE(?, is_effective),
        updated_at = datetime('now')
      WHERE id = ?
    `).run(
      b.script_template ?? null,
      b.psychological_trigger ?? null,
      b.closing_tip ?? null,
      b.is_effective !== undefined ? (b.is_effective ? 1 : 0) : null,
      id
    );
    const updated = db.prepare('SELECT * FROM cskh_scripts WHERE id = ?').get(id);
    writeAudit(req, 'update', 'cskh_script', String(id), existing, updated);
    res.json({ script: updated });
  });

  app.get('/api/cskh/insights', requireAuth, (req, res) => {
    const category = (req.query.category || '').toString().trim();
    const frequency = (req.query.frequency || '').toString().trim();
    const platform = (req.query.platform || '').toString().trim().toLowerCase();
    const q = (req.query.q || '').toString().trim().toLowerCase();
    const page = Math.max(1, Number(req.query.page) || 1);
    const pageSize = Math.min(200, Math.max(1, Number(req.query.pageSize) || 24));

    let rows = db.prepare('SELECT * FROM cskh_insights ORDER BY id ASC').all();
    const categories = [...new Set(rows.map((r) => r.category).filter(Boolean))];
    const frequencies = [...new Set(rows.map((r) => r.frequency).filter(Boolean))];

    if (category) rows = rows.filter((r) => r.category === category);
    if (frequency) rows = rows.filter((r) => r.frequency === frequency);
    if (platform) rows = rows.filter((r) => (r.platform || '').toLowerCase().includes(platform));
    if (q) {
      rows = rows.filter(
        (r) =>
          (r.topic || '').toLowerCase().includes(q) ||
          (r.pain_point || '').toLowerCase().includes(q) ||
          (r.solution || '').toLowerCase().includes(q)
      );
    }

    const total = rows.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const safePage = Math.min(page, totalPages);
    const paged = rows.slice((safePage - 1) * pageSize, safePage * pageSize);

    const scriptLookup = db.prepare(`
      SELECT s.id, s.external_key, s.category, s.situation
      FROM cskh_insight_scripts cis
      JOIN cskh_scripts s ON s.id = cis.script_id
      WHERE cis.insight_id = ?
      LIMIT 4
    `);
    const enriched = paged.map((ins) => ({
      ...ins,
      related_scripts: scriptLookup.all(ins.id),
    }));

    res.json({
      insights: enriched,
      categories,
      frequencies,
      pagination: { page: safePage, pageSize, total, totalPages },
    });
  });

  // --- BRAND, CONTENT, PROJECTS ---
  app.get('/api/brand', requireAuth, (req, res) => {
    res.json({ items: db.prepare('SELECT * FROM brand_items ORDER BY id ASC').all() });
  });

  app.put('/api/brand/:sectionKey', requireAuth, requireWrite, (req, res) => {
    const key = String(req.params.sectionKey).trim();
    const b = req.body || {};
    const existing = db.prepare('SELECT * FROM brand_items WHERE section_key = ?').get(key);
    db.prepare(`
      INSERT INTO brand_items (section_key, title, content, source, external_key, updated_at)
      VALUES (?, ?, ?, 'manual', ?, datetime('now'))
      ON CONFLICT(section_key) DO UPDATE SET
        title = excluded.title,
        content = excluded.content,
        updated_at = datetime('now')
    `).run(key, b.title || key, b.content || '', `brand-${key}`);
    const updated = db.prepare('SELECT * FROM brand_items WHERE section_key = ?').get(key);
    writeAudit(req, 'update', 'brand_item', key, existing, updated);
    res.json({ item: updated });
  });

  app.get('/api/content-items', requireAuth, (req, res) => {
    const channel = (req.query.channel || '').toString().trim();
    const status = (req.query.status || '').toString().trim();
    const q = (req.query.q || '').toString().trim().toLowerCase();
    let rows = db
      .prepare(
        `SELECT ci.*, p.name AS product_name
         FROM content_items ci
         LEFT JOIN products p ON p.id = ci.product_id
         ORDER BY ci.updated_at DESC, ci.id DESC`
      )
      .all();
    if (channel) rows = rows.filter((r) => r.channel === channel);
    if (status) rows = rows.filter((r) => r.status === status);
    if (q) rows = rows.filter((r) => (r.title || '').toLowerCase().includes(q) || (r.caption || '').toLowerCase().includes(q));
    res.json({ items: rows });
  });

  app.post('/api/content-items', requireAuth, requireWrite, (req, res) => {
    const b = req.body || {};
    if (!b.title) return res.status(400).json({ error: 'Thiếu tiêu đề nội dung.' });
    const info = db
      .prepare(`
        INSERT INTO content_items (channel, title, caption, status, scheduled_date, product_id, post_url, notes, source, external_key)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'manual', ?)
      `)
      .run(
        b.channel || 'fanpage',
        String(b.title).trim(),
        b.caption || '',
        b.status || 'idea',
        b.scheduled_date || null,
        b.product_id || null,
        b.post_url || '',
        b.notes || '',
        `content-${Date.now()}`
      );
    const created = db.prepare('SELECT * FROM content_items WHERE id = ?').get(info.lastInsertRowid);
    writeAudit(req, 'create', 'content_item', String(created.id), null, created);
    res.status(201).json({ item: created });
  });

  app.patch('/api/content-items/:id', requireAuth, requireWrite, (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM content_items WHERE id = ?').get(id);
    if (!existing) return res.status(404).json({ error: 'Không tìm thấy nội dung.' });
    const b = req.body || {};
    db.prepare(`
      UPDATE content_items SET
        channel = COALESCE(?, channel),
        title = COALESCE(?, title),
        caption = COALESCE(?, caption),
        status = COALESCE(?, status),
        scheduled_date = COALESCE(?, scheduled_date),
        product_id = COALESCE(?, product_id),
        post_url = COALESCE(?, post_url),
        notes = COALESCE(?, notes),
        updated_at = datetime('now')
      WHERE id = ?
    `).run(b.channel ?? null, b.title ?? null, b.caption ?? null, b.status ?? null, b.scheduled_date ?? null, b.product_id ?? null, b.post_url ?? null, b.notes ?? null, id);
    const updated = db.prepare('SELECT * FROM content_items WHERE id = ?').get(id);
    writeAudit(req, 'update', 'content_item', String(id), existing, updated);
    res.json({ item: updated });
  });

  app.get('/api/projects', requireAuth, (req, res) => {
    const status = (req.query.status || '').toString().trim();
    let rows = db.prepare('SELECT * FROM projects ORDER BY id ASC').all();
    if (status) rows = rows.filter((r) => r.status === status);
    res.json({ projects: rows });
  });

  app.post('/api/projects', requireAuth, requireWrite, (req, res) => {
    const b = req.body || {};
    if (!b.name) return res.status(400).json({ error: 'Thiếu tên dự án.' });
    const slug = (b.slug || String(b.name).toLowerCase().replace(/[^a-z0-9]+/g, '-')) + `-${Date.now()}`;
    const info = db
      .prepare('INSERT INTO projects (slug, name, category, status, repo_url, live_url, summary, next_steps, source, external_key) VALUES (?, ?, ?, ?, ?, ?, ?, ?, \'manual\', ?)')
      .run(slug, String(b.name).trim(), b.category || 'website', b.status || 'in_progress', b.repo_url || '', b.live_url || '', b.summary || '', b.next_steps || '', `proj-${slug}`);
    const created = db.prepare('SELECT * FROM projects WHERE id = ?').get(info.lastInsertRowid);
    writeAudit(req, 'create', 'project', String(created.id), null, created);
    res.status(201).json({ project: created });
  });

  app.patch('/api/projects/:id', requireAuth, requireWrite, (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM projects WHERE id = ?').get(id);
    if (!existing) return res.status(404).json({ error: 'Không tìm thấy dự án.' });
    const b = req.body || {};
    db.prepare(`
      UPDATE projects SET
        name = COALESCE(?, name),
        status = COALESCE(?, status),
        repo_url = COALESCE(?, repo_url),
        live_url = COALESCE(?, live_url),
        summary = COALESCE(?, summary),
        next_steps = COALESCE(?, next_steps),
        updated_at = datetime('now')
      WHERE id = ?
    `).run(b.name ?? null, b.status ?? null, b.repo_url ?? null, b.live_url ?? null, b.summary ?? null, b.next_steps ?? null, id);
    const updated = db.prepare('SELECT * FROM projects WHERE id = ?').get(id);
    writeAudit(req, 'update', 'project', String(id), existing, updated);
    res.json({ project: updated });
  });

  app.post('/api/projects/:id/push-task', requireAuth, requireWrite, (req, res) => {
    const id = Number(req.params.id);
    const proj = db.prepare('SELECT * FROM projects WHERE id = ?').get(id);
    if (!proj) return res.status(404).json({ error: 'Không tìm thấy dự án.' });
    const title = (req.body?.title || proj.next_steps || `Việc tiếp theo: ${proj.name}`).trim();
    const info = db
      .prepare('INSERT INTO tasks (title, description, status, priority, group_name, entity_type, entity_id, source) VALUES (?, ?, \'todo\', \'high\', \'website\', \'project\', ?, \'manual\')')
      .run(title, `Từ dự án: ${proj.name}`, String(proj.id));
    res.status(201).json({ task: db.prepare('SELECT * FROM tasks WHERE id = ?').get(info.lastInsertRowid) });
  });

  // --- TASKS (CHECKLIST) ---
  app.get('/api/tasks', requireAuth, (req, res) => {
    const status = (req.query.status || '').toString().trim();
    const priority = (req.query.priority || '').toString().trim();
    const groupName = (req.query.groupName || '').toString().trim();
    const overdue = req.query.overdue === '1';
    const q = (req.query.q || '').toString().trim().toLowerCase();

    let rows = db.prepare('SELECT * FROM tasks ORDER BY CASE priority WHEN "high" THEN 1 WHEN "medium" THEN 2 ELSE 3 END, id DESC').all();
    const today = new Date().toISOString().slice(0, 10);
    if (status) rows = rows.filter((r) => r.status === status);
    if (priority) rows = rows.filter((r) => r.priority === priority);
    if (groupName) rows = rows.filter((r) => r.group_name === groupName);
    if (overdue) rows = rows.filter((r) => r.status !== 'done' && r.due_date && r.due_date < today);
    if (q) rows = rows.filter((r) => (r.title || '').toLowerCase().includes(q) || (r.description || '').toLowerCase().includes(q));
    res.json({ tasks: rows });
  });

  app.post('/api/tasks', requireAuth, requireWrite, (req, res) => {
    const b = req.body || {};
    if (!b.title) return res.status(400).json({ error: 'Thiếu tiêu đề công việc.' });
    const info = db
      .prepare('INSERT INTO tasks (title, description, status, priority, group_name, due_date, entity_type, entity_id, source) VALUES (?, ?, ?, ?, ?, ?, ?, ?, \'manual\')')
      .run(
        String(b.title).trim(),
        b.description || '',
        b.status || 'todo',
        b.priority || 'medium',
        b.group_name || 'setup',
        b.due_date || null,
        b.entity_type || '',
        b.entity_id || ''
      );
    const created = db.prepare('SELECT * FROM tasks WHERE id = ?').get(info.lastInsertRowid);
    writeAudit(req, 'create', 'task', String(created.id), null, created);
    res.status(201).json({ task: created });
  });

  app.patch('/api/tasks/:id', requireAuth, requireWrite, (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM tasks WHERE id = ?').get(id);
    if (!existing) return res.status(404).json({ error: 'Không tìm thấy công việc.' });
    const b = req.body || {};
    db.prepare(`
      UPDATE tasks SET
        title = COALESCE(?, title),
        description = COALESCE(?, description),
        status = COALESCE(?, status),
        priority = COALESCE(?, priority),
        group_name = COALESCE(?, group_name),
        due_date = COALESCE(?, due_date),
        entity_type = COALESCE(?, entity_type),
        entity_id = COALESCE(?, entity_id),
        updated_at = datetime('now')
      WHERE id = ?
    `).run(
      b.title ?? null,
      b.description ?? null,
      b.status ?? null,
      b.priority ?? null,
      b.group_name ?? null,
      b.due_date ?? null,
      b.entity_type ?? null,
      b.entity_id ?? null,
      id
    );
    const updated = db.prepare('SELECT * FROM tasks WHERE id = ?').get(id);
    writeAudit(req, 'update', 'task', String(id), existing, updated);
    res.json({ task: updated });
  });

  app.delete('/api/tasks/:id', requireAuth, requireWrite, (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM tasks WHERE id = ?').get(id);
    db.prepare('DELETE FROM tasks WHERE id = ?').run(id);
    if (existing) writeAudit(req, 'delete', 'task', String(id), existing, null);
    res.json({ ok: true });
  });

  // --- AUDIT LOGS & SYSTEM SETTINGS (Admin only) ---
  app.get('/api/audit-logs', requireAuth, requireAdmin, (req, res) => {
    const entityType = (req.query.entityType || '').toString().trim();
    const action = (req.query.action || '').toString().trim();
    const q = (req.query.q || '').toString().trim().toLowerCase();
    const page = Math.max(1, Number(req.query.page) || 1);
    const pageSize = Math.min(200, Math.max(1, Number(req.query.pageSize) || 30));

    let rows = db.prepare('SELECT * FROM audit_log ORDER BY id DESC LIMIT 500').all();
    if (entityType) rows = rows.filter((r) => r.entity_type === entityType);
    if (action) rows = rows.filter((r) => r.action === action);
    if (q) {
      rows = rows.filter(
        (r) =>
          (r.user_email || '').toLowerCase().includes(q) ||
          (r.entity_id || '').toLowerCase().includes(q) ||
          (r.action || '').toLowerCase().includes(q)
      );
    }
    const total = rows.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const safePage = Math.min(page, totalPages);
    res.json({
      logs: rows.slice((safePage - 1) * pageSize, safePage * pageSize),
      pagination: { page: safePage, pageSize, total, totalPages },
    });
  });

  app.get('/api/settings', requireAuth, requireAdmin, (req, res) => {
    const rows = db.prepare('SELECT key, value, updated_at FROM app_settings').all();
    res.json({ settings: Object.fromEntries(rows.map((r) => [r.key, r.value])) });
  });

  app.patch('/api/settings', requireAuth, requireAdmin, (req, res) => {
    const b = req.body || {};
    const allowed = ['low_stock_threshold', 'standard_size_stock', 'auto_sync_interval_minutes'];
    for (const k of allowed) {
      if (b[k] !== undefined) {
        db.prepare("INSERT OR REPLACE INTO app_settings (key, value, updated_at) VALUES (?, ?, datetime('now'))").run(k, String(b[k]));
      }
    }
    writeAudit(req, 'update', 'app_settings', 'global', null, b);
    const rows = db.prepare('SELECT key, value FROM app_settings').all();
    res.json({ settings: Object.fromEntries(rows.map((r) => [r.key, r.value])) });
  });
}
