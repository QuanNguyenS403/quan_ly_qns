import React, { useState, useEffect, useCallback } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { Megaphone, Plus, ExternalLink, Copy, Check, AlertTriangle } from 'lucide-react';
import { apiFetch, formatDateVN } from '../api';
import PageHeader from '../components/ui/PageHeader';
import FilterBar from '../components/ui/FilterBar';
import DetailDrawer from '../components/ui/DetailDrawer';
import { LoadingSkeleton, ErrorState, EmptyState, StatusBadge } from '../components/ui/StateBlocks';

const CHANNELS = {
  fanpage: 'Fanpage Facebook',
  instagram: 'Instagram',
  tiktok: 'TikTok',
  threads: 'Threads',
  shopee: 'Shopee',
};

const CONTENT_STATUSES = {
  idea: 'Ý tưởng',
  drafted: 'Đã soạn',
  scheduled: 'Đã lên lịch',
  published: 'Đã đăng',
};

export default function ContentChannelsPage() {
  const { user, refreshTick } = useOutletContext();
  const [items, setItems] = useState([]);
  const [products, setProducts] = useState([]);
  const [channel, setChannel] = useState('');
  const [status, setStatus] = useState('');
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(null);
  const [copiedId, setCopiedId] = useState(null);
  const [saving, setSaving] = useState(false);

  const canEdit = user?.role !== 'viewer';

  const openNewDraft = () =>
    setEditing({
      _isNew: true,
      channel: 'fanpage',
      title: '',
      caption: '',
      status: 'idea',
      scheduled_date: '',
      product_id: '',
      post_url: '',
      notes: '',
    });

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams({
        ...(channel ? { channel } : {}),
        ...(status ? { status } : {}),
        ...(q ? { q } : {}),
      });
      const [cRes, pRes] = await Promise.all([
        apiFetch(`/api/content-items?${qs.toString()}`),
        apiFetch('/api/products?pageSize=100'),
      ]);
      setItems(cRes.items || []);
      setProducts(pRes.products || []);
    } catch (err) {
      setError(err.message || 'Không thể tải danh sách nội dung kênh');
    } finally {
      setLoading(false);
    }
  }, [channel, status, q]);

  useEffect(() => {
    load();
  }, [load, refreshTick]);

  async function handleSave(e) {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);
    try {
      if (editing._isNew) {
        await apiFetch('/api/content-items', { method: 'POST', body: JSON.stringify(editing) });
      } else {
        await apiFetch(`/api/content-items/${editing.id}`, { method: 'PATCH', body: JSON.stringify(editing) });
      }
      setEditing(null);
      load();
    } catch (err) {
      alert(err.message);
    } finally {
      setSaving(false);
    }
  }

  function copyCaption(id, text) {
    navigator.clipboard.writeText(text || '');
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1600);
  }

  return (
    <div className="space-y-5">
      <PageHeader
        groupLabel="Marketing"
        title="Nội dung & Kênh"
        description="Quản lý bài đã đăng (có link gốc), bài đã lên lịch, caption mẫu và ý tưởng cho Fanpage, Instagram, TikTok, Threads và Shopee."
        actions={
          canEdit && (
            <button
              type="button"
              onClick={openNewDraft}
              className="px-4 py-2.5 min-h-[44px] sm:min-h-0 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Thêm nội dung
            </button>
          )
        }
      />

      <FilterBar
        searchValue={q}
        onSearchChange={setQ}
        searchPlaceholder="Tìm tiêu đề bài viết, nội dung caption..."
        filters={[
          {
            key: 'channel',
            label: 'Kênh',
            allLabel: 'Tất cả kênh',
            value: channel,
            onChange: setChannel,
            options: Object.entries(CHANNELS).map(([v, l]) => ({ value: v, label: l })),
          },
          {
            key: 'status',
            label: 'Trạng thái',
            allLabel: 'Tất cả trạng thái',
            value: status,
            onChange: setStatus,
            options: Object.entries(CONTENT_STATUSES).map(([v, l]) => ({ value: v, label: l })),
          },
        ]}
        hasActiveFilters={Boolean(q || channel || status)}
        onReset={() => {
          setQ('');
          setChannel('');
          setStatus('');
        }}
      />

      {loading && items.length === 0 ? (
        <LoadingSkeleton rows={4} />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : items.length === 0 ? (
        <EmptyState
          title="Chưa có bài viết hoặc ý tưởng kênh nào"
          description="Bấm Tạo bài đầu tiên để soạn caption cho Fanpage, Instagram, TikTok hoặc Shopee và gắn sản phẩm liên quan."
          icon={Megaphone}
          action={
            canEdit && (
              <button
                type="button"
                onClick={openNewDraft}
                className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" /> Tạo bài đầu tiên
              </button>
            )
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {items.map((it) => {
            const missingPublishedUrl = it.status === 'published' && !it.post_url;
            return (
              <div key={it.id} className="qns-card p-5 flex flex-col justify-between gap-3 text-xs">
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2.5 py-0.5 rounded-lg bg-white/10 text-amber-300 font-medium">
                        {CHANNELS[it.channel] || it.channel}
                      </span>
                      <StatusBadge
                        code={it.status === 'published' ? 'done' : it.status === 'scheduled' ? 'in_progress' : 'todo'}
                        label={CONTENT_STATUSES[it.status] || it.status}
                      />
                    </div>
                    <div className="flex items-center gap-1.5">
                      {it.caption && (
                        <button
                          type="button"
                          onClick={() => copyCaption(it.id, it.caption)}
                          className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-slate-200 inline-flex items-center gap-1 cursor-pointer"
                        >
                          {copiedId === it.id ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                          {copiedId === it.id ? 'Đã chép' : 'Chép caption'}
                        </button>
                      )}
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => setEditing({ ...it, _isNew: false })}
                          className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-amber-300 cursor-pointer"
                        >
                          Sửa
                        </button>
                      )}
                    </div>
                  </div>

                  <h2 className="text-sm font-semibold text-white">{it.title}</h2>
                  {it.caption && (
                    <div className="p-3 rounded-xl bg-[#0b0d12] border border-white/10 text-slate-200 whitespace-pre-wrap leading-relaxed">
                      {it.caption}
                    </div>
                  )}
                  {missingPublishedUrl && (
                    <div className="text-[11px] text-amber-300 inline-flex items-center gap-1">
                      <AlertTriangle className="w-3.5 h-3.5" /> Đã đánh dấu Đã đăng nhưng chưa gắn liên kết bài viết.
                    </div>
                  )}
                </div>

                <div className="pt-2.5 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-slate-400">
                  <div className="flex flex-wrap items-center gap-2">
                    {it.scheduled_date && (
                      <span>{it.status === 'published' ? 'Ngày đăng:' : 'Dự kiến:'} {formatDateVN(it.scheduled_date)}</span>
                    )}
                    {it.product_id && (
                      <Link to={`/san-pham/${encodeURIComponent(it.product_id)}`} className="text-amber-300 hover:underline">
                        SP: {it.product_name || it.product_id}
                      </Link>
                    )}
                  </div>
                  {it.post_url && (
                    <a href={it.post_url} target="_blank" rel="noreferrer" className="text-amber-300 hover:underline inline-flex items-center gap-1">
                      Xem bài <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <DetailDrawer open={Boolean(editing)} onClose={() => setEditing(null)} title={editing?._isNew ? 'Thêm nội dung kênh' : editing?.title || ''}>
        {editing && (
          <form onSubmit={handleSave} className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-slate-300 block mb-1.5" htmlFor="ct-ch">Kênh</label>
                <select id="ct-ch" value={editing.channel} onChange={(e) => setEditing({ ...editing, channel: e.target.value })} className="qns-input w-full px-3 py-2">
                  {Object.entries(CHANNELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              </div>
              <div>
                <label className="text-slate-300 block mb-1.5" htmlFor="ct-st">Trạng thái</label>
                <select id="ct-st" value={editing.status} onChange={(e) => setEditing({ ...editing, status: e.target.value })} className="qns-input w-full px-3 py-2">
                  {Object.entries(CONTENT_STATUSES).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              </div>
            </div>
            <div>
              <label className="text-slate-300 block mb-1.5" htmlFor="ct-title">Tiêu đề / Chủ đề bài</label>
              <input id="ct-title" required value={editing.title} onChange={(e) => setEditing({ ...editing, title: e.target.value })} className="qns-input w-full px-3 py-2" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-slate-300 block mb-1.5" htmlFor="ct-date">Ngày dự kiến / đăng</label>
                <input id="ct-date" type="date" value={editing.scheduled_date || ''} onChange={(e) => setEditing({ ...editing, scheduled_date: e.target.value })} className="qns-input w-full px-3 py-2" />
              </div>
              <div>
                <label className="text-slate-300 block mb-1.5" htmlFor="ct-prod">Sản phẩm gắn kèm</label>
                <select id="ct-prod" value={editing.product_id || ''} onChange={(e) => setEditing({ ...editing, product_id: e.target.value })} className="qns-input w-full px-3 py-2">
                  <option value="">Không gắn sản phẩm</option>
                  {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </div>
            </div>
            <div>
              <label className="text-slate-300 block mb-1.5" htmlFor="ct-cap">Caption / Kịch bản bài</label>
              <textarea id="ct-cap" rows={5} value={editing.caption || ''} onChange={(e) => setEditing({ ...editing, caption: e.target.value })} className="qns-input w-full px-3 py-2" />
            </div>
            <div>
              <label className="text-slate-300 block mb-1.5" htmlFor="ct-url">Liên kết bài đăng</label>
              <input id="ct-url" value={editing.post_url || ''} onChange={(e) => setEditing({ ...editing, post_url: e.target.value })} className="qns-input w-full px-3 py-2" />
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-white/10">
              <button type="button" onClick={() => setEditing(null)} className="px-4 py-2 rounded-xl bg-white/5 text-slate-200 cursor-pointer">Đóng</button>
              <button type="submit" disabled={saving} className="px-4 py-2 rounded-xl bg-amber-400 text-slate-950 font-semibold cursor-pointer">
                {saving ? 'Đang lưu...' : 'Lưu nội dung'}
              </button>
            </div>
          </form>
        )}
      </DetailDrawer>
    </div>
  );
}
