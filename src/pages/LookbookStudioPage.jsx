import React, { useState, useEffect, useCallback } from 'react';
import { useOutletContext } from 'react-router-dom';
import { Camera, Home, ExternalLink, CheckCircle2 } from 'lucide-react';
import { apiFetch } from '../api';
import PageHeader from '../components/ui/PageHeader';
import SummaryCards from '../components/ui/SummaryCards';
import FilterBar from '../components/ui/FilterBar';
import DetailDrawer from '../components/ui/DetailDrawer';
import { LoadingSkeleton, ErrorState, StatusBadge } from '../components/ui/StateBlocks';

export default function LookbookStudioPage() {
  const { user, refreshTick, syncBrief } = useOutletContext();
  const [models, setModels] = useState([]);
  const [studios, setStudios] = useState([]);
  const [areas, setAreas] = useState([]);
  const [visited, setVisited] = useState('');
  const [area, setArea] = useState('');
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editingStudio, setEditingStudio] = useState(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams({
        ...(visited ? { visited } : {}),
        ...(area ? { area } : {}),
        ...(q ? { q } : {}),
      });
      const [mRes, sRes] = await Promise.all([
        apiFetch('/api/lookbook/models'),
        apiFetch(`/api/studios?${qs.toString()}`),
      ]);
      setModels(mRes.models || []);
      setStudios(sRes.studios || []);
      setAreas(sRes.areas || []);
    } catch (err) {
      setError(err.message || 'Không thể tải dữ liệu lookbook & studio');
    } finally {
      setLoading(false);
    }
  }, [visited, area, q]);

  useEffect(() => {
    load();
  }, [load, refreshTick]);

  async function handleSaveStudio(e) {
    e.preventDefault();
    if (!editingStudio) return;
    setSaving(true);
    try {
      await apiFetch(`/api/studios/${editingStudio.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          visited: editingStudio.visited,
          visited_date: editingStudio.visited_date,
          feedback: editingStudio.feedback,
        }),
      });
      setEditingStudio(null);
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
        title="Lookbook và studio"
        description="Quản lý mẫu chụp lookbook, homestay, studio chụp hình và phản hồi sau buổi chụp."
        lastUpdatedAt={syncBrief?.lastSyncedAt}
        dataSource="sheet"
      />

      <SummaryCards
        columns={3}
        cards={[
          { label: 'Mẫu lookbook', value: models.length, icon: Camera },
          { label: 'Địa điểm homestay / studio', value: studios.length, icon: Home },
          { label: 'Địa điểm đã chụp', value: studios.filter((s) => s.visited === 1).length, icon: CheckCircle2 },
        ]}
      />

      {/* Mẫu Lookbook */}
      <div className="qns-card p-5 space-y-3">
        <h2 className="text-sm font-semibold text-white flex items-center gap-2">
          <Camera className="w-4 h-4 text-amber-300" /> Danh sách mẫu Lookbook ({models.length})
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {models.map((m) => (
            <div key={m.id} className="p-4 rounded-xl bg-white/[0.03] border border-white/10 flex items-center justify-between gap-3 text-xs">
              <div className="space-y-1">
                <div className="font-semibold text-white text-sm">{m.manager_name}</div>
                <div className="text-slate-300">
                  Liên hệ: {m.contact || '—'} · Chi phí: <strong className="text-amber-300">{m.cost_text}</strong>
                </div>
              </div>
              {m.drive_url && (
                <a href={m.drive_url} target="_blank" rel="noreferrer" className="px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-amber-300 inline-flex items-center gap-1.5 shrink-0">
                  Thư mục ảnh <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>
          ))}
        </div>
      </div>

      <FilterBar
        searchValue={q}
        onSearchChange={setQ}
        searchPlaceholder="Tìm tên homestay, địa chỉ, phong cách..."
        filters={[
          {
            key: 'visited',
            label: 'Trạng thái chụp',
            allLabel: 'Tất cả địa điểm',
            value: visited,
            onChange: setVisited,
            options: [
              { value: '1', label: 'Đã đi chụp' },
              { value: '0', label: 'Chưa đi chụp' },
            ],
          },
          {
            key: 'area',
            label: 'Khu vực',
            allLabel: 'Tất cả khu vực',
            value: area,
            onChange: setArea,
            options: areas.map((a) => ({ value: a, label: a })),
          },
        ]}
        hasActiveFilters={Boolean(q || visited || area)}
        onReset={() => {
          setQ('');
          setVisited('');
          setArea('');
        }}
      />

      {loading && studios.length === 0 ? (
        <LoadingSkeleton rows={4} />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {studios.map((s) => (
            <div key={s.id} className="qns-card p-5 space-y-2.5 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-white">{s.name}</h3>
                  <div className="text-slate-400 mt-0.5">{s.address}</div>
                </div>
                <StatusBadge code={s.visited ? 'success' : 'pending'} label={s.visited ? 'Đã đi' : 'Chưa đi'} />
              </div>

              <div className="flex flex-wrap gap-3">
                {s.phone && <span className="text-sky-300">SĐT: {s.phone}</span>}
                {s.price_text && <span className="text-amber-300 font-medium">{s.price_text}</span>}
              </div>

              {s.description && <p className="text-slate-300 leading-relaxed">{s.description}</p>}
              {s.feedback && (
                <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-200">
                  <strong>Phản hồi buổi chụp:</strong> {s.feedback}
                </div>
              )}

              <div className="flex items-center justify-between pt-2 border-t border-white/10">
                <div className="flex gap-3">
                  {s.threads_url && (
                    <a href={s.threads_url} target="_blank" rel="noreferrer" className="text-amber-300 hover:underline inline-flex items-center gap-1">
                      Threads <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                  {s.instagram_url && (
                    <a href={s.instagram_url} target="_blank" rel="noreferrer" className="text-rose-300 hover:underline inline-flex items-center gap-1">
                      Instagram <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => setEditingStudio({ ...s })}
                    className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-200 cursor-pointer"
                  >
                    Đánh dấu & Phản hồi
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <DetailDrawer
        open={Boolean(editingStudio)}
        onClose={() => setEditingStudio(null)}
        title={editingStudio?.name || ''}
        subtitle="Cập nhật buổi chụp"
      >
        {editingStudio && (
          <form onSubmit={handleSaveStudio} className="space-y-3 text-xs">
            <label className="inline-flex items-center gap-2 text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(editingStudio.visited)}
                onChange={(e) => setEditingStudio({ ...editingStudio, visited: e.target.checked ? 1 : 0 })}
                className="accent-amber-400 w-4 h-4"
              />
              Đã đi chụp tại địa điểm này
            </label>
            <div>
              <label className="text-slate-300 block mb-1.5" htmlFor="st-date">Ngày chụp</label>
              <input
                id="st-date"
                type="date"
                value={editingStudio.visited_date || ''}
                onChange={(e) => setEditingStudio({ ...editingStudio, visited_date: e.target.value })}
                className="qns-input w-full px-3 py-2"
              />
            </div>
            <div>
              <label className="text-slate-300 block mb-1.5" htmlFor="st-fb">Phản hồi sau buổi chụp</label>
              <textarea
                id="st-fb"
                rows={4}
                value={editingStudio.feedback || ''}
                onChange={(e) => setEditingStudio({ ...editingStudio, feedback: e.target.value })}
                placeholder="Ánh sáng, góc chụp, thái độ chủ nhà..."
                className="qns-input w-full px-3 py-2"
              />
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-white/10">
              <button type="button" onClick={() => setEditingStudio(null)} className="px-4 py-2 rounded-xl bg-white/5 text-slate-200 cursor-pointer">Đóng</button>
              <button type="submit" disabled={saving} className="px-4 py-2 rounded-xl bg-amber-400 text-slate-950 font-semibold cursor-pointer">
                {saving ? 'Đang lưu...' : 'Lưu thông tin'}
              </button>
            </div>
          </form>
        )}
      </DetailDrawer>
    </div>
  );
}
