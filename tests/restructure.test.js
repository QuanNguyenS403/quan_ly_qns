import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createDatabase } from '../server/db.js';
import { createApp } from '../server/app.js';
import { getTodayVN, getDateDaysAgoVN } from '../server/time.js';
import { classifySkuState } from '../server/metrics.js';

const TEST_ADMIN_EMAIL = 'admin-qa@example.test';
const TEST_ADMIN_PASSWORD = 'TestAdmin!2026Strong';

function startTestServer() {
  process.env.ADMIN_EMAIL = TEST_ADMIN_EMAIL;
  process.env.ADMIN_PASSWORD = TEST_ADMIN_PASSWORD;
  const db = createDatabase(':memory:');
  const app = createApp(db);
  return new Promise((resolve) => {
    const server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({
        db,
        server,
        baseUrl: `http://127.0.0.1:${addr.port}`,
      });
    });
  });
}

async function req(baseUrl, path, { method = 'GET', body, cookie, headers = {} } = {}) {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(cookie ? { Cookie: cookie } : {}),
      ...headers,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  const setCookie = res.headers.get('set-cookie');
  return { status: res.status, data, setCookie };
}

async function loginAs(baseUrl, email, password) {
  const res = await req(baseUrl, '/api/auth/login', {
    method: 'POST',
    body: { email, password },
  });
  assert.equal(res.status, 200);
  return res.setCookie.split(';')[0];
}

function seedDeterministicDataset(db) {
  const today = getTodayVN();
  const fifteenDaysAgo = getDateDaysAgoVN(15);

  db.prepare(`
    INSERT INTO products (id, name, price, original_price, total_stock, stock_verified, cost_price, status, source, version)
    VALUES
      ('feliz-set', 'Bộ Pyjama Feliz Set', 349000, 399000, 2, 1, 77907, 'active', 'sheet', 1),
      ('mary-set', 'Bộ Pyjama Mary Set', 359000, 419000, 0, 0, 0, 'active', 'website', 1)
  `).run();

  db.prepare(`
    INSERT INTO product_variants (product_id, color, size, stock, reserved_stock, stock_verified, external_key, version)
    VALUES
      ('feliz-set', 'Đỏ', 'M', 2, 0, 1, 'FELIZ-DO-M', 1),
      ('feliz-set', 'Đen', 'S', 0, 0, 1, 'FELIZ-DEN-S', 1),
      ('mary-set', 'Trắng', 'M', 0, 0, 0, 'MARY-TRANG-M', 1)
  `).run();

  db.prepare(`
    INSERT INTO product_costs (product_id, variant_label, size, batch_qty, unit_cost, total_cost)
    VALUES ('feliz-set', 'Feliz Set M', 'M', 10, 77907, 779070)
  `).run();

  // Order 1: old open VietQR awaiting verification (NOT paid, NOT cod, IS booked & receivable)
  db.prepare(`
    INSERT INTO orders (order_code, order_date, order_time, customer_name, phone, subtotal, shipping_fee, discount_amount, total_amount, payment_method, payment_status, order_status, tracking_code, version)
    VALUES ('QNS-QR1', ?, '09:00:00', 'Nguyễn Minh Anh', '0901112221', 349000, 0, 0, 349000, 'vietqr', 'AWAITING_PAYMENT', 'PENDING', 'VTP111', 1)
  `).run(fifteenDaysAgo);

  // Order 2: open COD unsettled AND missing tracking code (overlap between cod_unsettled and missing_tracking)
  db.prepare(`
    INSERT INTO orders (order_code, order_date, order_time, customer_name, phone, subtotal, shipping_fee, discount_amount, total_amount, payment_method, payment_status, order_status, tracking_code, version)
    VALUES ('QNS-COD2', ?, '10:00:00', 'Trần Thu Hà', '0902223332', 349000, 30000, 0, 379000, 'cod', 'UNPAID', 'CONFIRMED', '', 1)
  `).run(fifteenDaysAgo);

  // Order 3: completed & paid TODAY VN time at 00:30:00 (00:30 VN == 17:30Z previous UTC day)
  db.prepare(`
    INSERT INTO orders (order_code, order_date, order_time, customer_name, phone, subtotal, shipping_fee, discount_amount, total_amount, payment_method, payment_status, order_status, tracking_code, version)
    VALUES ('QNS-TODAY3', ?, '00:30:00', 'Lê Bảo Ngọc', '0903334443', 349000, 0, 0, 349000, 'vietqr', 'PAID', 'DELIVERED', 'VTP333', 1)
  `).run(today);
  db.prepare(`
    INSERT INTO order_items (order_code, order_date, customer_name, product_name, color, size, quantity, unit_price, line_total)
    VALUES ('QNS-TODAY3', ?, 'Lê Bảo Ngọc', 'Bộ Pyjama Feliz Set', 'Đỏ', 'M', 1, 349000, 349000)
  `).run(today);

  // Order 4: historical completed & paid 15 days ago (should NOT count in period=today grossProfit/topProducts)
  db.prepare(`
    INSERT INTO orders (order_code, order_date, order_time, customer_name, phone, subtotal, shipping_fee, discount_amount, total_amount, payment_method, payment_status, order_status, tracking_code, version)
    VALUES ('QNS-OLD4', ?, '15:00:00', 'Phạm Lan Chi', '0904445554', 349000, 0, 0, 349000, 'vietqr', 'PAID', 'DELIVERED', 'VTP444', 1)
  `).run(fifteenDaysAgo);
  db.prepare(`
    INSERT INTO order_items (order_code, order_date, customer_name, product_name, color, size, quantity, unit_price, line_total)
    VALUES ('QNS-OLD4', ?, 'Phạm Lan Chi', 'Bộ Pyjama Feliz Set', 'Đỏ', 'M', 1, 349000, 349000)
  `).run(fifteenDaysAgo);

  // Order 5: cancelled order (excluded from queues and revenue)
  db.prepare(`
    INSERT INTO orders (order_code, order_date, order_time, customer_name, phone, subtotal, shipping_fee, discount_amount, total_amount, payment_method, payment_status, order_status, tracking_code, version)
    VALUES ('QNS-CAN5', ?, '11:00:00', 'Đỗ Hải Yến', '0905556665', 349000, 0, 0, 349000, 'vietqr', 'CANCELLED', 'CANCELLED', '', 1)
  `).run(today);

  // Customers
  db.prepare(`
    INSERT INTO customers (customer_key, name, phone, email, total_orders, total_spent)
    VALUES ('0901112221', 'Nguyễn Minh Anh', '0901112221', 'minhanh@example.com', 1, 349000)
  `).run();
}

test('QA01-QA04: Dashboard queues, VietQR vs COD separation, VN timezone, grossProfit period filter & order totals', async () => {
  const { db, server, baseUrl } = await startTestServer();
  try {
    seedDeterministicDataset(db);
    const cookie = await loginAs(baseUrl, TEST_ADMIN_EMAIL, TEST_ADMIN_PASSWORD);

    // 1. Summary period=today: paidRevenue should ONLY be QNS-TODAY3 (349000), while openQueues ALWAYS show QNS-QR1 and QNS-COD2 even though 15 days old!
    const sumToday = await req(baseUrl, '/api/dashboard/summary?period=today', { cookie });
    assert.equal(sumToday.status, 200);
    const k = sumToday.data.kpis;
    assert.equal(k.paidRevenue, 349000);
    assert.equal(k.grossProfit, 349000 - 77907);
    assert.equal(sumToday.data.topProducts.length, 1);
    assert.equal(sumToday.data.topProducts[0].total_qty, 1);

    const q = sumToday.data.openQueues;
    assert.equal(q.verify_transfer.count, 1);
    assert.equal(q.verify_transfer.amount, 349000);
    assert.equal(q.cod_unsettled.count, 1);
    assert.equal(q.cod_unsettled.amount, 379000);
    assert.equal(q.missing_tracking.count, 1);
    assert.equal(q.stock_unknown.count, 1); // mary-set
    assert.equal(q.meta.distinctOpenOrderCount, 2); // QNS-QR1 & QNS-COD2
    assert.equal(q.meta.overlapOrderCount, 1); // QNS-COD2 overlaps cod_unsettled + missing_tracking

    // 2. Summary period=all: booked vs paid separation
    const sumAll = await req(baseUrl, '/api/dashboard/summary?period=all', { cookie });
    assert.equal(sumAll.data.kpis.paidRevenue, 698000); // TODAY3 + OLD4
    assert.equal(sumAll.data.kpis.bookedRevenue, 349000 + 379000 + 349000 + 349000); // excludes CAN5
    assert.equal(sumAll.data.kpis.grossProfit, (349000 - 77907) * 2);

    // 3. Orders endpoint queue filtering & totals across pagination
    const qrOrders = await req(baseUrl, '/api/orders?queue=verify_transfer', { cookie });
    assert.equal(qrOrders.data.orders.length, 1);
    assert.equal(qrOrders.data.orders[0].order_code, 'QNS-QR1');

    const codOrders = await req(baseUrl, '/api/orders?queue=cod_unsettled', { cookie });
    assert.equal(codOrders.data.orders.length, 1);
    assert.equal(codOrders.data.orders[0].order_code, 'QNS-COD2');

    const page1 = await req(baseUrl, '/api/orders?scope=open&page=1&pageSize=1', { cookie });
    assert.equal(page1.data.orders.length, 1);
    assert.equal(page1.data.totals.totalCount, 2);
    assert.equal(page1.data.totals.filteredAmount, 349000 + 379000);
    assert.equal(page1.data.totals.pageCount, 2);
  } finally {
    server.close();
  }
});

test('QA05: SKU stock classification distinguishes unknown from out_of_stock & updates parent total_stock', async () => {
  const { db, server, baseUrl } = await startTestServer();
  try {
    seedDeterministicDataset(db);
    const cookie = await loginAs(baseUrl, TEST_ADMIN_EMAIL, TEST_ADMIN_PASSWORD);

    assert.equal(classifySkuState({ stock: 0, stock_verified: 0 }, 5), 'unknown');
    assert.equal(classifySkuState({ stock: 0, stock_verified: 1 }, 5), 'out');
    assert.equal(classifySkuState({ stock: 2, stock_verified: 1 }, 5), 'low');
    assert.equal(classifySkuState({ stock: -1, stock_verified: 1 }, 5), 'negative');
    assert.equal(classifySkuState({ stock: 10, stock_verified: 1 }, 5), 'ok');

    const skus = await req(baseUrl, '/api/inventory/skus', { cookie });
    assert.equal(skus.status, 200);
    const marySku = skus.data.skus.find((s) => s.product_id === 'mary-set');
    assert.equal(marySku.stock_state, 'unknown');

    // Update FELIZ-DEN-S from 0 -> 4 and verify parent total_stock recalculates 2 + 4 = 6
    const felizDen = skus.data.skus.find((s) => s.external_key === 'FELIZ-DEN-S');
    const upd = await req(baseUrl, `/api/inventory/skus/${felizDen.id}`, {
      method: 'PUT',
      cookie,
      body: { stock: 4, stock_verified: 1 },
    });
    assert.equal(upd.status, 200);
    const parentProd = db.prepare('SELECT total_stock FROM products WHERE id = ?').get('feliz-set');
    assert.equal(parentProd.total_stock, 6);
  } finally {
    server.close();
  }
});

test('QA06 & QA07: Global Ctrl+K searches variants, scripts, policies and Policies API persists', async () => {
  const { db, server, baseUrl } = await startTestServer();
  try {
    seedDeterministicDataset(db);
    db.prepare(`
      INSERT INTO cskh_scripts (external_key, category, situation, customer_trigger, script_template, is_effective)
      VALUES ('scr_gia', 'Giá', 'Khách chê đắt', 'Sao đắt thế shop?', 'Dạ mẫu này làm từ Modal sợi sồi thoáng mát lắm ạ.', 1)
    `).run();

    const cookie = await loginAs(baseUrl, TEST_ADMIN_EMAIL, TEST_ADMIN_PASSWORD);

    const searchVar = await req(baseUrl, '/api/search?q=feliz%20do%20m', { cookie });
    assert.equal(searchVar.status, 200);
    assert.ok(searchVar.data.variants.some((v) => v.product_id === 'feliz-set' && v.color === 'Đỏ' && v.size === 'M'));

    const searchScript = await req(baseUrl, '/api/search?q=ch%C3%AA%20%C4%91%E1%BA%AFt', { cookie });
    assert.ok(searchScript.data.scripts.some((s) => s.external_key === 'scr_gia'));

    const searchPol = await req(baseUrl, '/api/search?q=%C4%91%E1%BB%95i%20size', { cookie });
    assert.ok(searchPol.data.policies.length >= 1);

    const polCreate = await req(baseUrl, '/api/policies', {
      method: 'POST',
      cookie,
      body: { category: 'shipping', title: 'Giao hoả tốc 2h', summary: 'Nội thành Hà Nội', conditions: 'Đặt trước 16h' },
    });
    assert.ok(polCreate.status === 200 || polCreate.status === 201);

    const polList = await req(baseUrl, '/api/policies', { cookie });
    assert.ok(polList.data.policies.some((p) => p.title === 'Giao hoả tốc 2h'));
  } finally {
    server.close();
  }
});

test('QA08: CSKH script direct resolution by ID/key & insight link repair', async () => {
  const { db, server, baseUrl } = await startTestServer();
  try {
    db.prepare(`
      INSERT INTO cskh_scripts (external_key, category, situation, customer_trigger, script_template)
      VALUES ('scr_test_01', 'Size', 'Tư vấn size M', 'Cao 1m6 mặc size gì?', 'Dạ 1m60 mình mặc size M vừa xinh ạ.')
    `).run();
    db.prepare(`
      INSERT INTO cskh_insights (external_key, category, topic, frequency, pain_point, psychology, motivation, solution, platform)
      VALUES ('ins_01', 'Size', 'Phân vân size', 'Trung bình', 'Sợ chật', 'Lo lắng', 'Muốn vừa vặn', 'Tư vấn size', 'Instagram')
    `).run();
    const insRow = db.prepare('SELECT id FROM cskh_insights WHERE external_key = ?').get('ins_01');
    const cookie = await loginAs(baseUrl, TEST_ADMIN_EMAIL, TEST_ADMIN_PASSWORD);

    const byKey = await req(baseUrl, '/api/cskh/scripts/scr_test_01', { cookie });
    assert.equal(byKey.status, 200);
    assert.equal(byKey.data.script.external_key, 'scr_test_01');

    const missing = await req(baseUrl, '/api/cskh/scripts/scr_missing_999', { cookie });
    assert.equal(missing.status, 404);
    assert.equal(missing.data.missingKey, 'scr_missing_999');

    const linkRes = await req(baseUrl, `/api/cskh/insights/${insRow.id}/link-script`, {
      method: 'POST',
      cookie,
      body: { scriptIdOrKey: 'scr_test_01' },
    });
    assert.equal(linkRes.status, 200);

    const insightsRes = await req(baseUrl, '/api/cskh/insights?frequencyBucket=Trung%20b%C3%ACnh', { cookie });
    assert.equal(insightsRes.data.insights.length, 1);
    assert.equal(insightsRes.data.insights[0].related_scripts[0].external_key, 'scr_test_01');
  } finally {
    server.close();
  }
});

test('QA10: Creator reconciliation returns exact counts & filters unmatched jobs', async () => {
  const { db, server, baseUrl } = await startTestServer();
  try {
    db.prepare(`INSERT INTO creators (name, tiktok_id, creator_type) VALUES ('Creator A', '@crea', 'KOC')`).run();
    const crA = db.prepare('SELECT id FROM creators WHERE tiktok_id = ?').get('@crea');

    db.prepare(`
      INSERT INTO creator_sample_requests (creator_id, full_name, tiktok_id, product_choice)
      VALUES (?, 'Creator A', '@crea', 'Feliz Set'), (NULL, 'Creator B', '@creb', 'Mary Set')
    `).run(crA.id);

    db.prepare(`
      INSERT INTO creator_jobs (creator_id, product_name_raw, platform, video_url, approval_status)
      VALUES
        (?, 'Feliz Set', 'tiktok', 'https://tiktok.com/@crea/video/1', 'pending'),
        (NULL, 'Mary Set', 'tiktok', 'https://tiktok.com/@crea/video/1', 'pending')
    `).run(crA.id);

    const cookie = await loginAs(baseUrl, TEST_ADMIN_EMAIL, TEST_ADMIN_PASSWORD);
    const rec = await req(baseUrl, '/api/creators/reconciliation', { cookie });
    assert.equal(rec.status, 200);
    assert.equal(rec.data.totalRegistrations, 2);
    assert.equal(rec.data.registrationsWithVideo, 1);
    assert.equal(rec.data.uniqueVideos, 1);
    assert.equal(rec.data.totalJobRows, 2);
    assert.equal(rec.data.unmatchedVideos, 1);

    const unmatched = await req(baseUrl, '/api/creators/jobs?status=unmatched', { cookie });
    assert.equal(unmatched.data.jobs.length, 1);
    assert.equal(unmatched.data.jobs[0].product_name_raw, 'Mary Set');
  } finally {
    server.close();
  }
});

test('QA11 & QA13: Idempotent task push, note-to-task conversion, and 409 optimistic concurrency', async () => {
  const { db, server, baseUrl } = await startTestServer();
  try {
    db.prepare(`INSERT INTO projects (slug, name, category, status, next_steps) VALUES ('landing-tet', 'Landing Tết', 'website', 'in_progress', 'Kiểm tra nút đặt hàng')`).run();
    const proj = db.prepare('SELECT id FROM projects LIMIT 1').get();
    const cookie = await loginAs(baseUrl, TEST_ADMIN_EMAIL, TEST_ADMIN_PASSWORD);

    const firstPush = await req(baseUrl, `/api/projects/${proj.id}/push-task`, {
      method: 'POST',
      cookie,
      body: { requestId: 'req-unique-1' },
    });
    assert.ok(firstPush.status === 200 || firstPush.status === 201);
    const secondPush = await req(baseUrl, `/api/projects/${proj.id}/push-task`, {
      method: 'POST',
      cookie,
      body: { requestId: 'req-unique-1' },
    });
    assert.equal(secondPush.status, 200);
    assert.equal(secondPush.data.deduplicated, true);
    assert.equal(secondPush.data.task.id, firstPush.data.task.id);

    // Note -> Task conversion
    const noteRow = db.prepare('SELECT id FROM notes_items LIMIT 1').get();
    const conv1 = await req(baseUrl, `/api/notes/${noteRow.id}/to-task`, { method: 'POST', cookie });
    assert.ok(conv1.status === 200 || conv1.status === 201);
    const conv2 = await req(baseUrl, `/api/notes/${noteRow.id}/to-task`, { method: 'POST', cookie });
    assert.equal(conv2.data.deduplicated, true);

    // 409 Optimistic Concurrency on tasks
    const taskId = firstPush.data.task.id;
    const upd1 = await req(baseUrl, `/api/tasks/${taskId}`, {
      method: 'PATCH',
      cookie,
      body: { status: 'in_progress', expectedVersion: 1 },
    });
    assert.equal(upd1.status, 200);
    assert.equal(upd1.data.task.version, 2);

    const staleUpd = await req(baseUrl, `/api/tasks/${taskId}`, {
      method: 'PATCH',
      cookie,
      body: { status: 'done', expectedVersion: 1 },
    });
    assert.equal(staleUpd.status, 409);
  } finally {
    server.close();
  }
});

test('QA14: Viewer PII masking, write restrictions, and inactive user block', async () => {
  const { db, server, baseUrl } = await startTestServer();
  try {
    seedDeterministicDataset(db);
    const adminCookie = await loginAs(baseUrl, TEST_ADMIN_EMAIL, TEST_ADMIN_PASSWORD);

    const mkViewer = await req(baseUrl, '/api/users', {
      method: 'POST',
      cookie: adminCookie,
      body: {
        email: 'viewer-qa@example.test',
        name: 'Người Xem',
        role: 'viewer',
        job_role: 'viewer',
        password: 'ViewerPass!2026Strong',
      },
    });
    assert.ok(mkViewer.status === 200 || mkViewer.status === 201);

    const viewerCookie = await loginAs(baseUrl, 'viewer-qa@example.test', 'ViewerPass!2026Strong');

    const orders = await req(baseUrl, '/api/orders', { cookie: viewerCookie });
    assert.equal(orders.status, 200);
    assert.ok(orders.data.orders[0].phone.includes('***'));

    const search = await req(baseUrl, '/api/search?q=0901112221', { cookie: viewerCookie });
    assert.equal(search.status, 200);
    if (search.data.orders.length > 0) {
      assert.ok(search.data.orders[0].phone.includes('***'));
    }

    const forbiddenWrite = await req(baseUrl, '/api/orders/QNS-QR1', {
      method: 'PATCH',
      cookie: viewerCookie,
      body: { order_status: 'confirmed' },
    });
    assert.equal(forbiddenWrite.status, 403);

    // Deactivate viewer and confirm login rejected
    const viewerUserId = mkViewer.data.user.id;
    const lockRes = await req(baseUrl, `/api/users/${viewerUserId}`, {
      method: 'PATCH',
      cookie: adminCookie,
      body: { is_active: 0 },
    });
    assert.equal(lockRes.status, 200);

    const lockedLogin = await req(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: 'viewer-qa@example.test', password: 'ViewerPass!2026Strong' },
    });
    assert.ok(lockedLogin.status === 401 || lockedLogin.status === 403);
  } finally {
    server.close();
  }
});
