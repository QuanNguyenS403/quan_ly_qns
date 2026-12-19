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
  RefreshCw,
  CreditCard,
  Layers,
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
  const [period, setPeriod] = useState('today');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [summary, setSummary] = useState(null);
  const [myTasks, setMyTasks] = useState([]);
  const [tasksError, setTasksError] = useState('');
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
      const [sumData, taskData] = await Promise.all([
        apiFetch(`/api/dashboard/summary?${qs.toString()}`),
        apiFetch('/api/tasks?status=todo').catch((err) => {
          setTasksError(err.message || 'Chưa tải được công việc');
          return null;
        }),
      ]);
      setSummary(sumData);
      if (taskData) {
        setTasksError('');
        setMyTasks((taskData.tasks || []).slice(0, 4));
      }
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
          groupLabel="Hôm nay"
          title="Việc cần xử lý & Báo cáo"
          description="Tách riêng việc cần xử lý ngay (mọi ngày) với báo cáo theo kỳ."
        />
        <LoadingSkeleton rows={6} />
      </div>
    );
  }

  if (error && !summary) {
    return (
      <div className="space-y-6">
        <PageHeader
          groupLabel="Hôm nay"
          title="Việc cần xử lý & Báo cáo"
          description="Tách riêng việc cần xử lý ngay (mọi ngày) với báo cáo theo kỳ."
        />
        <ErrorState message={error} onRetry={loadSummary} />
      </div>
    );
  }

  const {
    meta = {},
    openQueues = {},
    kpis,
    revenueByDate,
    orderStatusBreakdown,
    topProducts,
    recentOrders,
    sheetSources,
  } = summary;
  const isAdmin = user?.role === 'admin';
  const vt = openQueues.verify_transfer || {};
  const cod = openQueues.cod_unsettled || {};
  const mt = openQueues.missing_tracking || {};
  const ot = openQueues.overdue_tasks || {};
  const su = openQueues.stock_unknown || {};
  const ls = openQueues.low_stock_sku || {};
  const se = openQueues.sync_errors || {};
  const queueMeta = openQueues.meta || {};

  const periodRangeLabel =
    period === 'today'
      ? `Hôm nay (${formatDateVN(meta.today)})`
      : period === 'all'
        ? 'Tất cả ngày'
        : `${formatDateVN(meta.from)} – ${formatDateVN(meta.to)}`;

  const openQueueRows = [
    {
      key: 'verify_transfer',
      label: 'Chờ kiểm tra chuyển khoản',
      count: vt.count,
      status: vt.status || 'ready',
      detail: vt.count > 0
        ? `Tổng chờ: ${formatVND(vt.amount || 0)}${vt.oldestDate ? ` · Cũ nhất ${formatDateVN(vt.oldestDate)}` : ''}`
        : 'Không có đơn chuyển khoản chờ duyệt',
      actionLabel: 'Mở đối soát',
      to: vt.detailPath || '/don-hang?queue=verify_transfer&scope=open',
      icon: Clock,
      urgent: (vt.count || 0) > 0,
    },
    {
      key: 'cod_unsettled',
      label: 'COD chưa đối soát tiền về',
      count: cod.count,
      status: cod.status || 'ready',
      detail: cod.count > 0
        ? `Chờ thu COD: ${formatVND(cod.amount || 0)}${cod.oldestDate ? ` · Cũ nhất ${formatDateVN(cod.oldestDate)}` : ''}`
        : 'Đã đối soát hết đơn COD',
      actionLabel: 'Xem COD',
      to: cod.detailPath || '/don-hang?queue=cod_unsettled&scope=open',
      icon: CreditCard,
      urgent: (cod.count || 0) > 0,
    },
    {
      key: 'missing_tracking',
      label: 'Đơn hợp lệ thiếu mã vận đơn',
      count: mt.count,
      status: mt.status || 'ready',
      detail: mt.count > 0
        ? `Loại trừ đơn đã huỷ${mt.oldestDate ? ` · Đơn cũ nhất ${formatDateVN(mt.oldestDate)}` : ''}`
        : 'Mọi đơn hợp lệ đã có mã vận đơn',
      actionLabel: 'Cập nhật vận đơn',
      to: mt.detailPath || '/don-hang?queue=missing_tracking&scope=open',
      icon: Truck,
      urgent: (mt.count || 0) > 0,
    },
    {
      key: 'overdue_tasks',
      label: 'Công việc quá hạn',
      count: ot.status === 'error' ? null : ot.count,
      status: ot.status || 'ready',
      detail:
        ot.status === 'error'
          ? 'Chưa tải được dữ liệu công việc — không giả định bằng 0'
          : (ot.count || 0) > 0
            ? 'Cần xử lý hoặc gia hạn ngay'
            : 'Không có công việc quá hạn',
      actionLabel: ot.status === 'error' ? 'Thử lại' : 'Mở checklist',
      to: ot.detailPath || '/checklist-ghi-chu?overdue=1',
      icon: AlertTriangle,
      urgent: ot.status === 'error' || (ot.count || 0) > 0,
    },
  ];

  const reportCards = [
    {
      label: `Thực thu thuần (${periodRangeLabel})`,
      value: formatVND(kpis.paidRevenue),
      sub: `Đặt hợp lệ: ${formatVND(kpis.bookedRevenue)} · Chờ thu mọi ngày: ${formatVND(kpis.receivableTotal)}`,
      icon: TrendingUp,
      accent: 'text-emerald-300 bg-emerald-500/10 border-emerald-500/25',
      to: '/don-hang?paymentStatus=PAID',
    },
    {
      label: `Đơn hợp lệ (${periodRangeLabel})`,
      value: `${formatNumber(kpis.activeOrders)} đơn`,
      sub: `Giá trị TB: ${kpis.avgOrderValue !== null ? formatVND(kpis.avgOrderValue) : '—'} · ${kpis.cancelledCount} đã huỷ`,
      icon: ShoppingBag,
      accent: 'text-amber-300 bg-amber-500/10 border-amber-500/25',
      to: '/don-hang',
    },
    {
      label: `Lãi gộp ước tính (${periodRangeLabel})`,
      value: formatVND(kpis.grossProfit),
      sub:
        kpis.grossProfitCoverage?.totalSoldQty > 0
          ? `Khớp giá vốn: ${kpis.grossProfitCoverage.matchedQty}/${kpis.grossProfitCoverage.totalSoldQty} bộ`
          : 'Chưa có đơn phát sinh trong kỳ',
      icon: Coins,
      accent: 'text-sky-300 bg-sky-500/10 border-sky-500/25',
      to: '/gia-von-chi-phi',
    },
    {
      label: 'Tồn kho hiện tại (Tại thời điểm xem)',
      value: `${kpis.totalProducts} mẫu · ${formatNumber(kpis.totalStock)} bộ`,
      sub: `Giá bán: ${formatVND(kpis.retailInventoryValue)} · Giá vốn: ${formatVND(kpis.costInventoryValue)}${kpis.missingCostSkuCount > 0 ? ` (thiếu vốn ${kpis.missingCostSkuCount} SKU)` : ''}`,
      icon: Package,
      accent: 'text-violet-300 bg-violet-500/10 border-violet-500/25',
      to: '/san-pham?view=inventory',
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        groupLabel="Hôm nay"
        title="Hôm nay · Việc cần xử lý & Báo cáo"
        description={`Giờ Việt Nam (${meta.timezone || 'Asia/Ho_Chi_Minh'}) · Việc cần xử lý luôn tính mọi ngày để không sót đơn tồn.`}
        lastUpdatedAt={syncBrief?.lastSyncedAt}
        dataSource="sheet"
      />

      {/* Phần 1: Việc cần xử lý ngay (8/12) + Cảnh báo dữ liệu (4/12) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <section aria-label="Việc còn mở mọi ngày" className="xl:col-span-8 qns-card p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-white">Việc còn mở · Mọi ngày</h2>
              <p className="text-xs text-slate-400">
                Độc lập với bộ lọc kỳ bên dưới · Chỉ đếm đơn hợp lệ chưa hoàn tất ({queueMeta.distinctOpenOrderCount || 0} đơn khác nhau
                {queueMeta.overlapOrderCount > 0 ? `, có đơn nằm ở nhiều hàng đợi` : ''})
              </p>
            </div>
            <span className="text-[11px] font-mono text-slate-400">Mốc: {meta.asOf ? formatDateVN(meta.today) : 'Hôm nay'}</span>
          </div>

          <div className="divide-y divide-white/10 border border-white/10 rounded-xl overflow-hidden">
            {openQueueRows.map((row) => {
              const Icon = row.icon;
              return (
                <div
                  key={row.key}
                  className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white/[0.015] hover:bg-white/[0.03] transition"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div
                      className={`p-2 rounded-xl border shrink-0 ${
                        row.status === 'error'
                          ? 'bg-rose-500/15 border-rose-500/30 text-rose-300'
                          : row.urgent
                            ? 'bg-amber-500/15 border-amber-500/30 text-amber-300'
                            : 'bg-emerald-500/10 border-emerald-500/25 text-emerald-300'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-semibold text-white">{row.label}</span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-xs font-bold ${
                            row.status === 'error'
                              ? 'bg-rose-500/20 text-rose-200'
                              : (row.count || 0) > 0
                                ? 'bg-amber-400 text-slate-950'
                                : 'bg-white/10 text-slate-300'
                          }`}
                        >
                          {row.count === null || row.count === undefined ? '— Chưa xác định' : formatNumber(row.count)}
                        </span>
                      </div>
                      <div className="text-xs text-slate-400 mt-0.5">{row.detail}</div>
                    </div>
                  </div>

                  {row.status === 'error' ? (
                    <button
                      type="button"
                      onClick={loadSummary}
                      className="px-3 py-2 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" /> {row.actionLabel}
                    </button>
                  ) : (
                    <Link
                      to={row.to}
                      className="px-3 py-2 rounded-xl bg-white/5 hover:bg-amber-400/15 border border-white/10 hover:border-amber-400/30 text-xs font-semibold text-amber-300 inline-flex items-center gap-1 shrink-0"
                    >
                      {row.actionLabel} <ArrowUpRight className="w-3.5 h-3.5" />
                    </Link>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* Cảnh báo dữ liệu & Việc cá nhân (4/12) */}
        <aside className="xl:col-span-4 space-y-4">
          <div className="qns-card p-4 sm:p-5 space-y-3">
            <h2 className="text-sm font-semibold text-white flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-300" /> Cảnh báo dữ liệu & Kho
            </h2>
            <div className="space-y-2 text-xs">
              <Link
                to={su.detailPath || '/san-pham?view=inventory&stockState=unknown'}
                className="p-3 rounded-xl bg-white/[0.03] hover:bg-white/[0.06] border border-white/10 flex items-center justify-between gap-2"
              >
                <div>
                  <div className="font-semibold text-white">Thiếu tồn / dữ liệu sản phẩm</div>
                  <div className="text-slate-400">Chưa xác minh SKU & giá bán</div>
                </div>
                <span className={`px-2 py-0.5 rounded-full font-bold ${(su.count || 0) > 0 ? 'bg-amber-500/20 text-amber-200' : 'bg-white/10 text-slate-300'}`}>
                  {formatNumber(su.count || 0)} mẫu
                </span>
              </Link>

              <Link
                to={ls.detailPath || '/san-pham?view=inventory&stockState=low'}
                className="p-3 rounded-xl bg-white/[0.03] hover:bg-white/[0.06] border border-white/10 flex items-center justify-between gap-2"
              >
                <div>
                  <div className="font-semibold text-white">SKU dưới ngưỡng (&lt; {kpis.lowStockThreshold || 5})</div>
                  <div className="text-slate-400">
                    {ls.modelCount || 0} mẫu bị ảnh hưởng ({ls.outCount || 0} hết · {ls.lowCount || 0} sắp hết)
                  </div>
                </div>
                <span className={`px-2 py-0.5 rounded-full font-bold ${(ls.count || 0) > 0 ? 'bg-rose-500/20 text-rose-200' : 'bg-white/10 text-slate-300'}`}>
                  {formatNumber(ls.count || 0)} SKU
                </span>
              </Link>

              <Link
                to={isAdmin ? se.detailPath || '/he-thong/nguon-dong-bo' : '/tong-quan'}
                className="p-3 rounded-xl bg-white/[0.03] hover:bg-white/[0.06] border border-white/10 flex items-center justify-between gap-2"
              >
                <div>
                  <div className="font-semibold text-white">Nguồn đồng bộ lỗi</div>
                  <div className="text-slate-400">
                    {(se.count || 0) > 0
                      ? sheetSources.filter((s) => s.last_status !== 'success').map((s) => `${s.name}: ${getSyncStatusLabel(s.last_status)}`).join(', ')
                      : 'Tất cả nguồn đang hoạt động tốt'}
                  </div>
                </div>
                <span className={`px-2 py-0.5 rounded-full font-bold ${(se.count || 0) > 0 ? 'bg-rose-500/20 text-rose-200' : 'bg-emerald-500/15 text-emerald-300'}`}>
                  {formatNumber(se.count || 0)}
                </span>
              </Link>
            </div>
          </div>

          <div className="qns-card p-4 sm:p-5 space-y-2.5 text-xs">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white">Việc cần làm</h3>
              <Link to="/checklist-ghi-chu" className="text-amber-300 hover:underline">Mở tất cả</Link>
            </div>
            {tasksError ? (
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/25 text-rose-200 flex items-center justify-between gap-2">
                <span>Chưa tải được: {tasksError}</span>
                <button type="button" onClick={loadSummary} className="underline cursor-pointer">Thử lại</button>
              </div>
            ) : myTasks.length === 0 ? (
              <div className="text-slate-400 py-2">Không có việc đang mở.</div>
            ) : (
              <div className="space-y-1.5">
                {myTasks.map((t) => (
                  <Link
                    key={t.id}
                    to="/checklist-ghi-chu"
                    className="block p-2.5 rounded-xl bg-white/[0.02] hover:bg-white/[0.05] border border-white/10"
                  >
                    <div className="font-medium text-white truncate">{t.title}</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      {t.due_date ? `Hạn ${formatDateVN(t.due_date)}` : 'Chưa đặt hạn'} · {t.group_name}
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* Phần 2: Báo cáo theo kỳ (hoàn toàn tách riêng khỏi Việc còn mở) */}
      <section aria-label="Báo cáo theo kỳ" className="space-y-4 pt-2 border-t border-white/10">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-white">Báo cáo theo kỳ · {periodRangeLabel}</h2>
            <p className="text-xs text-slate-400">
              Toàn bộ doanh thu, đơn hàng, lãi gộp và bán chạy dưới đây đều lọc theo đúng kỳ đang chọn.
            </p>
          </div>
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
        </div>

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

        <SummaryCards cards={reportCards} />

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 qns-card p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-white">Diễn biến doanh thu ({periodRangeLabel})</h3>
                <p className="text-xs text-slate-400">Tách Thực thu (Đã thanh toán) và Giá trị đặt hợp lệ</p>
              </div>
              <div className="text-xs text-slate-300">
                Tổng đặt: <strong className="text-amber-300">{formatVND(kpis.bookedRevenue)}</strong>
              </div>
            </div>

            {revenueByDate.length === 0 ? (
              <div className="h-52 flex items-center justify-center text-xs text-slate-400">
                Không có đơn hàng phát sinh trong kỳ {periodRangeLabel}. Bấm “Tất cả” hoặc “7 ngày” để xem lịch sử.
              </div>
            ) : (
              <div className="h-60">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={revenueByDate}>
                    <defs>
                      <linearGradient id="qnsBooked" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#fbbf24" stopOpacity={0.35} />
                        <stop offset="95%" stopColor="#fbbf24" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#ffffff10" />
                    <XAxis dataKey="date" stroke="#94a3b8" fontSize={11} />
                    <YAxis stroke="#94a3b8" fontSize={11} tickFormatter={(v) => `${Math.round(v / 1000)}k`} />
                    <Tooltip
                      contentStyle={{ background: '#12151c', border: '1px solid #ffffff20', borderRadius: 12, fontSize: 12 }}
                      formatter={(val, name) => [formatVND(val), name === 'revenue' ? 'Thực thu (PAID)' : 'Đặt hợp lệ']}
                    />
                    <Area type="monotone" dataKey="booked" stroke="#fbbf24" fill="url(#qnsBooked)" strokeWidth={2} />
                    <Area type="monotone" dataKey="revenue" stroke="#34d399" fill="transparent" strokeWidth={2} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          <div className="qns-card p-5 space-y-4">
            <h3 className="text-sm font-semibold text-white">Bán chạy trong kỳ</h3>
            <div className="space-y-2.5">
              {topProducts.length === 0 ? (
                <div className="text-xs text-slate-400">Chưa có sản phẩm bán trong kỳ {periodRangeLabel}.</div>
              ) : (
                topProducts.map((tp) => (
                  <div key={tp.product_name} className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-white/[0.02] border border-white/10 text-xs">
                    <div className="min-w-0">
                      <div className="font-semibold text-white truncate">{tp.product_name}</div>
                      <div className="text-slate-400">{tp.total_qty} bộ đã đặt</div>
                    </div>
                    <div className="font-semibold text-amber-300 shrink-0">{formatVND(tp.total_sales)}</div>
                  </div>
                ))
              )}
            </div>

            <div className="pt-3 border-t border-white/10 space-y-2">
              <div className="text-xs font-semibold text-slate-300">Phân bổ trạng thái đơn trong kỳ</div>
              <div className="flex flex-wrap gap-1.5">
                {orderStatusBreakdown.length === 0 ? (
                  <span className="text-xs text-slate-400">—</span>
                ) : (
                  orderStatusBreakdown.map((s) => (
                    <StatusBadge key={s.status} code={s.status} label={`${getOrderStatusLabel(s.status)}: ${s.count}`} />
                  ))
                )}
              </div>
            </div>
          </div>
        </div>

        <div className="qns-card overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-white/10 flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-white">Đơn hàng trong kỳ ({periodRangeLabel})</h3>
              <p className="text-xs text-slate-400">Bấm từng đơn để xem chi tiết & cập nhật trạng thái</p>
            </div>
            <Link to="/don-hang" className="text-xs font-medium text-amber-300 hover:text-amber-200 inline-flex items-center gap-1">
              Xem tất cả <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          <div className="divide-y divide-white/5">
            {recentOrders.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">Không có đơn hàng trong kỳ {periodRangeLabel}.</div>
            ) : (
              recentOrders.map((o) => (
                <Link
                  key={o.order_code}
                  to={`/don-hang/${encodeURIComponent(o.order_code)}`}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-white/[0.03] transition text-xs"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono font-semibold text-amber-300">{o.order_code}</span>
                      <span className="text-white font-medium">{o.customer_name}</span>
                      <span className="text-slate-400">· {formatDateVN(o.order_date)}</span>
                    </div>
                    <div className="text-slate-400 truncate">{o.products_summary || '—'}</div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <StatusBadge code={o.payment_status} label={getPaymentStatusLabel(o.payment_status)} />
                    <StatusBadge code={o.order_status} label={getOrderStatusLabel(o.order_status)} />
                    <span className="font-semibold text-white min-w-[90px] text-right">{formatVND(o.total_amount)}</span>
                  </div>
                </Link>
              ))
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
