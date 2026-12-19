import React, { useState, useEffect, useCallback } from 'react';
import { Link, useLocation, useNavigate, useOutletContext, useParams, useSearchParams } from 'react-router-dom';
import {
  Archive,
  ArrowLeft,
  Bookmark,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Edit3,
  MessageSquareQuote,
  Pin,
  ShieldCheck,
  Star,
  AlertTriangle,
} from 'lucide-react';
import { apiFetch } from '../api';
import PageHeader from '../components/ui/PageHeader';
import FilterBar from '../components/ui/FilterBar';
import DetailDrawer from '../components/ui/DetailDrawer';
import { LoadingSkeleton, ErrorState, EmptyState } from '../components/ui/StateBlocks';

const PLACEHOLDER_REGEX = /(\[[^\]\n]{1,60}\]|\{[^{}\n]{1,60}\})/g;

function extractPlaceholders(text) {
  if (!text) return [];
  const matches = String(text).match(PLACEHOLDER_REGEX);
  return matches ? Array.from(new Set(matches)) : [];
}

export default function CskhScriptsPage() {
  const { user, refreshTick, syncBrief } = useOutletContext();
  const { scriptId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const q = searchParams.get('q') || '';
  const category = searchParams.get('category') || '';
  const effectiveOnly = searchParams.get('effectiveOnly') || '';
  const pinnedOnly = searchParams.get('pinnedOnly') || '';
  const approvedOnly = searchParams.get('approvedOnly') || '';
  const includeArchived = searchParams.get('includeArchived') || '';
  const scriptKey = searchParams.get('scriptKey') || '';
  const page = Number(searchParams.get('page') || 1);

  const [scripts, setScripts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, pageSize: 20, total: 0, totalPages: 1 });
  const [linkResolution, setLinkResolution] = useState(null);
  const [focusedScript, setFocusedScript] = useState(null);
  const [focusedRelatedInsights, setFocusedRelatedInsights] = useState([]);
  const [focusedMissingKey, setFocusedMissingKey] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [copiedId, setCopiedId] = useState(null);
  const [copyBlocked, setCopyBlocked] = useState(null);
  const [expandedGuides, setExpandedGuides] = useState({});
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');

  const canEdit = user?.role !== 'viewer';
  const fromInsight = location.state?.fromInsight || '';

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    setFocusedMissingKey('');
    try {
      if (scriptId) {
        try {
          const detail = await apiFetch(`/api/cskh/scripts/${encodeURIComponent(scriptId)}`);
          setFocusedScript(detail.script || null);
          setFocusedRelatedInsights(detail.relatedInsights || []);
        } catch (err) {
          setFocusedScript(null);
          setFocusedRelatedInsights([]);
          if (err.status === 404) {
            setFocusedMissingKey(scriptId);
          } else {
            throw err;
          }
        }
      } else {
        setFocusedScript(null);
        setFocusedRelatedInsights([]);
      }

      const params = new URLSearchParams();
      if (q) params.set('q', q);
      if (category) params.set('category', category);
      if (effectiveOnly) params.set('effectiveOnly', effectiveOnly);
      if (pinnedOnly) params.set('pinnedOnly', pinnedOnly);
      if (approvedOnly) params.set('approvedOnly', approvedOnly);
      if (includeArchived) params.set('includeArchived', includeArchived);
      if (scriptKey) params.set('scriptKey', scriptKey);
      params.set('page', String(page));
      params.set('pageSize', '20');

      const res = await apiFetch(`/api/cskh/scripts?${params.toString()}`);
      setScripts(res.scripts || []);
      setCategories(res.categories || []);
      setLinkResolution(res.linkResolution || null);
      setPagination(res.pagination || { page: 1, pageSize: 20, total: 0, totalPages: 1 });
    } catch (err) {
      setError(err.message || 'Không thể tải kịch bản tư vấn');
    } finally {
      setLoading(false);
    }
  }, [scriptId, q, category, effectiveOnly, pinnedOnly, approvedOnly, includeArchived, scriptKey, page]);

  useEffect(() => {
    load();
  }, [load, refreshTick]);

  function updateParam(updates) {
    const next = new URLSearchParams(searchParams);
    Object.entries(updates).forEach(([k, v]) => {
      if (v === '' || v == null) next.delete(k);
      else next.set(k, String(v));
    });
    if (!('page' in updates)) next.set('page', '1');
    setSearchParams(next, { replace: true });
  }

  function toggleGuide(id) {
    setExpandedGuides((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  function copyScript(script) {
    const text = String(script?.script_template || '');
    const unresolved = extractPlaceholders(text);
    if (unresolved.length > 0) {
      setCopyBlocked({
        id: script.id,
        placeholders: unresolved,
      });
      return;
    }
    setCopyBlocked(null);
    navigator.clipboard?.writeText(text);
    setCopiedId(script.id);
    setTimeout(() => setCopiedId(null), 1800);
  }

  async function patchScriptField(script, patch) {
    try {
      const res = await apiFetch(`/api/cskh/scripts/${script.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ ...patch, expectedVersion: script.version }),
      });
      const updated = res.script;
      if (updated) {
        setScripts((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
        if (focusedScript?.id === updated.id) setFocusedScript(updated);
      } else {
        load();
      }
    } catch (err) {
      if (err.status === 409) {
        alert('Kịch bản vừa được người khác cập nhật. Hệ thống sẽ tải lại bản mới nhất.');
        load();
      } else {
        alert(err.message);
      }
    }
  }

  async function handleSave(e) {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);
    setSaveError('');
    try {
      const res = await apiFetch(`/api/cskh/scripts/${editing.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          script_template: editing.script_template,
          psychological_trigger: editing.psychological_trigger,
          closing_tip: editing.closing_tip,
          is_pinned: editing.is_pinned ? 1 : 0,
          is_approved: editing.is_approved ? 1 : 0,
          is_archived: editing.is_archived ? 1 : 0,
          expectedVersion: editing.version,
        }),
      });
      setEditing(null);
      if (res.script && focusedScript?.id === res.script.id) {
        setFocusedScript(res.script);
      }
      load();
    } catch (err) {
      if (err.status === 409) {
        setSaveError('Dữ liệu kịch bản đã thay đổi bởi phiên khác (409 Conflict). Vui lòng tải lại để tránh ghi đè.');
        load();
      } else {
        setSaveError(err.message || 'Không thể lưu kịch bản');
      }
    } finally {
      setSaving(false);
    }
  }

  function renderScriptCard(s, isHighlighted = false) {
    const guideOpen = Boolean(expandedGuides[s.id]);
    const unresolvedVars = extractPlaceholders(s.script_template);
    const showBlockedBanner = copyBlocked?.id === s.id;

    return (
      <div
        key={s.id}
        className={`qns-card min-w-0 p-4 flex flex-col justify-between gap-2.5 ${
          isHighlighted ? 'border-amber-400/50 bg-amber-400/[0.04]' : ''
        }`}
      >
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="px-2 py-0.5 rounded bg-white/5 text-amber-300 font-mono text-[11px]">{s.external_key}</span>
              {s.category && (
                <span className="px-2 py-0.5 rounded-lg bg-emerald-500/15 text-emerald-300 text-[11px] font-medium">
                  {s.category}
                </span>
              )}
              {s.is_pinned === 1 && (
                <span className="px-2 py-0.5 rounded-lg bg-sky-500/15 text-sky-300 text-[11px] font-medium inline-flex items-center gap-1">
                  <Pin className="w-3 h-3" /> Đã ghim
                </span>
              )}
              {s.is_approved === 1 && (
                <span className="px-2 py-0.5 rounded-lg bg-emerald-500/15 text-emerald-300 text-[11px] inline-flex items-center gap-1">
                  <ShieldCheck className="w-3 h-3" /> Đã duyệt
                </span>
              )}
              {s.is_archived === 1 && (
                <span className="px-2 py-0.5 rounded-lg bg-slate-500/20 text-slate-300 text-[11px]">Lưu trữ</span>
              )}
            </div>

            <div className="flex items-center gap-1">
              {canEdit && (
                <button
                  type="button"
                  onClick={() => patchScriptField(s, { is_pinned: s.is_pinned ? 0 : 1 })}
                  title={s.is_pinned ? 'Bỏ ghim' : 'Ghim vào danh sách nhanh'}
                  aria-label="Ghim kịch bản"
                  className={`p-1.5 rounded-lg border cursor-pointer ${
                    s.is_pinned ? 'bg-sky-500/20 border-sky-400/40 text-sky-300' : 'bg-white/5 border-white/10 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Pin className="w-3.5 h-3.5" />
                </button>
              )}
              {canEdit && (
                <button
                  type="button"
                  onClick={() => patchScriptField(s, { is_effective: s.is_effective ? 0 : 1 })}
                  title="Đánh dấu hiệu quả cao"
                  aria-label="Đánh dấu hiệu quả"
                  className={`p-1.5 rounded-lg border cursor-pointer ${
                    s.is_effective ? 'bg-amber-400/20 border-amber-400/40 text-amber-300' : 'bg-white/5 border-white/10 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Star className={`w-3.5 h-3.5 ${s.is_effective ? 'fill-amber-300' : ''}`} />
                </button>
              )}
              {canEdit && (
                <button
                  type="button"
                  onClick={() => {
                    setSaveError('');
                    setEditing({ ...s });
                  }}
                  className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-200 cursor-pointer"
                  title="Sửa / Điền biến"
                  aria-label="Sửa kịch bản"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => copyScript(s)}
                className="px-2.5 py-1.5 rounded-lg bg-amber-400/15 hover:bg-amber-400/25 text-amber-300 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
              >
                {copiedId === s.id ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedId === s.id ? 'Đã chép mẫu' : 'Chép lời nhắn'}
              </button>
            </div>
          </div>

          <h2 className="text-sm font-semibold text-white">{s.situation}</h2>

          {s.customer_trigger && (
            <div className="text-xs text-rose-200 bg-rose-500/10 border border-rose-500/25 rounded-xl px-3 py-2">
              <strong>Khách nói:</strong> “{s.customer_trigger}”
            </div>
          )}

          <div className="text-xs text-slate-100 bg-[#0b0d12] border border-white/10 rounded-xl p-3 whitespace-pre-wrap break-words leading-relaxed">
            {s.script_template}
          </div>

          {unresolvedVars.length > 0 && !showBlockedBanner && (
            <div className="text-[11px] text-amber-300/90 flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>Mẫu có biến cần điền trước khi gửi khách: {unresolvedVars.join(', ')}</span>
            </div>
          )}

          {showBlockedBanner && (
            <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-400/40 text-xs text-rose-200 flex flex-wrap items-center justify-between gap-2">
              <div>
                <strong>Chưa thể chép trực tiếp:</strong> còn biến chưa điền ({copyBlocked.placeholders.join(', ')}). Hãy chỉnh nội dung trước khi gửi khách.
              </div>
              {canEdit && (
                <button
                  type="button"
                  onClick={() => {
                    setCopyBlocked(null);
                    setSaveError('');
                    setEditing({ ...s });
                  }}
                  className="px-2.5 py-1 rounded-lg bg-rose-400/25 text-white font-medium cursor-pointer"
                >
                  Điền biến ngay
                </button>
              )}
            </div>
          )}
        </div>

        {(s.psychological_trigger || s.closing_tip) && (
          <div className="pt-2 border-t border-white/10">
            <button
              type="button"
              onClick={() => toggleGuide(s.id)}
              className="text-xs text-slate-300 hover:text-amber-300 inline-flex items-center gap-1 cursor-pointer"
            >
              {guideOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              {guideOpen ? 'Ẩn hướng dẫn nội bộ' : 'Xem hướng dẫn nội bộ (đòn bẩy & mẹo chốt)'}
            </button>
            {guideOpen && (
              <div className="mt-2 p-2.5 rounded-xl bg-white/[0.03] border border-white/10 text-xs text-slate-300 space-y-1">
                {s.psychological_trigger && (
                  <div><strong className="text-slate-100">Đòn bẩy tâm lý:</strong> {s.psychological_trigger}</div>
                )}
                {s.closing_tip && (
                  <div className="text-amber-300"><strong>Mẹo chốt:</strong> {s.closing_tip}</div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <PageHeader
        groupLabel="Tư vấn"
        title="Kịch bản chốt đơn"
        description="Tìm nhanh mẫu câu gửi khách. Chỉ sao chép lời nhắn, hướng dẫn nội bộ thu gọn dưới từng thẻ."
        lastUpdatedAt={syncBrief?.lastSyncedAt}
        dataSource="sheet"
        actions={
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="px-2.5 py-1 rounded-lg bg-white/5 border border-white/10 text-slate-300">
              {pagination.total} kịch bản · {categories.length} nhóm
            </span>
            <Link
              to="/insight-khach-hang"
              className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 inline-flex items-center gap-1"
            >
              <MessageSquareQuote className="w-3.5 h-3.5 text-sky-300" />
              Mở Nhu cầu khách hàng
            </Link>
          </div>
        }
      />

      {/* Quick view chips */}
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <button
          type="button"
          onClick={() => updateParam({ pinnedOnly: pinnedOnly === '1' ? '' : '1' })}
          className={`px-3 py-1.5 rounded-xl border inline-flex items-center gap-1.5 cursor-pointer ${
            pinnedOnly === '1' ? 'bg-sky-500/20 border-sky-400/50 text-sky-200' : 'bg-[#12151c] border-white/10 text-slate-300 hover:border-white/25'
          }`}
        >
          <Bookmark className="w-3.5 h-3.5" /> Ghim của tôi
        </button>
        <button
          type="button"
          onClick={() => updateParam({ effectiveOnly: effectiveOnly === '1' ? '' : '1' })}
          className={`px-3 py-1.5 rounded-xl border inline-flex items-center gap-1.5 cursor-pointer ${
            effectiveOnly === '1' ? 'bg-amber-400/20 border-amber-400/50 text-amber-200' : 'bg-[#12151c] border-white/10 text-slate-300 hover:border-white/25'
          }`}
        >
          <Star className="w-3.5 h-3.5" /> Đã đánh giá hiệu quả
        </button>
        <button
          type="button"
          onClick={() => updateParam({ approvedOnly: approvedOnly === '1' ? '' : '1' })}
          className={`px-3 py-1.5 rounded-xl border inline-flex items-center gap-1.5 cursor-pointer ${
            approvedOnly === '1' ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200' : 'bg-[#12151c] border-white/10 text-slate-300 hover:border-white/25'
          }`}
        >
          <CheckCircle2 className="w-3.5 h-3.5" /> Đã duyệt chuẩn
        </button>
        <button
          type="button"
          onClick={() => updateParam({ includeArchived: includeArchived === '1' ? '' : '1' })}
          className={`px-3 py-1.5 rounded-xl border inline-flex items-center gap-1.5 cursor-pointer ${
            includeArchived === '1' ? 'bg-slate-600/30 border-slate-400/40 text-slate-100' : 'bg-[#12151c] border-white/10 text-slate-400 hover:border-white/25'
          }`}
        >
          <Archive className="w-3.5 h-3.5" /> Hiện cả lưu trữ
        </button>
      </div>

      <FilterBar
        searchValue={q}
        onSearchChange={(val) => updateParam({ q: val, scriptKey: '' })}
        searchPlaceholder="Tìm mã kịch bản, câu khách nói, tình huống..."
        filters={[
          {
            key: 'category',
            label: 'Phân loại',
            allLabel: 'Tất cả phân loại',
            value: category,
            onChange: (val) => updateParam({ category: val }),
            options: categories.map((c) => ({ value: c, label: c })),
          },
        ]}
        hasActiveFilters={Boolean(q || category || effectiveOnly || pinnedOnly || approvedOnly || includeArchived || scriptKey)}
        onReset={() => setSearchParams(new URLSearchParams(), { replace: true })}
      />

      {scriptId && (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2">
              {fromInsight ? (
                <Link
                  to={fromInsight}
                  className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 inline-flex items-center gap-1"
                >
                  <ArrowLeft className="w-3.5 h-3.5" /> Quay lại insight
                </Link>
              ) : null}
              <button
                type="button"
                onClick={() => navigate('/kich-ban-chot-don')}
                className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 cursor-pointer"
              >
                Xem toàn bộ kịch bản
              </button>
            </div>
          </div>

          {focusedMissingKey ? (
            <div className="p-4 rounded-2xl bg-amber-400/10 border border-amber-400/30 text-xs text-amber-200 space-y-2">
              <div className="font-semibold text-sm">Liên kết chưa được ghép ({focusedMissingKey})</div>
              <p className="text-slate-200">
                Mã kịch bản này không còn tồn tại hoặc đã đổi mã. Bạn có thể tìm theo từ khoá ở ô tìm kiếm bên trên hoặc chọn một kịch bản tương đương trong danh sách.
              </p>
            </div>
          ) : focusedScript ? (
            <div className="space-y-2">
              {renderScriptCard(focusedScript, true)}
              {focusedRelatedInsights.length > 0 && (
                <div className="qns-card p-3 text-xs text-slate-300 flex flex-wrap items-center gap-2">
                  <span className="text-slate-400">Insight khách hàng liên quan:</span>
                  {focusedRelatedInsights.map((ri) => (
                    <Link
                      key={ri.id}
                      to={`/insight-khach-hang?q=${encodeURIComponent(ri.external_key || ri.topic)}`}
                      className="px-2.5 py-1 rounded-lg bg-sky-500/15 text-sky-300 hover:bg-sky-500/25"
                    >
                      {ri.topic}
                    </Link>
                  ))}
                </div>
              )}
            </div>
          ) : null}
        </div>
      )}

      {linkResolution && (linkResolution.status === 'unmatched' || linkResolution.status === 'archived') && (
        <div className="p-3.5 rounded-2xl bg-amber-400/10 border border-amber-400/30 text-xs text-amber-200 flex flex-wrap items-center justify-between gap-2">
          <div>
            {linkResolution.status === 'archived'
              ? `Kịch bản "${linkResolution.key}" hiện đang ở trạng thái lưu trữ.`
              : `Liên kết chưa được ghép cho mã "${linkResolution.key}". Hãy thử tìm theo tình huống bên dưới hoặc ghép lại từ trang Nhu cầu khách hàng.`}
          </div>
          {linkResolution.status === 'archived' && (
            <button
              type="button"
              onClick={() => updateParam({ includeArchived: '1' })}
              className="px-3 py-1 rounded-lg bg-amber-400 text-slate-950 font-semibold cursor-pointer"
            >
              Hiện kịch bản lưu trữ
            </button>
          )}
        </div>
      )}

      {loading && scripts.length === 0 ? (
        <LoadingSkeleton rows={5} />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : scripts.length === 0 ? (
        <EmptyState
          title="Không tìm thấy kịch bản phù hợp"
          description="Thử đổi từ khoá hoặc bỏ bộ lọc phân loại / ghim."
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {scripts.map((s) => renderScriptCard(s, false))}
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
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={editing?.situation || ''}
        subtitle={editing?.external_key}
      >
        {editing && (
          <form onSubmit={handleSave} className="space-y-3 text-xs">
            {saveError && (
              <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-200">{saveError}</div>
            )}
            <div>
              <label className="text-slate-300 block mb-1.5" htmlFor="sc-tpl">
                Lời nhắn mẫu gửi khách (điền hết các biến `[...]` nếu có)
              </label>
              <textarea
                id="sc-tpl"
                rows={6}
                value={editing.script_template || ''}
                onChange={(e) => setEditing({ ...editing, script_template: e.target.value })}
                className="qns-input w-full px-3 py-2"
              />
            </div>
            <div>
              <label className="text-slate-300 block mb-1.5" htmlFor="sc-psy">Đòn bẩy tâm lý (nội bộ)</label>
              <textarea
                id="sc-psy"
                rows={2}
                value={editing.psychological_trigger || ''}
                onChange={(e) => setEditing({ ...editing, psychological_trigger: e.target.value })}
                className="qns-input w-full px-3 py-2"
              />
            </div>
            <div>
              <label className="text-slate-300 block mb-1.5" htmlFor="sc-tip">Mẹo chốt đơn (nội bộ)</label>
              <textarea
                id="sc-tip"
                rows={2}
                value={editing.closing_tip || ''}
                onChange={(e) => setEditing({ ...editing, closing_tip: e.target.value })}
                className="qns-input w-full px-3 py-2"
              />
            </div>
            <div className="grid grid-cols-3 gap-2 pt-1">
              <label className="flex items-center gap-2 p-2 rounded-xl bg-white/[0.03] border border-white/10 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(editing.is_pinned)}
                  onChange={(e) => setEditing({ ...editing, is_pinned: e.target.checked ? 1 : 0 })}
                />
                <span>Ghim nhanh</span>
              </label>
              <label className="flex items-center gap-2 p-2 rounded-xl bg-white/[0.03] border border-white/10 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(editing.is_approved)}
                  onChange={(e) => setEditing({ ...editing, is_approved: e.target.checked ? 1 : 0 })}
                />
                <span>Đã duyệt</span>
              </label>
              <label className="flex items-center gap-2 p-2 rounded-xl bg-white/[0.03] border border-white/10 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(editing.is_archived)}
                  onChange={(e) => setEditing({ ...editing, is_archived: e.target.checked ? 1 : 0 })}
                />
                <span>Lưu trữ</span>
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-white/10">
              <button type="button" onClick={() => setEditing(null)} className="px-4 py-2 rounded-xl bg-white/5 text-slate-200 cursor-pointer">
                Đóng
              </button>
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
