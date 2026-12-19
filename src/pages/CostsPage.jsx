import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { Calculator, Coins, Package, Edit3 } from 'lucide-react';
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
  const [data, setData] = useState({ settlementText: '', costItems: [], productCosts: [], suppliers: [], totalCostSum: 0 });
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
      const res = await apiFetch(`/api/costs?${qs.toString()}`);
      setData(res);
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
      { key: 'stock_remaining', label: 'Tồn kho', render: (r) => <span>{r.stock_remaining != null ? r.stock_remaining : '—'}</span> },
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

  return (
    <div className="space-y-5">
      <PageHeader
        groupLabel="Sản phẩm và kho"
        title="Giá vốn và chi phí"
        description="Theo dõi nguyên vật liệu, chi phí xưởng, tất toán và lãi gộp từng bộ pyjama."
        lastUpdatedAt={syncBrief?.lastSyncedAt}
        dataSource="sheet"
      />

      <SummaryCards
        columns={3}
        cards={[
          { label: 'Tổng tất toán ghi nhận', value: data.settlementText || formatVND(data.totalCostSum), icon: Coins },
          { label: 'Tổng khoản chi theo lọc', value: formatVND(data.totalCostSum), sub: `${data.costItems.length} hạng mục`, icon: Calculator },
          { label: 'Mẫu có giá vốn liên kết', value: data.productCosts.length, icon: Package },
        ]}
      />

      {/* Giá vốn từng bộ nối với Sản phẩm */}
      <div className="qns-card p-5 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-white">Giá vốn & Lãi gộp từng bộ Pyjama</h2>
            <p className="text-xs text-slate-400">Lãi gộp = Giá bán hiện tại trừ Giá vốn sản xuất mỗi bộ</p>
          </div>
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
        exportFileName="chi-phi-qns"
        emptyTitle="Chưa có khoản chi phù hợp"
        emptyDescription="Thử thay đổi bộ lọc hoặc đồng bộ lại dữ liệu Kế Toán."
      />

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
