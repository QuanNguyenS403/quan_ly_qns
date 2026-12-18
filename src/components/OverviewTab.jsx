import React from 'react';
import {
  TrendingUp,
  ShoppingBag,
  Package,
  Users,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  ArrowUpRight,
  ClipboardList,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { formatVND, formatNumber } from '../api';

export default function OverviewTab({ summary, onSyncAll, syncing, onNavigate }) {
  if (!summary) {
    return <div className="text-slate-400 text-sm py-12 text-center">Đang tải dữ liệu tổng quan...</div>;
  }

  const { kpis, revenueByDate, orderStatusBreakdown, topProducts, recentOrders, sheetSources } = summary;

  const cards = [
    {
      label: 'Doanh thu hợp lệ (trừ hủy)',
      value: formatVND(kpis.totalRevenue),
      sub: `Đã xác nhận: ${formatVND(kpis.confirmedRevenue)}`,
      icon: TrendingUp,
      accent: 'text-amber-300 bg-amber-500/10 border-amber-500/20',
    },
    {
      label: 'Tổng đơn hàng',
      value: formatNumber(kpis.totalOrders),
      sub: `${kpis.activeOrders} hoạt động · ${kpis.cancelledCount} đã hủy`,
      icon: ShoppingBag,
      accent: 'text-emerald-300 bg-emerald-500/10 border-emerald-500/20',
    },
    {
      label: 'Sản phẩm & Tồn kho',
      value: `${kpis.totalProducts} mẫu · ${formatNumber(kpis.totalStock)} bộ`,
      sub: `Giá trị kho: ${formatVND(kpis.inventoryValue)}`,
      icon: Package,
      accent: 'text-sky-300 bg-sky-500/10 border-sky-500/20',
    },
    {
      label: 'Khách hàng & Ghi chú',
      value: `${formatNumber(kpis.customersCount)} khách`,
      sub: `${kpis.notesPending} việc cần xử lý / ${kpis.notesTotal} ghi chú`,
      icon: Users,
      accent: 'text-violet-300 bg-violet-500/10 border-violet-500/20',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Sync Health Banner */}
      <div className="bg-[#12151c] border border-white/10 rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-2">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Trạng thái đồng bộ dữ liệu Google Sheets & Website
          </div>
          <div className="flex flex-wrap gap-2.5">
            {sheetSources.map((src) => {
              const ok = src.last_status === 'success';
              return (
                <div
                  key={src.spreadsheet_id}
                  className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs border ${
                    ok
                      ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-300'
                      : 'bg-amber-500/10 border-amber-500/25 text-amber-300'
                  }`}
                >
                  {ok ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertTriangle className="w-3.5 h-3.5" />}
                  <span className="font-medium">{src.name}:</span>
                  <span>{ok ? `${src.row_count} dòng` : src.last_status === 'unauthorized' ? 'Cần cấp quyền / Upload' : src.last_status}</span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            onClick={() => onNavigate('sync')}
            className="px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-200 text-xs font-medium border border-white/10 transition cursor-pointer"
          >
            Trung tâm API & Sheet
          </button>
          <button
            onClick={onSyncAll}
            disabled={syncing}
            className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-semibold flex items-center gap-1.5 transition disabled:opacity-60 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
            {syncing ? 'Đang đồng bộ...' : 'Đồng bộ ngay'}
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {cards.map((c) => {
          const Icon = c.icon;
          return (
            <div key={c.label} className="bg-[#12151c] border border-white/10 rounded-2xl p-5">
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-medium text-slate-400">{c.label}</span>
                <div className={`w-8 h-8 rounded-xl border flex items-center justify-center ${c.accent}`}>
                  <Icon className="w-4 h-4" />
                </div>
              </div>
              <div className="text-xl sm:text-2xl font-bold text-white tracking-tight">{c.value}</div>
              <div className="text-xs text-slate-400 mt-1.5">{c.sub}</div>
            </div>
          );
        })}
      </div>

      {/* Charts + Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-[#12151c] border border-white/10 rounded-2xl p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-semibold text-white">Biểu đồ doanh thu theo ngày</h3>
              <p className="text-xs text-slate-400">Tổng hợp từ đơn hàng đồng bộ trên quannguyens.com</p>
            </div>
          </div>
          <div className="h-64">
            {revenueByDate.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-500">Chưa có dữ liệu doanh thu</div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={revenueByDate}>
                  <defs>
                    <linearGradient id="qnsRev" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#fbbf24" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#fbbf24" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                  <XAxis dataKey="date" stroke="#64748b" fontSize={11} />
                  <YAxis stroke="#64748b" fontSize={11} tickFormatter={(v) => `${Math.round(v / 1000)}k`} />
                  <Tooltip
                    contentStyle={{ backgroundColor: '#0f172a', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 12, fontSize: 12 }}
                    formatter={(val) => [formatVND(val), 'Doanh thu']}
                  />
                  <Area type="monotone" dataKey="revenue" stroke="#fbbf24" strokeWidth={2} fill="url(#qnsRev)" />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="bg-[#12151c] border border-white/10 rounded-2xl p-5 flex flex-col justify-between">
          <div>
            <h3 className="text-sm font-semibold text-white mb-1">Sản phẩm bán chạy</h3>
            <p className="text-xs text-slate-400 mb-4">Theo Chi Tiết SP đơn hàng</p>
            <div className="space-y-3">
              {topProducts.length === 0 ? (
                <div className="text-xs text-slate-500">Chưa có dữ liệu</div>
              ) : (
                topProducts.map((tp) => (
                  <div key={tp.product_name} className="flex items-center justify-between p-2.5 rounded-xl bg-white/[0.03] border border-white/5">
                    <div>
                      <div className="text-xs font-semibold text-white">{tp.product_name}</div>
                      <div className="text-[11px] text-slate-400">{tp.total_qty} bộ đã đặt</div>
                    </div>
                    <div className="text-xs font-semibold text-amber-300">{formatVND(tp.total_sales)}</div>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="mt-5 pt-4 border-t border-white/10">
            <div className="text-xs font-medium text-slate-400 mb-2">Phân bổ trạng thái đơn</div>
            <div className="flex flex-wrap gap-2">
              {orderStatusBreakdown.map((s) => (
                <span key={s.status} className="px-2.5 py-1 rounded-lg bg-white/5 text-xs text-slate-200 border border-white/10">
                  {s.status}: <strong>{s.count}</strong>
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Recent Orders */}
      <div className="bg-[#12151c] border border-white/10 rounded-2xl p-5">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="text-sm font-semibold text-white">Đơn hàng gần nhất</h3>
            <p className="text-xs text-slate-400">Cập nhật tự động từ Sheet Đơn Hàng & Webhook</p>
          </div>
          <button
            onClick={() => onNavigate('orders')}
            className="text-xs text-amber-300 hover:text-amber-200 flex items-center gap-1 cursor-pointer"
          >
            Xem tất cả <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-white/10 text-slate-400">
                <th className="pb-2.5 font-medium">Mã đơn</th>
                <th className="pb-2.5 font-medium">Ngày</th>
                <th className="pb-2.5 font-medium">Khách hàng</th>
                <th className="pb-2.5 font-medium">Sản phẩm</th>
                <th className="pb-2.5 font-medium">Tổng tiền</th>
                <th className="pb-2.5 font-medium">Thanh toán</th>
                <th className="pb-2.5 font-medium">Trạng thái</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {recentOrders.map((o) => (
                <tr key={o.order_code} className="hover:bg-white/[0.02]">
                  <td className="py-3 font-mono text-amber-300">{o.order_code}</td>
                  <td className="py-3 text-slate-300">{o.order_date} {o.order_time}</td>
                  <td className="py-3 text-white font-medium">{o.customer_name}</td>
                  <td className="py-3 text-slate-300">{o.products_summary}</td>
                  <td className="py-3 text-white font-semibold">{formatVND(o.total_amount)}</td>
                  <td className="py-3 text-slate-300">{o.payment_status}</td>
                  <td className="py-3">
                    <span
                      className={`px-2 py-0.5 rounded-md text-[11px] font-medium ${
                        o.order_status === 'CONFIRMED'
                          ? 'bg-emerald-500/15 text-emerald-300'
                          : o.order_status === 'CANCELLED'
                          ? 'bg-rose-500/15 text-rose-300'
                          : 'bg-amber-500/15 text-amber-300'
                      }`}
                    >
                      {o.order_status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
