import React, { useState, useEffect, useCallback } from 'react';
import { useOutletContext } from 'react-router-dom';
import { FileSpreadsheet, ExternalLink, Plus } from 'lucide-react';
import { apiFetch, formatDateTimeVN } from '../api';
import PageHeader from '../components/ui/PageHeader';
import DetailDrawer from '../components/ui/DetailDrawer';
import { LoadingSkeleton, ErrorState, EmptyState } from '../components/ui/StateBlocks';

export default function MarketingPlansPage() {
  const { user, refreshTick, syncBrief } = useOutletContext();
  const [docs, setDocs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [creating, setCreating] = useState(false);
  const [draft, setDraft] = useState({ title: '', doc_type: 'plan', owner_name: '', url: '', notes: '' });
  const [saving, setSaving] = useState(false);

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

  async function handleCreate(e) {
    e.preventDefault();
    setSaving(true);
    try {
      await apiFetch('/api/marketing-docs', { method: 'POST', body: JSON.stringify(draft) });
      setCreating(false);
      setDraft({ title: '', doc_type: 'plan', owner_name: '', url: '', notes: '' });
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
        groupLabel="Marketing và creator"
        title="Kế hoạch marketing"
        description="Tập hợp tài liệu kế hoạch, liên kết gốc và người phụ trách triển khai."
        lastUpdatedAt={syncBrief?.lastSyncedAt}
        dataSource="sheet"
        actions={
          canEdit && (
            <button
              type="button"
              onClick={() => setCreating(true)}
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
            <div key={d.id} className="qns-card p-5 flex flex-col justify-between gap-3 text-xs">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 text-emerald-300 font-medium">
                  <FileSpreadsheet className="w-4 h-4" />
                  <span>Kế hoạch triển khai</span>
                </div>
                <h2 className="text-base font-semibold text-white">{d.title}</h2>
                {d.owner_name && <div className="text-slate-300">Phụ trách: <strong>{d.owner_name}</strong></div>}
                {d.notes && <p className="text-slate-400">{d.notes}</p>}
              </div>
              <div className="pt-3 border-t border-white/10 flex items-center justify-between">
                <span className="text-slate-400">Cập nhật: {formatDateTimeVN(d.updated_at)}</span>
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
          ))}
        </div>
      )}

      <DetailDrawer open={creating} onClose={() => setCreating(false)} title="Thêm tài liệu marketing">
        <form onSubmit={handleCreate} className="space-y-3 text-xs">
          <div>
            <label className="text-slate-300 block mb-1.5" htmlFor="mk-title">Tên tài liệu</label>
            <input id="mk-title" required value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} className="qns-input w-full px-3 py-2" />
          </div>
          <div>
            <label className="text-slate-300 block mb-1.5" htmlFor="mk-owner">Người phụ trách</label>
            <input id="mk-owner" value={draft.owner_name} onChange={(e) => setDraft({ ...draft, owner_name: e.target.value })} className="qns-input w-full px-3 py-2" />
          </div>
          <div>
            <label className="text-slate-300 block mb-1.5" htmlFor="mk-url">Liên kết tài liệu</label>
            <input id="mk-url" required value={draft.url} onChange={(e) => setDraft({ ...draft, url: e.target.value })} placeholder="https://docs.google.com/..." className="qns-input w-full px-3 py-2" />
          </div>
          <div>
            <label className="text-slate-300 block mb-1.5" htmlFor="mk-notes">Ghi chú</label>
            <textarea id="mk-notes" rows={3} value={draft.notes} onChange={(e) => setDraft({ ...draft, notes: e.target.value })} className="qns-input w-full px-3 py-2" />
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-white/10">
            <button type="button" onClick={() => setCreating(false)} className="px-4 py-2 rounded-xl bg-white/5 text-slate-200 cursor-pointer">Đóng</button>
            <button type="submit" disabled={saving} className="px-4 py-2 rounded-xl bg-amber-400 text-slate-950 font-semibold cursor-pointer">
              {saving ? 'Đang lưu...' : 'Lưu tài liệu'}
            </button>
          </div>
        </form>
      </DetailDrawer>
    </div>
  );
}
