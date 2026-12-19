import React, { useState, useEffect, useCallback } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import {
  TrendingUp,
  ShoppingBag,
  Package,
  Users,
  CheckCircle2,
  AlertTriangle,
  ArrowUpRight,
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

export default function OverviewPage() {
  const { user, refreshTick, syncBrief } = useOutletContext();
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadSummary = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await apiFetch('/api/dashboard/summary');
      setSummary(data);
    } catch (err) {
      setError(err.message || 'Không thể tải dữ liệu tổng quan');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSummary();
  }, [loadSummary, refreshTick]);

  if (loading && !summary) {
    return (
      <div className="space-y-6">
        <PageHeader
          groupLabel="Tổng quan"
          title="Tổng quan"
          description="Theo dõi đơn cần xử lý hôm nay, tồn kho, doanh thu, lãi gộp và trạng thái đồng bộ."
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
          description="Theo dõi đơn cần xử lý hôm nay, tồn kho, doanh thu, lãi gộp và trạng thái đồng bộ."
        />
        <ErrorState message={error} onRetry={loadSummary} />
      </div>
    );
  }

  const { kpis, revenueByDate, orderStatusBreakdown, topProducts, recentOrders, sheetSources } = summary;
  const isAdmin = user?.role === 'admin';

  const cards = [
    {
      label: 'Giá trị đơn hoạt động',
      value: formatVND(kpis.totalRevenue),
      sub: `Đã xác nhận: ${formatVND(kpis.confirmedRevenue)}`,
      icon: TrendingUp,
      accent: 'text-amber-300 bg-amber-500/10 border-amber-500/25',
      to: '/don-hang',
    },
    {
      label: 'Tổng đơn hàng',
      value: formatNumber(kpis.totalOrders),
      sub: `${kpis.activeOrders} đang hoạt động · ${kpis.cancelledCount} đã huỷ`,
      icon: ShoppingBag,
      accent: 'text-emerald-300 bg-emerald-500/10 border-emerald-500/25',
      to: '/don-hang',
    },
    {
      label: 'Sản phẩm & Tồn kho',
      value: `${kpis.totalProducts} mẫu · ${formatNumber(kpis.totalStock)} bộ`,
      sub: `Giá trị kho: ${formatVND(kpis.inventoryValue)}`,
      icon: Package,
      accent: 'text-sky-300 bg-sky-500/10 border-sky-500/25',
      to: '/san-pham',
    },
    {
      label: 'Khách hàng & Công việc',
      value: `${formatNumber(kpis.customersCount)} khách`,
      sub: `${kpis.notesPending} việc cần xử lý / ${kpis.notesTotal} mục`,
      icon: Users,
      accent: 'text-violet-300 bg-violet-500/10 border-violet-500/25',
      to: '/checklist-ghi-chu',
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        groupLabel="Tổng quan"
        title="Tổng quan"
        description="Theo dõi đơn cần xử lý hôm nay, tồn kho, doanh thu, lãi gộp và trạng thái đồng bộ."
        lastUpdatedAt={syncBrief?.lastSyncedAt}
        dataSource="sheet"
      />

      {/* Sync status banner without exposing Sheet IDs to non-admin */}
      <div className="qns-card p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-2">
          <div className="text-xs font-semibold text-slate-300">
            Trạng thái cập nhật dữ liệu cửa hàng
          </div>
          <div className="flex flex-wrap gap-2">
            {sheetSources.map((src) => {
              const ok = src.last_status === 'success';
              return (
                <div
                  key={src.spreadsheet_id}
                  className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs border ${
                    ok
                      ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-200'
                      : 'bg-amber-500/10 border-amber-500/30 text-amber-200'
                  }`}
                >
                  {ok ? <CheckCircle2 className="w-4 h-4 text-emerald-300" /> : <AlertTriangle className="w-4 h-4 text-amber-300" />}
                  <span className="font-medium">{src.name}:</span>
                  <span>{ok ? `${src.row_count} dòng` : getSyncStatusLabel(src.last_status)}</span>
                </div>
              );
            })}
          </div>
        </div>

        {isAdmin && (
          <Link
            to="/he-thong/nguon-dong-bo"
            className="px-4 py-2.5 min-h-[44px] sm:min-h-0 rounded-xl bg-white/5 hover:bg-white/10 text-slate-100 text-xs font-medium border border-white/10 inline-flex items-center justify-center shrink-0"
          >
            Quản lý nguồn đồng bộ
          </Link>
        )}
      </div>

      <SummaryCards cards={cards} />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 qns-card p-5">
          <div className="mb-4">
            <h2 className="text-sm font-semibold text-white">Biểu đồ doanh thu theo ngày</h2>
            <p className="text-xs text-slate-400">Tổng hợp từ đơn hàng đồng bộ trên quannguyens.com</p>
          </div>
          <div className="h-64">
            {revenueByDate.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-400">
                Chưa có dữ liệu doanh thu
              </div>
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
                    formatter={(val) => [formatVND(val), 'Doanh thu']}
                  />
                  <Area type="monotone" dataKey="revenue" stroke="#fbbf24" strokeWidth={2} fill="url(#qnsRev)" />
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
            <h2 className="text-sm font-semibold text-white">Đơn hàng gần nhất</h2>
            <p className="text-xs text-slate-400">Bấm vào mã đơn để xem chi tiết</p>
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
