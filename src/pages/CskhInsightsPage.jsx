import React, { useState, useEffect, useCallback } from 'react';
import { Link, useSearchParams, useOutletContext } from 'react-router-dom';
import { Lightbulb, ArrowUpRight } from 'lucide-react';
import { apiFetch } from '../api';
import PageHeader from '../components/ui/PageHeader';
import SummaryCards from '../components/ui/SummaryCards';
import FilterBar from '../components/ui/FilterBar';
import { LoadingSkeleton, ErrorState, EmptyState } from '../components/ui/StateBlocks';

export default function CskhInsightsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { refreshTick, syncBrief } = useOutletContext();

  const q = searchParams.get('q') || '';
  const category = searchParams.get('category') || '';
  const frequency = searchParams.get('frequency') || '';
  const platform = searchParams.get('platform') || '';
  const page = Number(searchParams.get('page')) || 1;

  const [insights, setInsights] = useState([]);
  const [categories, setCategories] = useState([]);
  const [frequencies, setFrequencies] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, pageSize: 24, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const updateParam = useCallback(
    (patch) => {
      const next = new URLSearchParams(searchParams);
      for (const [k, v] of Object.entries(patch)) {
        if (!v) next.delete(k);
        else next.set(k, String(v));
      }
      if (!('page' in patch)) next.set('page', '1');
      setSearchParams(next, { replace: true });
    },
    [searchParams, setSearchParams]
  );

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams({
        page: String(page),
        pageSize: '24',
        ...(q ? { q } : {}),
        ...(category ? { category } : {}),
        ...(frequency ? { frequency } : {}),
        ...(platform ? { platform } : {}),
      });
      const res = await apiFetch(`/api/cskh/insights?${qs.toString()}`);
      setInsights(res.insights || []);
      setCategories(res.categories || []);
      setFrequencies(res.frequencies || []);
      setPagination(res.pagination || { page: 1, pageSize: 24, total: 0, totalPages: 1 });
    } catch (err) {
      setError(err.message || 'Không thể tải insight khách hàng');
    } finally {
      setLoading(false);
    }
  }, [page, q, category, frequency, platform]);

  useEffect(() => {
    load();
  }, [load, refreshTick]);

  return (
    <div className="space-y-5">
      <PageHeader
        groupLabel="Chăm sóc khách hàng"
        title="Insight khách hàng"
        description="Tổng hợp nỗi đau, tâm lý, động cơ ẩn sâu và liên kết thẳng sang kịch bản tư vấn phù hợp."
        lastUpdatedAt={syncBrief?.lastSyncedAt}
        dataSource="sheet"
      />

      <SummaryCards
        columns={3}
        cards={[
          { label: 'Tổng insight phù hợp', value: pagination.total, icon: Lightbulb },
          { label: 'Phân loại chủ đề', value: categories.length, icon: Lightbulb },
          { label: 'Trang hiện tại', value: `${pagination.page} / ${pagination.totalPages}`, icon: Lightbulb },
        ]}
      />

      <FilterBar
        searchValue={q}
        onSearchChange={(val) => updateParam({ q: val })}
        searchPlaceholder="Tìm chủ đề, nỗi đau, giải pháp tư vấn..."
        filters={[
          {
            key: 'category',
            label: 'Phân loại',
            allLabel: 'Tất cả phân loại',
            value: category,
            onChange: (val) => updateParam({ category: val }),
            options: categories.map((c) => ({ value: c, label: c })),
          },
          {
            key: 'frequency',
            label: 'Tần suất',
            allLabel: 'Tất cả tần suất',
            value: frequency,
            onChange: (val) => updateParam({ frequency: val }),
            options: frequencies.map((f) => ({ value: f, label: f })),
          },
          {
            key: 'platform',
            label: 'Nền tảng',
            allLabel: 'Tất cả nền tảng',
            value: platform,
            onChange: (val) => updateParam({ platform: val }),
            options: [
              { value: 'tiktok', label: 'TikTok' },
              { value: 'facebook', label: 'Facebook' },
              { value: 'instagram', label: 'Instagram' },
              { value: 'threads', label: 'Threads' },
              { value: 'shopee', label: 'Shopee' },
            ],
          },
        ]}
        hasActiveFilters={Boolean(q || category || frequency || platform)}
        onReset={() => setSearchParams(new URLSearchParams(), { replace: true })}
      />

      {loading && insights.length === 0 ? (
        <LoadingSkeleton rows={5} />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : insights.length === 0 ? (
        <EmptyState title="Không tìm thấy insight phù hợp" description="Thử đổi từ khoá hoặc bỏ bộ lọc." />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {insights.map((ins) => (
            <div key={ins.id} className="qns-card p-5 space-y-2.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2 py-0.5 rounded bg-white/5 text-sky-300 font-mono">{ins.external_key}</span>
                  {ins.category && (
                    <span className="px-2.5 py-0.5 rounded-lg bg-sky-500/15 text-sky-300 font-medium">{ins.category}</span>
                  )}
                </div>
                {ins.frequency && <span className="text-amber-300 font-medium">{ins.frequency}</span>}
              </div>

              <h2 className="text-sm font-semibold text-white">{ins.topic}</h2>
              <div className="text-slate-100 bg-[#0b0d12] border border-white/10 rounded-xl p-3 leading-relaxed">
                “{ins.pain_point}”
              </div>

              <div className="space-y-1 text-slate-300">
                <div><strong className="text-slate-200">Tâm lý:</strong> {ins.psychology}</div>
                <div><strong className="text-slate-200">Động cơ ẩn sâu:</strong> {ins.motivation}</div>
                <div className="text-emerald-300"><strong>Giải pháp tư vấn:</strong> {ins.solution}</div>
                <div className="text-slate-400">Nền tảng: {ins.platform}</div>
              </div>

              {ins.related_scripts?.length > 0 && (
                <div className="pt-2.5 border-t border-white/10 flex flex-wrap items-center gap-2">
                  <span className="text-slate-400">Kịch bản liên quan:</span>
                  {ins.related_scripts.map((rs) => (
                    <Link
                      key={rs.id}
                      to={`/kich-ban-chot-don?q=${encodeURIComponent(rs.external_key)}`}
                      className="px-2.5 py-1 rounded-lg bg-amber-400/15 hover:bg-amber-400/25 text-amber-300 inline-flex items-center gap-1"
                    >
                      {rs.external_key} <ArrowUpRight className="w-3 h-3" />
                    </Link>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {pagination.totalPages > 1 && (
        <div className="flex items-center justify-end gap-2 text-xs text-slate-300">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => updateParam({ page: page - 1 })}
            className="px-3 py-2 rounded-xl bg-[#12151c] border border-white/10 disabled:opacity-40 cursor-pointer"
          >
            Trang trước
          </button>
          <span>Trang {pagination.page} / {pagination.totalPages}</span>
          <button
            type="button"
            disabled={page >= pagination.totalPages}
            onClick={() => updateParam({ page: page + 1 })}
            className="px-3 py-2 rounded-xl bg-[#12151c] border border-white/10 disabled:opacity-40 cursor-pointer"
          >
            Trang sau
          </button>
        </div>
      )}
    </div>
  );
}
