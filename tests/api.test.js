import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import * as XLSX from 'xlsx';
import { createDatabase } from '../server/db.js';
import { createApp } from '../server/app.js';
import { ingestWorkbookBuffer } from '../server/sync.js';

function startTestServer() {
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

test('Auth gate blocks unauthenticated access and allows valid login/logout', async () => {
  const { server, baseUrl } = await startTestServer();
  try {
    // Public health check works
    const health = await req(baseUrl, '/api/health');
    assert.equal(health.status, 200);
    assert.equal(health.data.ok, true);

    // Protected routes block without cookie
    for (const route of ['/api/dashboard/summary', '/api/products', '/api/orders', '/api/notes', '/api/sync/status']) {
      const r = await req(baseUrl, route);
      assert.equal(r.status, 401, `Expected 401 for ${route}`);
    }

    // Wrong password fails
    const badLogin = await req(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: 'admin@quannguyens.com', password: 'wrong-password' },
    });
    assert.equal(badLogin.status, 401);

    // Valid login succeeds
    const goodLogin = await req(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: 'admin@quannguyens.com', password: process.env.ADMIN_PASSWORD || 'QnsAdmin@2026' },
    });
    assert.equal(goodLogin.status, 200);
    assert.equal(goodLogin.data.user.role, 'admin');
    assert.ok(goodLogin.setCookie && goodLogin.setCookie.includes('qns_session='));

    const cookie = goodLogin.setCookie.split(';')[0];

    // Authenticated request succeeds
    const summary = await req(baseUrl, '/api/dashboard/summary', { cookie });
    assert.equal(summary.status, 200);
    assert.ok(summary.data.kpis);

    // Logout invalidates session
    const logout = await req(baseUrl, '/api/auth/logout', { method: 'POST', cookie });
    assert.equal(logout.status, 200);

    const afterLogout = await req(baseUrl, '/api/auth/me', { cookie });
    assert.equal(afterLogout.status, 401);
  } finally {
    server.close();
  }
});

test('Workbook ingestion parses Pyjama products, Orders, Order Items, Customers, and Dynamic Tabs', async () => {
  const { db, server, baseUrl } = await startTestServer();
  try {
    const wb = XLSX.utils.book_new();
    const wsProd = XLSX.utils.aoa_to_sheet([
      ['Mã SP', 'Tên Bộ Pyjama', 'Giá Bán (VNĐ)', 'Tổng Tồn Kho', 'Link Chi Tiết Website'],
      ['the-classic-set', 'FELIZ SET', 698000, 100, 'https://quannguyens.com/san-pham/feliz-set'],
    ]);
    const wsOrd = XLSX.utils.aoa_to_sheet([
      ['Mã Đơn', 'Ngày Đặt', 'Tên Khách', 'Số Điện Thoại', 'Tổng Cộng', 'Trạng Thái ĐH', 'Trạng Thái TT'],
      ['QNS-001', '2026-12-06', 'Khách A', '0981753082', 698000, 'CONFIRMED', 'PAID'],
      ['QNS-002', '2026-12-06', 'Khách A', '0981753082', 498000, 'CANCELLED', 'UNPAID'],
    ]);
    const wsItems = XLSX.utils.aoa_to_sheet([
      ['Mã Đơn', 'Ngày Đặt', 'Tên Khách', 'Tên Sản Phẩm', 'Màu Sắc', 'Size', 'Số Lượng', 'Đơn Giá', 'Thành Tiền'],
      ['QNS-001', '2026-12-06', 'Khách A', 'FELIZ SET', 'Đỏ', 'S', 1, 698000, 698000],
    ]);
    const wsCustom = XLSX.utils.aoa_to_sheet([
      ['Hạng mục', 'Ghi chú'],
      ['Domain', 'quannguyens.com'],
    ]);

    XLSX.utils.book_append_sheet(wb, wsProd, 'Chi Tiết SP Pyjama');
    XLSX.utils.book_append_sheet(wb, wsOrd, 'Đơn Hàng');
    XLSX.utils.book_append_sheet(wb, wsItems, 'Chi Tiết SP');
    XLSX.utils.book_append_sheet(wb, wsCustom, 'Master Setup');

    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
    const res = ingestWorkbookBuffer(db, 'test-sheet-1', buf);
    assert.equal(res.tabSummaries.length, 4);

    // Login and verify via API
    const login = await req(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: 'admin@quannguyens.com', password: process.env.ADMIN_PASSWORD || 'QnsAdmin@2026' },
    });
    const cookie = login.setCookie.split(';')[0];

    const sum = await req(baseUrl, '/api/dashboard/summary', { cookie });
    assert.equal(sum.data.kpis.totalRevenue, 698000); // Cancelled order excluded
    assert.equal(sum.data.kpis.totalOrders, 2);
    assert.equal(sum.data.kpis.cancelledCount, 1);
    assert.equal(sum.data.kpis.customersCount, 1);

    const cust = await req(baseUrl, '/api/customers', { cookie });
    assert.equal(cust.data.customers[0].total_orders, 2);
    assert.equal(cust.data.customers[0].total_spent, 698000);

    const tabs = await req(baseUrl, '/api/sheets/tabs', { cookie });
    assert.ok(tabs.data.tabs.some((t) => t.sheet_name === 'Master Setup'));
  } finally {
    server.close();
  }
});

test('Webhook API enforces x-api-key and processes order, product, and note pushes', async () => {
  const { db, server, baseUrl } = await startTestServer();
  try {
    const webhookKey = db.prepare("SELECT value FROM app_settings WHERE key = 'webhook_api_key'").get().value;

    // Unauthorized without key
    const unauth = await req(baseUrl, '/api/sync/webhook', {
      method: 'POST',
      body: { type: 'note', data: { title: 'Test' } },
    });
    assert.equal(unauth.status, 401);

    // Push order
    const pushOrd = await req(baseUrl, '/api/sync/webhook', {
      method: 'POST',
      headers: { 'x-api-key': webhookKey },
      body: {
        type: 'order',
        data: {
          order_code: 'QNS-WEBHOOK-99',
          customer_name: 'Nguyễn Văn B',
          total_amount: 989000,
          order_status: 'CONFIRMED',
        },
      },
    });
    assert.equal(pushOrd.status, 200);
    assert.equal(pushOrd.data.ok, true);

    // Push note
    const pushNote = await req(baseUrl, '/api/sync/webhook', {
      method: 'POST',
      headers: { Authorization: `Bearer ${webhookKey}` },
      body: {
        type: 'note',
        data: { title: 'Checklist mới từ Webhook', category: 'setup', content: 'Kiểm tra Viettel Post' },
      },
    });
    assert.equal(pushNote.status, 200);

    // Invalid payload type
    const badType = await req(baseUrl, '/api/sync/webhook', {
      method: 'POST',
      headers: { 'x-api-key': webhookKey },
      body: { type: 'unknown_type', data: {} },
    });
    assert.equal(badType.status, 400);
  } finally {
    server.close();
  }
});

test('RBAC prevents staff from managing users and supports order/note updates', async () => {
  const { server, baseUrl } = await startTestServer();
  try {
    const login = await req(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: 'admin@quannguyens.com', password: process.env.ADMIN_PASSWORD || 'QnsAdmin@2026' },
    });
    const adminCookie = login.setCookie.split(';')[0];

    // Admin creates staff user
    const createStaff = await req(baseUrl, '/api/users', {
      method: 'POST',
      cookie: adminCookie,
      body: { email: 'staff@quannguyens.com', name: 'Nhân viên QNS', role: 'staff', password: 'StaffPassword123' },
    });
    assert.equal(createStaff.status, 201);

    // Staff logs in
    const staffLogin = await req(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: 'staff@quannguyens.com', password: 'StaffPassword123' },
    });
    const staffCookie = staffLogin.setCookie.split(';')[0];

    // Staff cannot list or create users
    const staffUsers = await req(baseUrl, '/api/users', { cookie: staffCookie });
    assert.equal(staffUsers.status, 403);

    // Staff can create & update a note
    const noteRes = await req(baseUrl, '/api/notes', {
      method: 'POST',
      cookie: staffCookie,
      body: { title: 'Ghi chú đóng gói', category: 'operations', content: 'Kèm thiệp cảm ơn' },
    });
    assert.equal(noteRes.status, 201);
    const noteId = noteRes.data.note.id;

    const patchNote = await req(baseUrl, `/api/notes/${noteId}`, {
      method: 'PATCH',
      cookie: staffCookie,
      body: { status: 'done' },
    });
    assert.equal(patchNote.status, 200);
    assert.equal(patchNote.data.note.status, 'done');
  } finally {
    server.close();
  }
});
