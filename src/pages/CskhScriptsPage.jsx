import React, { useState, useEffect, useCallback } from 'react';
import { useSearchParams, useOutletContext } from 'react-router-dom';
import { Copy, Check, Star, Edit3, MessageSquareQuote } from 'lucide-react';
import { apiFetch } from '../api';
import PageHeader from '../components/ui/PageHeader';
import SummaryCards from '../components/ui/SummaryCards';
import FilterBar from '../components/ui/FilterBar';
import DetailDrawer from '../components/ui/DetailDrawer';
import { LoadingSkeleton, ErrorState, EmptyState } from '../components/ui/StateBlocks';

export default function CskhScriptsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { user, refreshTick, syncBrief } = useOutletContext();

  const q = searchParams.get('q') || '';
  const category = searchParams.get('category') || '';
  const effectiveOnly = searchParams.get('effectiveOnly') || '';
  const page = Number(searchParams.get('page')) || 1;

  const [scripts, setScripts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, pageSize: 24, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [copiedId, setCopiedId] = useState(null);
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);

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
        ...(effectiveOnly ? { effectiveOnly } : {}),
      });
      const res = await apiFetch(`/api/cskh/scripts?${qs.toString()}`);
      setScripts(res.scripts || []);
      setCategories(res.categories || []);
      setPagination(res.pagination || { page: 1, pageSize: 24, total: 0, totalPages: 1 });
    } catch (err) {
      setError(err.message || 'Không thể tải kịch bản chốt đơn');
    } finally {
      setLoading(false);
    }
  }, [page, q, category, effectiveOnly]);

  useEffect(() => {
    load();
  }, [load, refreshTick]);

  function copyScript(id, text) {
    navigator.clipboard.writeText(text || '');
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1600);
  }

  async function toggleEffective(s) {
    if (user?.role === 'viewer') return;
    await apiFetch(`/api/cskh/scripts/${s.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ is_effective: s.is_effective ? 0 : 1 }),
    });
    load();
  }

  async function handleSave(e) {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);
    try {
      await apiFetch(`/api/cskh/scripts/${editing.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          script_template: editing.script_template,
          psychological_trigger: editing.psychological_trigger,
          closing_tip: editing.closing_tip,
        }),
      });
      setEditing(null);
      load();
    } catch (err) {
      alert(err.message);
    } finally {
      setSaving(false);
    }
  }

  const canEdit = user?.role !== 'viewer';

  return (
    <div className="space-y-5">
      <PageHeader
        groupLabel="Chăm sóc khách hàng"
        title="Kịch bản chốt đơn"
        description="Kho kịch bản tư vấn mẫu, đòn bẩy tâm lý và mẹo chốt đơn thực chiến cho nhân viên CSKH."
        lastUpdatedAt={syncBrief?.lastSyncedAt}
        dataSource="sheet"
      />

      <SummaryCards
        columns={3}
        cards={[
          { label: 'Tổng kịch bản phù hợp', value: pagination.total, icon: MessageSquareQuote },
          { label: 'Nhóm tình huống', value: categories.length, icon: MessageSquareQuote },
          { label: 'Đánh dấu hiệu quả (trang)', value: scripts.filter((s) => s.is_effective === 1).length, icon: Star },
        ]}
      />

      <FilterBar
        searchValue={q}
        onSearchChange={(val) => updateParam({ q: val })}
        searchPlaceholder="Tìm tình huống, câu nói của khách, nội dung kịch bản..."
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
            key: 'effectiveOnly',
            label: 'Hiệu quả',
            allLabel: 'Tất cả kịch bản',
            value: effectiveOnly,
            onChange: (val) => updateParam({ effectiveOnly: val }),
            options: [{ value: '1', label: 'Chỉ kịch bản hiệu quả cao' }],
          },
        ]}
        hasActiveFilters={Boolean(q || category || effectiveOnly)}
        onReset={() => setSearchParams(new URLSearchParams(), { replace: true })}
      />

      {loading && scripts.length === 0 ? (
        <LoadingSkeleton rows={5} />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : scripts.length === 0 ? (
        <EmptyState title="Không tìm thấy kịch bản phù hợp" description="Thử đổi từ khoá hoặc bỏ bộ lọc phân loại." />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {scripts.map((s) => (
            <div key={s.id} className="qns-card p-5 flex flex-col justify-between gap-3">
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2 py-0.5 rounded bg-white/5 text-amber-300 font-mono text-xs">{s.external_key}</span>
                    {s.category && (
                      <span className="px-2.5 py-0.5 rounded-lg bg-emerald-500/15 text-emerald-300 text-xs font-medium">
                        {s.category}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => toggleEffective(s)}
                        title="Đánh dấu kịch bản hiệu quả"
                        className={`p-2 rounded-lg border cursor-pointer ${
                          s.is_effective ? 'bg-amber-400/20 border-amber-400/40 text-amber-300' : 'bg-white/5 border-white/10 text-slate-400'
                        }`}
                      >
                        <Star className={`w-3.5 h-3.5 ${s.is_effective ? 'fill-amber-300' : ''}`} />
                      </button>
                    )}
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => setEditing({ ...s })}
                        className="p-2 rounded-lg bg-white/5 hover:bg-white/10 text-slate-200 cursor-pointer"
                        title="Sửa kịch bản"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => copyScript(s.id, s.script_template)}
                      className="px-3 py-1.5 rounded-lg bg-amber-400/15 hover:bg-amber-400/25 text-amber-300 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                    >
                      {copiedId === s.id ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                      {copiedId === s.id ? 'Đã chép' : 'Sao chép'}
                    </button>
                  </div>
                </div>

                <h2 className="text-sm font-semibold text-white">{s.situation}</h2>
                {s.customer_trigger && (
                  <div className="text-xs text-rose-200 bg-rose-500/10 border border-rose-500/25 rounded-xl p-2.5">
                    <strong>Câu khách nói:</strong> “{s.customer_trigger}”
                  </div>
                )}
                <div className="text-xs text-slate-100 bg-[#0b0d12] border border-white/10 rounded-xl p-3.5 whitespace-pre-wrap leading-relaxed">
                  {s.script_template}
                </div>
              </div>

              <div className="pt-2.5 border-t border-white/10 text-xs text-slate-300 space-y-1">
                {s.psychological_trigger && (
                  <div><strong className="text-slate-200">Đòn bẩy tâm lý:</strong> {s.psychological_trigger}</div>
                )}
                {s.closing_tip && (
                  <div className="text-amber-300"><strong>Mẹo chốt:</strong> {s.closing_tip}</div>
                )}
              </div>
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

      <DetailDrawer open={Boolean(editing)} onClose={() => setEditing(null)} title={editing?.situation || ''} subtitle={editing?.external_key}>
        {editing && (
          <form onSubmit={handleSave} className="space-y-3 text-xs">
            <div>
              <label className="text-slate-300 block mb-1.5" htmlFor="sc-tpl">Kịch bản mẫu gửi khách</label>
              <textarea id="sc-tpl" rows={6} value={editing.script_template || ''} onChange={(e) => setEditing({ ...editing, script_template: e.target.value })} className="qns-input w-full px-3 py-2" />
            </div>
            <div>
              <label className="text-slate-300 block mb-1.5" htmlFor="sc-psy">Đòn bẩy tâm lý</label>
              <textarea id="sc-psy" rows={2} value={editing.psychological_trigger || ''} onChange={(e) => setEditing({ ...editing, psychological_trigger: e.target.value })} className="qns-input w-full px-3 py-2" />
            </div>
            <div>
              <label className="text-slate-300 block mb-1.5" htmlFor="sc-tip">Mẹo chốt đơn</label>
              <textarea id="sc-tip" rows={2} value={editing.closing_tip || ''} onChange={(e) => setEditing({ ...editing, closing_tip: e.target.value })} className="qns-input w-full px-3 py-2" />
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-white/10">
              <button type="button" onClick={() => setEditing(null)} className="px-4 py-2 rounded-xl bg-white/5 text-slate-200 cursor-pointer">Đóng</button>
              <button type="submit" disabled={saving} className="px-4 py-2 rounded-xl bg-amber-400 text-slate-950 font-semibold cursor-pointer">
                {saving ? 'Đang lưu...' : 'Lưu kịch bản'}
              </button>
            </div>
          </form>
        )}
      </DetailDrawer>
    </div>
  );
}
