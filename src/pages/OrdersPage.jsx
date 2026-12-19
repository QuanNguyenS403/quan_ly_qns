import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useParams, useSearchParams, useNavigate, useOutletContext, Link } from 'react-router-dom';
import { Eye, ShoppingBag, CreditCard, Truck, Clock, AlertTriangle } from 'lucide-react';
import { apiFetch, formatVND, formatDateVN } from '../api';
import PageHeader from '../components/ui/PageHeader';
import SummaryCards from '../components/ui/SummaryCards';
import FilterBar from '../components/ui/FilterBar';
import DataTable from '../components/ui/DataTable';
import DetailDrawer from '../components/ui/DetailDrawer';
import { StatusBadge } from '../components/ui/StateBlocks';
import {
  ORDER_STATUS_LABELS,
  PAYMENT_STATUS_LABELS,
  getOrderStatusLabel,
  getPaymentStatusLabel,
  getSourceLabel,
} from '../lib/labels';

const QUICK_QUEUES = [
  { id: '', label: 'Tất cả đơn' },
  { id: 'verify_transfer', label: 'Chờ kiểm tra CK' },
  { id: 'cod_unsettled', label: 'COD chưa đối soát' },
  { id: 'missing_tracking', label: 'Thiếu vận đơn' },
  { id: 'exceptions', label: 'Ngoại lệ / Huỷ / Hoàn' },
];

const PROOF_LABELS = {
  none: 'Chưa có chứng từ',
  submitted: 'Khách đã gửi ảnh CK',
  verified: 'Đã khớp giao dịch',
  mismatch: 'Lệch tiền / Cần đối soát',
};

export default function OrdersPage() {
  const { orderCode } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user, refreshTick, triggerRefresh, syncBrief } = useOutletContext();

  const [orders, setOrders] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, pageSize: 25, total: 0, totalPages: 1 });
  const [totals, setTotals] = useState({ totalCount: 0, pageCount: 1, filteredAmount: 0, pageAmount: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showMoreFilters, setShowMoreFilters] = useState(false);

  const [selected, setSelected] = useState(null);
  const [items, setItems] = useState([]);
  const [linkedCustomer, setLinkedCustomer] = useState(null);
  const [auditHistory, setAuditHistory] = useState([]);
  const [facets, setFacets] = useState({ provinces: [], vouchers: [], sources: [] });
  const [saving, setSaving] = useState(false);
  const [conflictMsg, setConflictMsg] = useState('');

  const queue = searchParams.get('queue') || '';
  const scope = searchParams.get('scope') || '';
  const q = searchParams.get('q') || '';
  const status = searchParams.get('status') || '';
  const paymentStatus = searchParams.get('paymentStatus') || '';
  const province = searchParams.get('province') || '';
  const voucher = searchParams.get('voucher') || '';
  const source = searchParams.get('source') || '';
  const hasTracking = searchParams.get('hasTracking') || '';
  const from = searchParams.get('from') || '';
  const to = searchParams.get('to') || '';
  const sortBy = searchParams.get('sortBy') || 'order_date';
  const sortDir = searchParams.get('sortDir') || 'desc';
  const page = Number(searchParams.get('page')) || 1;
  const pageSize = Number(searchParams.get('pageSize')) || 25;

  useEffect(() => {
    apiFetch('/api/orders/facets').then(setFacets).catch(() => {});
  }, [refreshTick]);

  const updateParam = useCallback(
    (patch) => {
      const next = new URLSearchParams(searchParams);
      for (const [k, v] of Object.entries(patch)) {
        if (v === '' || v === null || v === undefined) {
          next.delete(k);
        } else {
          next.set(k, String(v));
        }
      }
      if (!('page' in patch)) next.set('page', '1');
      setSearchParams(next, { replace: true });
    },
    [searchParams, setSearchParams]
  );

  const loadOrders = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams({
        page: String(page),
        pageSize: String(pageSize),
        sortBy,
        sortDir,
        ...(queue ? { queue } : {}),
        ...(scope ? { scope } : {}),
        ...(q ? { q } : {}),
        ...(status ? { status } : {}),
        ...(paymentStatus ? { paymentStatus } : {}),
        ...(province ? { province } : {}),
        ...(voucher ? { voucher } : {}),
        ...(source ? { source } : {}),
        ...(hasTracking ? { hasTracking } : {}),
        ...(from ? { from } : {}),
        ...(to ? { to } : {}),
      });
      const data = await apiFetch(`/api/orders?${qs.toString()}`);
      setOrders(data.orders || []);
      setPagination(data.pagination || { page: 1, pageSize, total: (data.orders || []).length, totalPages: 1 });
      setTotals(
        data.totals || {
          totalCount: (data.orders || []).length,
          pageCount: 1,
          filteredAmount: (data.orders || []).reduce((s, o) => s + (Number(o.total_amount) || 0), 0),
          pageAmount: (data.orders || []).reduce((s, o) => s + (Number(o.total_amount) || 0), 0),
        }
      );
    } catch (err) {
      setError(err.message || 'Không thể tải danh sách đơn hàng');
    } finally {
      setLoading(false);
    }
  }, [page, pageSize, sortBy, sortDir, queue, scope, q, status, paymentStatus, province, voucher, source, hasTracking, from, to]);

  useEffect(() => {
    loadOrders();
  }, [loadOrders, refreshTick]);

  useEffect(() => {
    if (!orderCode) {
      setSelected(null);
      setItems([]);
      setLinkedCustomer(null);
      setAuditHistory([]);
      setConflictMsg('');
      return;
    }
    let active = true;
    apiFetch(`/api/orders/${encodeURIComponent(orderCode)}`)
      .then((data) => {
        if (!active) return;
        setSelected(data.order);
        setItems(data.items || []);
        setLinkedCustomer(data.customer || null);
        setAuditHistory(data.auditHistory || []);
        setConflictMsg('');
      })
      .catch(() => {
        if (!active) return;
        setSelected(null);
      });
    return () => {
      active = false;
    };
  }, [orderCode, refreshTick]);

  async function handleUpdate(e) {
    e.preventDefault();
    if (!selected) return;
    setSaving(true);
    setConflictMsg('');
    try {
      await apiFetch(`/api/orders/${encodeURIComponent(selected.order_code)}`, {
        method: 'PATCH',
        body: JSON.stringify({
          order_status: selected.order_status,
          payment_status: selected.payment_status,
          tracking_code: selected.tracking_code,
          carrier: selected.carrier,
          notes: selected.notes,
          transfer_proof_status: selected.transfer_proof_status,
          refunded_amount: selected.refunded_amount,
          expectedVersion: selected.version,
        }),
      });
      triggerRefresh();
      navigate({ pathname: '/don-hang', search: searchParams.toString() });
    } catch (err) {
      if (err.status === 409) {
        setConflictMsg(err.message || 'Dữ liệu đơn hàng vừa có cập nhật mới. Hãy tải lại trước khi lưu.');
      } else {
        alert(err.message);
      }
    } finally {
      setSaving(false);
    }
  }

  const canEdit = user?.role !== 'viewer';

  const columns = useMemo(
    () => [
      {
        key: 'order_code',
        label: 'Mã đơn & Giờ',
        sortable: true,
        alwaysVisible: true,
        render: (o) => (
          <div>
            <span className="font-mono text-amber-300 font-semibold block">{o.order_code}</span>
            <span className="text-[11px] text-slate-400">
              {formatDateVN(o.order_date)} {o.order_time}
            </span>
          </div>
        ),
        exportValue: (o) => o.order_code,
      },
      {
        key: 'customer_name',
        label: 'Khách hàng',
        sortable: true,
        render: (o) => (
          <div>
            <div className="text-white font-medium">{o.customer_name}</div>
            <div className="text-xs text-slate-400">{o.phone || '—'}</div>
          </div>
        ),
      },
      {
        key: 'products_summary',
        label: 'Sản phẩm',
        defaultHidden: false,
        render: (o) => (
          <div className="max-w-[220px]">
            <div className="text-slate-100 truncate">{o.products_summary || '—'}</div>
            <div className="text-xs text-slate-400 truncate">
              {o.variants_summary} {o.quantities_summary ? `(SL: ${o.quantities_summary})` : ''}
            </div>
          </div>
        ),
      },
      {
        key: 'total_amount',
        label: 'Tổng tiền',
        sortable: true,
        render: (o) => (
          <div className="whitespace-nowrap">
            <div className="font-semibold text-white">{formatVND(o.total_amount)}</div>
            {o.voucher_code && <div className="text-xs text-emerald-300">Mã: {o.voucher_code}</div>}
          </div>
        ),
      },
      {
        key: 'payment_status',
        label: 'Thanh toán',
        render: (o) => (
          <div className="space-y-1">
            <div className="text-xs text-slate-300">{o.payment_method || '—'}</div>
            <StatusBadge code={o.payment_status} label={getPaymentStatusLabel(o.payment_status)} />
          </div>
        ),
        exportValue: (o) => getPaymentStatusLabel(o.payment_status),
      },
      {
        key: 'order_status',
        label: 'Trạng thái & Giao hàng',
        render: (o) => (
          <div className="space-y-1">
            <StatusBadge code={o.order_status} label={getOrderStatusLabel(o.order_status)} />
            <div className="text-[11px] text-slate-400">
              {o.tracking_code ? <span className="font-mono text-sky-300">{o.tracking_code}</span> : 'Chưa có vận đơn'}
            </div>
          </div>
        ),
        exportValue: (o) => getOrderStatusLabel(o.order_status),
      },
      {
        key: 'actions',
        label: 'Xem',
        alwaysVisible: true,
        noExport: true,
        thClass: 'text-right sticky right-0 bg-[#141821]',
        tdClass: 'text-right sticky right-0 bg-[#12151c]',
        render: (o) => (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              navigate({ pathname: `/don-hang/${encodeURIComponent(o.order_code)}`, search: searchParams.toString() });
            }}
            className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-amber-400/15 text-amber-300 font-medium inline-flex items-center gap-1 cursor-pointer"
          >
            <Eye className="w-3.5 h-3.5" /> Xem
          </button>
        ),
      },
    ],
    [navigate, searchParams]
  );

  const activeFilterChips = [
    queue && { key: 'queue', label: `Hàng đợi: ${QUICK_QUEUES.find((x) => x.id === queue)?.label || queue}` },
    scope === 'open' && { key: 'scope', label: 'Loại trừ đơn đã huỷ (scope=open)' },
    status && { key: 'status', label: `Đơn: ${getOrderStatusLabel(status)}` },
    paymentStatus && { key: 'paymentStatus', label: `TT: ${getPaymentStatusLabel(paymentStatus)}` },
    hasTracking && { key: 'hasTracking', label: `Vận đơn: ${hasTracking === 'yes' ? 'Đã có' : 'Chưa có'}` },
    province && { key: 'province', label: `Tỉnh: ${province}` },
    voucher && { key: 'voucher', label: `Voucher: ${voucher}` },
    source && { key: 'source', label: `Nguồn: ${getSourceLabel(source)}` },
    from && { key: 'from', label: `Từ: ${formatDateVN(from)}` },
    to && { key: 'to', label: `Đến: ${formatDateVN(to)}` },
  ].filter(Boolean);

  const advancedFilters = [
    {
      key: 'province',
      label: 'Tỉnh / TP',
      allLabel: 'Tất cả tỉnh/TP',
      value: province,
      onChange: (val) => updateParam({ province: val }),
      options: (facets.provinces || []).map((p) => ({ value: p, label: p })),
    },
    {
      key: 'voucher',
      label: 'Voucher',
      allLabel: 'Tất cả voucher',
      value: voucher,
      onChange: (val) => updateParam({ voucher: val }),
      options: (facets.vouchers || []).map((v) => ({ value: v, label: v })),
    },
    {
      key: 'source',
      label: 'Nguồn đơn',
      allLabel: 'Tất cả nguồn',
      value: source,
      onChange: (val) => updateParam({ source: val }),
      options: (facets.sources || []).map((s) => ({ value: s, label: getSourceLabel(s) })),
    },
    {
      key: 'from',
      type: 'date',
      label: 'Từ ngày',
      value: from,
      onChange: (val) => updateParam({ from: val }),
    },
    {
      key: 'to',
      type: 'date',
      label: 'Đến ngày',
      value: to,
      onChange: (val) => updateParam({ to: val }),
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        groupLabel="Bán hàng"
        title="Đơn hàng"
        description="Hàng đợi xử lý nhanh tách biệt VietQR và COD, giữ nguyên bộ lọc khi xem chi tiết."
        lastUpdatedAt={syncBrief?.lastSyncedAt}
        dataSource="sheet"
      />

      {/* Hàng đợi nhanh */}
      <div className="flex flex-wrap items-center gap-2">
        {QUICK_QUEUES.map((qq) => {
          const active = queue === qq.id;
          return (
            <button
              key={qq.id || 'all'}
              type="button"
              onClick={() =>
                updateParam({
                  queue: qq.id,
                  scope: qq.id && qq.id !== 'exceptions' ? 'open' : '',
                  status: '',
                  paymentStatus: '',
                })
              }
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer transition ${
                active
                  ? 'bg-amber-400 text-slate-950'
                  : 'bg-[#12151c] text-slate-200 border border-white/10 hover:bg-white/5'
              }`}
            >
              {qq.label}
            </button>
          );
        })}
      </div>

      <SummaryCards
        columns={3}
        cards={[
          { label: 'Tổng đơn khớp bộ lọc', value: totals.totalCount, icon: ShoppingBag },
          { label: 'Tổng giá trị toàn bộ lọc', value: formatVND(totals.filteredAmount), icon: CreditCard },
          { label: 'Giá trị trên trang hiện tại', value: formatVND(totals.pageAmount), icon: Clock },
        ]}
      />

      <FilterBar
        searchValue={q}
        onSearchChange={(val) => updateParam({ q: val })}
        searchPlaceholder="Tìm theo mã đơn, tên khách, SĐT, sản phẩm, vận đơn..."
        filters={[
          {
            key: 'status',
            label: 'Trạng thái đơn',
            allLabel: 'Tất cả trạng thái đơn',
            value: status,
            onChange: (val) => updateParam({ status: val }),
            options: Object.entries(ORDER_STATUS_LABELS)
              .filter(([k]) => k !== 'COMPLETED')
              .map(([value, label]) => ({ value, label })),
          },
          {
            key: 'paymentStatus',
            label: 'Thanh toán',
            allLabel: 'Tất cả thanh toán',
            value: paymentStatus,
            onChange: (val) => updateParam({ paymentStatus: val }),
            options: Object.entries(PAYMENT_STATUS_LABELS).map(([value, label]) => ({ value, label })),
          },
          ...(showMoreFilters ? advancedFilters : []),
        ]}
        sortOptions={[
          { value: 'order_date:desc', label: 'Mới nhất trước' },
          { value: 'order_date:asc', label: 'Cũ nhất trước' },
          { value: 'total_amount:desc', label: 'Giá trị cao → thấp' },
          { value: 'total_amount:asc', label: 'Giá trị thấp → cao' },
        ]}
        sortValue={`${sortBy}:${sortDir}`}
        onSortChange={(val) => {
          const [sb, sd] = val.split(':');
          updateParam({ sortBy: sb, sortDir: sd });
        }}
        hasActiveFilters={activeFilterChips.length > 0 || Boolean(q)}
        onReset={() => setSearchParams(new URLSearchParams(), { replace: true })}
      />

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          {activeFilterChips.map((c) => (
            <button
              key={c.key}
              type="button"
              onClick={() => updateParam({ [c.key]: '' })}
              className="px-2.5 py-1 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-200 hover:bg-amber-500/25 cursor-pointer"
            >
              {c.label} ✕
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => setShowMoreFilters((v) => !v)}
          className="text-amber-300 hover:underline font-medium cursor-pointer"
        >
          {showMoreFilters ? 'Ẩn lọc nâng cao ▲' : 'Lọc thêm (Tỉnh, Voucher, Nguồn, Ngày) ▼'}
        </button>
      </div>

      <DataTable
        tableId="orders"
        columns={columns}
        rows={orders}
        rowKey={(o) => o.order_code}
        loading={loading}
        error={error}
        onRetry={loadOrders}
        pagination={pagination}
        onPageChange={(nextPage) => updateParam({ page: nextPage })}
        onPageSizeChange={(nextSize) => updateParam({ pageSize: nextSize, page: 1 })}
        sortBy={sortBy}
        sortDir={sortDir}
        onSortChange={(sb, sd) => updateParam({ sortBy: sb, sortDir: sd })}
        onRowClick={(o) =>
          navigate({ pathname: `/don-hang/${encodeURIComponent(o.order_code)}`, search: searchParams.toString() })
        }
        exportFileName="don-hang-qns"
        canExport={canEdit}
        totalSummaryLabel={`Tổng lọc: ${formatVND(totals.filteredAmount)}`}
        emptyTitle="Không có đơn hàng phù hợp"
        emptyDescription="Thử xoá bớt bộ lọc hoặc chọn hàng đợi khác."
      />

      <DetailDrawer
        open={Boolean(selected)}
        onClose={() => navigate({ pathname: '/don-hang', search: searchParams.toString() })}
        subtitle={`${selected?.order_code || ''} · Phiên bản v${selected?.version || 1}`}
        title={selected ? `${selected.customer_name} · ${selected.phone || ''}` : ''}
      >
        {selected && (
          <div className="space-y-5">
            {conflictMsg && (
              <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-200 text-xs flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{conflictMsg}</span>
              </div>
            )}

            <div className="p-4 rounded-xl bg-white/[0.03] border border-white/10 text-xs space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-slate-400">Khách hàng & Địa chỉ giao hàng</span>
                {linkedCustomer && (
                  <Link
                    to={`/khach-hang/${linkedCustomer.id}`}
                    className="text-amber-300 hover:underline font-semibold"
                  >
                    Mở hồ sơ khách ({linkedCustomer.total_orders} đơn) →
                  </Link>
                )}
              </div>
              <div className="text-white font-medium">{selected.full_address || selected.address || '—'}</div>
              <div className="text-slate-300">
                Email: <span>{selected.email || '—'}</span> · Nguồn: <span>{getSourceLabel(selected.source)}</span>
              </div>
              <div className="text-slate-300">
                Tổng đơn: <strong className="text-amber-300">{formatVND(selected.total_amount)}</strong>
                {Number(selected.refunded_amount) > 0 && (
                  <span className="ml-2 text-rose-300">· Đã hoàn: {formatVND(selected.refunded_amount)}</span>
                )}
              </div>
              {selected.voucher_code && (
                <div className="text-emerald-300">
                  Mã giảm giá: <Link to="/voucher-chinh-sach" className="underline">{selected.voucher_code}</Link> (Giảm{' '}
                  {formatVND(selected.discount_amount)})
                </div>
              )}
            </div>

            {items.length > 0 && (
              <div>
                <div className="text-xs font-semibold text-slate-200 mb-2">Chi tiết sản phẩm trong đơn</div>
                <div className="border border-white/10 rounded-xl overflow-hidden">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-white/5 text-slate-300">
                      <tr>
                        <th className="p-3">Sản phẩm</th>
                        <th className="p-3">Màu / Size</th>
                        <th className="p-3">SL</th>
                        <th className="p-3 text-right">Thành tiền</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {items.map((it) => (
                        <tr key={it.id}>
                          <td className="p-3 text-white font-medium">
                            {it.product_id ? (
                              <Link to={`/san-pham/${encodeURIComponent(it.product_id)}`} className="text-amber-300 hover:underline">
                                {it.product_name}
                              </Link>
                            ) : (
                              it.product_name
                            )}
                          </td>
                          <td className="p-3 text-slate-300">{it.color} · {it.size}</td>
                          <td className="p-3 text-slate-300">{it.quantity}</td>
                          <td className="p-3 text-right text-amber-300 font-semibold">{formatVND(it.line_total)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {auditHistory.length > 0 && (
              <div>
                <div className="text-xs font-semibold text-slate-200 mb-2">Lịch sử thay đổi</div>
                <div className="space-y-1.5 max-h-36 overflow-y-auto">
                  {auditHistory.map((h) => (
                    <div key={h.id} className="p-2.5 rounded-lg bg-white/[0.02] border border-white/10 text-xs text-slate-300 flex justify-between gap-2">
                      <span>{h.action === 'sheet_overwrite' ? 'Đồng bộ từ Sheet' : `${h.user_email} cập nhật`}</span>
                      <span className="text-slate-400">{h.created_at}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <form onSubmit={handleUpdate} className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs pt-3 border-t border-white/10">
              <div>
                <label className="text-slate-300 block mb-1.5" htmlFor="ord-status">Trạng thái đơn hàng</label>
                <select
                  id="ord-status"
                  disabled={!canEdit}
                  value={selected.order_status || ''}
                  onChange={(e) => setSelected({ ...selected, order_status: e.target.value })}
                  className="qns-input w-full px-3 py-2"
                >
                  {Object.entries(ORDER_STATUS_LABELS)
                    .filter(([k]) => k !== 'COMPLETED')
                    .map(([val, lbl]) => (
                      <option key={val} value={val}>{lbl}</option>
                    ))}
                </select>
              </div>

              <div>
                <label className="text-slate-300 block mb-1.5" htmlFor="pay-status">Trạng thái thanh toán</label>
                <select
                  id="pay-status"
                  disabled={!canEdit}
                  value={selected.payment_status || ''}
                  onChange={(e) => setSelected({ ...selected, payment_status: e.target.value })}
                  className="qns-input w-full px-3 py-2"
                >
                  {Object.entries(PAYMENT_STATUS_LABELS).map(([val, lbl]) => (
                    <option key={val} value={val}>{lbl}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-slate-300 block mb-1.5" htmlFor="ord-proof">Chứng từ chuyển khoản</label>
                <select
                  id="ord-proof"
                  disabled={!canEdit}
                  value={selected.transfer_proof_status || 'none'}
                  onChange={(e) => setSelected({ ...selected, transfer_proof_status: e.target.value })}
                  className="qns-input w-full px-3 py-2"
                >
                  {Object.entries(PROOF_LABELS).map(([val, lbl]) => (
                    <option key={val} value={val}>{lbl}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-slate-300 block mb-1.5" htmlFor="ord-refund">Số tiền hoàn (nếu có)</label>
                <input
                  id="ord-refund"
                  type="number"
                  min={0}
                  disabled={!canEdit}
                  value={selected.refunded_amount || 0}
                  onChange={(e) => setSelected({ ...selected, refunded_amount: Number(e.target.value) || 0 })}
                  className="qns-input w-full px-3 py-2"
                />
              </div>

              <div>
                <label className="text-slate-300 block mb-1.5" htmlFor="ord-carrier">Đơn vị vận chuyển</label>
                <input
                  id="ord-carrier"
                  disabled={!canEdit}
                  value={selected.carrier || ''}
                  onChange={(e) => setSelected({ ...selected, carrier: e.target.value })}
                  className="qns-input w-full px-3 py-2"
                />
              </div>

              <div>
                <label className="text-slate-300 block mb-1.5" htmlFor="ord-track">Mã vận đơn</label>
                <input
                  id="ord-track"
                  disabled={!canEdit}
                  value={selected.tracking_code || ''}
                  onChange={(e) => setSelected({ ...selected, tracking_code: e.target.value })}
                  placeholder="Ví dụ: VTP123456789"
                  className="qns-input w-full px-3 py-2"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="text-slate-300 block mb-1.5" htmlFor="ord-notes">Ghi chú xử lý</label>
                <textarea
                  id="ord-notes"
                  disabled={!canEdit}
                  rows={3}
                  value={selected.notes || ''}
                  onChange={(e) => setSelected({ ...selected, notes: e.target.value })}
                  className="qns-input w-full px-3 py-2"
                />
              </div>

              <div className="sm:col-span-2 flex justify-end gap-2 pt-2 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => navigate({ pathname: '/don-hang', search: searchParams.toString() })}
                  className="px-4 py-2.5 min-h-[44px] sm:min-h-0 rounded-xl bg-white/5 text-slate-200 cursor-pointer"
                >
                  Đóng
                </button>
                {canEdit && (
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-4 py-2.5 min-h-[44px] sm:min-h-0 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-semibold cursor-pointer"
                  >
                    {saving ? 'Đang lưu...' : 'Cập nhật đơn hàng'}
                  </button>
                )}
              </div>
            </form>
          </div>
        )}
      </DetailDrawer>
    </div>
  );
}
