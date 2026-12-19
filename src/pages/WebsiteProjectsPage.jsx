import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate, useOutletContext } from 'react-router-dom';
import { Globe, Plus, ExternalLink, CheckSquare } from 'lucide-react';
import { apiFetch } from '../api';
import PageHeader from '../components/ui/PageHeader';
import FilterBar from '../components/ui/FilterBar';
import DetailDrawer from '../components/ui/DetailDrawer';
import { LoadingSkeleton, ErrorState, StatusBadge } from '../components/ui/StateBlocks';
import { getTaskStatusLabel } from '../lib/labels';

const PROJECT_STATUSES = {
  todo: 'Cần làm',
  in_progress: 'Đang làm',
  done: 'Xong',
  paused: 'Tạm dừng',
};

export default function WebsiteProjectsPage() {
  const { user, refreshTick, triggerRefresh } = useOutletContext();
  const navigate = useNavigate();
  const [projects, setProjects] = useState([]);
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs = status ? `?status=${status}` : '';
      const res = await apiFetch(`/api/projects${qs}`);
      setProjects(res.projects || []);
    } catch (err) {
      setError(err.message || 'Không thể tải danh sách dự án');
    } finally {
      setLoading(false);
    }
  }, [status]);

  useEffect(() => {
    load();
  }, [load, refreshTick]);

  async function handleSave(e) {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);
    try {
      if (editing._isNew) {
        await apiFetch('/api/projects', { method: 'POST', body: JSON.stringify(editing) });
      } else {
        await apiFetch(`/api/projects/${editing.id}`, { method: 'PATCH', body: JSON.stringify(editing) });
      }
      setEditing(null);
      load();
    } catch (err) {
      alert(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function pushToChecklist(proj) {
    try {
      await apiFetch(`/api/projects/${proj.id}/push-task`, { method: 'POST', body: JSON.stringify({}) });
      triggerRefresh();
      navigate('/checklist-ghi-chu');
    } catch (err) {
      alert(err.message);
    }
  }

  const canEdit = user?.role !== 'viewer';

  return (
    <div className="space-y-5">
      <PageHeader
        groupLabel="Thương hiệu và website"
        title="Website và dự án"
        description="Theo dõi tiến độ website quannguyens.com, landing page, chuyển Shopify theme, chatbot AI và kênh TikTok."
        actions={
          canEdit && (
            <button
              type="button"
              onClick={() =>
                setEditing({
                  _isNew: true,
                  name: '',
                  category: 'website',
                  status: 'in_progress',
                  repo_url: '',
                  live_url: '',
                  summary: '',
                  next_steps: '',
                })
              }
              className="px-4 py-2.5 min-h-[44px] sm:min-h-0 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Thêm dự án
            </button>
          )
        }
      />

      <FilterBar
        filters={[
          {
            key: 'status',
            label: 'Trạng thái',
            allLabel: 'Tất cả trạng thái',
            value: status,
            onChange: setStatus,
            options: Object.entries(PROJECT_STATUSES).map(([v, l]) => ({ value: v, label: l })),
          },
        ]}
        hasActiveFilters={Boolean(status)}
        onReset={() => setStatus('')}
      />

      {loading && projects.length === 0 ? (
        <LoadingSkeleton rows={4} />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {projects.map((p) => (
            <div key={p.id} className="qns-card p-5 flex flex-col justify-between gap-3 text-xs">
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Globe className="w-4 h-4 text-amber-300 shrink-0" />
                    <h2 className="text-sm font-semibold text-white">{p.name}</h2>
                  </div>
                  <StatusBadge code={p.status} label={PROJECT_STATUSES[p.status] || getTaskStatusLabel(p.status)} />
                </div>

                {p.summary && <p className="text-slate-300 leading-relaxed">{p.summary}</p>}
                {p.next_steps && (
                  <div className="p-3 rounded-xl bg-amber-500/5 border border-amber-500/20 text-slate-200">
                    <strong className="text-amber-300">Việc còn lại:</strong> {p.next_steps}
                  </div>
                )}
              </div>

              <div className="pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-2">
                <div className="flex gap-3">
                  {p.live_url && (
                    <a href={p.live_url} target="_blank" rel="noreferrer" className="text-amber-300 hover:underline inline-flex items-center gap-1">
                      Trang web <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                  {p.repo_url && (
                    <a href={p.repo_url} target="_blank" rel="noreferrer" className="text-sky-300 hover:underline inline-flex items-center gap-1">
                      Kho mã nguồn <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {canEdit && p.next_steps && (
                    <button
                      type="button"
                      onClick={() => pushToChecklist(p)}
                      className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-emerald-300 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <CheckSquare className="w-3.5 h-3.5" /> Tạo việc vào Checklist
                    </button>
                  )}
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => setEditing({ ...p, _isNew: false })}
                      className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-200 cursor-pointer"
                    >
                      Sửa
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <DetailDrawer open={Boolean(editing)} onClose={() => setEditing(null)} title={editing?._isNew ? 'Thêm dự án' : editing?.name || ''}>
        {editing && (
          <form onSubmit={handleSave} className="space-y-3 text-xs">
            <div>
              <label className="text-slate-300 block mb-1.5" htmlFor="pr-name">Tên dự án</label>
              <input id="pr-name" required value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} className="qns-input w-full px-3 py-2" />
            </div>
            <div>
              <label className="text-slate-300 block mb-1.5" htmlFor="pr-status">Trạng thái</label>
              <select id="pr-status" value={editing.status} onChange={(e) => setEditing({ ...editing, status: e.target.value })} className="qns-input w-full px-3 py-2">
                {Object.entries(PROJECT_STATUSES).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </div>
            <div>
              <label className="text-slate-300 block mb-1.5" htmlFor="pr-live">Liên kết trang web</label>
              <input id="pr-live" value={editing.live_url || ''} onChange={(e) => setEditing({ ...editing, live_url: e.target.value })} className="qns-input w-full px-3 py-2" />
            </div>
            <div>
              <label className="text-slate-300 block mb-1.5" htmlFor="pr-repo">Liên kết repo</label>
              <input id="pr-repo" value={editing.repo_url || ''} onChange={(e) => setEditing({ ...editing, repo_url: e.target.value })} className="qns-input w-full px-3 py-2" />
            </div>
            <div>
              <label className="text-slate-300 block mb-1.5" htmlFor="pr-sum">Mô tả</label>
              <textarea id="pr-sum" rows={3} value={editing.summary || ''} onChange={(e) => setEditing({ ...editing, summary: e.target.value })} className="qns-input w-full px-3 py-2" />
            </div>
            <div>
              <label className="text-slate-300 block mb-1.5" htmlFor="pr-next">Việc còn lại</label>
              <textarea id="pr-next" rows={2} value={editing.next_steps || ''} onChange={(e) => setEditing({ ...editing, next_steps: e.target.value })} className="qns-input w-full px-3 py-2" />
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-white/10">
              <button type="button" onClick={() => setEditing(null)} className="px-4 py-2 rounded-xl bg-white/5 text-slate-200 cursor-pointer">Đóng</button>
              <button type="submit" disabled={saving} className="px-4 py-2 rounded-xl bg-amber-400 text-slate-950 font-semibold cursor-pointer">
                {saving ? 'Đang lưu...' : 'Lưu dự án'}
              </button>
            </div>
          </form>
        )}
      </DetailDrawer>
    </div>
  );
}
