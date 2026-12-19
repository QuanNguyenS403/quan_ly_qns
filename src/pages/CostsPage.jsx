import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { Calculator, Coins, Package, Edit3, Scale } from 'lucide-react';
import { apiFetch, formatVND } from '../api';
import PageHeader from '../components/ui/PageHeader';
import SummaryCards from '../components/ui/SummaryCards';
import FilterBar from '../components/ui/FilterBar';
import DataTable from '../components/ui/DataTable';
import DetailDrawer from '../components/ui/DetailDrawer';
import { StatusBadge } from '../components/ui/StateBlocks';

const COST_CATEGORIES = {
  material: 'Nguyên vật liệu',
  production: 'Gia công & In mẫu',
  lookbook: 'Lookbook & Feedback',
  ads: 'Quảng cáo',
  equipment: 'Thiết bị & Hỗ trợ',
  other: 'Chi phí khác',
};

export default function CostsPage() {
  const { user, refreshTick, triggerRefresh, syncBrief } = useOutletContext();
  const [tab, setTab] = useState('batch'); // 'batch' | 'items' | 'reconcile'
  const [data, setData] = useState({ settlementText: '', costItems: [], productCosts: [], suppliers: [], totalCostSum: 0 });
  const [products, setProducts] = useState([]);
  const [category, setCategory] = useState('');
  const [supplier, setSupplier] = useState('');
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams({
        ...(category ? { category } : {}),
        ...(supplier ? { supplier } : {}),
        ...(q ? { q } : {}),
      });
      const [res, prodRes] = await Promise.all([
        apiFetch(`/api/costs?${qs.toString()}`),
        apiFetch('/api/products?pageSize=100'),
      ]);
      setData(res);
      setProducts(prodRes.products || []);
    } catch (err) {
      setError(err.message || 'Không thể tải dữ liệu chi phí');
    } finally {
      setLoading(false);
    }
  }, [category, supplier, q]);

  useEffect(() => {
    load();
  }, [load, refreshTick]);

  async function handleSave(e) {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);
    try {
      await apiFetch(`/api/costs/items/${editing.id}`, {
        method: 'PATCH',
        body: JSON.stringify(editing),
      });
      setEditing(null);
      load();
      triggerRefresh();
    } catch (err) {
      alert(err.message);
    } finally {
      setSaving(false);
    }
  }

  const canEdit = user?.role !== 'viewer';
  const distinctCostModels = useMemo(
    () => new Set((data.productCosts || []).map((pc) => pc.product_id || pc.variant_label).filter(Boolean)).size,
    [data.productCosts]
  );

  const columns = useMemo(
    () => [
      { key: 'name', label: 'Hạng mục / Nguyên vật liệu', alwaysVisible: true, render: (r) => <span className="font-semibold text-white">{r.name}</span> },
      {
        key: 'category',
        label: 'Loại chi phí',
        render: (r) => <StatusBadge code={r.category} label={COST_CATEGORIES[r.category] || r.category} />,
        exportValue: (r) => COST_CATEGORIES[r.category] || r.category,
      },
      { key: 'supplier', label: 'Xưởng / Nhà cung cấp' },
      { key: 'unit', label: 'Đơn vị' },
      { key: 'quantity', label: 'Số lượng', render: (r) => <span>{r.quantity != null ? r.quantity : '—'}</span> },
      { key: 'unit_price', label: 'Đơn giá', render: (r) => <span>{r.unit_price != null ? formatVND(r.unit_price) : '—'}</span> },
      { key: 'total_amount', label: 'Thành tiền', render: (r) => <span className="text-amber-300 font-semibold">{formatVND(r.total_amount)}</span> },
      { key: 'used_note', label: 'Đã sử dụng', render: (r) => <span>{r.used_note || '—'}</span> },
      { key: 'stock_remaining', label: 'Tồn kho NVL', render: (r) => <span>{r.stock_remaining != null ? r.stock_remaining : '—'}</span> },
      {
        key: 'actions',
        label: 'Sửa',
        alwaysVisible: true,
        noExport: true,
        tdClass: 'text-right',
        render: (r) =>
          canEdit ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setEditing({ ...r });
              }}
              className="px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-200 inline-flex items-center gap-1 cursor-pointer"
            >
              <Edit3 className="w-3.5 h-3.5" /> Sửa
            </button>
          ) : null,
      },
    ],
    [canEdit]
  );

  const missingCostProducts = useMemo(() => {
    const costIds = new Set((data.productCosts || []).map((pc) => pc.product_id).filter(Boolean));
    return products.filter((p) => !costIds.has(p.id));
  }, [products, data.productCosts]);

  return (
    <div className="space-y-5">
      <PageHeader
        groupLabel="Sản phẩm và kho"
        title="Giá vốn và chi phí"
        description="Tách 3 góc nhìn: Giá vốn theo lô/size, 24 khoản chi vận hành và Đối soát độ phủ giá vốn."
        lastUpdatedAt={syncBrief?.lastSyncedAt}
        dataSource="sheet"
      />

      <SummaryCards
        columns={3}
        cards={[
          { label: 'Tổng tất toán Sheet Kế Toán', value: data.settlementText || formatVND(data.totalCostSum), sub: 'Số chốt trên tab Kế Toán', icon: Coins },
          { label: 'Tổng khoản chi theo bộ lọc', value: formatVND(data.totalCostSum), sub: `${data.costItems.length} khoản đang hiển thị`, icon: Calculator },
          { label: 'Giá vốn đã khớp', value: `${data.productCosts.length} biến thể (${distinctCostModels} mẫu)`, sub: `${missingCostProducts.length} mẫu chưa có giá vốn`, icon: Package },
        ]}
      />

      <div className="flex flex-wrap gap-2">
        {[
          { id: 'batch', label: `Giá vốn theo lô (${data.productCosts.length} size / ${distinctCostModels} mẫu)` },
          { id: 'items', label: `Khoản chi vận hành (${data.costItems.length})` },
          { id: 'reconcile', label: `Đối soát độ phủ giá vốn (${missingCostProducts.length} thiếu)` },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer transition ${
              tab === t.id ? 'bg-amber-400 text-slate-950' : 'bg-[#12151c] text-slate-200 border border-white/10 hover:bg-white/5'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'batch' && (
        <div className="qns-card p-5 space-y-3">
          <div>
            <h2 className="text-sm font-semibold text-white">Giá vốn theo lô & biến thể size</h2>
            <p className="text-xs text-slate-400">
              Lưu ý: Số lượng lô sản xuất không đồng nghĩa tồn kho hiện tại; lãi gộp/bộ tính từ giá bán hiện hành trừ giá vốn lô.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-white/10 text-slate-300">
                  <th className="pb-2.5">Mẫu & Size</th>
                  <th className="pb-2.5">Liên kết sản phẩm</th>
                  <th className="pb-2.5">SL lô</th>
                  <th className="pb-2.5">Giá vốn / bộ</th>
                  <th className="pb-2.5">Tổng chi lô</th>
                  <th className="pb-2.5">Giá bán</th>
                  <th className="pb-2.5">Lãi gộp / bộ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {data.productCosts.map((pc) => (
                  <tr key={pc.id} className="hover:bg-white/[0.02]">
                    <td className="py-3 font-semibold text-white">{pc.variant_label}</td>
                    <td className="py-3">
                      {pc.product_id ? (
                        <Link to={`/san-pham/${encodeURIComponent(pc.product_id)}`} className="text-amber-300 hover:underline">
                          {pc.product_name}
                        </Link>
                      ) : (
                        <span className="text-slate-400">Chưa gắn sản phẩm</span>
                      )}
                    </td>
                    <td className="py-3 text-slate-200">{pc.batch_qty} bộ</td>
                    <td className="py-3 text-sky-300 font-semibold">{formatVND(pc.unit_cost)}</td>
                    <td className="py-3 text-slate-200">{formatVND(pc.total_cost)}</td>
                    <td className="py-3 text-white">{pc.selling_price ? formatVND(pc.selling_price) : '—'}</td>
                    <td className="py-3 font-semibold text-emerald-300">
                      {pc.gross_profit != null ? formatVND(pc.gross_profit) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'items' && (
        <>
          <FilterBar
            searchValue={q}
            onSearchChange={setQ}
            searchPlaceholder="Tìm nguyên vật liệu, xưởng, ghi chú..."
            filters={[
              {
                key: 'category',
                label: 'Loại chi phí',
                allLabel: 'Tất cả loại chi phí',
                value: category,
                onChange: setCategory,
                options: Object.entries(COST_CATEGORIES).map(([value, label]) => ({ value, label })),
              },
              {
                key: 'supplier',
                label: 'Xưởng / NCC',
                allLabel: 'Tất cả xưởng / NCC',
                value: supplier,
                onChange: setSupplier,
                options: (data.suppliers || []).map((s) => ({ value: s, label: s })),
              },
            ]}
            hasActiveFilters={Boolean(q || category || supplier)}
            onReset={() => {
              setQ('');
              setCategory('');
              setSupplier('');
            }}
          />

          <DataTable
            tableId="costs"
            columns={columns}
            rows={data.costItems}
            rowKey={(r) => r.id}
            loading={loading}
            error={error}
            onRetry={load}
            canExport={canEdit}
            exportFileName="chi-phi-qns"
            emptyTitle="Chưa có khoản chi phù hợp"
            emptyDescription="Thử thay đổi bộ lọc hoặc đồng bộ lại dữ liệu Kế Toán."
          />
        </>
      )}

      {tab === 'reconcile' && (
        <div className="qns-card p-5 space-y-4 text-xs">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Scale className="w-4 h-4 text-amber-300" /> Đối soát phạm vi giá vốn trên danh mục sản phẩm
          </div>
          <p className="text-slate-300">
            Hiện có <strong className="text-white">{distinctCostModels}</strong> / <strong className="text-white">{products.length}</strong> mẫu có bảng giá vốn theo lô ({data.productCosts.length} biến thể size). Các mẫu dưới đây chưa có giá vốn — hệ thống sẽ gắn nhãn “Thiếu giá vốn” thay vì tự tính bằng 0₫:
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {missingCostProducts.map((p) => (
              <Link
                key={p.id}
                to={`/san-pham/${encodeURIComponent(p.id)}`}
                className="p-3 rounded-xl bg-white/[0.03] hover:bg-white/[0.06] border border-white/10 flex items-center justify-between gap-2"
              >
                <div>
                  <div className="font-semibold text-white">{p.name}</div>
                  <div className="text-slate-400">{p.collection || 'QuanNguyen·S'} · Tồn: {p.stock_state === 'unknown' ? 'Chưa xác minh' : `${p.total_stock} bộ`}</div>
                </div>
                <StatusBadge code="unknown" label="Thiếu giá vốn" />
              </Link>
            ))}
          </div>
        </div>
      )}

      <DetailDrawer
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={editing?.name || ''}
        subtitle="Chỉnh sửa khoản chi phí"
      >
        {editing && (
          <form onSubmit={handleSave} className="space-y-3 text-xs">
            <div>
              <label className="text-slate-300 block mb-1.5" htmlFor="c-name">Tên hạng mục</label>
              <input id="c-name" value={editing.name || ''} onChange={(e) => setEditing({ ...editing, name: e.target.value })} className="qns-input w-full px-3 py-2" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-slate-300 block mb-1.5" htmlFor="c-cat">Loại chi phí</label>
                <select id="c-cat" value={editing.category} onChange={(e) => setEditing({ ...editing, category: e.target.value })} className="qns-input w-full px-3 py-2">
                  {Object.entries(COST_CATEGORIES).map(([v, l]) => (
                    <option key={v} value={v}>{l}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-slate-300 block mb-1.5" htmlFor="c-sup">Xưởng / NCC</label>
                <input id="c-sup" value={editing.supplier || ''} onChange={(e) => setEditing({ ...editing, supplier: e.target.value })} className="qns-input w-full px-3 py-2" />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="text-slate-300 block mb-1.5" htmlFor="c-qty">Số lượng</label>
                <input id="c-qty" type="number" value={editing.quantity ?? ''} onChange={(e) => setEditing({ ...editing, quantity: e.target.value })} className="qns-input w-full px-3 py-2" />
              </div>
              <div>
                <label className="text-slate-300 block mb-1.5" htmlFor="c-up">Đơn giá (₫)</label>
                <input id="c-up" type="number" value={editing.unit_price ?? ''} onChange={(e) => setEditing({ ...editing, unit_price: e.target.value })} className="qns-input w-full px-3 py-2" />
              </div>
              <div>
                <label className="text-slate-300 block mb-1.5" htmlFor="c-tot">Thành tiền (₫)</label>
                <input id="c-tot" type="number" value={editing.total_amount ?? 0} onChange={(e) => setEditing({ ...editing, total_amount: Number(e.target.value) })} className="qns-input w-full px-3 py-2" />
              </div>
            </div>
            <div>
              <label className="text-slate-300 block mb-1.5" htmlFor="c-note">Ghi chú</label>
              <textarea id="c-note" rows={3} value={editing.notes || ''} onChange={(e) => setEditing({ ...editing, notes: e.target.value })} className="qns-input w-full px-3 py-2" />
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-white/10">
              <button type="button" onClick={() => setEditing(null)} className="px-4 py-2 rounded-xl bg-white/5 text-slate-200 cursor-pointer">Đóng</button>
              <button type="submit" disabled={saving} className="px-4 py-2 rounded-xl bg-amber-400 text-slate-950 font-semibold cursor-pointer">
                {saving ? 'Đang lưu...' : 'Lưu thay đổi'}
              </button>
            </div>
          </form>
        )}
      </DetailDrawer>
    </div>
  );
}
