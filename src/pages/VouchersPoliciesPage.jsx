import React, { useState, useEffect, useCallback } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { Ticket, Plus, ArrowUpRight, ShieldCheck } from 'lucide-react';
import { apiFetch, formatVND, formatDateVN } from '../api';
import PageHeader from '../components/ui/PageHeader';
import SummaryCards from '../components/ui/SummaryCards';
import FilterBar from '../components/ui/FilterBar';
import DetailDrawer from '../components/ui/DetailDrawer';
import { LoadingSkeleton, ErrorState, EmptyState, StatusBadge } from '../components/ui/StateBlocks';

export default function VouchersPoliciesPage() {
  const { user, refreshTick, triggerRefresh } = useOutletContext();
  const [vouchers, setVouchers] = useState([]);
  const [activeFilter, setActiveFilter] = useState('');
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs = activeFilter ? `?active=${activeFilter}` : '';
      const data = await apiFetch(`/api/vouchers${qs}`);
      setVouchers(data.vouchers || []);
    } catch (err) {
      setError(err.message || 'Không thể tải danh sách voucher');
    } finally {
      setLoading(false);
    }
  }, [activeFilter]);

  useEffect(() => {
    load();
  }, [load, refreshTick]);

  const filtered = vouchers.filter((v) => {
    const s = q.trim().toLowerCase();
    if (!s) return true;
    return (
      (v.code || '').toLowerCase().includes(s) ||
      (v.description || '').toLowerCase().includes(s) ||
      (v.conditions || '').toLowerCase().includes(s)
    );
  });

  async function handleSave(e) {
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

  const canEdit = user?.role !== 'viewer';
  const totalUses = vouchers.reduce((s, v) => s + (Number(v.used_count) || 0), 0);

  return (
    <div className="space-y-5">
      <PageHeader
        groupLabel="Bán hàng"
        title="Voucher và chính sách"
        description="Quản lý mã giảm giá, lượt sử dụng thực tế từ đơn hàng, phí vận chuyển và quy trình VietQR / COD."
        actions={
          canEdit && (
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
              className="px-4 py-2.5 min-h-[44px] sm:min-h-0 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Thêm voucher
            </button>
          )
        }
      />

      <SummaryCards
        columns={3}
        cards={[
          { label: 'Tổng mã ưu đãi', value: vouchers.length, icon: Ticket },
          { label: 'Đang hoạt động', value: vouchers.filter((v) => v.is_active === 1).length, icon: ShieldCheck },
          { label: 'Lượt dùng thực tế từ đơn', value: totalUses, icon: Ticket },
        ]}
      />

      <FilterBar
        searchValue={q}
        onSearchChange={setQ}
        searchPlaceholder="Tìm theo mã voucher hoặc điều kiện áp dụng..."
        filters={[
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
        ]}
        hasActiveFilters={Boolean(q || activeFilter)}
        onReset={() => {
          setQ('');
          setActiveFilter('');
        }}
      />

      {loading && vouchers.length === 0 ? (
        <LoadingSkeleton rows={4} />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : filtered.length === 0 ? (
        <EmptyState title="Chưa có mã ưu đãi phù hợp" description="Bấm Thêm voucher để tạo mã mới." />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filtered.map((v) => (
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
                  <div className="text-amber-300 font-semibold mt-0.5">{v.used_count} đơn</div>
                </div>
                <div>
                  <div className="text-slate-400">Tổng đã giảm</div>
                  <div className="text-emerald-300 font-semibold mt-0.5">{formatVND(v.total_discount_amount)}</div>
                </div>
              </div>

              {v.conditions && <div className="text-xs text-slate-300 leading-relaxed">{v.conditions}</div>}
              {v.policy_note && (
                <div className="text-xs text-slate-300 p-3 rounded-xl bg-amber-500/5 border border-amber-500/20">
                  <strong className="text-amber-300">Quy trình áp dụng:</strong> {v.policy_note}
                </div>
              )}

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

      {/* Chính sách thanh toán & vận chuyển */}
      <div className="qns-card p-5 space-y-2.5">
        <h2 className="text-sm font-semibold text-white">Quy trình thanh toán VietQR, COD & Phí vận chuyển</h2>
        <ul className="text-xs text-slate-300 space-y-1.5 list-disc pl-5 leading-relaxed">
          <li>
            <strong>Chuyển khoản VietQR:</strong> Đơn khởi tạo ở trạng thái <strong className="text-amber-300">Chờ thanh toán</strong>. Nhân viên đối soát ảnh chứng từ chuyển khoản đúng mã đơn và số tiền trước khi chuyển sang <strong className="text-emerald-300">Đã thanh toán</strong> và <strong className="text-emerald-300">Đã xác nhận</strong>. Đơn quá 24h chưa có chứng từ sẽ huỷ.
          </li>
          <li>
            <strong>Thanh toán khi nhận hàng (COD):</strong> Đơn vị vận chuyển mặc định là <strong>Viettel Post</strong>. Phí ship tiêu chuẩn 10.000 ₫ – 30.000 ₫ tại Hà Nội; miễn phí ship cho đơn đạt ngưỡng ưu đãi từ 500.000 ₫.
          </li>
        </ul>
      </div>

      <DetailDrawer
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={editing?.code ? `Voucher ${editing.code}` : 'Thêm voucher mới'}
      >
        {editing && (
          <form onSubmit={handleSave} className="space-y-3 text-xs">
            <div>
              <label className="text-slate-300 block mb-1.5" htmlFor="v-code">Mã voucher</label>
              <input
                id="v-code"
                required
                value={editing.code}
                onChange={(e) => setEditing({ ...editing, code: e.target.value.toUpperCase() })}
                className="qns-input w-full px-3 py-2 font-mono uppercase"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-slate-300 block mb-1.5" htmlFor="v-type">Loại giảm</label>
                <select
                  id="v-type"
                  value={editing.discount_type}
                  onChange={(e) => setEditing({ ...editing, discount_type: e.target.value })}
                  className="qns-input w-full px-3 py-2"
                >
                  <option value="percent">Theo phần trăm (%)</option>
                  <option value="fixed">Số tiền cố định (₫)</option>
                </select>
              </div>
              <div>
                <label className="text-slate-300 block mb-1.5" htmlFor="v-val">Giá trị giảm</label>
                <input
                  id="v-val"
                  type="number"
                  value={editing.discount_value}
                  onChange={(e) => setEditing({ ...editing, discount_value: Number(e.target.value) })}
                  className="qns-input w-full px-3 py-2"
                />
              </div>
            </div>
            <div>
              <label className="text-slate-300 block mb-1.5" htmlFor="v-desc">Mô tả</label>
              <input
                id="v-desc"
                value={editing.description || ''}
                onChange={(e) => setEditing({ ...editing, description: e.target.value })}
                className="qns-input w-full px-3 py-2"
              />
            </div>
            <div>
              <label className="text-slate-300 block mb-1.5" htmlFor="v-cond">Điều kiện áp dụng</label>
              <textarea
                id="v-cond"
                rows={3}
                value={editing.conditions || ''}
                onChange={(e) => setEditing({ ...editing, conditions: e.target.value })}
                className="qns-input w-full px-3 py-2"
              />
            </div>
            <div>
              <label className="text-slate-300 block mb-1.5" htmlFor="v-pol">Ghi chú quy trình</label>
              <textarea
                id="v-pol"
                rows={2}
                value={editing.policy_note || ''}
                onChange={(e) => setEditing({ ...editing, policy_note: e.target.value })}
                className="qns-input w-full px-3 py-2"
              />
            </div>
            <div>
              <label className="inline-flex items-center gap-2 text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editing.is_active === 1}
                  onChange={(e) => setEditing({ ...editing, is_active: e.target.checked ? 1 : 0 })}
                  className="accent-amber-400 w-4 h-4"
                />
                Đang áp dụng
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-white/10">
              <button type="button" onClick={() => setEditing(null)} className="px-4 py-2 rounded-xl bg-white/5 text-slate-200 cursor-pointer">
                Đóng
              </button>
              <button type="submit" disabled={saving} className="px-4 py-2 rounded-xl bg-amber-400 text-slate-950 font-semibold cursor-pointer">
                {saving ? 'Đang lưu...' : 'Lưu voucher'}
              </button>
            </div>
          </form>
        )}
      </DetailDrawer>
    </div>
  );
}
