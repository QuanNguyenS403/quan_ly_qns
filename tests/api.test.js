import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import * as XLSX from 'xlsx';
import { createDatabase } from '../server/db.js';
import { createApp } from '../server/app.js';
import { ingestWorkbookBuffer, ingestTabsAoa } from '../server/sync.js';
import { getOrderStatusLabel, getPaymentStatusLabel, getTaskStatusLabel, getPriorityLabel } from '../shared/labels.js';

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

    // Staff cannot regenerate webhook key
    const staffRegen = await req(baseUrl, '/api/sync/regenerate-key', { method: 'POST', cookie: staffCookie });
    assert.equal(staffRegen.status, 403);
  } finally {
    server.close();
  }
});

test('Regression: Vietnamese prices, Excel serial dates, cancelled order items exclusion, slug NFD, customer 404, and key rotation', async () => {
  const { db, server, baseUrl } = await startTestServer();
  try {
    const wb = XLSX.utils.book_new();
    const wsProd = XLSX.utils.aoa_to_sheet([
      ['Mã SP', 'Tên Bộ Pyjama', 'Giá Bán (VNĐ)', 'Tổng Tồn Kho', 'Link Chi Tiết Website'],
      ['p1', 'SET LỤA', '1.200.000 đ', '50', 'https://quannguyens.com/san-pham/set-lua'],
    ]);
    // Excel serial 46362 = 2026-12-06
    const wsOrd = XLSX.utils.aoa_to_sheet([
      ['Mã Đơn', 'Ngày Đặt', 'Tên Khách', 'Số Điện Thoại', 'Tổng Cộng', 'Trạng Thái ĐH', 'Trạng Thái TT'],
      ['QNS-OK', 46362, 'Khách B', '0900000001', '698.000', 'CONFIRMED', 'PAID'],
      ['QNS-CANC', 46362, 'Khách C', '0900000002', '989.000', 'CANCELLED', 'UNPAID'],
    ]);
    const wsItems = XLSX.utils.aoa_to_sheet([
      ['Mã Đơn', 'Ngày Đặt', 'Tên Khách', 'Tên Sản Phẩm', 'Màu Sắc', 'Size', 'Số Lượng', 'Đơn Giá', 'Thành Tiền'],
      ['QNS-OK', 46362, 'Khách B', 'FELIZ SET', 'Đỏ', 'S', 1, '698.000', '698.000'],
      ['QNS-CANC', 46362, 'Khách C', 'BLANCA SET', 'Trắng', 'M', 2, '989.000', '1.978.000'],
    ]);

    XLSX.utils.book_append_sheet(wb, wsProd, 'Chi Tiết SP Pyjama');
    XLSX.utils.book_append_sheet(wb, wsOrd, 'Đơn Hàng');
    XLSX.utils.book_append_sheet(wb, wsItems, 'Chi Tiết SP');
    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
    ingestWorkbookBuffer(db, 'test-sheet-reg', buf);

    const login = await req(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: 'admin@quannguyens.com', password: process.env.ADMIN_PASSWORD || 'QnsAdmin@2026' },
    });
    const cookie = login.setCookie.split(';')[0];

    const prods = await req(baseUrl, '/api/products', { cookie });
    assert.equal(prods.data.products[0].price, 1200000);

    const ords = await req(baseUrl, '/api/orders', { cookie });
    const okOrder = ords.data.orders.find((o) => o.order_code === 'QNS-OK');
    assert.equal(okOrder.order_date, '2026-12-06');
    assert.equal(okOrder.total_amount, 698000);

    // topProducts must exclude QNS-CANC (BLANCA SET)
    const sum = await req(baseUrl, '/api/dashboard/summary', { cookie });
    assert.equal(sum.data.topProducts.length, 1);
    assert.equal(sum.data.topProducts[0].product_name, 'FELIZ SET');

    // Vietnamese product slug generation
    const createdProd = await req(baseUrl, '/api/products', {
      method: 'POST',
      cookie,
      body: { name: 'Bộ Ngủ Lụa Đỏ', price: 550000 },
    });
    assert.equal(createdProd.status, 201);
    assert.equal(createdProd.data.product.id, 'bo-ngu-lua-do');

    // Customer 404 on nonexistent id
    const missingCust = await req(baseUrl, '/api/customers/999999', {
      method: 'PATCH',
      cookie,
      body: { tags: 'VIP' },
    });
    assert.equal(missingCust.status, 404);

    // Regenerate webhook key invalidates old key
    const oldKey = db.prepare("SELECT value FROM app_settings WHERE key = 'webhook_api_key'").get().value;
    const regen = await req(baseUrl, '/api/sync/regenerate-key', { method: 'POST', cookie });
    assert.equal(regen.status, 200);
    assert.notEqual(regen.data.webhookKey, oldKey);

    const oldPush = await req(baseUrl, '/api/sync/webhook', {
      method: 'POST',
      headers: { 'x-api-key': oldKey },
      body: { type: 'note', data: { title: 'Should fail' } },
    });
    assert.equal(oldPush.status, 401);

    const newPush = await req(baseUrl, '/api/sync/webhook', {
      method: 'POST',
      headers: { Authorization: undefined, 'x-api-key': regen.data.webhookKey },
      body: { type: 'note', data: { title: 'Should pass' } },
    });
    assert.equal(newPush.status, 200);
  } finally {
    server.close();
  }
});

test('Sheet 1 multi-section ingestion (telegram_bot_2, Kế Toán, KOL, KOC, Homestay, Form) and /api/master-data', async () => {
  const { db, server, baseUrl } = await startTestServer();
  try {
    const tabs = [
      {
        sheetName: 'Kế Toán',
        aoa: [
          ['Nguyên Vật Liệu', 'Xưởng', 'Đơn vị', 'Số Lượng', 'Đơn Giá', 'Thành Tiền', 'Đã Sử Dụng', 'Tồn Kho', 'Ghi Chú', 'TẤT TOÁN', 'Sản Phẩm (Pyjama)', 'Số Lượng', 'Đơn Giá', 'Tổng'],
          ['Vải nhuyễn', 'Quân', 'Mét', null, '12.500 đ', '4.500.000 đ', '270m', null, null, '35.623.644 đ', 'Galaxia (S)', 60, '93.070 đ', '5.584.209 đ'],
        ],
      },
      {
        sheetName: 'telegram_bot_2',
        aoa: [
          ['🤖 BẢNG TỔNG HỢP', '13:30:13 18/12/2026', 'Thời gian thực', '🟢 Hoạt động tự động'],
          ['Tổng Insight (Khối 7)', 155, 'Insight thực tế', '🔥 Đang hoạt động'],
          ['💡 KHỐI 7: TIẾNG NÓI & INSIGHT KHÁCH HÀNG NỮ'],
          ['Mã ID', 'Phân Loại Insight', 'Chủ Đề Cốt Lõi', 'Nội Dung Câu Hỏi / Băn Khoăn / Nỗi Đau Thực Tế', 'Tâm Lý & Cảm Xúc Khách Hàng', 'Tần Suất Bắt Gặp', 'Nền Tảng Thu Thập', 'Mổ Xẻ Động Cơ Ẩn Sâu', 'Giải Pháp & Hướng Tư Vấn Cho Shop'],
          ['ins_01', '❓ Câu hỏi', 'Chất liệu', 'Có nóng không?', 'E dè', '90%', 'TikTok', 'Sợ phi bóng', 'Tư vấn lụa Satin'],
          ['🏆 KHỐI 8: KHO KỊCH BẢN CHĂM SÓC KHÁCH HÀNG'],
          ['Mã ID', 'Phân Loại Kịch Bản', 'Tình Huống / Bối Cảnh Áp Dụng', 'Câu Nói Kích Hoạt Của Khách', 'Kịch Bản Tư Vấn & Chốt Đơn (Mẫu Copy Gửi Khách)', 'Đòn Bẩy Tâm Lý (Psychological Trigger)', 'Mẹo Chốt Đơn Thực Chiến Cho CSKH'],
          ['scr_01', '⚡ Bẻ gãy từ chối', 'Chê đắt', 'Sao đắt thế?', 'Mẫu tư vấn chuẩn', 'Cost per wear', 'Đồng cảm trước'],
        ],
      },
      {
        sheetName: 'KOL',
        aoa: [
          ['STT', 'Tên Trong Danh Sách', 'Instagram', 'Tiktok', 'Lĩnh Vực / Nội Dung', 'Ghi Chú'],
          [1, 'pmint', 'https://instagram.com/a', 'https://tiktok.com/@a', 'Thời trang', 'KOC'],
        ],
      },
      {
        sheetName: 'KOC',
        aoa: [
          ['STT', 'Tên kênh', 'TikTok ID', 'Link kênh TikTok', 'Followers', 'GMV 28 ngày (FastMoss)', 'Ngành hàng / Sản phẩm chính', 'Ghi chú'],
          [1, 'Thảo Đồ Bộ', '@trinh.thao.02', 'https://tiktok.com/@trinh.thao.02', '58.1K', '664,6Tr ₫', 'Pajamas', 'FastMoss'],
        ],
      },
      {
        sheetName: 'Mẫu Lookbook',
        aoa: [
          ['STT', 'Quản Lý', 'Liên Hệ', 'Chi Phí', 'Sản Phẩm'],
          [1, 'Jen Anh', '', '1.200.000 đ', 'https://drive.google.com/drive/folders/abc'],
        ],
      },
      {
        sheetName: 'Marketing',
        aoa: [
          [null, 'Link'],
          ['Bản Gốc (Linh)', 'https://docs.google.com/spreadsheets/d/orig'],
          ['Bản Chỉnh Sửa (Quân)', 'https://docs.google.com/spreadsheets/d/edit'],
        ],
      },
      {
        sheetName: 'Homestay',
        aoa: [
          ['Tên Homestay', 'Địa Chỉ', 'Số Điện Thoại', 'Chi Phí', 'Link Threads', 'Link Instagram', 'Mô Tả', 'Đã Đi'],
          ['Xình Xịch', 'Hà Nội', '0388881196', '550k/đêm', 'https://threads.net/@x', '', 'Retro', ''],
        ],
      },
      {
        sheetName: 'Trả Job',
        aoa: [
          ['Họ và Tên', 'Loại Sản Phẩm', 'Địa Chỉ', 'Số Điện Thoại', 'Facebook', 'Link Fb', 'Instagram', 'Link ig', 'Tiktok', 'Link Tiktok'],
          ['Le diep', 'Galaxia Set', 'Thanh Hóa', '356820635', 'https://fb.com/lediep', 'https://fb.com/share/r/123', 'https://ig.com/lediep', 'https://ig.com/p/123', '@bichdiep', 'https://tiktok.com/@bichdiep/video/1'],
        ],
      },
      {
        sheetName: 'https://forms.gle/A88SRxTZgwE8PWWD7',
        aoa: [
          ['Dấu thời gian', 'ID Tikotk của bạn', 'Link kênh TikTok của bạn', 'Content của kênh bạn ?', 'Bạn sẽ sử dụng content nào đối với sản phẩm pyjama của QuanNguyenS? ( brief qua ý tưởng content ở mục khác )'],
          [46093.64980324074, '@bichdiep2320004', 'www.tiktok.com/@bichdiep2320004', 'Daily', 'Vlog'],
        ],
      },
    ];

    ingestTabsAoa(db, '1TnpncVKRa66Rjb_IFq_-W5yAWS-Lyvb8sQYBjHQCJec', tabs);
    // Re-ingest to verify idempotent sheet1_sync notes
    ingestTabsAoa(db, '1TnpncVKRa66Rjb_IFq_-W5yAWS-Lyvb8sQYBjHQCJec', tabs);

    const login = await req(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: 'admin@quannguyens.com', password: process.env.ADMIN_PASSWORD || 'QnsAdmin@2026' },
    });
    const cookie = login.setCookie.split(';')[0];

    const master = await req(baseUrl, '/api/master-data', { cookie });
    assert.equal(master.status, 200);
    assert.equal(master.data.accounting.totalSettlement, '35.623.644 đ');
    assert.equal(master.data.accounting.materials.length, 1);
    assert.equal(master.data.accounting.unitCosts.length, 1);
    assert.equal(master.data.bot2.statusBanner, '🟢 Hoạt động tự động');
    assert.equal(master.data.bot2.insights.length, 1);
    assert.equal(master.data.bot2.insights[0]['Giải Pháp & Hướng Tư Vấn Cho Shop'], 'Tư vấn lụa Satin');
    assert.equal(master.data.bot2.scripts.length, 1);
    assert.equal(master.data.bot2.scripts[0]['Mẹo Chốt Đơn Thực Chiến Cho CSKH'], 'Đồng cảm trước');
    assert.equal(master.data.kols.length, 1);
    assert.equal(master.data.kocs.length, 1);
    assert.equal(master.data.kocs[0]['Ghi chú'], 'FastMoss');
    assert.equal(master.data.lookbookModels.length, 1);
    assert.equal(master.data.marketingLinks.length, 2);
    assert.equal(master.data.homestays.length, 1);
    assert.equal(master.data.jobDeliverables.length, 1);
    assert.equal(master.data.jobDeliverables[0]['Facebook'], 'https://fb.com/lediep');
    assert.equal(master.data.jobDeliverables[0]['Link Fb'], 'https://fb.com/share/r/123');
    assert.equal(master.data.sampleRegistrations.length, 1);
    assert.equal(master.data.sampleRegistrations[0]['Content của kênh bạn ?'], 'Daily');
    assert.match(master.data.sampleRegistrations[0]['Dấu thời gian'], /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);

    const notesRes = await req(baseUrl, '/api/notes', { cookie });
    const sheet1Notes = notesRes.data.notes.filter((n) => n.source === 'sheet1_sync');
    assert.equal(sheet1Notes.length, 5);
  } finally {
    server.close();
  }
});

test('Cloudflare proxy headers set and clear Secure session cookie in production and serve robots.txt', async () => {
  const prevEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = 'production';
  const { server, baseUrl } = await startTestServer();
  try {
    const login = await req(baseUrl, '/api/auth/login', {
      method: 'POST',
      headers: { 'X-Forwarded-Proto': 'https' },
      body: { email: 'admin@quannguyens.com', password: process.env.ADMIN_PASSWORD || 'QnsAdmin@2026' },
    });
    assert.equal(login.status, 200);
    assert.ok(login.setCookie, 'Expected Set-Cookie header on login');
    assert.match(login.setCookie, /qns_session=/);
    assert.match(login.setCookie, /HttpOnly/i);
    assert.match(login.setCookie, /SameSite=Lax/i);
    assert.match(login.setCookie, /Secure/i);

    const cookie = login.setCookie.split(';')[0];
    const logout = await req(baseUrl, '/api/auth/logout', {
      method: 'POST',
      cookie,
      headers: { 'X-Forwarded-Proto': 'https' },
    });
    assert.equal(logout.status, 200);
    assert.ok(logout.setCookie, 'Expected Set-Cookie header on logout');
    assert.match(logout.setCookie, /qns_session=;/);
    assert.match(logout.setCookie, /HttpOnly/i);
    assert.match(logout.setCookie, /SameSite=Lax/i);
    assert.match(logout.setCookie, /Secure/i);

    const robotsRes = await fetch(`${baseUrl}/robots.txt`);
    assert.equal(robotsRes.status, 200);
    assert.match(robotsRes.headers.get('content-type') || '', /text\/plain/i);
    const robotsText = await robotsRes.text();
    assert.match(robotsText, /User-agent:\s*\*/);
    assert.match(robotsText, /Disallow:\s*\//);

    // Direct local HTTP in production omits Secure so localhost access still works
    const localLogin = await req(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: 'admin@quannguyens.com', password: process.env.ADMIN_PASSWORD || 'QnsAdmin@2026' },
    });
    assert.equal(localLogin.status, 200);
    assert.ok(localLogin.setCookie);
    assert.doesNotMatch(localLogin.setCookie, /;\s*Secure/i);
  } finally {
    process.env.NODE_ENV = prevEnv;
    server.close();
  }
});

test('Stage 1: Server-side pagination, filtering, search, customer profile, and Vietnamese labels', async () => {
  const { db, server, baseUrl } = await startTestServer();
  try {
    const wb = XLSX.utils.book_new();
    const wsProd = XLSX.utils.aoa_to_sheet([
      ['Mã SP', 'Tên Bộ Pyjama', 'Giá Bán (VNĐ)', 'Tổng Tồn Kho', 'Link Chi Tiết Website'],
      ['feliz-set', 'FELIZ SET', 698000, 100, 'https://quannguyens.com/san-pham/feliz-set'],
      ['galaxia-set', 'GALAXIA SET', 498000, 100, 'https://quannguyens.com/san-pham/galaxia-set'],
    ]);
    const wsOrd = XLSX.utils.aoa_to_sheet([
      ['Mã Đơn', 'Ngày Đặt', 'Tên Khách', 'Số Điện Thoại', 'Tổng Cộng', 'Trạng Thái ĐH', 'Trạng Thái TT'],
      ['QNS-101', '2026-12-01', 'Nguyễn A', '0901111111', 698000, 'CONFIRMED', 'PAID'],
      ['QNS-102', '2026-12-02', 'Nguyễn B', '0902222222', 498000, 'PROCESSING', 'AWAITING_PAYMENT'],
      ['QNS-103', '2026-12-03', 'Nguyễn A', '0901111111', 989000, 'DELIVERED', 'PAID'],
    ]);
    XLSX.utils.book_append_sheet(wb, wsProd, 'Chi Tiết SP Pyjama');
    XLSX.utils.book_append_sheet(wb, wsOrd, 'Đơn Hàng');
    ingestWorkbookBuffer(db, 'test-s1', XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }));

    // Unauthenticated access to new routes must be blocked
    assert.equal((await req(baseUrl, '/api/search?q=QNS')).status, 401);
    assert.equal((await req(baseUrl, '/api/meta/sync-brief')).status, 401);

    const login = await req(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: 'admin@quannguyens.com', password: process.env.ADMIN_PASSWORD || 'QnsAdmin@2026' },
    });
    const cookie = login.setCookie.split(';')[0];

    // Paginated orders
    const page1 = await req(baseUrl, '/api/orders?page=1&pageSize=2&sortBy=order_date&sortDir=desc', { cookie });
    assert.equal(page1.status, 200);
    assert.equal(page1.data.orders.length, 2);
    assert.equal(page1.data.pagination.total, 3);
    assert.equal(page1.data.pagination.totalPages, 2);
    assert.equal(page1.data.orders[0].order_code, 'QNS-103');

    // Filter orders by paymentStatus
    const awaiting = await req(baseUrl, '/api/orders?paymentStatus=AWAITING_PAYMENT', { cookie });
    assert.equal(awaiting.data.orders.length, 1);
    assert.equal(awaiting.data.orders[0].order_code, 'QNS-102');

    // Customer profile includes all customer orders
    const custList = await req(baseUrl, '/api/customers?repeatOnly=1', { cookie });
    assert.equal(custList.data.customers.length, 1);
    const custDetail = await req(baseUrl, `/api/customers/${custList.data.customers[0].id}`, { cookie });
    assert.equal(custDetail.status, 200);
    assert.equal(custDetail.data.orders.length, 2);

    // Global search finds orders, customers, products
    const searchRes = await req(baseUrl, '/api/search?q=FELIZ', { cookie });
    assert.equal(searchRes.status, 200);
    assert.equal(searchRes.data.products.length, 1);

    // Sync brief hides secrets
    const brief = await req(baseUrl, '/api/meta/sync-brief', { cookie });
    assert.equal(brief.status, 200);
    assert.equal(brief.data.webhookKey, undefined);

    // Labels check
    assert.equal(getOrderStatusLabel('CONFIRMED'), 'Đã xác nhận');
    assert.equal(getPaymentStatusLabel('AWAITING_PAYMENT'), 'Chờ thanh toán');
    assert.equal(getTaskStatusLabel('todo'), 'Cần làm');
    assert.equal(getPriorityLabel('high'), 'Cao');
  } finally {
    server.close();
  }
});
