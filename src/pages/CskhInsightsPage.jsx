import React, { useState, useEffect, useCallback } from 'react';
import { Link, useLocation, useOutletContext, useSearchParams } from 'react-router-dom';
import { ArrowUpRight, Link2, MessageCircleHeart } from 'lucide-react';
import { apiFetch } from '../api';
import PageHeader from '../components/ui/PageHeader';
import FilterBar from '../components/ui/FilterBar';
import DetailDrawer from '../components/ui/DetailDrawer';
import { LoadingSkeleton, ErrorState, EmptyState } from '../components/ui/StateBlocks';

const BUCKET_TONES = {
  'Rất cao': 'bg-rose-500/15 text-rose-300 border-rose-500/30',
  'Cao': 'bg-amber-400/15 text-amber-300 border-amber-400/30',
  'Trung bình': 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  'Thấp': 'bg-slate-500/15 text-slate-300 border-slate-500/30',
};

export default function CskhInsightsPage() {
  const { user, refreshTick, syncBrief } = useOutletContext();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();

  const q = searchParams.get('q') || '';
  const category = searchParams.get('category') || '';
  const frequencyBucket = searchParams.get('frequencyBucket') || '';
  const platform = searchParams.get('platform') || '';
  const page = Number(searchParams.get('page') || 1);

  const [insights, setInsights] = useState([]);
  const [categories, setCategories] = useState([]);
  const [frequencyBuckets, setFrequencyBuckets] = useState(['Rất cao', 'Cao', 'Trung bình', 'Thấp']);
  const [pagination, setPagination] = useState({ page: 1, pageSize: 20, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [linkingInsight, setLinkingInsight] = useState(null);
  const [scriptSearch, setScriptSearch] = useState('');
  const [scriptCandidates, setScriptCandidates] = useState([]);
  const [linkingId, setLinkingId] = useState(null);

  const canEdit = user?.role !== 'viewer';
  const currentReturnPath = `${location.pathname}${location.search}`;

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      if (q) params.set('q', q);
      if (category) params.set('category', category);
      if (frequencyBucket) params.set('frequencyBucket', frequencyBucket);
      if (platform) params.set('platform', platform);
      params.set('page', String(page));
      params.set('pageSize', '20');

      const res = await apiFetch(`/api/cskh/insights?${params.toString()}`);
      setInsights(res.insights || []);
      setCategories(res.categories || []);
      if (res.frequencyBuckets?.length) setFrequencyBuckets(res.frequencyBuckets);
      setPagination(res.pagination || { page: 1, pageSize: 20, total: 0, totalPages: 1 });
    } catch (err) {
      setError(err.message || 'Không thể tải nhu cầu khách hàng');
    } finally {
      setLoading(false);
    }
  }, [q, category, frequencyBucket, platform, page]);

  useEffect(() => {
    load();
  }, [load, refreshTick]);

  useEffect(() => {
    if (!linkingInsight) return;
    const timer = setTimeout(async () => {
      try {
        const res = await apiFetch(`/api/cskh/scripts?q=${encodeURIComponent(scriptSearch)}&pageSize=12`);
        setScriptCandidates(res.scripts || []);
      } catch {
        setScriptCandidates([]);
      }
    }, 150);
    return () => clearTimeout(timer);
  }, [linkingInsight, scriptSearch]);

  function updateParam(updates) {
    const next = new URLSearchParams(searchParams);
    Object.entries(updates).forEach(([k, v]) => {
      if (v === '' || v == null) next.delete(k);
      else next.set(k, String(v));
    });
    if (!('page' in updates)) next.set('page', '1');
    setSearchParams(next, { replace: true });
  }

  async function handleLinkScript(script) {
    if (!linkingInsight) return;
    setLinkingId(script.id);
    try {
      await apiFetch(`/api/cskh/insights/${linkingInsight.id}/link-script`, {
        method: 'POST',
        body: JSON.stringify({ scriptIdOrKey: script.external_key || script.id }),
      });
      setLinkingInsight(null);
      setScriptSearch('');
      load();
    } catch (err) {
      alert(err.message || 'Không thể ghép kịch bản');
    } finally {
      setLinkingId(null);
    }
  }

  return (
    <div className="space-y-4">
      <PageHeader
        groupLabel="Tư vấn"
        title="Nhu cầu khách hàng (Insight)"
        description="Tổng hợp nỗi đau, tần suất chuẩn hoá và lối mở trực tiếp sang kịch bản chốt đơn tương ứng."
        lastUpdatedAt={syncBrief?.lastSyncedAt}
        dataSource="sheet"
        actions={
          <div className="flex items-center gap-2 text-xs">
            <span className="px-2.5 py-1 rounded-lg bg-white/5 border border-white/10 text-slate-300">
              {pagination.total} insight · {categories.length} nhóm
            </span>
            <Link
              to="/kich-ban-chot-don"
              className="px-3 py-1.5 rounded-xl bg-amber-400/15 hover:bg-amber-400/25 border border-amber-400/30 text-amber-300 inline-flex items-center gap-1"
            >
              <MessageCircleHeart className="w-3.5 h-3.5" /> Mở kho kịch bản
            </Link>
          </div>
        }
      />

      <FilterBar
        searchValue={q}
        onSearchChange={(val) => updateParam({ q: val })}
        searchPlaceholder="Tìm vấn đề khách hàng, giải pháp tư vấn, mã insight..."
        filters={[
          {
            key: 'category',
            label: 'Nhóm nhu cầu',
            allLabel: 'Tất cả nhóm nhu cầu',
            value: category,
            onChange: (val) => updateParam({ category: val }),
            options: categories.map((c) => ({ value: c, label: c })),
          },
          {
            key: 'frequencyBucket',
            label: 'Mức độ thường gặp',
            allLabel: 'Tất cả mức độ',
            value: frequencyBucket,
            onChange: (val) => updateParam({ frequencyBucket: val }),
            options: frequencyBuckets.map((f) => ({ value: f, label: f })),
          },
          {
            key: 'platform',
            label: 'Kênh phát sinh',
            allLabel: 'Tất cả kênh',
            value: platform,
            onChange: (val) => updateParam({ platform: val }),
            options: ['Facebook', 'Instagram', 'TikTok', 'Zalo', 'Website'].map((p) => ({ value: p, label: p })),
          },
        ]}
        hasActiveFilters={Boolean(q || category || frequencyBucket || platform)}
        onReset={() => setSearchParams(new URLSearchParams(), { replace: true })}
      />

      {loading && insights.length === 0 ? (
        <LoadingSkeleton rows={5} />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : insights.length === 0 ? (
        <EmptyState title="Không tìm thấy insight phù hợp" description="Thử đổi từ khoá hoặc bỏ bộ lọc mức độ." />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {insights.map((ins) => {
            const bucketTone = BUCKET_TONES[ins.frequency_bucket] || 'bg-white/5 text-slate-300 border-white/10';
            return (
              <div key={ins.id} className="qns-card p-5 space-y-2.5 text-xs flex flex-col justify-between">
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2 py-0.5 rounded bg-white/5 text-sky-300 font-mono">{ins.external_key}</span>
                      {ins.category && (
                        <span className="px-2.5 py-0.5 rounded-lg bg-sky-500/15 text-sky-300 font-medium">{ins.category}</span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {ins.frequency_bucket && (
                        <span className={`px-2 py-0.5 rounded-lg border font-medium ${bucketTone}`}>
                          {ins.frequency_bucket}
                        </span>
                      )}
                      {ins.frequency && (
                        <span className="text-[11px] text-slate-400" title="Tần suất ghi nhận gốc">
                          ({ins.frequency})
                        </span>
                      )}
                    </div>
                  </div>

                  <h2 className="text-sm font-semibold text-white">{ins.topic}</h2>
                  <div className="text-slate-100 bg-[#0b0d12] border border-white/10 rounded-xl p-3 leading-relaxed">
                    “{ins.pain_point}”
                  </div>

                  <div className="space-y-1 text-slate-300">
                    <div><strong className="text-slate-200">Tâm lý:</strong> {ins.psychology}</div>
                    <div><strong className="text-slate-200">Động cơ ẩn sâu:</strong> {ins.motivation}</div>
                    <div className="text-emerald-300"><strong>Giải pháp tư vấn:</strong> {ins.solution}</div>
                    {ins.platform && <div className="text-slate-400">Kênh phát sinh: {ins.platform}</div>}
                  </div>
                </div>

                <div className="pt-2.5 border-t border-white/10 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-slate-400">Kịch bản:</span>
                    {ins.related_scripts?.length > 0 ? (
                      ins.related_scripts.map((rs) => (
                        <Link
                          key={rs.id}
                          to={`/kich-ban-chot-don/${encodeURIComponent(rs.external_key || rs.id)}`}
                          state={{ fromInsight: currentReturnPath }}
                          className="px-2.5 py-1 rounded-lg bg-amber-400/15 hover:bg-amber-400/25 text-amber-300 inline-flex items-center gap-1"
                        >
                          {rs.external_key}
                          {rs.is_archived === 1 ? ' (Lưu trữ)' : ''}
                          <ArrowUpRight className="w-3 h-3" />
                        </Link>
                      ))
                    ) : (
                      <span className="text-amber-300/80">Liên kết chưa được ghép</span>
                    )}
                  </div>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => {
                        setScriptSearch(ins.topic?.split(' ').slice(0, 3).join(' ') || '');
                        setLinkingInsight(ins);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Link2 className="w-3 h-3" /> Ghép kịch bản
                    </button>
                  )}
                </div>
              </div>
            );
          })}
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

      <DetailDrawer
        open={Boolean(linkingInsight)}
        onClose={() => setLinkingInsight(null)}
        title="Ghép kịch bản cho insight"
        subtitle={linkingInsight?.topic}
      >
        {linkingInsight && (
          <div className="space-y-3 text-xs">
            <input
              type="text"
              value={scriptSearch}
              onChange={(e) => setScriptSearch(e.target.value)}
              placeholder="Tìm mã hoặc tình huống kịch bản cần ghép..."
              className="qns-input w-full px-3 py-2"
            />
            <div className="space-y-2 max-h-[65vh] overflow-y-auto">
              {scriptCandidates.map((sc) => (
                <div key={sc.id} className="p-3 rounded-xl bg-white/[0.03] border border-white/10 flex items-start justify-between gap-2">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-amber-300">{sc.external_key}</span>
                      <span className="text-slate-400">{sc.category}</span>
                    </div>
                    <div className="text-white font-medium">{sc.situation}</div>
                  </div>
                  <button
                    type="button"
                    disabled={linkingId === sc.id}
                    onClick={() => handleLinkScript(sc)}
                    className="px-3 py-1.5 rounded-lg bg-amber-400 text-slate-950 font-semibold shrink-0 cursor-pointer"
                  >
                    {linkingId === sc.id ? 'Đang ghép...' : 'Chọn'}
                  </button>
                </div>
              ))}
              {scriptCandidates.length === 0 && (
                <div className="text-slate-400 py-4 text-center">Không tìm thấy kịch bản phù hợp từ khoá.</div>
              )}
            </div>
          </div>
        )}
      </DetailDrawer>
    </div>
  );
}
