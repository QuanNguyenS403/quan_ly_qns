import React, { useState, useEffect, useCallback } from 'react';
import { Link, useSearchParams, useOutletContext } from 'react-router-dom';
import { Ticket, Plus, ArrowUpRight, ShieldCheck, Shield } from 'lucide-react';
import { apiFetch, formatVND, formatDateVN } from '../api';
import PageHeader from '../components/ui/PageHeader';
import SummaryCards from '../components/ui/SummaryCards';
import FilterBar from '../components/ui/FilterBar';
import DetailDrawer from '../components/ui/DetailDrawer';
import { LoadingSkeleton, ErrorState, EmptyState, StatusBadge } from '../components/ui/StateBlocks';

export default function VouchersPoliciesPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { user, refreshTick, triggerRefresh } = useOutletContext();
  const tab = searchParams.get('tab') === 'policies' ? 'policies' : 'vouchers';

  const [vouchers, setVouchers] = useState([]);
  const [policies, setPolicies] = useState([]);
  const [activeFilter, setActiveFilter] = useState('');
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(null);
  const [editingPolicy, setEditingPolicy] = useState(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs = activeFilter ? `?active=${activeFilter}` : '';
      const [vData, pData] = await Promise.all([
        apiFetch(`/api/vouchers${qs}`),
        apiFetch('/api/policies'),
      ]);
      setVouchers(vData.vouchers || []);
      setPolicies(pData.policies || []);
    } catch (err) {
      setError(err.message || 'Không thể tải danh sách voucher và chính sách');
    } finally {
      setLoading(false);
    }
  }, [activeFilter]);

  useEffect(() => {
    load();
  }, [load, refreshTick]);

  const filteredVouchers = vouchers.filter((v) => {
    const s = q.trim().toLowerCase();
    if (!s) return true;
    return (
      (v.code || '').toLowerCase().includes(s) ||
      (v.description || '').toLowerCase().includes(s) ||
      (v.conditions || '').toLowerCase().includes(s)
    );
  });

  const filteredPolicies = policies.filter((p) => {
    const s = q.trim().toLowerCase();
    if (!s) return true;
    return (p.title || '').toLowerCase().includes(s) || (p.content || '').toLowerCase().includes(s);
  });

  async function handleSaveVoucher(e) {
    e.preventDefault();
    setSaving(true);
    try {
      await apiFetch('/api/vouchers', {
        method: 'POST',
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

  async function handleSavePolicy(e) {
    e.preventDefault();
    setSaving(true);
    try {
      await apiFetch('/api/policies', {
        method: 'POST',
        body: JSON.stringify(editingPolicy),
      });
      setEditingPolicy(null);
      load();
      triggerRefresh();
    } catch (err) {
      alert(err.message);
    } finally {
      setSaving(false);
    }
  }

  const canEdit = user?.role !== 'viewer';
  const totalUses = vouchers.reduce((s, v) => s + (Number(v.used_count) || 0), 0);

  return (
    <div className="space-y-5">
      <PageHeader
        groupLabel={tab === 'policies' ? 'Tư vấn & Bán hàng' : 'Bán hàng'}
        title="Voucher và chính sách"
        description="Tách riêng Mã giảm giá với Chính sách có ngày hiệu lực để cả Bán hàng và Tư vấn CSKH dùng chung một bản chuẩn."
        actions={
          canEdit && (
            tab === 'policies' ? (
              <button
                type="button"
                onClick={() =>
                  setEditingPolicy({
                    slug: '',
                    category: 'general',
                    title: '',
                    content: '',
                    effective_date: new Date().toISOString().slice(0, 10),
                    approved_by: user?.name || 'Chủ shop QNS',
                    is_active: 1,
                  })
                }
                className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" /> Thêm chính sách
              </button>
            ) : (
              <button
                type="button"
                onClick={() =>
                  setEditing({
                    code: '',
                    description: '',
                    discount_type: 'percent',
                    discount_value: 10,
                    min_order_amount: 0,
                    conditions: '',
                    valid_from: '',
                    valid_to: '',
                    is_active: 1,
                    policy_note: '',
                  })
                }
                className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" /> Thêm voucher
              </button>
            )
          )
        }
      />

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setSearchParams(new URLSearchParams(), { replace: true })}
          className={`px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-2 cursor-pointer ${
            tab === 'vouchers' ? 'bg-amber-400 text-slate-950' : 'bg-[#12151c] text-slate-200 border border-white/10'
          }`}
        >
          <Ticket className="w-4 h-4" /> Mã giảm giá ({vouchers.length})
        </button>
        <button
          type="button"
          onClick={() => setSearchParams(new URLSearchParams({ tab: 'policies' }), { replace: true })}
          className={`px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-2 cursor-pointer ${
            tab === 'policies' ? 'bg-amber-400 text-slate-950' : 'bg-[#12151c] text-slate-200 border border-white/10'
          }`}
        >
          <Shield className="w-4 h-4" /> Chính sách áp dụng ({policies.length})
        </button>
      </div>

      <SummaryCards
        columns={3}
        cards={[
          { label: 'Tổng mã ưu đãi', value: vouchers.length, icon: Ticket },
          { label: 'Lượt dùng thực tế từ đơn', value: totalUses, icon: ShieldCheck },
          { label: 'Chính sách đang hiệu lực', value: policies.filter((p) => p.is_active === 1).length, icon: Shield },
        ]}
      />

      <FilterBar
        searchValue={q}
        onSearchChange={setQ}
        searchPlaceholder={tab === 'policies' ? 'Tìm chính sách đổi size, VietQR, vận chuyển...' : 'Tìm theo mã voucher hoặc điều kiện áp dụng...'}
        filters={
          tab === 'vouchers'
            ? [
                {
                  key: 'active',
                  label: 'Hiệu lực',
                  allLabel: 'Tất cả trạng thái',
                  value: activeFilter,
                  onChange: setActiveFilter,
                  options: [
                    { value: '1', label: 'Đang chạy' },
                    { value: '0', label: 'Hết hạn / Tạm tắt' },
                  ],
                },
              ]
            : []
        }
        hasActiveFilters={Boolean(q || activeFilter)}
        onReset={() => {
          setQ('');
          setActiveFilter('');
        }}
      />

      {loading && vouchers.length === 0 && policies.length === 0 ? (
        <LoadingSkeleton rows={4} />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : tab === 'policies' ? (
        filteredPolicies.length === 0 ? (
          <EmptyState title="Chưa có chính sách phù hợp" />
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {filteredPolicies.map((p) => (
              <div key={p.id} className="qns-card p-5 space-y-2.5 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-sm font-semibold text-white">{p.title}</h3>
                      <StatusBadge code={p.is_active ? 'success' : 'error'} label={p.is_active ? 'Đang hiệu lực' : 'Ngưng áp dụng'} />
                    </div>
                    <div className="text-slate-400 mt-0.5">
                      Áp dụng từ: <strong className="text-slate-200">{formatDateVN(p.effective_date)}</strong> · Duyệt bởi: {p.approved_by || 'Chủ shop'}
                    </div>
                  </div>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => setEditingPolicy({ ...p })}
                      className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-200 cursor-pointer"
                    >
                      Sửa
                    </button>
                  )}
                </div>
                <p className="text-slate-200 leading-relaxed whitespace-pre-line">{p.content}</p>
              </div>
            ))}
          </div>
        )
      ) : filteredVouchers.length === 0 ? (
        <EmptyState title="Chưa có mã ưu đãi phù hợp" description="Bấm Thêm voucher để tạo mã mới." />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filteredVouchers.map((v) => (
            <div key={v.code} className="qns-card p-5 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-lg font-bold text-amber-300">{v.code}</span>
                    <StatusBadge code={v.is_active ? 'success' : 'error'} label={v.is_active ? 'Đang chạy' : 'Hết hạn'} />
                  </div>
                  <p className="text-xs text-slate-200 mt-1">{v.description}</p>
                </div>
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => setEditing({ ...v })}
                    className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-xs text-slate-200 cursor-pointer"
                  >
                    Sửa
                  </button>
                )}
              </div>

              <div className="grid grid-cols-3 gap-2 p-3 rounded-xl bg-white/[0.03] border border-white/10 text-xs">
                <div>
                  <div className="text-slate-400">Mức giảm</div>
                  <div className="text-white font-semibold mt-0.5">
                    {v.discount_type === 'percent' ? `${v.discount_value}%` : formatVND(v.discount_value)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-400">Lượt dùng thật</div>
                  <Link
                    to={`/don-hang?voucher=${encodeURIComponent(v.code)}`}
                    className="text-amber-300 hover:underline font-semibold mt-0.5 inline-block"
                  >
                    {v.used_count} đơn →
                  </Link>
                </div>
                <div>
                  <div className="text-slate-400">Tổng đã giảm</div>
                  <div className="text-emerald-300 font-semibold mt-0.5">{formatVND(v.total_discount_amount)}</div>
                </div>
              </div>

              {v.conditions && <div className="text-xs text-slate-300 leading-relaxed">{v.conditions}</div>}

              <div className="pt-2 border-t border-white/10 flex items-center justify-between text-xs">
                <span className="text-slate-400">
                  Hiệu lực: {v.valid_from ? formatDateVN(v.valid_from) : 'Không giới hạn'} →{' '}
                  {v.valid_to ? formatDateVN(v.valid_to) : 'Không giới hạn'}
                </span>
                <Link
                  to={`/don-hang?voucher=${encodeURIComponent(v.code)}`}
                  className="text-amber-300 hover:text-amber-200 inline-flex items-center gap-1 font-medium"
                >
                  Xem đơn đã dùng <ArrowUpRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}

      <DetailDrawer open={Boolean(editing)} onClose={() => setEditing(null)} title={editing?.code ? `Voucher ${editing.code}` : 'Thêm voucher mới'}>
        {editing && (
          <form onSubmit={handleSaveVoucher} className="space-y-3 text-xs">
            <div>
              <label className="text-slate-300 block mb-1.5" htmlFor="v-code">Mã voucher</label>
              <input id="v-code" required value={editing.code} onChange={(e) => setEditing({ ...editing, code: e.target.value.toUpperCase() })} className="qns-input w-full px-3 py-2 font-mono uppercase" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-slate-300 block mb-1.5" htmlFor="v-type">Loại giảm</label>
                <select id="v-type" value={editing.discount_type} onChange={(e) => setEditing({ ...editing, discount_type: e.target.value })} className="qns-input w-full px-3 py-2">
                  <option value="percent">Theo phần trăm (%)</option>
                  <option value="fixed">Số tiền cố định (₫)</option>
                </select>
              </div>
              <div>
                <label className="text-slate-300 block mb-1.5" htmlFor="v-val">Giá trị giảm</label>
                <input id="v-val" type="number" value={editing.discount_value} onChange={(e) => setEditing({ ...editing, discount_value: Number(e.target.value) })} className="qns-input w-full px-3 py-2" />
              </div>
            </div>
            <div>
              <label className="text-slate-300 block mb-1.5" htmlFor="v-desc">Mô tả</label>
              <input id="v-desc" value={editing.description || ''} onChange={(e) => setEditing({ ...editing, description: e.target.value })} className="qns-input w-full px-3 py-2" />
            </div>
            <div>
              <label className="text-slate-300 block mb-1.5" htmlFor="v-cond">Điều kiện áp dụng</label>
              <textarea id="v-cond" rows={3} value={editing.conditions || ''} onChange={(e) => setEditing({ ...editing, conditions: e.target.value })} className="qns-input w-full px-3 py-2" />
            </div>
            <div>
              <label className="inline-flex items-center gap-2 text-slate-200 cursor-pointer">
                <input type="checkbox" checked={editing.is_active === 1} onChange={(e) => setEditing({ ...editing, is_active: e.target.checked ? 1 : 0 })} className="accent-amber-400 w-4 h-4" />
                Đang áp dụng
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-white/10">
              <button type="button" onClick={() => setEditing(null)} className="px-4 py-2 rounded-xl bg-white/5 text-slate-200 cursor-pointer">Đóng</button>
              <button type="submit" disabled={saving} className="px-4 py-2 rounded-xl bg-amber-400 text-slate-950 font-semibold cursor-pointer">
                {saving ? 'Đang lưu...' : 'Lưu voucher'}
              </button>
            </div>
          </form>
        )}
      </DetailDrawer>

      <DetailDrawer open={Boolean(editingPolicy)} onClose={() => setEditingPolicy(null)} title={editingPolicy?.title || 'Chính sách áp dụng'}>
        {editingPolicy && (
          <form onSubmit={handleSavePolicy} className="space-y-3 text-xs">
            <div>
              <label className="text-slate-300 block mb-1.5" htmlFor="pol-title">Tiêu đề chính sách</label>
              <input id="pol-title" required value={editingPolicy.title || ''} onChange={(e) => setEditingPolicy({ ...editingPolicy, title: e.target.value })} className="qns-input w-full px-3 py-2" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-slate-300 block mb-1.5" htmlFor="pol-date">Ngày hiệu lực</label>
                <input id="pol-date" type="date" value={editingPolicy.effective_date || ''} onChange={(e) => setEditingPolicy({ ...editingPolicy, effective_date: e.target.value })} className="qns-input w-full px-3 py-2" />
              </div>
              <div>
                <label className="text-slate-300 block mb-1.5" htmlFor="pol-app">Người duyệt</label>
                <input id="pol-app" value={editingPolicy.approved_by || ''} onChange={(e) => setEditingPolicy({ ...editingPolicy, approved_by: e.target.value })} className="qns-input w-full px-3 py-2" />
              </div>
            </div>
            <div>
              <label className="text-slate-300 block mb-1.5" htmlFor="pol-content">Nội dung chính sách chuẩn</label>
              <textarea id="pol-content" rows={5} value={editingPolicy.content || ''} onChange={(e) => setEditingPolicy({ ...editingPolicy, content: e.target.value })} className="qns-input w-full px-3 py-2" />
            </div>
            <div>
              <label className="inline-flex items-center gap-2 text-slate-200 cursor-pointer">
                <input type="checkbox" checked={editingPolicy.is_active === 1} onChange={(e) => setEditingPolicy({ ...editingPolicy, is_active: e.target.checked ? 1 : 0 })} className="accent-amber-400 w-4 h-4" />
                Đang có hiệu lực
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-white/10">
              <button type="button" onClick={() => setEditingPolicy(null)} className="px-4 py-2 rounded-xl bg-white/5 text-slate-200 cursor-pointer">Đóng</button>
              <button type="submit" disabled={saving} className="px-4 py-2 rounded-xl bg-amber-400 text-slate-950 font-semibold cursor-pointer">
                {saving ? 'Đang lưu...' : 'Lưu chính sách'}
              </button>
            </div>
          </form>
        )}
      </DetailDrawer>
    </div>
  );
}
