import React, { useState, useEffect, useCallback } from 'react';
import { useOutletContext } from 'react-router-dom';
import { FileSpreadsheet, ExternalLink, Plus, Star, Edit3 } from 'lucide-react';
import { apiFetch, formatDateTimeVN, formatDateVN } from '../api';
import PageHeader from '../components/ui/PageHeader';
import DetailDrawer from '../components/ui/DetailDrawer';
import { LoadingSkeleton, ErrorState, EmptyState } from '../components/ui/StateBlocks';

export default function MarketingPlansPage() {
  const { user, refreshTick, syncBrief } = useOutletContext();
  const [docs, setDocs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);

  const canEdit = user?.role !== 'viewer';

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch('/api/marketing-docs');
      setDocs(res.docs || []);
    } catch (err) {
      setError(err.message || 'Không thể tải tài liệu marketing');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load, refreshTick]);

  async function handleSave(e) {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);
    try {
      const payload = {
        title: editing.title,
        doc_type: editing.doc_type || 'plan',
        owner_name: editing.owner_name,
        url: editing.url,
        notes: editing.notes,
        campaign_name: editing.campaign_name,
        channel_scope: editing.channel_scope,
        start_date: editing.start_date || null,
        end_date: editing.end_date || null,
        is_current: editing.is_current ? 1 : 0,
      };
      if (editing._isNew) {
        await apiFetch('/api/marketing-docs', { method: 'POST', body: JSON.stringify(payload) });
      } else {
        await apiFetch(`/api/marketing-docs/${editing.id}`, { method: 'PATCH', body: JSON.stringify(payload) });
      }
      setEditing(null);
      load();
    } catch (err) {
      alert(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function setAsCurrent(doc) {
    try {
      await apiFetch(`/api/marketing-docs/${doc.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_current: 1 }),
      });
      load();
    } catch (err) {
      alert(err.message);
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        groupLabel="Marketing"
        title="Kế hoạch marketing"
        description="Tập hợp tài liệu kế hoạch, chiến dịch, kênh áp dụng và đánh dấu đúng 1 bản hiện hành cho mỗi chiến dịch."
        lastUpdatedAt={syncBrief?.lastSyncedAt}
        dataSource="sheet"
        actions={
          canEdit && (
            <button
              type="button"
              onClick={() =>
                setEditing({
                  _isNew: true,
                  title: '',
                  doc_type: 'plan',
                  owner_name: '',
                  url: '',
                  notes: '',
                  campaign_name: '',
                  channel_scope: '',
                  start_date: '',
                  end_date: '',
                  is_current: 1,
                })
              }
              className="px-4 py-2.5 min-h-[44px] sm:min-h-0 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Thêm tài liệu
            </button>
          )
        }
      />

      {loading && docs.length === 0 ? (
        <LoadingSkeleton rows={3} />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : docs.length === 0 ? (
        <EmptyState title="Chưa có tài liệu marketing" description="Thêm liên kết kế hoạch marketing mới để lưu trữ tập trung." />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {docs.map((d) => (
            <div key={d.id} className={`qns-card p-5 flex flex-col justify-between gap-3 text-xs ${d.is_current ? 'border-amber-400/40' : ''}`}>
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-emerald-300 font-medium">
                    <FileSpreadsheet className="w-4 h-4" />
                    <span>{d.campaign_name || 'Kế hoạch triển khai'}</span>
                  </div>
                  {d.is_current === 1 && (
                    <span className="px-2.5 py-0.5 rounded-lg bg-amber-400/20 text-amber-300 font-semibold inline-flex items-center gap-1">
                      <Star className="w-3 h-3 fill-amber-300" /> Bản hiện hành
                    </span>
                  )}
                </div>

                <h2 className="text-base font-semibold text-white">{d.title}</h2>
                <div className="flex flex-wrap gap-3 text-slate-300">
                  {d.owner_name && <span>Phụ trách: <strong>{d.owner_name}</strong></span>}
                  {d.channel_scope && <span>Kênh: <strong className="text-sky-300">{d.channel_scope}</strong></span>}
                  {(d.start_date || d.end_date) && (
                    <span>
                      Thời gian: {d.start_date ? formatDateVN(d.start_date) : '—'} → {d.end_date ? formatDateVN(d.end_date) : '—'}
                    </span>
                  )}
                </div>
                {d.notes && <p className="text-slate-400 leading-relaxed">{d.notes}</p>}
              </div>

              <div className="pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-2">
                <span className="text-slate-400">Cập nhật: {formatDateTimeVN(d.updated_at)}</span>
                <div className="flex items-center gap-2">
                  {canEdit && !d.is_current && (
                    <button
                      type="button"
                      onClick={() => setAsCurrent(d)}
                      className="px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-200 cursor-pointer"
                    >
                      Đặt bản hiện hành
                    </button>
                  )}
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => setEditing({ ...d, _isNew: false })}
                      className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-200 cursor-pointer"
                      title="Sửa tài liệu"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <a
                    href={d.url}
                    target="_blank"
                    rel="noreferrer"
                    className="px-3.5 py-2 rounded-xl bg-amber-400/15 hover:bg-amber-400/25 text-amber-300 font-semibold inline-flex items-center gap-1.5"
                  >
                    Mở tài liệu gốc <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <DetailDrawer
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={editing?._isNew ? 'Thêm tài liệu marketing' : 'Cập nhật tài liệu marketing'}
      >
        {editing && (
          <form onSubmit={handleSave} className="space-y-3 text-xs">
            <div>
              <label className="text-slate-300 block mb-1.5" htmlFor="mk-title">Tên tài liệu</label>
              <input id="mk-title" required value={editing.title || ''} onChange={(e) => setEditing({ ...editing, title: e.target.value })} className="qns-input w-full px-3 py-2" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-slate-300 block mb-1.5" htmlFor="mk-camp">Chiến dịch</label>
                <input id="mk-camp" value={editing.campaign_name || ''} onChange={(e) => setEditing({ ...editing, campaign_name: e.target.value })} placeholder="VD: BST Tết 2027" className="qns-input w-full px-3 py-2" />
              </div>
              <div>
                <label className="text-slate-300 block mb-1.5" htmlFor="mk-ch">Kênh áp dụng</label>
                <input id="mk-ch" value={editing.channel_scope || ''} onChange={(e) => setEditing({ ...editing, channel_scope: e.target.value })} placeholder="Meta, TikTok, Website" className="qns-input w-full px-3 py-2" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-slate-300 block mb-1.5" htmlFor="mk-start">Từ ngày</label>
                <input id="mk-start" type="date" value={editing.start_date || ''} onChange={(e) => setEditing({ ...editing, start_date: e.target.value })} className="qns-input w-full px-3 py-2" />
              </div>
              <div>
                <label className="text-slate-300 block mb-1.5" htmlFor="mk-end">Đến ngày</label>
                <input id="mk-end" type="date" value={editing.end_date || ''} onChange={(e) => setEditing({ ...editing, end_date: e.target.value })} className="qns-input w-full px-3 py-2" />
              </div>
            </div>
            <div>
              <label className="text-slate-300 block mb-1.5" htmlFor="mk-owner">Người phụ trách</label>
              <input id="mk-owner" value={editing.owner_name || ''} onChange={(e) => setEditing({ ...editing, owner_name: e.target.value })} className="qns-input w-full px-3 py-2" />
            </div>
            <div>
              <label className="text-slate-300 block mb-1.5" htmlFor="mk-url">Liên kết tài liệu</label>
              <input id="mk-url" required value={editing.url || ''} onChange={(e) => setEditing({ ...editing, url: e.target.value })} placeholder="https://docs.google.com/..." className="qns-input w-full px-3 py-2" />
            </div>
            <div>
              <label className="text-slate-300 block mb-1.5" htmlFor="mk-notes">Ghi chú</label>
              <textarea id="mk-notes" rows={3} value={editing.notes || ''} onChange={(e) => setEditing({ ...editing, notes: e.target.value })} className="qns-input w-full px-3 py-2" />
            </div>
            <label className="inline-flex items-center gap-2 text-slate-200 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={Boolean(editing.is_current)}
                onChange={(e) => setEditing({ ...editing, is_current: e.target.checked ? 1 : 0 })}
                className="accent-amber-400"
              />
              Đặt làm bản hiện hành của chiến dịch này
            </label>
            <div className="flex justify-end gap-2 pt-3 border-t border-white/10">
              <button type="button" onClick={() => setEditing(null)} className="px-4 py-2 rounded-xl bg-white/5 text-slate-200 cursor-pointer">Đóng</button>
              <button type="submit" disabled={saving} className="px-4 py-2 rounded-xl bg-amber-400 text-slate-950 font-semibold cursor-pointer">
                {saving ? 'Đang lưu...' : 'Lưu tài liệu'}
              </button>
            </div>
          </form>
        )}
      </DetailDrawer>
    </div>
  );
}
