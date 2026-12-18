import React, { useState } from 'react';
import { Search, Edit3, X } from 'lucide-react';
import { apiFetch, formatVND } from '../api';

export default function CustomersTab({ customers, onRefresh }) {
  const [q, setQ] = useState('');
  const [editing, setEditing] = useState(null);

  const filtered = customers.filter((c) => {
    const s = q.trim().toLowerCase();
    if (!s) return true;
    return (
      (c.name || '').toLowerCase().includes(s) ||
      (c.phone || '').toLowerCase().includes(s) ||
      (c.email || '').toLowerCase().includes(s) ||
      (c.province || '').toLowerCase().includes(s)
    );
  });

  async function handleSave(e) {
    e.preventDefault();
    await apiFetch(`/api/customers/${editing.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ tags: editing.tags, notes: editing.notes }),
    });
    setEditing(null);
    onRefresh();
  }

  return (
    <div className="space-y-5">
      <div className="relative max-w-md">
        <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Tìm khách hàng theo tên, SĐT, email, tỉnh/TP..."
          className="w-full pl-10 pr-4 py-2 rounded-xl bg-[#12151c] border border-white/10 text-sm text-white focus:outline-none focus:border-amber-400/60"
        />
      </div>

      <div className="bg-[#12151c] border border-white/10 rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-white/10 bg-white/[0.02] text-slate-400">
                <th className="p-3.5 font-medium">Khách hàng</th>
                <th className="p-3.5 font-medium">Liên hệ</th>
                <th className="p-3.5 font-medium">Khu vực</th>
                <th className="p-3.5 font-medium">Số đơn</th>
                <th className="p-3.5 font-medium">Tổng chi tiêu</th>
                <th className="p-3.5 font-medium">Đơn gần nhất</th>
                <th className="p-3.5 font-medium">Tags & Ghi chú</th>
                <th className="p-3.5 font-medium text-right">Sửa</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {filtered.map((c) => (
                <tr key={c.id} className="hover:bg-white/[0.02]">
                  <td className="p-3.5 text-white font-semibold">{c.name}</td>
                  <td className="p-3.5 text-slate-300">
                    <div>{c.phone || '—'}</div>
                    <div className="text-[11px] text-slate-400">{c.email || '—'}</div>
                  </td>
                  <td className="p-3.5 text-slate-300">
                    <div>{c.province || '—'}</div>
                    <div className="text-[11px] text-slate-500 max-w-xs truncate">{c.full_address}</div>
                  </td>
                  <td className="p-3.5 text-white font-medium">{c.total_orders}</td>
                  <td className="p-3.5 text-amber-300 font-semibold">{formatVND(c.total_spent)}</td>
                  <td className="p-3.5 text-slate-300">{c.last_order_date || '—'}</td>
                  <td className="p-3.5 text-slate-300 max-w-xs">
                    {c.tags && <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 text-[10px] mr-1">{c.tags}</span>}
                    <span className="text-[11px] text-slate-400">{c.notes}</span>
                  </td>
                  <td className="p-3.5 text-right">
                    <button
                      onClick={() => setEditing({ ...c })}
                      className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {editing && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#12151c] border border-white/10 rounded-2xl w-full max-w-md p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-semibold text-white">Ghi chú CRM: {editing.name}</h3>
              <button onClick={() => setEditing(null)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSave} className="space-y-3 text-xs">
              <div>
                <label className="text-slate-400 block mb-1">Tags (VD: VIP, Tester, Khách quen)</label>
                <input
                  value={editing.tags || ''}
                  onChange={(e) => setEditing({ ...editing, tags: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg bg-[#0b0d12] border border-white/10 text-white"
                />
              </div>
              <div>
                <label className="text-slate-400 block mb-1">Ghi chú chăm sóc khách hàng</label>
                <textarea
                  rows={3}
                  value={editing.notes || ''}
                  onChange={(e) => setEditing({ ...editing, notes: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg bg-[#0b0d12] border border-white/10 text-white"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setEditing(null)} className="px-4 py-2 rounded-xl bg-white/5 text-slate-300 cursor-pointer">
                  Hủy
                </button>
                <button type="submit" className="px-4 py-2 rounded-xl bg-amber-400 text-slate-950 font-semibold cursor-pointer">
                  Lưu CRM
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
