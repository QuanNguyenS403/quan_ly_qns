import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, X, ShoppingBag, Users, Package, Sparkles, ArrowRight } from 'lucide-react';
import { apiFetch } from '../../api';
import { formatVND } from '../../lib/format';
import { getOrderStatusLabel } from '../../lib/labels';

export default function GlobalSearchModal({ open, onClose }) {
  const [q, setQ] = useState('');
  const [results, setResults] = useState({ orders: [], customers: [], products: [], creators: [] });
  const [loading, setLoading] = useState(false);
  const inputRef = useRef(null);
  const navigate = useNavigate();

  useEffect(() => {
    if (open) {
      setQ('');
      setResults({ orders: [], customers: [], products: [], creators: [] });
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    const trimmed = q.trim();
    if (!trimmed) {
      setResults({ orders: [], customers: [], products: [], creators: [] });
      return;
    }
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const data = await apiFetch(`/api/search?q=${encodeURIComponent(trimmed)}`);
        setResults({
          orders: data.orders || [],
          customers: data.customers || [],
          products: data.products || [],
          creators: data.creators || [],
        });
      } catch {
        // ignore transient search errors
      } finally {
        setLoading(false);
      }
    }, 180);
    return () => clearTimeout(timer);
  }, [q, open]);

  if (!open) return null;

  function go(path) {
    onClose();
    navigate(path);
  }

  const totalFound =
    results.orders.length +
    results.customers.length +
    results.products.length +
    results.creators.length;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-start justify-center pt-14 sm:pt-20 px-4"
      role="dialog"
      aria-modal="true"
      aria-label="Tìm kiếm toàn hệ thống"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl bg-[#12151c] border border-white/15 rounded-2xl shadow-2xl overflow-hidden">
        <div className="flex items-center gap-3 px-4 py-3 border-b border-white/10">
          <Search className="w-5 h-5 text-amber-300 shrink-0" />
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Nhập mã đơn, tên khách, SĐT, tên bộ pyjama hoặc creator..."
            className="flex-1 bg-transparent text-sm text-white placeholder:text-slate-400 focus:outline-none min-h-[36px]"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng tìm kiếm"
            className="p-2 min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 rounded-lg text-slate-300 hover:text-white cursor-pointer flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[65vh] overflow-y-auto p-3 space-y-4">
          {!q.trim() && (
            <div className="py-8 text-center text-xs text-slate-400">
              Gõ từ khoá để tìm nhanh trên toàn bộ Đơn hàng, Khách hàng, Sản phẩm và Creator.
            </div>
          )}

          {q.trim() && loading && (
            <div className="py-6 text-center text-xs text-slate-400">Đang tìm kiếm...</div>
          )}

          {q.trim() && !loading && totalFound === 0 && (
            <div className="py-8 text-center text-xs text-slate-400">
              Không tìm thấy kết quả phù hợp cho “<strong className="text-white">{q}</strong>”.
            </div>
          )}

          {results.orders.length > 0 && (
            <div className="space-y-1">
              <div className="px-2 text-xs font-semibold text-amber-300 flex items-center gap-1.5">
                <ShoppingBag className="w-3.5 h-3.5" /> Đơn hàng
              </div>
              {results.orders.map((o) => (
                <button
                  key={o.order_code}
                  type="button"
                  onClick={() => go(`/don-hang/${encodeURIComponent(o.order_code)}`)}
                  className="w-full text-left px-3 py-2.5 rounded-xl hover:bg-white/5 flex items-center justify-between gap-3 text-xs cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-white truncate">
                      <span className="font-mono text-amber-300">{o.order_code}</span> · {o.customer_name}
                    </div>
                    <div className="text-slate-400 truncate">
                      {o.products_summary || '—'} · {getOrderStatusLabel(o.order_status)}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-semibold text-white">{formatVND(o.total_amount)}</span>
                    <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
                  </div>
                </button>
              ))}
            </div>
          )}

          {results.customers.length > 0 && (
            <div className="space-y-1">
              <div className="px-2 text-xs font-semibold text-emerald-300 flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5" /> Khách hàng
              </div>
              {results.customers.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => go(`/khach-hang/${c.id}`)}
                  className="w-full text-left px-3 py-2.5 rounded-xl hover:bg-white/5 flex items-center justify-between gap-3 text-xs cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-white truncate">{c.name}</div>
                    <div className="text-slate-400 truncate">
                      {c.phone || 'Chưa có SĐT'} · {c.province || 'Chưa rõ khu vực'}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-amber-300 font-semibold">{c.total_orders} đơn</span>
                    <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
                  </div>
                </button>
              ))}
            </div>
          )}

          {results.products.length > 0 && (
            <div className="space-y-1">
              <div className="px-2 text-xs font-semibold text-sky-300 flex items-center gap-1.5">
                <Package className="w-3.5 h-3.5" /> Sản phẩm
              </div>
              {results.products.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => go(`/san-pham/${encodeURIComponent(p.id)}`)}
                  className="w-full text-left px-3 py-2.5 rounded-xl hover:bg-white/5 flex items-center justify-between gap-3 text-xs cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-white truncate">{p.name}</div>
                    <div className="text-slate-400 truncate">
                      {p.collection || 'QuanNguyen·S'} · Tồn {p.total_stock || 0} bộ
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-amber-300 font-semibold">
                      {p.price > 0 ? formatVND(p.price) : 'Chưa có giá'}
                    </span>
                    <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
                  </div>
                </button>
              ))}
            </div>
          )}

          {results.creators.length > 0 && (
            <div className="space-y-1">
              <div className="px-2 text-xs font-semibold text-violet-300 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" /> Creator
              </div>
              {results.creators.map((cr, idx) => (
                <button
                  key={cr.id || idx}
                  type="button"
                  onClick={() => go(`/creator?q=${encodeURIComponent(cr.name || cr.tiktok_id || '')}`)}
                  className="w-full text-left px-3 py-2.5 rounded-xl hover:bg-white/5 flex items-center justify-between gap-3 text-xs cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-white truncate">{cr.name}</div>
                    <div className="text-slate-400 truncate">
                      {cr.creator_type} · {cr.tiktok_id || cr.niche || '—'}
                    </div>
                  </div>
                  <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
