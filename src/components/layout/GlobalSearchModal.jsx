import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Search,
  X,
  ShoppingBag,
  Users,
  Package,
  Layers,
  Sparkles,
  MessageSquareQuote,
  Shield,
  Ticket,
  Globe,
  StickyNote,
  Compass,
  ArrowRight,
} from 'lucide-react';
import { apiFetch } from '../../api';
import { formatVND } from '../../lib/format';
import { getOrderStatusLabel } from '../../lib/labels';

const EMPTY_RESULTS = {
  variants: [],
  orders: [],
  products: [],
  customers: [],
  scripts: [],
  policies: [],
  vouchers: [],
  creators: [],
  projects: [],
  notes: [],
  screens: [],
};

export default function GlobalSearchModal({ open, onClose }) {
  const [q, setQ] = useState('');
  const [results, setResults] = useState(EMPTY_RESULTS);
  const [loading, setLoading] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef(null);
  const navigate = useNavigate();

  useEffect(() => {
    if (open) {
      setQ('');
      setResults(EMPTY_RESULTS);
      setActiveIndex(0);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const trimmed = q.trim();
    if (!trimmed) {
      setResults(EMPTY_RESULTS);
      setActiveIndex(0);
      return;
    }
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const data = await apiFetch(`/api/search?q=${encodeURIComponent(trimmed)}`);
        setResults({ ...EMPTY_RESULTS, ...(data || {}) });
        setActiveIndex(0);
      } catch {
        // ignore transient errors
      } finally {
        setLoading(false);
      }
    }, 160);
    return () => clearTimeout(timer);
  }, [q, open]);

  const flatItems = useMemo(() => {
    const list = [];
    const pushGroup = (items, mapFn) => {
      items.slice(0, 3).forEach((item) => list.push(mapFn(item)));
    };
    pushGroup(results.variants, (v) => ({
      key: `var-${v.id}`,
      path: `/san-pham/${encodeURIComponent(v.product_id)}?view=inventory`,
    }));
    pushGroup(results.orders, (o) => ({
      key: `ord-${o.order_code}`,
      path: `/don-hang/${encodeURIComponent(o.order_code)}`,
    }));
    pushGroup(results.products, (p) => ({
      key: `prod-${p.id}`,
      path: `/san-pham/${encodeURIComponent(p.id)}`,
    }));
    pushGroup(results.scripts, (s) => ({
      key: `scr-${s.id}`,
      path: `/kich-ban-chot-don/${encodeURIComponent(s.external_key || s.id)}`,
    }));
    pushGroup(results.policies, (p) => ({
      key: `pol-${p.id}`,
      path: `/voucher-chinh-sach?tab=policies`,
    }));
    pushGroup(results.vouchers, (v) => ({
      key: `vou-${v.code}`,
      path: `/voucher-chinh-sach`,
    }));
    pushGroup(results.customers, (c) => ({
      key: `cus-${c.id}`,
      path: `/khach-hang/${c.id}`,
    }));
    pushGroup(results.creators, (c) => ({
      key: `cre-${c.id}`,
      path: c.id ? `/creator/${c.id}` : `/creator`,
    }));
    pushGroup(results.projects, (p) => ({
      key: `prj-${p.id}`,
      path: `/website-du-an`,
    }));
    pushGroup(results.notes, (n) => ({
      key: `note-${n.id}`,
      path: `/checklist-ghi-chu?view=notes`,
    }));
    pushGroup(results.screens, (s) => ({
      key: `scrn-${s.id}`,
      path: s.path,
    }));
    return list;
  }, [results]);

  function go(path) {
    onClose();
    navigate(path);
  }

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e) {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown' && flatItems.length > 0) {
        e.preventDefault();
        setActiveIndex((i) => (i + 1) % flatItems.length);
      } else if (e.key === 'ArrowUp' && flatItems.length > 0) {
        e.preventDefault();
        setActiveIndex((i) => (i - 1 + flatItems.length) % flatItems.length);
      } else if (e.key === 'Enter' && flatItems[activeIndex]) {
        e.preventDefault();
        go(flatItems[activeIndex].path);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose, flatItems, activeIndex]);

  if (!open) return null;

  const trimmed = q.trim();
  const qEnc = encodeURIComponent(trimmed);
  let cursorIdx = 0;

  function renderGroup(title, Icon, colorClass, items, viewAllPath, renderMeta) {
    if (!items || items.length === 0) return null;
    const shown = items.slice(0, 3);
    return (
      <div className="space-y-1">
        <div className={`px-2 flex items-center justify-between text-xs font-semibold ${colorClass}`}>
          <span className="inline-flex items-center gap-1.5">
            <Icon className="w-3.5 h-3.5" /> {title}
          </span>
          {viewAllPath && items.length > 3 && (
            <button
              type="button"
              onClick={() => go(viewAllPath)}
              className="text-[11px] text-amber-300 hover:underline cursor-pointer"
            >
              Xem tất cả ({items.length}+)
            </button>
          )}
        </div>
        {shown.map((item) => {
          const currentIdx = cursorIdx++;
          const meta = renderMeta(item);
          const isActive = currentIdx === activeIndex;
          return (
            <button
              key={meta.key}
              type="button"
              onMouseEnter={() => setActiveIndex(currentIdx)}
              onClick={() => go(meta.path)}
              className={`w-full text-left px-3 py-2 rounded-xl flex items-center justify-between gap-3 text-xs cursor-pointer transition ${
                isActive ? 'bg-amber-400/15 border border-amber-400/30' : 'hover:bg-white/5 border border-transparent'
              }`}
            >
              <div className="min-w-0">
                <div className="font-semibold text-white truncate">{meta.title}</div>
                <div className="text-slate-400 truncate">{meta.sub}</div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {meta.right && <span className="font-semibold text-amber-300">{meta.right}</span>}
                <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
              </div>
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-start justify-center pt-12 sm:pt-16 px-4"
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
            placeholder="Tìm mã đơn, Feliz đỏ M, chê đắt, đổi size, khách hàng, creator..."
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

        <div className="max-h-[68vh] overflow-y-auto p-3 space-y-4">
          {!trimmed && (
            <div className="py-6 text-center text-xs text-slate-400 space-y-2">
              <p>Hỗ trợ tìm có dấu và không dấu: mã đơn, tên biến thể SKU (“feliz do m”), tình huống tư vấn (“chê đắt”), chính sách (“đổi size”), creator, dự án, màn hình.</p>
              <p className="text-[11px] text-slate-500">Dùng phím ↑ ↓ để chọn, Enter để mở, Esc để đóng.</p>
            </div>
          )}

          {trimmed && loading && (
            <div className="py-6 text-center text-xs text-slate-400">Đang tìm kiếm...</div>
          )}

          {trimmed && !loading && flatItems.length === 0 && (
            <div className="py-8 text-center text-xs text-slate-400">
              Không tìm thấy kết quả phù hợp cho “<strong className="text-white">{q}</strong>”.
            </div>
          )}

          {renderGroup('Biến thể SKU & Tồn kho', Layers, 'text-violet-300', results.variants, `/san-pham?view=inventory&q=${qEnc}`, (v) => ({
            key: `var-${v.id}`,
            path: `/san-pham/${encodeURIComponent(v.product_id)}?view=inventory`,
            title: `${v.product_name} · ${v.color} (Size ${v.size})`,
            sub: `${v.collection || 'QuanNguyen·S'} · Tồn khả dụng: ${(Number(v.stock) || 0) - (Number(v.reserved_stock) || 0)} bộ`,
            right: v.price > 0 ? formatVND(v.price) : 'Chưa có giá',
          }))}

          {renderGroup('Đơn hàng', ShoppingBag, 'text-amber-300', results.orders, `/don-hang?q=${qEnc}`, (o) => ({
            key: `ord-${o.order_code}`,
            path: `/don-hang/${encodeURIComponent(o.order_code)}`,
            title: `${o.order_code} · ${o.customer_name}`,
            sub: `${o.products_summary || '—'} · ${getOrderStatusLabel(o.order_status)}`,
            right: formatVND(o.total_amount),
          }))}

          {renderGroup('Sản phẩm', Package, 'text-sky-300', results.products, `/san-pham?q=${qEnc}`, (p) => ({
            key: `prod-${p.id}`,
            path: `/san-pham/${encodeURIComponent(p.id)}`,
            title: p.name,
            sub: `${p.collection || 'QuanNguyen·S'} · ${p.stock_verified === 0 ? 'Chưa xác minh tồn' : `Tồn ${p.total_stock || 0} bộ`}`,
            right: p.price > 0 ? formatVND(p.price) : 'Chưa có giá',
          }))}

          {renderGroup('Kịch bản chốt đơn', MessageSquareQuote, 'text-emerald-300', results.scripts, `/kich-ban-chot-don?q=${qEnc}`, (s) => ({
            key: `scr-${s.id}`,
            path: `/kich-ban-chot-don/${encodeURIComponent(s.external_key || s.id)}`,
            title: s.situation || s.category,
            sub: s.script_template,
            right: s.category,
          }))}

          {renderGroup('Chính sách có hiệu lực', Shield, 'text-amber-200', results.policies, `/voucher-chinh-sach?tab=policies`, (p) => ({
            key: `pol-${p.id}`,
            path: `/voucher-chinh-sach?tab=policies`,
            title: p.title,
            sub: p.content,
            right: `Hiệu lực ${p.effective_date || ''}`,
          }))}

          {renderGroup('Voucher ưu đãi', Ticket, 'text-amber-300', results.vouchers, `/voucher-chinh-sach`, (v) => ({
            key: `vou-${v.code}`,
            path: `/voucher-chinh-sach`,
            title: v.code,
            sub: v.description || v.conditions,
            right: v.is_active ? 'Đang chạy' : 'Tạm tắt',
          }))}

          {renderGroup('Khách hàng', Users, 'text-emerald-300', results.customers, `/khach-hang?q=${qEnc}`, (c) => ({
            key: `cus-${c.id}`,
            path: `/khach-hang/${c.id}`,
            title: c.name,
            sub: `${c.phone || 'Chưa có SĐT'} · ${c.province || 'Chưa rõ khu vực'}`,
            right: `${c.total_orders} đơn`,
          }))}

          {renderGroup('Creator', Sparkles, 'text-rose-300', results.creators, `/creator?q=${qEnc}`, (c) => ({
            key: `cre-${c.id}`,
            path: c.id ? `/creator/${c.id}` : `/creator`,
            title: c.name,
            sub: `${c.creator_type} ${c.tiktok_id || ''} · ${c.niche || '—'}`,
            right: c.creator_type,
          }))}

          {renderGroup('Dự án & Ghi chú', Globe, 'text-sky-200', [...(results.projects || []).map((p) => ({ ...p, _kind: 'project' })), ...(results.notes || []).map((n) => ({ ...n, _kind: 'note' }))], '', (it) => ({
            key: `${it._kind}-${it.id}`,
            path: it._kind === 'project' ? `/website-du-an` : `/checklist-ghi-chu?view=notes`,
            title: it._kind === 'project' ? it.name : it.title,
            sub: it._kind === 'project' ? it.next_steps || it.category : it.content,
            right: it._kind === 'project' ? 'Dự án' : 'Ghi chú',
          }))}

          {renderGroup('Màn hình chức năng', Compass, 'text-slate-300', results.screens, '', (s) => ({
            key: `scrn-${s.id}`,
            path: s.path,
            title: s.label,
            sub: s.path,
            right: 'Mở trang',
          }))}
        </div>
      </div>
    </div>
  );
}
