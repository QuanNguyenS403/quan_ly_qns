import React, { useState } from 'react';
import { Plus, Search, ExternalLink, Star, Package, Edit3, X } from 'lucide-react';
import { apiFetch, formatVND } from '../api';

export default function ProductsTab({ products, onRefresh }) {
  const [q, setQ] = useState('');
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);

  const filtered = products.filter((p) => {
    const s = q.trim().toLowerCase();
    if (!s) return true;
    return (
      (p.name || '').toLowerCase().includes(s) ||
      (p.id || '').toLowerCase().includes(s) ||
      (p.collection || '').toLowerCase().includes(s) ||
      (p.fabric || '').toLowerCase().includes(s)
    );
  });

  async function handleSave(e) {
    e.preventDefault();
    setSaving(true);
    try {
      if (editing._isNew) {
        await apiFetch('/api/products', { method: 'POST', body: JSON.stringify(editing) });
      } else {
        await apiFetch(`/api/products/${encodeURIComponent(editing.id)}`, {
          method: 'PUT',
          body: JSON.stringify(editing),
        });
      }
      setEditing(null);
      onRefresh();
    } catch (err) {
      alert(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Tìm theo tên bộ Pyjama, mã SP, chất liệu..."
            className="w-full pl-10 pr-4 py-2 rounded-xl bg-[#12151c] border border-white/10 text-sm text-white focus:outline-none focus:border-amber-400/60"
          />
        </div>
        <button
          onClick={() =>
            setEditing({
              _isNew: true,
              id: '',
              name: '',
              subtitle: '',
              collection: 'Thu Đông 2026',
              price: 0,
              color_pattern: '',
              sizes: 'S, M',
              stock_detail: '',
              total_stock: 0,
              fabric: '',
              gsm_standard: '',
              feng_shui: '',
              website_url: 'https://quannguyens.com/san-pham/',
              status: 'active',
            })
          }
          className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
        >
          <Plus className="w-4 h-4" /> Thêm sản phẩm
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {filtered.map((p) => (
          <div key={p.id} className="bg-[#12151c] border border-white/10 rounded-2xl p-5 flex flex-col justify-between">
            <div>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="text-[11px] uppercase tracking-wider text-amber-300/90 font-medium">
                    {p.collection || 'QuanNguyenS'} · {p.source === 'website' ? 'Sitemap Live' : 'Sheet/Catalog'}
                  </span>
                  <h3 className="text-lg font-bold text-white mt-0.5">{p.name}</h3>
                  <p className="text-xs text-slate-400 mt-0.5">{p.subtitle}</p>
                </div>
                <button
                  onClick={() => setEditing({ ...p, _isNew: false })}
                  className="p-2 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 cursor-pointer"
                  title="Chỉnh sửa"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="mt-4 flex items-baseline justify-between">
                <div className="text-xl font-bold text-amber-300">
                  {p.price > 0 ? formatVND(p.price) : 'Chưa cập nhật giá'}
                </div>
                <div className="flex items-center gap-1 text-xs text-slate-300">
                  <Star className="w-3.5 h-3.5 text-amber-400 fill-amber-400" />
                  <span>{p.rating || 5.0}</span>
                  <span className="text-slate-500">({p.review_count || 0})</span>
                </div>
              </div>

              <div className="mt-4 space-y-2 text-xs text-slate-300 border-t border-white/10 pt-3">
                <div className="flex justify-between">
                  <span className="text-slate-400">Màu & Size:</span>
                  <span className="text-right font-medium">{p.color_pattern || '—'} · {p.sizes || '—'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Tồn kho:</span>
                  <span className="text-emerald-300 font-semibold">{p.total_stock || 0} bộ</span>
                </div>
                {p.stock_detail && <div className="text-[11px] text-slate-400">{p.stock_detail}</div>}
                {p.fabric && (
                  <div className="pt-1">
                    <span className="text-slate-400">Chất liệu: </span>
                    <span>{p.fabric}</span>
                  </div>
                )}
                {p.gsm_standard && <div className="text-[11px] text-slate-400">{p.gsm_standard}</div>}
                {p.feng_shui && (
                  <div className="p-2 rounded-lg bg-amber-500/5 border border-amber-500/15 text-[11px] text-amber-200/90">
                    Ngũ hành: {p.feng_shui}
                  </div>
                )}
              </div>
            </div>

            <div className="mt-4 pt-3 border-t border-white/10 flex items-center justify-between text-xs">
              <span className="font-mono text-slate-500">{p.id}</span>
              {p.website_url && (
                <a
                  href={p.website_url}
                  target="_blank"
                  rel="noreferrer"
                  className="text-amber-300 hover:text-amber-200 inline-flex items-center gap-1"
                >
                  Xem trên web <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Edit/Create Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#12151c] border border-white/10 rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-semibold text-white">
                {editing._isNew ? 'Thêm sản phẩm mới' : `Chỉnh sửa: ${editing.name}`}
              </h3>
              <button onClick={() => setEditing(null)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="text-slate-400 block mb-1">Mã SP / Slug</label>
                <input
                  required
                  disabled={!editing._isNew}
                  value={editing.id}
                  onChange={(e) => setEditing({ ...editing, id: e.target.value, slug: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg bg-[#0b0d12] border border-white/10 text-white disabled:opacity-50"
                />
              </div>
              <div>
                <label className="text-slate-400 block mb-1">Tên Bộ Pyjama</label>
                <input
                  required
                  value={editing.name}
                  onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg bg-[#0b0d12] border border-white/10 text-white"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="text-slate-400 block mb-1">Phụ đề / Phong cách</label>
                <input
                  value={editing.subtitle || ''}
                  onChange={(e) => setEditing({ ...editing, subtitle: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg bg-[#0b0d12] border border-white/10 text-white"
                />
              </div>
              <div>
                <label className="text-slate-400 block mb-1">Giá bán (VNĐ)</label>
                <input
                  type="number"
                  value={editing.price || 0}
                  onChange={(e) => setEditing({ ...editing, price: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-lg bg-[#0b0d12] border border-white/10 text-white"
                />
              </div>
              <div>
                <label className="text-slate-400 block mb-1">Tổng tồn kho</label>
                <input
                  type="number"
                  value={editing.total_stock || 0}
                  onChange={(e) => setEditing({ ...editing, total_stock: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-lg bg-[#0b0d12] border border-white/10 text-white"
                />
              </div>
              <div>
                <label className="text-slate-400 block mb-1">Màu sắc & Họa tiết</label>
                <input
                  value={editing.color_pattern || ''}
                  onChange={(e) => setEditing({ ...editing, color_pattern: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg bg-[#0b0d12] border border-white/10 text-white"
                />
              </div>
              <div>
                <label className="text-slate-400 block mb-1">Kích cỡ khả dụng</label>
                <input
                  value={editing.sizes || ''}
                  onChange={(e) => setEditing({ ...editing, sizes: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg bg-[#0b0d12] border border-white/10 text-white"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="text-slate-400 block mb-1">Chất liệu vải</label>
                <input
                  value={editing.fabric || ''}
                  onChange={(e) => setEditing({ ...editing, fabric: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg bg-[#0b0d12] border border-white/10 text-white"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="text-slate-400 block mb-1">Bản mệnh Ngũ Hành</label>
                <input
                  value={editing.feng_shui || ''}
                  onChange={(e) => setEditing({ ...editing, feng_shui: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg bg-[#0b0d12] border border-white/10 text-white"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="text-slate-400 block mb-1">Link Website</label>
                <input
                  value={editing.website_url || ''}
                  onChange={(e) => setEditing({ ...editing, website_url: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg bg-[#0b0d12] border border-white/10 text-white"
                />
              </div>

              <div className="sm:col-span-2 flex justify-end gap-2 mt-3">
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className="px-4 py-2 rounded-xl bg-white/5 text-slate-300 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-xl bg-amber-400 text-slate-950 font-semibold cursor-pointer"
                >
                  {saving ? 'Đang lưu...' : 'Lưu sản phẩm'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
