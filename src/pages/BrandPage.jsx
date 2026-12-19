import React, { useState, useEffect, useCallback } from 'react';
import { useOutletContext } from 'react-router-dom';
import { Crown, Edit3 } from 'lucide-react';
import { apiFetch, formatDateTimeVN } from '../api';
import PageHeader from '../components/ui/PageHeader';
import DetailDrawer from '../components/ui/DetailDrawer';
import { LoadingSkeleton, ErrorState } from '../components/ui/StateBlocks';

export default function BrandPage() {
  const { user, refreshTick } = useOutletContext();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch('/api/brand');
      setItems(res.items || []);
    } catch (err) {
      setError(err.message || 'Không thể tải thông tin thương hiệu');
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
      await apiFetch(`/api/brand/${encodeURIComponent(editing.section_key)}`, {
        method: 'PUT',
        body: JSON.stringify({ title: editing.title, content: editing.content }),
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
        groupLabel="Thương hiệu và website"
        title="Thương hiệu"
        description="Bản gốc duy nhất về định vị, slogan, đối tượng khách hàng, bảng màu và tiêu chuẩn QuanNguyen·S."
      />

      {loading && items.length === 0 ? (
        <LoadingSkeleton rows={4} />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {items.map((it) => (
            <div key={it.section_key} className="qns-card p-5 flex flex-col justify-between gap-3">
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Crown className="w-4 h-4 text-amber-300 shrink-0" />
                    <h2 className="text-sm font-semibold text-white">{it.title}</h2>
                  </div>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => setEditing({ ...it })}
                      className="p-2 rounded-lg bg-white/5 hover:bg-white/10 text-slate-200 cursor-pointer"
                      title="Chỉnh sửa"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <p className="text-xs text-slate-200 whitespace-pre-wrap leading-relaxed">{it.content}</p>
              </div>
              <div className="pt-2 border-t border-white/10 text-xs text-slate-400">
                Cập nhật: {formatDateTimeVN(it.updated_at)}
              </div>
            </div>
          ))}
        </div>
      )}

      <DetailDrawer open={Boolean(editing)} onClose={() => setEditing(null)} title={editing?.title || ''} subtitle="Bản gốc thương hiệu">
        {editing && (
          <form onSubmit={handleSave} className="space-y-3 text-xs">
            <div>
              <label className="text-slate-300 block mb-1.5" htmlFor="br-title">Tiêu đề mục</label>
              <input id="br-title" required value={editing.title || ''} onChange={(e) => setEditing({ ...editing, title: e.target.value })} className="qns-input w-full px-3 py-2" />
            </div>
            <div>
              <label className="text-slate-300 block mb-1.5" htmlFor="br-content">Nội dung chuẩn</label>
              <textarea id="br-content" rows={6} value={editing.content || ''} onChange={(e) => setEditing({ ...editing, content: e.target.value })} className="qns-input w-full px-3 py-2" />
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-white/10">
              <button type="button" onClick={() => setEditing(null)} className="px-4 py-2 rounded-xl bg-white/5 text-slate-200 cursor-pointer">Đóng</button>
              <button type="submit" disabled={saving} className="px-4 py-2 rounded-xl bg-amber-400 text-slate-950 font-semibold cursor-pointer">
                {saving ? 'Đang lưu...' : 'Lưu bản gốc'}
              </button>
            </div>
          </form>
        )}
      </DetailDrawer>
    </div>
  );
}
