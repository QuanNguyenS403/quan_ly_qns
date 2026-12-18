import React, { useState } from 'react';
import { Search, Eye, X, Truck, CreditCard } from 'lucide-react';
import { apiFetch, formatVND } from '../api';

export default function OrdersTab({ orders, onRefresh }) {
  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [selected, setSelected] = useState(null);
  const [items, setItems] = useState([]);
  const [saving, setSaving] = useState(false);

  const filtered = orders.filter((o) => {
    if (statusFilter && o.order_status !== statusFilter) return false;
    const s = q.trim().toLowerCase();
    if (!s) return true;
    return (
      (o.order_code || '').toLowerCase().includes(s) ||
      (o.customer_name || '').toLowerCase().includes(s) ||
      (o.phone || '').toLowerCase().includes(s) ||
      (o.products_summary || '').toLowerCase().includes(s)
    );
  });

  async function openOrder(o) {
    setSelected({ ...o });
    try {
      const data = await apiFetch(`/api/orders/${encodeURIComponent(o.order_code)}`);
      setItems(data.items || []);
    } catch {
      setItems([]);
    }
  }

  async function handleUpdate(e) {
    e.preventDefault();
    setSaving(true);
    try {
      await apiFetch(`/api/orders/${encodeURIComponent(selected.order_code)}`, {
        method: 'PATCH',
        body: JSON.stringify({
          order_status: selected.order_status,
          payment_status: selected.payment_status,
          tracking_code: selected.tracking_code,
          carrier: selected.carrier,
          notes: selected.notes,
        }),
      });
      setSelected(null);
      onRefresh();
    } catch (err) {
      alert(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Tìm mã đơn, tên khách, SĐT, sản phẩm..."
            className="w-full pl-10 pr-4 py-2 rounded-xl bg-[#12151c] border border-white/10 text-sm text-white focus:outline-none focus:border-amber-400/60"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3.5 py-2 rounded-xl bg-[#12151c] border border-white/10 text-sm text-slate-200 focus:outline-none"
        >
          <option value="">Tất cả trạng thái</option>
          <option value="CONFIRMED">CONFIRMED</option>
          <option value="PROCESSING">PROCESSING</option>
          <option value="SHIPPED">SHIPPED</option>
          <option value="DELIVERED">DELIVERED</option>
          <option value="CANCELLED">CANCELLED</option>
        </select>
      </div>

      <div className="bg-[#12151c] border border-white/10 rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-white/10 bg-white/[0.02] text-slate-400">
                <th className="p-3.5 font-medium">Mã đơn</th>
                <th className="p-3.5 font-medium">Ngày giờ</th>
                <th className="p-3.5 font-medium">Khách hàng</th>
                <th className="p-3.5 font-medium">Sản phẩm & Biến thể</th>
                <th className="p-3.5 font-medium">Tổng cộng</th>
                <th className="p-3.5 font-medium">Thanh toán</th>
                <th className="p-3.5 font-medium">Trạng thái</th>
                <th className="p-3.5 font-medium">Vận chuyển</th>
                <th className="p-3.5 font-medium text-right">Chi tiết</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {filtered.map((o) => (
                <tr key={o.order_code} className="hover:bg-white/[0.02]">
                  <td className="p-3.5 font-mono text-amber-300 font-medium">{o.order_code}</td>
                  <td className="p-3.5 text-slate-300 whitespace-nowrap">
                    {o.order_date} <span className="text-slate-500">{o.order_time}</span>
                  </td>
                  <td className="p-3.5">
                    <div className="text-white font-medium">{o.customer_name}</div>
                    <div className="text-[11px] text-slate-400">{o.phone}</div>
                  </td>
                  <td className="p-3.5">
                    <div className="text-slate-200">{o.products_summary}</div>
                    <div className="text-[11px] text-slate-400">{o.variants_summary} (SL: {o.quantities_summary})</div>
                  </td>
                  <td className="p-3.5 font-semibold text-white whitespace-nowrap">
                    {formatVND(o.total_amount)}
                    {o.voucher_code && (
                      <div className="text-[10px] text-emerald-300">Voucher: {o.voucher_code}</div>
                    )}
                  </td>
                  <td className="p-3.5">
                    <div className="text-slate-300">{o.payment_method}</div>
                    <div className="text-[11px] text-amber-300/80">{o.payment_status}</div>
                  </td>
                  <td className="p-3.5">
                    <span
                      className={`px-2 py-0.5 rounded-md text-[11px] font-medium ${
                        o.order_status === 'CONFIRMED' || o.order_status === 'DELIVERED'
                          ? 'bg-emerald-500/15 text-emerald-300'
                          : o.order_status === 'CANCELLED'
                          ? 'bg-rose-500/15 text-rose-300'
                          : 'bg-amber-500/15 text-amber-300'
                      }`}
                    >
                      {o.order_status}
                    </span>
                  </td>
                  <td className="p-3.5 text-slate-300">
                    <div>{o.carrier || '—'}</div>
                    {o.tracking_code && <div className="font-mono text-[11px] text-sky-300">{o.tracking_code}</div>}
                  </td>
                  <td className="p-3.5 text-right">
                    <button
                      onClick={() => openOrder(o)}
                      className="px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-200 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" /> Xem
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Order Detail Modal */}
      {selected && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#12151c] border border-white/10 rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6 space-y-5">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-xs text-amber-300 font-mono">{selected.order_code}</div>
                <h3 className="text-lg font-bold text-white">{selected.customer_name} · {selected.phone}</h3>
              </div>
              <button onClick={() => setSelected(null)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10 text-xs space-y-1.5">
              <div className="text-slate-400">Địa chỉ giao hàng:</div>
              <div className="text-white">{selected.full_address || selected.address}</div>
              <div className="text-slate-400">Email: <span className="text-slate-200">{selected.email || '—'}</span> · Nguồn: <span className="text-slate-200">{selected.source}</span></div>
            </div>

            {items.length > 0 && (
              <div>
                <div className="text-xs font-semibold text-slate-300 mb-2">Chi tiết sản phẩm trong đơn</div>
                <div className="border border-white/10 rounded-xl overflow-hidden">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-white/5 text-slate-400">
                      <tr>
                        <th className="p-2.5">Sản phẩm</th>
                        <th className="p-2.5">Màu / Size</th>
                        <th className="p-2.5">SL</th>
                        <th className="p-2.5 text-right">Thành tiền</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {items.map((it) => (
                        <tr key={it.id}>
                          <td className="p-2.5 text-white font-medium">{it.product_name}</td>
                          <td className="p-2.5 text-slate-300">{it.color} · {it.size}</td>
                          <td className="p-2.5 text-slate-300">{it.quantity}</td>
                          <td className="p-2.5 text-right text-amber-300 font-semibold">{formatVND(it.line_total)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            <form onSubmit={handleUpdate} className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs pt-2 border-t border-white/10">
              <div>
                <label className="text-slate-400 block mb-1">Trạng thái đơn hàng</label>
                <select
                  value={selected.order_status || ''}
                  onChange={(e) => setSelected({ ...selected, order_status: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg bg-[#0b0d12] border border-white/10 text-white"
                >
                  <option value="PROCESSING">PROCESSING</option>
                  <option value="CONFIRMED">CONFIRMED</option>
                  <option value="SHIPPED">SHIPPED</option>
                  <option value="DELIVERED">DELIVERED</option>
                  <option value="CANCELLED">CANCELLED</option>
                </select>
              </div>
              <div>
                <label className="text-slate-400 block mb-1">Trạng thái thanh toán</label>
                <select
                  value={selected.payment_status || ''}
                  onChange={(e) => setSelected({ ...selected, payment_status: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg bg-[#0b0d12] border border-white/10 text-white"
                >
                  <option value="UNPAID">UNPAID</option>
                  <option value="AWAITING_PAYMENT">AWAITING_PAYMENT</option>
                  <option value="PAID">PAID</option>
                  <option value="REFUNDED">REFUNDED</option>
                </select>
              </div>
              <div>
                <label className="text-slate-400 block mb-1">Đơn vị vận chuyển</label>
                <input
                  value={selected.carrier || ''}
                  onChange={(e) => setSelected({ ...selected, carrier: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg bg-[#0b0d12] border border-white/10 text-white"
                />
              </div>
              <div>
                <label className="text-slate-400 block mb-1">Mã vận đơn</label>
                <input
                  value={selected.tracking_code || ''}
                  onChange={(e) => setSelected({ ...selected, tracking_code: e.target.value })}
                  placeholder="VD: VTP123456789"
                  className="w-full px-3 py-2 rounded-lg bg-[#0b0d12] border border-white/10 text-white"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="text-slate-400 block mb-1">Ghi chú nội bộ / Audit log</label>
                <textarea
                  rows={3}
                  value={selected.notes || ''}
                  onChange={(e) => setSelected({ ...selected, notes: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg bg-[#0b0d12] border border-white/10 text-white"
                />
              </div>

              <div className="sm:col-span-2 flex justify-end gap-2 mt-2">
                <button
                  type="button"
                  onClick={() => setSelected(null)}
                  className="px-4 py-2 rounded-xl bg-white/5 text-slate-300 cursor-pointer"
                >
                  Đóng
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-xl bg-amber-400 text-slate-950 font-semibold cursor-pointer"
                >
                  {saving ? 'Đang lưu...' : 'Cập nhật đơn hàng'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
