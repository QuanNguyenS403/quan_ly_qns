import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useParams, useSearchParams, useNavigate, useOutletContext, Link } from 'react-router-dom';
import { Users, Repeat, Wallet, Edit3, AlertTriangle } from 'lucide-react';
import { apiFetch, formatVND, formatDateVN } from '../api';
import PageHeader from '../components/ui/PageHeader';
import SummaryCards from '../components/ui/SummaryCards';
import FilterBar from '../components/ui/FilterBar';
import DataTable from '../components/ui/DataTable';
import DetailDrawer from '../components/ui/DetailDrawer';
import { StatusBadge } from '../components/ui/StateBlocks';
import { getOrderStatusLabel } from '../lib/labels';

export default function CustomersPage() {
  const { customerId } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user, refreshTick, triggerRefresh, syncBrief } = useOutletContext();

  const [customers, setCustomers] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, pageSize: 25, total: 0, totalPages: 1 });
  const [totals, setTotals] = useState({ totalCount: 0, totalBookedAll: 0, totalPaidAll: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [detail, setDetail] = useState(null);
  const [customerOrders, setCustomerOrders] = useState([]);
  const [mergeTargetId, setMergeTargetId] = useState('');
  const [mergePreview, setMergePreview] = useState(null);
  const [saving, setSaving] = useState(false);

  const q = searchParams.get('q') || '';
  const province = searchParams.get('province') || '';
  const repeatOnly = searchParams.get('repeatOnly') || '';
  const sortBy = searchParams.get('sortBy') || 'total_spent';
  const sortDir = searchParams.get('sortDir') || 'desc';
  const page = Number(searchParams.get('page')) || 1;
  const pageSize = Number(searchParams.get('pageSize')) || 25;

  const updateParam = useCallback(
    (patch) => {
      const next = new URLSearchParams(searchParams);
      for (const [k, v] of Object.entries(patch)) {
        if (v === '' || v === null || v === undefined) next.delete(k);
        else next.set(k, String(v));
      }
      if (!('page' in patch)) next.set('page', '1');
      setSearchParams(next, { replace: true });
    },
    [searchParams, setSearchParams]
  );

  const loadCustomers = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams({
        page: String(page),
        pageSize: String(pageSize),
        sortBy,
        sortDir,
        ...(q ? { q } : {}),
        ...(province ? { province } : {}),
        ...(repeatOnly ? { repeatOnly } : {}),
      });
      const data = await apiFetch(`/api/customers?${qs.toString()}`);
      setCustomers(data.customers || []);
      setPagination(data.pagination || { page: 1, pageSize, total: (data.customers || []).length, totalPages: 1 });
      setTotals(data.totals || { totalCount: (data.customers || []).length, totalBookedAll: 0, totalPaidAll: 0 });
    } catch (err) {
      setError(err.message || 'Không thể tải danh sách khách hàng');
    } finally {
      setLoading(false);
    }
  }, [page, pageSize, sortBy, sortDir, q, province, repeatOnly]);

  useEffect(() => {
    loadCustomers();
  }, [loadCustomers, refreshTick]);

  useEffect(() => {
    if (!customerId) {
      setDetail(null);
      setCustomerOrders([]);
      setMergeTargetId('');
      setMergePreview(null);
      return;
    }
    let active = true;
    apiFetch(`/api/customers/${encodeURIComponent(customerId)}`)
      .then((data) => {
        if (!active) return;
        setDetail(data.customer);
        setCustomerOrders(data.orders || []);
      })
      .catch(() => {
        if (!active) return;
        setDetail(null);
      });
    return () => {
      active = false;
    };
  }, [customerId, refreshTick]);

  async function handleSave(e) {
    e.preventDefault();
    if (!detail) return;
    setSaving(true);
    try {
      await apiFetch(`/api/customers/${detail.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ tags: detail.tags, notes: detail.notes }),
      });
      triggerRefresh();
      navigate({ pathname: '/khach-hang', search: searchParams.toString() });
    } catch (err) {
      alert(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function handlePreviewMerge(targetId) {
    setMergeTargetId(targetId);
    setMergePreview(null);
    if (!detail || !targetId) return;
    try {
      const preview = await apiFetch(`/api/customers/merge-preview?primaryId=${detail.id}&duplicateId=${targetId}`);
      setMergePreview(preview);
    } catch (err) {
      alert(err.message);
    }
  }

  async function handleConfirmMerge() {
    if (!detail || !mergeTargetId) return;
    setSaving(true);
    try {
      await apiFetch('/api/customers/merge', {
        method: 'POST',
        body: JSON.stringify({ primaryId: detail.id, duplicateId: Number(mergeTargetId) }),
      });
      setMergeTargetId('');
      setMergePreview(null);
      loadCustomers();
      triggerRefresh();
      navigate({ pathname: '/khach-hang', search: searchParams.toString() });
    } catch (err) {
      alert(err.message);
    } finally {
      setSaving(false);
    }
  }

  const provinces = useMemo(() => [...new Set(customers.map((c) => c.province).filter(Boolean))], [customers]);
  const repeatCount = useMemo(() => customers.filter((c) => (Number(c.total_orders) || 0) >= 2).length, [customers]);
  const canEdit = user?.role !== 'viewer';

  const columns = useMemo(
    () => [
      {
        key: 'name',
        label: 'Khách hàng',
        sortable: true,
        alwaysVisible: true,
        render: (c) => <span className="font-semibold text-white">{c.name}</span>,
      },
      {
        key: 'phone',
        label: 'Liên hệ',
        render: (c) => (
          <div>
            <div className="text-slate-200">{c.phone || '—'}</div>
            <div className="text-xs text-slate-400">{c.email || '—'}</div>
          </div>
        ),
      },
      {
        key: 'province',
        label: 'Khu vực',
        render: (c) => (
          <div>
            <div className="text-slate-200">{c.province || '—'}</div>
            <div className="text-xs text-slate-400 max-w-xs truncate">{c.full_address}</div>
          </div>
        ),
      },
      {
        key: 'total_orders',
        label: 'Số đơn',
        sortable: true,
        render: (c) => <span className="font-semibold text-white">{c.total_orders}</span>,
      },
      {
        key: 'total_spent',
        label: 'Giá trị đặt / Thực thu',
        sortable: true,
        render: (c) => (
          <div>
            <div className="text-amber-300 font-semibold">{formatVND(c.booked_spent ?? c.total_spent)}</div>
            <div className="text-[11px] text-emerald-300">Thực thu: {formatVND(c.paid_spent ?? 0)}</div>
          </div>
        ),
        exportValue: (c) => c.booked_spent ?? c.total_spent,
      },
      {
        key: 'last_order_date',
        label: 'Đơn gần nhất',
        sortable: true,
        render: (c) => <span className="text-slate-300">{formatDateVN(c.last_order_date)}</span>,
      },
      {
        key: 'tags',
        label: 'Nhãn & Ghi chú',
        render: (c) => (
          <div className="max-w-xs space-y-1">
            {c.tags && (
              <span className="inline-block px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 text-xs mr-1">
                {c.tags}
              </span>
            )}
            <div className="text-xs text-slate-400 truncate">{c.notes}</div>
          </div>
        ),
      },
      {
        key: 'actions',
        label: 'Hồ sơ',
        alwaysVisible: true,
        noExport: true,
        tdClass: 'text-right',
        render: (c) => (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              navigate({ pathname: `/khach-hang/${c.id}`, search: searchParams.toString() });
            }}
            className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-100 inline-flex items-center gap-1 cursor-pointer"
          >
            <Edit3 className="w-3.5 h-3.5" /> Chi tiết
          </button>
        ),
      },
    ],
    [navigate, searchParams]
  );

  return (
    <div className="space-y-5">
      <PageHeader
        groupLabel="Bán hàng"
        title="Khách hàng"
        description="Tách rõ giá trị đặt hợp lệ và thực thu (PAID); giữ nguyên bộ lọc khi quay lại từ lịch sử đơn."
        lastUpdatedAt={syncBrief?.lastSyncedAt}
        dataSource="sheet"
      />

      <SummaryCards
        columns={3}
        cards={[
          { label: 'Tổng khách hàng khớp lọc', value: totals.totalCount, icon: Users },
          { label: 'Tổng giá trị đặt (toàn bộ lọc)', value: formatVND(totals.totalBookedAll), icon: Wallet },
          { label: 'Tổng thực thu PAID (toàn bộ lọc)', value: formatVND(totals.totalPaidAll), sub: `${repeatCount} khách quen trên trang`, icon: Repeat },
        ]}
      />

      <FilterBar
        searchValue={q}
        onSearchChange={(val) => updateParam({ q: val })}
        searchPlaceholder="Tìm khách hàng theo tên, SĐT, email, tỉnh/TP, nhãn..."
        filters={[
          {
            key: 'repeatOnly',
            label: 'Nhóm khách',
            allLabel: 'Tất cả khách hàng',
            value: repeatOnly,
            onChange: (val) => updateParam({ repeatOnly: val }),
            options: [{ value: '1', label: 'Khách quen (từ 2 đơn)' }],
          },
          {
            key: 'province',
            label: 'Tỉnh / TP',
            allLabel: 'Tất cả tỉnh/TP',
            value: province,
            onChange: (val) => updateParam({ province: val }),
            options: provinces.map((p) => ({ value: p, label: p })),
          },
        ]}
        sortOptions={[
          { value: 'total_spent:desc', label: 'Chi tiêu cao → thấp' },
          { value: 'total_orders:desc', label: 'Số đơn nhiều → ít' },
          { value: 'last_order_date:desc', label: 'Mua gần nhất' },
          { value: 'name:asc', label: 'Tên A → Z' },
        ]}
        sortValue={`${sortBy}:${sortDir}`}
        onSortChange={(val) => {
          const [sb, sd] = val.split(':');
          updateParam({ sortBy: sb, sortDir: sd });
        }}
        hasActiveFilters={Boolean(q || province || repeatOnly)}
        onReset={() => setSearchParams(new URLSearchParams(), { replace: true })}
      />

      <DataTable
        tableId="customers"
        columns={columns}
        rows={customers}
        rowKey={(c) => c.id}
        loading={loading}
        error={error}
        onRetry={loadCustomers}
        pagination={pagination}
        onPageChange={(nextPage) => updateParam({ page: nextPage })}
        onPageSizeChange={(nextSize) => updateParam({ pageSize: nextSize, page: 1 })}
        sortBy={sortBy}
        sortDir={sortDir}
        onSortChange={(sb, sd) => updateParam({ sortBy: sb, sortDir: sd })}
        onRowClick={(c) =>
          navigate({ pathname: `/khach-hang/${c.id}`, search: searchParams.toString() })
        }
        canExport={canEdit}
        exportFileName="khach-hang-qns"
        emptyTitle="Chưa có khách hàng phù hợp"
        emptyDescription="Danh sách khách hàng được tự động tổng hợp từ các đơn hàng."
      />

      <DetailDrawer
        open={Boolean(detail)}
        onClose={() => navigate({ pathname: '/khach-hang', search: searchParams.toString() })}
        subtitle={detail?.phone || detail?.email || 'Hồ sơ khách hàng'}
        title={detail?.name || ''}
      >
        {detail && (
          <div className="space-y-5">
            <div className="p-4 rounded-xl bg-white/[0.03] border border-white/10 text-xs space-y-1.5">
              <div className="text-slate-300">SĐT: <strong className="text-white">{detail.phone || '—'}</strong></div>
              <div className="text-slate-300">Email: <strong className="text-white">{detail.email || '—'}</strong></div>
              <div className="text-slate-300">Địa chỉ: <span className="text-white">{detail.full_address || '—'}</span></div>
              <div className="text-amber-300 font-semibold pt-1">
                {detail.total_orders} đơn · Giá trị đặt: {formatVND(detail.booked_spent ?? detail.total_spent)} · Thực thu: {formatVND(detail.paid_spent ?? 0)}
              </div>
            </div>

            <div>
              <div className="text-xs font-semibold text-slate-200 mb-2">
                Lịch sử đơn hàng ({customerOrders.length})
              </div>
              <div className="space-y-2">
                {customerOrders.map((o) => (
                  <Link
                    key={o.order_code}
                    to={`/don-hang/${encodeURIComponent(o.order_code)}`}
                    className="block p-3 rounded-xl bg-white/[0.03] hover:bg-white/[0.06] border border-white/10 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-amber-300 font-semibold">{o.order_code}</span>
                      <StatusBadge code={o.order_status} label={getOrderStatusLabel(o.order_status)} />
                    </div>
                    <div className="text-slate-300 mt-1">{o.products_summary || '—'}</div>
                    <div className="flex items-center justify-between mt-1 text-slate-400">
                      <span>{formatDateVN(o.order_date)}</span>
                      <span className="text-white font-semibold">{formatVND(o.total_amount)}</span>
                    </div>
                  </Link>
                ))}
              </div>
            </div>

            <form onSubmit={handleSave} className="space-y-3 text-xs pt-3 border-t border-white/10">
              <div>
                <label className="text-slate-300 block mb-1.5" htmlFor="cust-tags">Nhãn phân nhóm</label>
                <input
                  id="cust-tags"
                  disabled={!canEdit}
                  value={detail.tags || ''}
                  onChange={(e) => setDetail({ ...detail, tags: e.target.value })}
                  placeholder="Ví dụ: Khách VIP, Khách quen, Thích lụa"
                  className="qns-input w-full px-3 py-2"
                />
              </div>
              <div>
                <label className="text-slate-300 block mb-1.5" htmlFor="cust-notes">Ghi chú chăm sóc</label>
                <textarea
                  id="cust-notes"
                  disabled={!canEdit}
                  rows={3}
                  value={detail.notes || ''}
                  onChange={(e) => setDetail({ ...detail, notes: e.target.value })}
                  className="qns-input w-full px-3 py-2"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => navigate({ pathname: '/khach-hang', search: searchParams.toString() })}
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
                    {saving ? 'Đang lưu...' : 'Lưu hồ sơ'}
                  </button>
                )}
              </div>
            </form>

            {canEdit && customers.filter((c) => c.id !== detail.id).length > 0 && (
              <div className="pt-3 border-t border-white/10 space-y-2.5 text-xs">
                <div className="text-slate-300 font-semibold">Thao tác nâng cao · Gộp hồ sơ trùng</div>
                <select
                  value={mergeTargetId}
                  onChange={(e) => handlePreviewMerge(e.target.value)}
                  className="qns-input w-full px-3 py-2"
                >
                  <option value="">Chọn hồ sơ cần xem trước để gộp vào hồ sơ này...</option>
                  {customers
                    .filter((c) => c.id !== detail.id)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} · {c.phone || c.email || '—'} ({c.total_orders} đơn)
                      </option>
                    ))}
                </select>

                {mergePreview && (
                  <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 space-y-2">
                    <div className="font-semibold text-amber-200 flex items-center gap-1.5">
                      <AlertTriangle className="w-4 h-4" /> Xem trước tác động gộp hồ sơ
                    </div>
                    <div className="text-slate-200">
                      Hồ sơ giữ lại: <strong>{mergePreview.primary?.name}</strong> (#{mergePreview.primary?.id}) · Số đơn sẽ chuyển:{' '}
                      <strong>{mergePreview.duplicateOrdersCount}</strong>
                    </div>
                    {mergePreview.conflicts?.length > 0 && (
                      <div className="text-amber-300 space-y-0.5">
                        <div>Trường khác nhau (sẽ ưu tiên hồ sơ chính):</div>
                        {mergePreview.conflicts.map((cf) => (
                          <div key={cf.field} className="text-[11px]">
                            • {cf.label}: <strong>{cf.primaryValue}</strong> vs {cf.duplicateValue}
                          </div>
                        ))}
                      </div>
                    )}
                    <div className="flex justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setMergeTargetId('');
                          setMergePreview(null);
                        }}
                        className="px-3 py-1.5 rounded-lg bg-white/5 text-slate-200 cursor-pointer"
                      >
                        Huỷ
                      </button>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={handleConfirmMerge}
                        className="px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-semibold cursor-pointer"
                      >
                        Xác nhận gộp & Ghi nhật ký
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </DetailDrawer>
    </div>
  );
}
