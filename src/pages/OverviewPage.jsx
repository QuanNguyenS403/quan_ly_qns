import React, { useState, useEffect, useCallback } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import {
  TrendingUp,
  Clock,
  ShoppingBag,
  Package,
  AlertTriangle,
  ArrowUpRight,
  Truck,
  CheckCircle2,
  Coins,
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
import { apiFetch, formatVND, formatNumber, formatDateVN } from '../api';
import PageHeader from '../components/ui/PageHeader';
import SummaryCards from '../components/ui/SummaryCards';
import { LoadingSkeleton, ErrorState, StatusBadge } from '../components/ui/StateBlocks';
import { getOrderStatusLabel, getPaymentStatusLabel, getSyncStatusLabel } from '../lib/labels';

const PERIODS = [
  { id: 'today', label: 'Hôm nay' },
  { id: '7d', label: '7 ngày' },
  { id: '30d', label: '30 ngày' },
  { id: 'all', label: 'Tất cả' },
  { id: 'custom', label: 'Tuỳ chọn' },
];

export default function OverviewPage() {
  const { user, refreshTick, syncBrief } = useOutletContext();
  const [period, setPeriod] = useState('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadSummary = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams({ period });
      if (period === 'custom') {
        if (from) qs.set('from', from);
        if (to) qs.set('to', to);
      }
      const data = await apiFetch(`/api/dashboard/summary?${qs.toString()}`);
      setSummary(data);
    } catch (err) {
      setError(err.message || 'Không thể tải dữ liệu tổng quan');
    } finally {
      setLoading(false);
    }
  }, [period, from, to]);

  useEffect(() => {
    loadSummary();
  }, [loadSummary, refreshTick]);

  if (loading && !summary) {
    return (
      <div className="space-y-6">
        <PageHeader
          groupLabel="Tổng quan"
          title="Tổng quan"
          description="Nắm nhanh đơn cần xử lý hôm nay, tồn kho, doanh thu đã thanh toán và lãi gộp trong 30 giây."
        />
        <LoadingSkeleton rows={6} />
      </div>
    );
  }

  if (error && !summary) {
    return (
      <div className="space-y-6">
        <PageHeader
          groupLabel="Tổng quan"
          title="Tổng quan"
          description="Nắm nhanh đơn cần xử lý hôm nay, tồn kho, doanh thu đã thanh toán và lãi gộp trong 30 giây."
        />
        <ErrorState message={error} onRetry={loadSummary} />
      </div>
    );
  }

  const { kpis, revenueByDate, orderStatusBreakdown, topProducts, recentOrders, sheetSources } = summary;
  const isAdmin = user?.role === 'admin';

  const actionItems = [
    {
      label: 'Đơn chờ thanh toán',
      count: kpis.pendingPaymentCount,
      to: '/don-hang?paymentStatus=AWAITING_PAYMENT',
      icon: Clock,
      tone: kpis.pendingPaymentCount > 0 ? 'border-amber-400/40 bg-amber-500/10 text-amber-200' : 'border-white/10 bg-white/[0.03] text-slate-300',
    },
    {
      label: 'Đơn chưa có mã vận đơn',
      count: kpis.missingTrackingCount,
      to: '/don-hang?hasTracking=no',
      icon: Truck,
      tone: kpis.missingTrackingCount > 0 ? 'border-amber-400/40 bg-amber-500/10 text-amber-200' : 'border-white/10 bg-white/[0.03] text-slate-300',
    },
    {
      label: `Mẫu dưới ngưỡng tồn (< ${kpis.lowStockThreshold || 5})`,
      count: kpis.lowStockVariantsCount,
      to: '/san-pham?stockState=low',
      icon: Package,
      tone: kpis.lowStockVariantsCount > 0 ? 'border-rose-400/40 bg-rose-500/10 text-rose-200' : 'border-white/10 bg-white/[0.03] text-slate-300',
    },
    {
      label: 'Công việc quá hạn',
      count: kpis.overdueTasksCount,
      to: '/checklist-ghi-chu?overdue=1',
      icon: AlertTriangle,
      tone: kpis.overdueTasksCount > 0 ? 'border-rose-400/40 bg-rose-500/10 text-rose-200' : 'border-white/10 bg-white/[0.03] text-slate-300',
    },
    {
      label: 'Nguồn đồng bộ lỗi',
      count: kpis.syncErrorCount,
      to: isAdmin ? '/he-thong/nguon-dong-bo' : '/tong-quan',
      icon: kpis.syncErrorCount > 0 ? AlertTriangle : CheckCircle2,
      tone: kpis.syncErrorCount > 0 ? 'border-rose-400/40 bg-rose-500/10 text-rose-200' : 'border-emerald-500/25 bg-emerald-500/10 text-emerald-200',
    },
  ];

  const cards = [
    {
      label: 'Doanh thu đã thanh toán',
      value: formatVND(kpis.paidRevenue),
      sub: `Dự kiến chờ thu: ${formatVND(kpis.expectedRevenue)}`,
      icon: TrendingUp,
      accent: 'text-emerald-300 bg-emerald-500/10 border-emerald-500/25',
      to: '/don-hang?paymentStatus=PAID',
    },
    {
      label: 'Số đơn & Giá trị TB',
      value: `${formatNumber(kpis.activeOrders)} đơn hợp lệ`,
      sub: `TB ${formatVND(kpis.avgOrderValue)} / đơn · ${kpis.cancelledCount} đã huỷ`,
      icon: ShoppingBag,
      accent: 'text-amber-300 bg-amber-500/10 border-amber-500/25',
      to: '/don-hang',
    },
    {
      label: 'Lãi gộp ước tính',
      value: formatVND(kpis.grossProfit),
      sub: `Tính trên chi tiết đơn khớp giá vốn`,
      icon: Coins,
      accent: 'text-sky-300 bg-sky-500/10 border-sky-500/25',
      to: '/gia-von-chi-phi',
    },
    {
      label: 'Sản phẩm & Tồn kho',
      value: `${kpis.totalProducts} mẫu · ${formatNumber(kpis.totalStock)} bộ`,
      sub: `Giá trị kho: ${formatVND(kpis.inventoryValue)}`,
      icon: Package,
      accent: 'text-violet-300 bg-violet-500/10 border-violet-500/25',
      to: '/san-pham',
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        groupLabel="Tổng quan"
        title="Tổng quan"
        description="Nắm nhanh đơn cần xử lý hôm nay, tồn kho, doanh thu đã thanh toán và lãi gộp trong 30 giây."
        lastUpdatedAt={syncBrief?.lastSyncedAt}
        dataSource="sheet"
        actions={
          <div className="flex flex-wrap items-center gap-1.5">
            {PERIODS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setPeriod(p.id)}
                className={`px-3 py-2 min-h-[40px] sm:min-h-0 rounded-xl text-xs font-medium cursor-pointer transition ${
                  period === p.id
                    ? 'bg-amber-400 text-slate-950 font-semibold'
                    : 'bg-[#12151c] text-slate-200 border border-white/10 hover:bg-white/5'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        }
      />

      {period === 'custom' && (
        <div className="qns-card p-3.5 flex flex-wrap items-center gap-3 text-xs">
          <label className="text-slate-300">
            Từ ngày:
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="qns-input ml-2 px-3 py-1.5" />
          </label>
          <label className="text-slate-300">
            Đến ngày:
            <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="qns-input ml-2 px-3 py-1.5" />
          </label>
        </div>
      )}

      {/* Khối Cần xử lý ngay */}
      <section aria-label="Cần xử lý ngay" className="qns-card p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-white">Cần xử lý ngay</h2>
            <p className="text-xs text-slate-400">Bấm vào từng mục để mở danh sách đã lọc sẵn</p>
          </div>
          {sheetSources.some((s) => s.last_status !== 'success') && (
            <div className="text-xs text-amber-300">
              {sheetSources
                .filter((s) => s.last_status !== 'success')
                .map((s) => `${s.name}: ${getSyncStatusLabel(s.last_status)}`)
                .join(' · ')}
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {actionItems.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.label}
                to={item.to}
                className={`p-3.5 rounded-xl border transition hover:opacity-90 flex items-center justify-between gap-2 ${item.tone}`}
              >
                <div className="min-w-0">
                  <div className="text-xs font-medium truncate">{item.label}</div>
                  <div className="text-xl font-bold text-white mt-0.5">{formatNumber(item.count)}</div>
                </div>
                <Icon className="w-5 h-5 shrink-0 opacity-85" />
              </Link>
            );
          })}
        </div>
      </section>

      <SummaryCards cards={cards} />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 qns-card p-5">
          <div className="mb-4">
            <h2 className="text-sm font-semibold text-white">Biểu đồ doanh thu theo ngày</h2>
            <p className="text-xs text-slate-400">Phân tách doanh thu đã thanh toán và doanh thu dự kiến</p>
          </div>
          <div className="h-64">
            {revenueByDate.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-400">
                Chưa có dữ liệu đơn hàng trong kỳ đã chọn
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={revenueByDate}>
                  <defs>
                    <linearGradient id="qnsPaid" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#34d399" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#34d399" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="qnsExp" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#fbbf24" stopOpacity={0.28} />
                      <stop offset="95%" stopColor="#fbbf24" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                  <XAxis dataKey="date" stroke="#94a3b8" fontSize={12} tickFormatter={(v) => formatDateVN(v)} />
                  <YAxis stroke="#94a3b8" fontSize={12} tickFormatter={(v) => `${Math.round(v / 1000)}k`} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      border: '1px solid rgba(255,255,255,0.12)',
                      borderRadius: 12,
                      fontSize: 12,
                    }}
                    labelFormatter={(v) => `Ngày ${formatDateVN(v)}`}
                    formatter={(val, name) => [
                      formatVND(val),
                      name === 'revenue' ? 'Đã thanh toán' : 'Dự kiến chờ thu',
                    ]}
                  />
                  <Area type="monotone" dataKey="revenue" stroke="#34d399" strokeWidth={2} fill="url(#qnsPaid)" />
                  <Area type="monotone" dataKey="expected" stroke="#fbbf24" strokeWidth={2} fill="url(#qnsExp)" />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="qns-card p-5 flex flex-col justify-between">
          <div>
            <h2 className="text-sm font-semibold text-white mb-1">Sản phẩm bán chạy</h2>
            <p className="text-xs text-slate-400 mb-4">Theo chi tiết đơn hàng hợp lệ</p>
            <div className="space-y-2.5">
              {topProducts.length === 0 ? (
                <div className="text-xs text-slate-400">Chưa có dữ liệu</div>
              ) : (
                topProducts.map((tp) => (
                  <div
                    key={tp.product_name}
                    className="flex items-center justify-between p-3 rounded-xl bg-white/[0.03] border border-white/10"
                  >
                    <div>
                      <div className="text-xs font-semibold text-white">{tp.product_name}</div>
                      <div className="text-xs text-slate-400">{tp.total_qty} bộ đã đặt</div>
                    </div>
                    <div className="text-xs font-semibold text-amber-300">{formatVND(tp.total_sales)}</div>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="mt-5 pt-4 border-t border-white/10">
            <div className="text-xs font-medium text-slate-300 mb-2">Phân bổ trạng thái đơn</div>
            <div className="flex flex-wrap gap-2">
              {orderStatusBreakdown.map((s) => (
                <span key={s.status} className="px-2.5 py-1 rounded-lg bg-white/5 text-xs text-slate-200 border border-white/10">
                  {getOrderStatusLabel(s.status)}: <strong>{s.count}</strong>
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Recent Orders */}
      <div className="qns-card p-5">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-sm font-semibold text-white">Đơn hàng mới nhất</h2>
            <p className="text-xs text-slate-400">Bấm mã đơn để mở chi tiết xử lý</p>
          </div>
          <Link
            to="/don-hang"
            className="text-xs font-medium text-amber-300 hover:text-amber-200 inline-flex items-center gap-1"
          >
            Xem tất cả <ArrowUpRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-white/10 text-slate-300">
                <th className="pb-2.5 font-semibold">Mã đơn</th>
                <th className="pb-2.5 font-semibold">Ngày</th>
                <th className="pb-2.5 font-semibold">Khách hàng</th>
                <th className="pb-2.5 font-semibold">Sản phẩm</th>
                <th className="pb-2.5 font-semibold">Tổng tiền</th>
                <th className="pb-2.5 font-semibold">Thanh toán</th>
                <th className="pb-2.5 font-semibold">Trạng thái</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {recentOrders.map((o) => (
                <tr key={o.order_code} className="hover:bg-white/[0.03]">
                  <td className="py-3 font-mono text-amber-300">
                    <Link to={`/don-hang/${encodeURIComponent(o.order_code)}`} className="hover:underline">
                      {o.order_code}
                    </Link>
                  </td>
                  <td className="py-3 text-slate-300 whitespace-nowrap">
                    {formatDateVN(o.order_date)} {o.order_time}
                  </td>
                  <td className="py-3 text-white font-medium">{o.customer_name}</td>
                  <td className="py-3 text-slate-300">{o.products_summary}</td>
                  <td className="py-3 text-white font-semibold">{formatVND(o.total_amount)}</td>
                  <td className="py-3">
                    <StatusBadge code={o.payment_status} label={getPaymentStatusLabel(o.payment_status)} />
                  </td>
                  <td className="py-3">
                    <StatusBadge code={o.order_status} label={getOrderStatusLabel(o.order_status)} />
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
