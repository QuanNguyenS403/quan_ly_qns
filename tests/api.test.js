import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import * as XLSX from 'xlsx';
import { DatabaseSync } from 'node:sqlite';
import { createDatabase } from '../server/db.js';
import { createApp } from '../server/app.js';
import { ingestWorkbookBuffer, ingestTabsAoa, syncGoogleSheetSource } from '../server/sync.js';
import {
  parseServiceAccountJson,
  createServiceAccountJwtAssertion,
  clearServiceAccountTokenCache,
  saveServiceAccountCredentialsFile,
  deleteServiceAccountCredentialsFile,
} from '../server/googleSheetsAuth.js';
import { getOrderStatusLabel, getPaymentStatusLabel, getTaskStatusLabel, getPriorityLabel } from '../shared/labels.js';

const TEST_ADMIN_EMAIL = 'admin-ci@example.test';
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
      body: { email: TEST_ADMIN_EMAIL, password: 'wrong-password' },
    });
    assert.equal(badLogin.status, 401);

    // Valid login succeeds
    const goodLogin = await req(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: TEST_ADMIN_EMAIL, password: TEST_ADMIN_PASSWORD },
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
      body: { email: TEST_ADMIN_EMAIL, password: TEST_ADMIN_PASSWORD },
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
  const { server, baseUrl } = await startTestServer();
  try {
    const login = await req(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: TEST_ADMIN_EMAIL, password: TEST_ADMIN_PASSWORD },
    });
    const adminCookie = login.setCookie.split(';')[0];
    const keyRes = await req(baseUrl, '/api/api-keys', {
      method: 'POST',
      cookie: adminCookie,
      body: { name: 'Test Apps Script Key', system_name: 'apps_script' },
    });
    assert.equal(keyRes.status, 201);
    const webhookKey = keyRes.data.rawKey;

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
      body: { email: TEST_ADMIN_EMAIL, password: TEST_ADMIN_PASSWORD },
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
      body: { email: TEST_ADMIN_EMAIL, password: TEST_ADMIN_PASSWORD },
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
    const createKey = await req(baseUrl, '/api/api-keys', {
      method: 'POST',
      cookie,
      body: { name: 'Initial Apps Script Key', system_name: 'apps_script' },
    });
    const oldKey = createKey.data.rawKey;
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
      body: { email: TEST_ADMIN_EMAIL, password: TEST_ADMIN_PASSWORD },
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
    assert.equal(sheet1Notes.length, 0); // R5: no duplicate sheet1_sync notes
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
      body: { email: TEST_ADMIN_EMAIL, password: TEST_ADMIN_PASSWORD },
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
      body: { email: TEST_ADMIN_EMAIL, password: TEST_ADMIN_PASSWORD },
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
      body: { email: TEST_ADMIN_EMAIL, password: TEST_ADMIN_PASSWORD },
    });
    const cookie = login.setCookie.split(';')[0];

    // Paginated orders
    const page1 = await req(baseUrl, '/api/orders?page=1&pageSize=2&sortBy=order_date&sortDir=desc', { cookie });
    assert.equal(page1.status, 200);
    assert.equal(page1.data.orders.length, 2);
    assert.equal(page1.data.pagination.total, 3);
    assert.equal(page1.data.pagination.totalPages, 2);
    assert.equal(page1.data.orders[0].order_code, 'QNS-103');

    // Filter orders by paymentStatus and facets endpoint
    const facetsRes = await req(baseUrl, '/api/orders/facets', { cookie });
    assert.equal(facetsRes.status, 200);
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

test('Stage 2: Migration creates backup, backfills normalized tables from legacy dynamic_sheet_tabs, and is idempotent', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qns-mig-'));
  const dbFile = path.join(tmpDir, 'test-legacy.db');
  try {
    // Simulate a legacy DB before schema_migrations existed
    const legacy = new DatabaseSync(dbFile);
    legacy.exec(`
      CREATE TABLE users (id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT UNIQUE NOT NULL, name TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'staff', password_hash TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')), last_login_at TEXT);
      CREATE TABLE sessions (token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL, expires_at TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')));
      CREATE TABLE products (id TEXT PRIMARY KEY, slug TEXT, name TEXT NOT NULL, subtitle TEXT, collection TEXT, price REAL DEFAULT 0, original_price REAL, discount_percent REAL DEFAULT 0, color_pattern TEXT, sizes TEXT, stock_detail TEXT, total_stock INTEGER DEFAULT 0, fabric TEXT, gsm_standard TEXT, feng_shui TEXT, rating REAL DEFAULT 5.0, review_count INTEGER DEFAULT 0, website_url TEXT, status TEXT NOT NULL DEFAULT 'active', source TEXT NOT NULL DEFAULT 'sheet', updated_at TEXT NOT NULL DEFAULT (datetime('now')));
      CREATE TABLE orders (order_code TEXT PRIMARY KEY, order_date TEXT, order_time TEXT, customer_name TEXT, phone TEXT, email TEXT, address TEXT, ward TEXT, district TEXT, province TEXT, full_address TEXT, products_summary TEXT, variants_summary TEXT, quantities_summary TEXT, subtotal REAL DEFAULT 0, shipping_fee REAL DEFAULT 0, discount_amount REAL DEFAULT 0, voucher_code TEXT, total_amount REAL DEFAULT 0, payment_method TEXT, payment_status TEXT, notes TEXT, order_status TEXT, source TEXT, tracking_code TEXT, carrier TEXT, updated_at TEXT NOT NULL DEFAULT (datetime('now')));
      CREATE TABLE order_items (id INTEGER PRIMARY KEY AUTOINCREMENT, order_code TEXT NOT NULL, order_date TEXT, customer_name TEXT, product_name TEXT, color TEXT, size TEXT, quantity INTEGER DEFAULT 1, unit_price REAL DEFAULT 0, line_total REAL DEFAULT 0);
      CREATE TABLE customers (id INTEGER PRIMARY KEY AUTOINCREMENT, customer_key TEXT UNIQUE NOT NULL, name TEXT, phone TEXT, email TEXT, province TEXT, full_address TEXT, total_orders INTEGER DEFAULT 0, total_spent REAL DEFAULT 0, last_order_date TEXT, tags TEXT DEFAULT '', notes TEXT DEFAULT '', updated_at TEXT NOT NULL DEFAULT (datetime('now')));
      CREATE TABLE notes_items (id INTEGER PRIMARY KEY AUTOINCREMENT, category TEXT NOT NULL DEFAULT 'general', title TEXT NOT NULL, content TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'reference', priority TEXT NOT NULL DEFAULT 'medium', tags TEXT DEFAULT '', source TEXT DEFAULT 'manual', created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')));
      CREATE TABLE sheet_sources (id INTEGER PRIMARY KEY AUTOINCREMENT, spreadsheet_id TEXT UNIQUE NOT NULL, name TEXT NOT NULL, url TEXT NOT NULL, auth_mode TEXT NOT NULL DEFAULT 'public_export', last_synced_at TEXT, last_status TEXT NOT NULL DEFAULT 'pending', last_message TEXT DEFAULT '', row_count INTEGER DEFAULT 0, auto_sync_enabled INTEGER NOT NULL DEFAULT 1);
      CREATE TABLE dynamic_sheet_tabs (id INTEGER PRIMARY KEY AUTOINCREMENT, spreadsheet_id TEXT NOT NULL, sheet_name TEXT NOT NULL, headers_json TEXT NOT NULL, rows_json TEXT NOT NULL, row_count INTEGER DEFAULT 0, synced_at TEXT NOT NULL DEFAULT (datetime('now')), UNIQUE(spreadsheet_id, sheet_name));
      CREATE TABLE sync_logs (id INTEGER PRIMARY KEY AUTOINCREMENT, source_type TEXT NOT NULL, target TEXT NOT NULL, status TEXT NOT NULL, details TEXT, records_affected INTEGER DEFAULT 0, created_at TEXT NOT NULL DEFAULT (datetime('now')));
      CREATE TABLE app_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT (datetime('now')));
    `);
    legacy.prepare("INSERT INTO products (id, slug, name, price, stock_detail, total_stock) VALUES ('the-classic-set', 'feliz-set', 'FELIZ SET', 698000, 'Đỏ (Size S): 50 | Đỏ (Size M): 50', 100)").run();
    legacy.prepare("INSERT INTO customers (customer_key, name, phone) VALUES ('0901234567', 'Khách Test', '0901234567')").run();
    legacy.prepare("INSERT INTO orders (order_code, order_date, customer_name, phone, voucher_code, total_amount, payment_status, order_status) VALUES ('QNS-MIG-1', '2026-12-10', 'Khách Test', '0901234567', 'QNS10', 628200, 'PAID', 'CONFIRMED')").run();
    legacy.prepare("INSERT INTO order_items (order_code, product_name, color, size, quantity, unit_price, line_total) VALUES ('QNS-MIG-1', 'FELIZ SET', 'Đỏ', 'S', 1, 698000, 698000)").run();
    legacy.prepare("INSERT INTO notes_items (category, title, content, source) VALUES ('operations', 'Old sync note', 'Duplicate', 'sheet1_sync')").run();
    legacy.prepare("INSERT INTO app_settings (key, value) VALUES ('webhook_api_key', 'qns_legacy_key_for_migration_test')").run();
    legacy.prepare("INSERT INTO dynamic_sheet_tabs (spreadsheet_id, sheet_name, headers_json, rows_json, row_count) VALUES (?, ?, ?, ?, ?)").run(
      'sheet-1',
      'Kế Toán',
      JSON.stringify(['Nguyên Vật Liệu', 'Xưởng', 'Đơn vị', 'Thành Tiền', 'TẤT TOÁN', 'Sản Phẩm (Pyjama)', 'Số Lượng', 'Đơn Giá', 'Tổng']),
      JSON.stringify([{ 'Nguyên Vật Liệu': 'Vải', 'Xưởng': 'Vinh', 'Đơn vị': 'Mét', 'Thành Tiền': '2.091.000 đ', 'TẤT TOÁN': '10.000.000 đ', 'Sản Phẩm (Pyjama)': 'Feliz (S)', 'Số Lượng': 50, 'Đơn Giá': '77.907 đ', 'Tổng': '3.895.350 đ' }]),
      1
    );
    legacy.close();

    const db1 = createDatabase(dbFile);
    const backupFiles = fs.readdirSync(path.join(tmpDir, 'backups'));
    assert.ok(backupFiles.length >= 1, 'Expected pre-migration DB backup');
    assert.equal(db1.prepare("SELECT COUNT(*) AS c FROM notes_items WHERE source = 'sheet1_sync'").get().c, 0);
    assert.equal(db1.prepare('SELECT COUNT(*) AS c FROM cost_items').get().c, 1);
    assert.equal(db1.prepare('SELECT COUNT(*) AS c FROM product_costs').get().c, 1);
    assert.equal(db1.prepare('SELECT COUNT(*) AS c FROM product_variants').get().c, 2);
    const orderRow = db1.prepare("SELECT customer_id FROM orders WHERE order_code = 'QNS-MIG-1'").get();
    assert.ok(orderRow.customer_id > 0);
    const itemRow = db1.prepare("SELECT product_id, variant_id FROM order_items WHERE order_code = 'QNS-MIG-1'").get();
    assert.equal(itemRow.product_id, 'the-classic-set');
    assert.ok(itemRow.variant_id > 0);
    const pm = db1.prepare("SELECT * FROM v_product_metrics WHERE product_id = 'the-classic-set'").get();
    assert.equal(pm.sold_qty, 1);
    assert.equal(pm.unit_cost, 77907);
    assert.equal(pm.gross_profit, 698000 - 77907);
    db1.close();

    // Idempotent second run
    const db2 = createDatabase(dbFile);
    assert.equal(db2.prepare('SELECT COUNT(*) AS c FROM cost_items').get().c, 1);
    assert.equal(db2.prepare('SELECT COUNT(*) AS c FROM product_variants').get().c, 2);
    db2.close();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Stage 3: Coverage report, Kế Toán column index fix, Sheet-wins conflict logging, webhook 11 types & idempotency, PAID revenue', async () => {
  const { db, server, baseUrl } = await startTestServer();
  try {
    // 1. Ingest Kế Toán with duplicate Số Lượng / Đơn Giá columns & an unknown tab
    const res1 = ingestTabsAoa(db, 's1', [
      {
        sheetName: 'Kế Toán',
        aoa: [
          ['Nguyên Vật Liệu', 'Xưởng', 'Đơn vị', 'Số Lượng', 'Đơn Giá', 'Thành Tiền', 'Đã Sử Dụng', 'Tồn Kho', 'Ghi Chú', 'TẤT TOÁN', 'Sản Phẩm (Pyjama)', 'Số Lượng', 'Đơn Giá', 'Tổng'],
          ['Vải nhuyễn', 'Quân', 'Mét', 360, '12.500 đ', '4.500.000 đ', '270m', null, null, '35.623.644 đ', 'Galaxia (S)', 60, '93.070 đ', '5.584.209 đ'],
        ],
      },
      {
        sheetName: 'Tab Lạ Mới',
        aoa: [['Cột Mới'], ['Giá trị 1']],
      },
      {
        sheetName: 'Đơn Hàng',
        aoa: [
          ['Mã Đơn', 'Ngày Đặt', 'Tên Khách', 'Số Điện Thoại', 'Tổng Cộng', 'Trạng Thái ĐH', 'Trạng Thái TT'],
          ['QNS-S3-1', '2026-12-10', 'Khách PAID', '0909111222', 698000, 'CONFIRMED', 'PAID'],
          ['QNS-S3-2', '2026-12-10', 'Khách COD', '0909333444', 498000, 'CONFIRMED', 'UNPAID'],
        ],
      },
    ]);
    assert.equal(res1.status, 'success');
    assert.ok(res1.coverage.unmappedTabs.includes('Tab Lạ Mới'));

    // Verify Kế Toán NVL kept 360 & 12500 while product_costs got 60 & 93070
    const ci = db.prepare("SELECT quantity, unit_price FROM cost_items WHERE name = 'Vải nhuyễn'").get();
    assert.equal(ci.quantity, 360);
    assert.equal(ci.unit_price, 12500);
    const pc = db.prepare("SELECT batch_qty, unit_cost FROM product_costs WHERE variant_label = 'Galaxia (S)'").get();
    assert.equal(pc.batch_qty, 60);
    assert.equal(pc.unit_cost, 93070);

    // 2. Missing required column triggers 'partial'
    const partialRes = ingestTabsAoa(db, 's2', [
      {
        sheetName: 'Đơn Hàng',
        aoa: [['Tên Khách'], ['Thiếu Mã Đơn']],
      },
    ]);
    assert.equal(partialRes.status, 'partial');
    assert.equal(partialRes.coverage.missingRequiredColumns.length, 1);

    // 3. Login as admin and check PAID vs expected revenue
    const login = await req(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: TEST_ADMIN_EMAIL, password: TEST_ADMIN_PASSWORD },
    });
    const adminCookie = login.setCookie.split(';')[0];

    const sum = await req(baseUrl, '/api/dashboard/summary', { cookie: adminCookie });
    assert.equal(sum.data.kpis.paidRevenue, 698000);
    assert.equal(sum.data.kpis.expectedRevenue, 498000);
    assert.equal(sum.data.kpis.totalRevenue, 698000);

    // 4. Sheet-wins conflict rule: edit order on dashboard, then re-sync Sheet -> Sheet wins & conflict logged
    await req(baseUrl, '/api/orders/QNS-S3-2', {
      method: 'PATCH',
      cookie: adminCookie,
      body: { order_status: 'SHIPPED', notes: 'Sửa thử' },
    });
    const resSync2 = ingestTabsAoa(db, 's1', [
      {
        sheetName: 'Đơn Hàng',
        aoa: [
          ['Mã Đơn', 'Ngày Đặt', 'Tên Khách', 'Số Điện Thoại', 'Tổng Cộng', 'Trạng Thái ĐH', 'Trạng Thái TT'],
          ['QNS-S3-2', '2026-12-10', 'Khách COD', '0909333444', 498000, 'CONFIRMED', 'UNPAID'],
        ],
      },
    ]);
    assert.equal(resSync2.conflictCount, 1);
    const afterSyncOrder = db.prepare("SELECT order_status FROM orders WHERE order_code = 'QNS-S3-2'").get();
    assert.equal(afterSyncOrder.order_status, 'CONFIRMED');

    // 5. Hashed API keys + Idempotency-Key + extended webhook types
    const keyCreate = await req(baseUrl, '/api/api-keys', {
      method: 'POST',
      cookie: adminCookie,
      body: { name: 'Website Push', system_name: 'website' },
    });
    assert.equal(keyCreate.status, 201);
    const rawKey = keyCreate.data.rawKey;

    // Raw key must NOT be stored plaintext in api_keys or app_settings
    const storedKeyRow = db.prepare('SELECT key_hash FROM api_keys WHERE id = ?').get(keyCreate.data.key.id);
    assert.notEqual(storedKeyRow.key_hash, rawKey);
    assert.equal(db.prepare("SELECT * FROM app_settings WHERE key = 'webhook_api_key'").get(), undefined);

    const idemPayload = {
      type: 'task',
      data: { title: 'Việc từ webhook', status: 'todo', priority: 'high' },
    };
    const wh1 = await req(baseUrl, '/api/sync/webhook', {
      method: 'POST',
      headers: { 'x-api-key': rawKey, 'Idempotency-Key': 'req-123' },
      body: idemPayload,
    });
    assert.equal(wh1.status, 200);
    assert.equal(wh1.data.idempotentReplay, undefined);

    const wh2 = await req(baseUrl, '/api/sync/webhook', {
      method: 'POST',
      headers: { 'x-api-key': rawKey, 'Idempotency-Key': 'req-123' },
      body: idemPayload,
    });
    assert.equal(wh2.status, 200);
    assert.equal(wh2.data.idempotentReplay, true);
    assert.equal(db.prepare("SELECT COUNT(*) AS c FROM tasks WHERE title = 'Việc từ webhook'").get().c, 1);

    for (const [type, data] of [
      ['order_items', { order_code: 'QNS-S3-1', product_name: 'FELIZ SET', color: 'Đỏ', size: 'S', quantity: 1, unit_price: 698000, line_total: 698000 }],
      ['customer', { name: 'Khách Webhook', phone: '0912345678', tags: 'VIP' }],
      ['creator', { name: 'KOC Test', tiktok_id: '@koctest', creator_type: 'KOC' }],
      ['cost_item', { name: 'Vải test', total_amount: 100000 }],
      ['cskh_script', { external_key: 'scr_wh_1', script_template: 'Chào chị ạ' }],
      ['cskh_insight', { external_key: 'ins_wh_1', pain_point: 'Sợ nóng' }],
      ['content_item', { channel: 'tiktok', title: 'Video mùa đông', caption: 'Caption mẫu' }],
    ]) {
      const r = await req(baseUrl, '/api/sync/webhook', {
        method: 'POST',
        headers: { 'x-api-key': rawKey },
        body: { type, data },
      });
      assert.equal(r.status, 200, `Expected 200 for webhook type=${type}`);
    }

    // Revoking key blocks subsequent calls
    await req(baseUrl, `/api/api-keys/${keyCreate.data.key.id}/revoke`, { method: 'POST', cookie: adminCookie });
    const afterRevoke = await req(baseUrl, '/api/sync/webhook', {
      method: 'POST',
      headers: { 'x-api-key': rawKey },
      body: { type: 'note', data: { title: 'Blocked' } },
    });
    assert.equal(afterRevoke.status, 401);

    // 6. Staff cannot access /api/sync/status or /api/sheets/tabs
    await req(baseUrl, '/api/users', {
      method: 'POST',
      cookie: adminCookie,
      body: { email: 'staff-s3@quannguyens.com', name: 'Staff S3', role: 'staff', password: 'StaffPassword123' },
    });
    const staffLogin = await req(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: 'staff-s3@quannguyens.com', password: 'StaffPassword123' },
    });
    const staffCookie = staffLogin.setCookie.split(';')[0];
    assert.equal((await req(baseUrl, '/api/sync/status', { cookie: staffCookie })).status, 403);
    assert.equal((await req(baseUrl, '/api/sheets/tabs', { cookie: staffCookie })).status, 403);
  } finally {
    server.close();
  }
});

test('Stage 4: All 8 module groups APIs, cross-entity links, and viewer read-only enforcement', async () => {
  const { db, server, baseUrl } = await startTestServer();
  try {
    ingestTabsAoa(db, 's1', [
      {
        sheetName: 'KOL',
        aoa: [['STT', 'Tên Trong Danh Sách', 'Tiktok', 'Lĩnh Vực / Nội Dung'], [1, 'KOL Test', 'https://tiktok.com/@koltest', 'Thời trang']],
      },
      {
        sheetName: 'Trả Job',
        aoa: [['Họ và Tên', 'Loại Sản Phẩm', 'Tiktok', 'Link Tiktok'], ['KOL Test', 'FELIZ SET', '@koltest', 'https://tiktok.com/@koltest/video/1']],
      },
      {
        sheetName: 'Homestay',
        aoa: [['Tên Homestay', 'Địa Chỉ', 'Chi Phí'], ['Studio A', 'Ba Đình, Hà Nội', '500k']],
      },
    ]);

    const login = await req(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: TEST_ADMIN_EMAIL, password: TEST_ADMIN_PASSWORD },
    });
    const adminCookie = login.setCookie.split(';')[0];

    // Check vouchers, costs, creators, studios, brand, content, projects, tasks
    assert.equal((await req(baseUrl, '/api/vouchers', { cookie: adminCookie })).data.vouchers[0].code, 'QNS10');
    assert.equal((await req(baseUrl, '/api/studios', { cookie: adminCookie })).data.studios.length, 1);
    assert.ok((await req(baseUrl, '/api/brand', { cookie: adminCookie })).data.items.length >= 4);
    const projectsCheck = (await req(baseUrl, '/api/projects', { cookie: adminCookie })).data.projects;
    assert.ok(projectsCheck.length >= 3);
    assert.equal(projectsCheck.some((p) => /shopify/i.test(`${p.slug} ${p.name} ${p.category}`)), false);

    // Creator profile joins jobs
    const crList = await req(baseUrl, '/api/creators?type=KOL', { cookie: adminCookie });
    assert.equal(crList.data.creators.length, 1);
    const crDetail = await req(baseUrl, `/api/creators/${crList.data.creators[0].id}`, { cookie: adminCookie });
    assert.equal(crDetail.data.jobs.length, 1);

    // Project push-task creates checklist task
    const projs = await req(baseUrl, '/api/projects', { cookie: adminCookie });
    const pushRes = await req(baseUrl, `/api/projects/${projs.data.projects[0].id}/push-task`, { method: 'POST', cookie: adminCookie, body: {} });
    assert.equal(pushRes.status, 201);
    const taskList = await req(baseUrl, '/api/tasks', { cookie: adminCookie });
    assert.equal(taskList.status, 200);
    assert.ok(taskList.data.tasks.some((t) => t.id === pushRes.data.task.id));

    // Content item linked to product
    const contentRes = await req(baseUrl, '/api/content-items', {
      method: 'POST',
      cookie: adminCookie,
      body: { channel: 'instagram', title: 'Lookbook Feliz', caption: 'Caption mẫu' },
    });
    assert.equal(contentRes.status, 201);

    // Viewer role cannot mutate business data
    await req(baseUrl, '/api/users', {
      method: 'POST',
      cookie: adminCookie,
      body: { email: 'viewer@quannguyens.com', name: 'Viewer', role: 'viewer', password: 'ViewerPassword123' },
    });
    const vLogin = await req(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: 'viewer@quannguyens.com', password: 'ViewerPassword123' },
    });
    const viewerCookie = vLogin.setCookie.split(';')[0];

    assert.equal((await req(baseUrl, '/api/vouchers', { cookie: viewerCookie })).status, 200);
    assert.equal((await req(baseUrl, '/api/tasks', { method: 'POST', cookie: viewerCookie, body: { title: 'Blocked' } })).status, 403);
    assert.equal((await req(baseUrl, '/api/content-items', { method: 'POST', cookie: viewerCookie, body: { title: 'Blocked' } })).status, 403);
    assert.equal((await req(baseUrl, '/api/audit-logs', { cookie: viewerCookie })).status, 403);
    assert.equal((await req(baseUrl, '/api/audit-logs', { cookie: adminCookie })).status, 200);
  } finally {
    server.close();
  }
});

test('Stage 5: Security hardening - missing env refuses init, login rate limit, session invalidation, CSRF, body limit, route scan', async () => {
  // 1. Refuses to initialize empty DB without ADMIN_EMAIL / ADMIN_PASSWORD >= 10 chars
  const prevEmail = process.env.ADMIN_EMAIL;
  const prevPass = process.env.ADMIN_PASSWORD;
  try {
    delete process.env.ADMIN_EMAIL;
    delete process.env.ADMIN_PASSWORD;
    assert.throws(() => createDatabase(':memory:'), /ADMIN_EMAIL/);

    process.env.ADMIN_EMAIL = 'short@example.test';
    process.env.ADMIN_PASSWORD = 'short';
    assert.throws(() => createDatabase(':memory:'), /10 ký tự/);
  } finally {
    process.env.ADMIN_EMAIL = prevEmail;
    process.env.ADMIN_PASSWORD = prevPass;
  }

  const { server, baseUrl } = await startTestServer();
  try {
    // 2. Scan ALL protected routes when unauthenticated -> 401
    const protectedGetRoutes = [
      '/api/dashboard/summary',
      '/api/meta/sync-brief',
      '/api/search?q=test',
      '/api/products',
      '/api/orders',
      '/api/orders/facets',
      '/api/customers',
      '/api/vouchers',
      '/api/costs',
      '/api/creators',
      '/api/creators/sample-requests',
      '/api/creators/jobs',
      '/api/lookbook/models',
      '/api/studios',
      '/api/marketing-docs',
      '/api/cskh/scripts',
      '/api/cskh/insights',
      '/api/brand',
      '/api/content-items',
      '/api/projects',
      '/api/tasks',
      '/api/notes',
      '/api/users',
      '/api/api-keys',
      '/api/sync/status',
      '/api/sheets/tabs',
      '/api/audit-logs',
      '/api/settings',
    ];
    for (const r of protectedGetRoutes) {
      const res = await req(baseUrl, r);
      assert.equal(res.status, 401, `Expected 401 for unauthenticated GET ${r}`);
    }

    // 3. Login rate limiting after 5 failed attempts
    for (let i = 0; i < 5; i++) {
      const bad = await req(baseUrl, '/api/auth/login', {
        method: 'POST',
        body: { email: TEST_ADMIN_EMAIL, password: 'WrongPassword123' },
      });
      assert.equal(bad.status, 401);
    }
    const locked = await req(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: TEST_ADMIN_EMAIL, password: TEST_ADMIN_PASSWORD },
    });
    assert.equal(locked.status, 429);

    // Login with another email still works
    const loginAdmin = await req(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: TEST_ADMIN_EMAIL, password: TEST_ADMIN_PASSWORD },
      headers: { 'X-Forwarded-For': '10.0.0.99' },
    });
    // Wait: test server has trust proxy 1, X-Forwarded-For changes req.ip -> bypasses IP bucket for test isolation
    assert.equal(loginAdmin.status, 200);
    const cookieDevice1 = loginAdmin.setCookie.split(';')[0];

    const loginDevice2 = await req(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: TEST_ADMIN_EMAIL, password: TEST_ADMIN_PASSWORD },
      headers: { 'X-Forwarded-For': '10.0.0.100' },
    });
    const cookieDevice2 = loginDevice2.setCookie.split(';')[0];

    // 4. Changing password requires >= 10 chars and logs out other devices
    const weakPw = await req(baseUrl, '/api/auth/change-password', {
      method: 'POST',
      cookie: cookieDevice1,
      body: { currentPassword: TEST_ADMIN_PASSWORD, newPassword: '123456' },
    });
    assert.equal(weakPw.status, 400);

    const strongPw = await req(baseUrl, '/api/auth/change-password', {
      method: 'POST',
      cookie: cookieDevice1,
      body: { currentPassword: TEST_ADMIN_PASSWORD, newPassword: 'NewStrongPassword!2026' },
    });
    assert.equal(strongPw.status, 200);

    // Device 1 still valid; Device 2 logged out
    assert.equal((await req(baseUrl, '/api/auth/me', { cookie: cookieDevice1 })).status, 200);
    assert.equal((await req(baseUrl, '/api/auth/me', { cookie: cookieDevice2 })).status, 401);

    // 5. CSRF Origin check blocks foreign Origin on mutating requests
    const csrfBlocked = await req(baseUrl, '/api/tasks', {
      method: 'POST',
      cookie: cookieDevice1,
      headers: { Origin: 'https://evil.example.com' },
      body: { title: 'CSRF attempt' },
    });
    assert.equal(csrfBlocked.status, 403);

    // 6. Staff cannot delete products
    await req(baseUrl, '/api/users', {
      method: 'POST',
      cookie: cookieDevice1,
      body: { email: 'staff-sec@example.test', name: 'Staff Sec', role: 'staff', password: 'StaffStrongPassword123' },
    });
    const staffLogin = await req(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: 'staff-sec@example.test', password: 'StaffStrongPassword123' },
    });
    const staffCookie = staffLogin.setCookie.split(';')[0];
    const staffDeleteProd = await req(baseUrl, '/api/products/any-id', {
      method: 'DELETE',
      cookie: staffCookie,
    });
    assert.equal(staffDeleteProd.status, 403);

    // 7. Helmet headers present
    const healthRaw = await fetch(`${baseUrl}/api/health`);
    assert.ok(healthRaw.headers.get('x-content-type-options'));
    assert.ok(healthRaw.headers.get('content-security-policy'));
  } finally {
    server.close();
  }
});

test('Google Service Account API v4: RS256 JWT, private sheet sync, 403 guidance, admin config API & trigger_sync webhook', async () => {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });

  const sampleSaJson = JSON.stringify({
    type: 'service_account',
    project_id: 'qns-private-sheets-test',
    private_key_id: 'key-id-123',
    private_key: privateKey,
    client_email: 'qns-sync@qns-private-sheets-test.iam.gserviceaccount.com',
    client_id: '1234567890',
    token_uri: 'https://oauth2.googleapis.com/token',
  });

  // 1. Parse + RS256 JWT signature verification
  const parsed = parseServiceAccountJson(sampleSaJson);
  assert.equal(parsed.client_email, 'qns-sync@qns-private-sheets-test.iam.gserviceaccount.com');
  const jwt = createServiceAccountJwtAssertion(parsed);
  const parts = jwt.split('.');
  assert.equal(parts.length, 3);
  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${parts[0]}.${parts[1]}`);
  assert.equal(verifier.verify(publicKey, parts[2], 'base64url'), true);

  // 2. Sync private sheet via mocked Google Sheets API v4
  clearServiceAccountTokenCache();
  const db = createDatabase(':memory:');
  const fakeFetch = async (url, init = {}) => {
    if (String(url).startsWith('https://oauth2.googleapis.com/token')) {
      return new Response(JSON.stringify({ access_token: 'mock-sa-token-1', expires_in: 3600 }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (String(url).includes('/v4/spreadsheets/1nHKbTYU2woXvBaf5m5B7w4N4DO7MLACp0gyb32BQyPg')) {
      assert.equal(init.headers?.Authorization, 'Bearer mock-sa-token-1');
      return new Response(
        JSON.stringify({
          properties: { title: 'QNS Operations' },
          sheets: [
            {
              properties: { title: 'Chi Tiết SP Pyjama' },
              data: [
                {
                  rowData: [
                    { values: [{ formattedValue: 'Mã SP' }, { formattedValue: 'Tên Bộ Pyjama' }, { formattedValue: 'Giá Bán (VNĐ)' }] },
                    { values: [{ effectiveValue: { stringValue: 'feliz-set' } }, { effectiveValue: { stringValue: 'FELIZ SET' } }, { effectiveValue: { numberValue: 698000 } }] },
                  ],
                },
              ],
            },
            {
              properties: { title: 'Đơn Hàng' },
              data: [
                {
                  rowData: [
                    { values: [{ formattedValue: 'Mã Đơn' }, { formattedValue: 'Ngày Đặt' }, { formattedValue: 'Tên Khách' }, { formattedValue: 'Tổng Cộng' }, { formattedValue: 'Trạng Thái ĐH' }, { formattedValue: 'Trạng Thái TT' }] },
                    { values: [{ effectiveValue: { stringValue: 'QNS-PRIV-01' } }, { effectiveValue: { numberValue: 46362 } }, { effectiveValue: { stringValue: 'Khách Riêng Tư' } }, { effectiveValue: { numberValue: 698000 } }, { effectiveValue: { stringValue: 'CONFIRMED' } }, { effectiveValue: { stringValue: 'PAID' } }] },
                  ],
                },
              ],
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return new Response(JSON.stringify({ error: { message: 'The caller does not have permission' } }), {
      status: 403,
      headers: { 'Content-Type': 'application/json' },
    });
  };

  const opsSrc = db.prepare("SELECT * FROM sheet_sources WHERE spreadsheet_id = '1nHKbTYU2woXvBaf5m5B7w4N4DO7MLACp0gyb32BQyPg'").get();
  const okSync = await syncGoogleSheetSource(db, opsSrc, 'manual', {
    credentials: parsed,
    fetchFn: fakeFetch,
    allowPublicFallback: false,
  });
  assert.equal(okSync.ok, true);
  assert.equal(okSync.recordsAffected, 2);
  const updatedSrc = db.prepare("SELECT auth_mode, last_status FROM sheet_sources WHERE spreadsheet_id = '1nHKbTYU2woXvBaf5m5B7w4N4DO7MLACp0gyb32BQyPg'").get();
  assert.equal(updatedSrc.auth_mode, 'service_account');
  assert.equal(updatedSrc.last_status, 'success');
  const privOrder = db.prepare("SELECT * FROM orders WHERE order_code = 'QNS-PRIV-01'").get();
  assert.equal(privOrder.customer_name, 'Khách Riêng Tư');
  assert.equal(privOrder.order_date, '2026-12-06');

  // 3. 403 permission error returns exact client_email guidance
  const mainSrc = db.prepare("SELECT * FROM sheet_sources WHERE spreadsheet_id = '1TnpncVKRa66Rjb_IFq_-W5yAWS-Lyvb8sQYBjHQCJec'").get();
  const deniedSync = await syncGoogleSheetSource(db, mainSrc, 'manual', {
    credentials: parsed,
    fetchFn: fakeFetch,
    allowPublicFallback: false,
  });
  assert.equal(deniedSync.ok, false);
  assert.equal(deniedSync.status, 'unauthorized');
  assert.ok(deniedSync.message.includes(parsed.client_email));

  // 4. Admin config endpoints + never leak private_key + RBAC + trigger_sync webhook auth
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qns-sa-test-'));
  const prevKeyPath = process.env.GOOGLE_SERVICE_ACCOUNT_KEY_PATH;
  process.env.GOOGLE_SERVICE_ACCOUNT_KEY_PATH = path.join(tmpDir, 'sa.json');
  const { server, baseUrl } = await startTestServer();
  try {
    const login = await req(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: TEST_ADMIN_EMAIL, password: TEST_ADMIN_PASSWORD },
    });
    const adminCookie = login.setCookie.split(';')[0];

    // Unauthenticated blocked
    assert.equal((await req(baseUrl, '/api/sync/google-service-account')).status, 401);

    // Save SA JSON via admin API
    const saveRes = await req(baseUrl, '/api/sync/google-service-account', {
      method: 'POST',
      cookie: adminCookie,
      body: { jsonContent: sampleSaJson },
    });
    assert.equal(saveRes.status, 200);
    assert.equal(saveRes.data.status.configured, true);
    assert.equal(saveRes.data.status.clientEmail, parsed.client_email);
    assert.equal(JSON.stringify(saveRes.data).includes('BEGIN PRIVATE KEY'), false);

    // GET never returns private_key
    const getRes = await req(baseUrl, '/api/sync/google-service-account', { cookie: adminCookie });
    assert.equal(getRes.status, 200);
    assert.equal(getRes.data.status.configured, true);
    assert.equal(JSON.stringify(getRes.data).includes('BEGIN PRIVATE KEY'), false);

    // Invalid JSON rejected
    const badRes = await req(baseUrl, '/api/sync/google-service-account', {
      method: 'POST',
      cookie: adminCookie,
      body: { jsonContent: '{"type":"not_sa"}' },
    });
    assert.equal(badRes.status, 400);

    // Staff blocked (403)
    await req(baseUrl, '/api/users', {
      method: 'POST',
      cookie: adminCookie,
      body: { email: 'staff-sa@example.test', name: 'Staff SA', role: 'staff', password: 'StaffStrongPassword123' },
    });
    const staffLogin = await req(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: 'staff-sa@example.test', password: 'StaffStrongPassword123' },
    });
    const staffCookie = staffLogin.setCookie.split(';')[0];
    assert.equal((await req(baseUrl, '/api/sync/google-service-account', { cookie: staffCookie })).status, 403);

    // trigger_sync webhook requires valid x-api-key and validates spreadsheet_id
    const keyRes = await req(baseUrl, '/api/api-keys', {
      method: 'POST',
      cookie: adminCookie,
      body: { name: 'Apps Script Signal', system_name: 'apps_script' },
    });
    const whKey = keyRes.data.rawKey;
    const unauthSig = await req(baseUrl, '/api/sync/webhook', {
      method: 'POST',
      body: { type: 'trigger_sync', data: { spreadsheet_id: '1nHKbTYU2woXvBaf5m5B7w4N4DO7MLACp0gyb32BQyPg' } },
    });
    assert.equal(unauthSig.status, 401);

    const badSheetSig = await req(baseUrl, '/api/sync/webhook', {
      method: 'POST',
      headers: { 'x-api-key': whKey },
      body: { type: 'trigger_sync', data: { spreadsheet_id: 'non-existent-sheet-id' } },
    });
    assert.equal(badSheetSig.status, 400);

    // Multi-file upload (2+ files at once) preserves all accounts & reports partial file errors
    const sampleSa2Json = JSON.stringify({
      type: 'service_account',
      project_id: 'qns-private-sheets-test-2',
      private_key_id: 'key-id-456',
      private_key: privateKey,
      client_email: 'qns-sync-2@qns-private-sheets-test-2.iam.gserviceaccount.com',
      client_id: '9876543210',
      token_uri: 'https://oauth2.googleapis.com/token',
    });
    const batchRes = await req(baseUrl, '/api/sync/google-service-account', {
      method: 'POST',
      cookie: adminCookie,
      body: {
        items: [
          { fileName: 'sa-1.json', jsonContent: sampleSaJson },
          { fileName: 'sa-2.json', jsonContent: sampleSa2Json },
          { fileName: 'broken.json', jsonContent: '{"not":"valid"}' },
        ],
      },
    });
    assert.equal(batchRes.status, 200);
    assert.equal(batchRes.data.savedCount, 2);
    assert.equal(batchRes.data.errors.length, 1);
    assert.equal(batchRes.data.status.count, 2);
    assert.equal(batchRes.data.status.accounts.length, 2);
    assert.equal(JSON.stringify(batchRes.data).includes('BEGIN PRIVATE KEY'), false);

    // Multi-account fallback in syncGoogleSheetSource: 1st account gets 403, 2nd account succeeds
    const parsed2 = parseServiceAccountJson(sampleSa2Json);
    const fallbackFetch = async (url, init = {}) => {
      if (String(url).startsWith('https://oauth2.googleapis.com/token')) {
        const params = new URLSearchParams(init.body);
        const jwtParts = params.get('assertion').split('.');
        const claims = JSON.parse(Buffer.from(jwtParts[1], 'base64url').toString('utf8'));
        const tok = claims.iss === parsed2.client_email ? 'mock-sa2-token' : 'mock-sa1-token';
        return new Response(JSON.stringify({ access_token: tok, expires_in: 3600 }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (init.headers?.Authorization === 'Bearer mock-sa2-token') {
        return new Response(
          JSON.stringify({
            properties: { title: 'QNS Main' },
            sheets: [
              {
                properties: { title: 'Marketing' },
                data: [{ rowData: [{ values: [{ formattedValue: 'Col_1' }, { formattedValue: 'Link' }] }, { values: [{ effectiveValue: { stringValue: 'Plan A' } }, { effectiveValue: { stringValue: 'https://example.com/plan' } }] }] }],
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify({ error: { message: 'Forbidden' } }), { status: 403 });
    };
    const multiSync = await syncGoogleSheetSource(db, mainSrc, 'manual', {
      credentials: [parsed, parsed2],
      fetchFn: fallbackFetch,
      allowPublicFallback: false,
    });
    assert.equal(multiSync.ok, true);
    assert.ok(multiSync.message.includes(parsed2.client_email));

    // Delete single SA account leaves the other intact
    const delOneRes = await req(
      baseUrl,
      `/api/sync/google-service-account?email=${encodeURIComponent(parsed.client_email)}`,
      { method: 'DELETE', cookie: adminCookie }
    );
    assert.equal(delOneRes.status, 200);
    assert.equal(delOneRes.data.status.count, 1);
    assert.equal(delOneRes.data.status.accounts[0].clientEmail, parsed2.client_email);

    // Delete remaining SA file(s) via admin API
    const delRes = await req(baseUrl, '/api/sync/google-service-account', {
      method: 'DELETE',
      cookie: adminCookie,
    });
    assert.equal(delRes.status, 200);
    assert.equal(delRes.data.status.configured, false);
    assert.equal(delRes.data.status.count, 0);
  } finally {
    server.close();
    deleteServiceAccountCredentialsFile({ keyPath: path.join(tmpDir, 'sa.json') });
    fs.rmSync(tmpDir, { recursive: true, force: true });
    if (prevKeyPath === undefined) delete process.env.GOOGLE_SERVICE_ACCOUNT_KEY_PATH;
    else process.env.GOOGLE_SERVICE_ACCOUNT_KEY_PATH = prevKeyPath;
  }
});
