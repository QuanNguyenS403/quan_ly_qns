import React, { useState, useEffect, useCallback } from 'react';
import { useSearchParams, useOutletContext, Link } from 'react-router-dom';
import { Plus, CheckSquare, StickyNote, Trash2, Calendar } from 'lucide-react';
import { apiFetch, formatDateVN } from '../api';
import PageHeader from '../components/ui/PageHeader';
import FilterBar from '../components/ui/FilterBar';
import DetailDrawer from '../components/ui/DetailDrawer';
import { LoadingSkeleton, ErrorState, StatusBadge } from '../components/ui/StateBlocks';
import { getPriorityLabel, getTaskStatusLabel } from '../lib/labels';

const TASK_COLS = [
  { id: 'todo', label: 'Cần làm' },
  { id: 'in_progress', label: 'Đang làm' },
  { id: 'done', label: 'Xong' },
];

const TASK_GROUPS = {
  setup: 'Thiết lập',
  orders: 'Đơn hàng',
  products: 'Sản phẩm',
  marketing: 'Marketing',
  website: 'Website & Dự án',
  general: 'Khác',
};

export default function ChecklistNotesPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { user, refreshTick, triggerRefresh } = useOutletContext();

  const view = searchParams.get('view') || 'tasks'; // 'tasks' | 'notes'
  const q = searchParams.get('q') || '';
  const priority = searchParams.get('priority') || '';
  const groupName = searchParams.get('groupName') || '';
  const overdue = searchParams.get('overdue') || '';

  const [tasks, setTasks] = useState([]);
  const [notes, setNotes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [creatingTask, setCreatingTask] = useState(false);
  const [taskDraft, setTaskDraft] = useState({
    title: '',
    description: '',
    priority: 'medium',
    group_name: 'setup',
    due_date: '',
    entity_type: '',
    entity_id: '',
  });
  const [creatingNote, setCreatingNote] = useState(false);
  const [noteDraft, setNoteDraft] = useState({ title: '', content: '', category: 'general', tags: '' });
  const [dragTaskId, setDragTaskId] = useState(null);

  const updateParam = useCallback(
    (patch) => {
      const next = new URLSearchParams(searchParams);
      for (const [k, v] of Object.entries(patch)) {
        if (!v) next.delete(k);
        else next.set(k, String(v));
      }
      setSearchParams(next, { replace: true });
    },
    [searchParams, setSearchParams]
  );

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const tQs = new URLSearchParams({
        ...(q ? { q } : {}),
        ...(priority ? { priority } : {}),
        ...(groupName ? { groupName } : {}),
        ...(overdue ? { overdue } : {}),
      });
      const nQs = new URLSearchParams({ ...(q ? { q } : {}) });
      const [tRes, nRes] = await Promise.all([
        apiFetch(`/api/tasks?${tQs.toString()}`),
        apiFetch(`/api/notes?${nQs.toString()}`),
      ]);
      setTasks(tRes.tasks || []);
      // Filter out any legacy system/sheet1_sync entries if present
      setNotes((nRes.notes || []).filter((n) => n.source !== 'sheet1_sync'));
    } catch (err) {
      setError(err.message || 'Không thể tải danh sách công việc và ghi chú');
    } finally {
      setLoading(false);
    }
  }, [q, priority, groupName, overdue]);

  useEffect(() => {
    load();
  }, [load, refreshTick]);

  async function moveTaskStatus(taskId, nextStatus) {
    if (user?.role === 'viewer') return;
    await apiFetch(`/api/tasks/${taskId}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: nextStatus }),
    });
    load();
    triggerRefresh();
  }

  async function handleCreateTask(e) {
    e.preventDefault();
    await apiFetch('/api/tasks', { method: 'POST', body: JSON.stringify(taskDraft) });
    setCreatingTask(false);
    setTaskDraft({ title: '', description: '', priority: 'medium', group_name: 'setup', due_date: '', entity_type: '', entity_id: '' });
    load();
    triggerRefresh();
  }

  async function handleDeleteTask(id) {
    if (!confirm('Xoá công việc này?')) return;
    await apiFetch(`/api/tasks/${id}`, { method: 'DELETE' });
    load();
    triggerRefresh();
  }

  async function handleCreateNote(e) {
    e.preventDefault();
    await apiFetch('/api/notes', { method: 'POST', body: JSON.stringify(noteDraft) });
    setCreatingNote(false);
    setNoteDraft({ title: '', content: '', category: 'general', tags: '' });
    load();
  }

  async function handleDeleteNote(id) {
    if (!confirm('Xoá ghi chú này?')) return;
    await apiFetch(`/api/notes/${id}`, { method: 'DELETE' });
    load();
  }

  const canEdit = user?.role !== 'viewer';

  return (
    <div className="space-y-5">
      <PageHeader
        groupLabel="Công việc"
        title="Checklist và ghi chú"
        description="Quản lý việc cần làm theo trạng thái kéo thả và lưu ghi chú tự do tách biệt hoàn toàn."
        actions={
          canEdit && (
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setCreatingTask(true)}
                className="px-4 py-2.5 min-h-[44px] sm:min-h-0 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" /> Thêm công việc
              </button>
              <button
                type="button"
                onClick={() => setCreatingNote(true)}
                className="px-4 py-2.5 min-h-[44px] sm:min-h-0 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" /> Thêm ghi chú tự do
              </button>
            </div>
          )
        }
      />

      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => updateParam({ view: 'tasks' })}
          className={`px-4 py-2.5 min-h-[44px] sm:min-h-0 rounded-xl text-xs font-semibold inline-flex items-center gap-2 cursor-pointer ${
            view === 'tasks' ? 'bg-amber-400 text-slate-950' : 'bg-[#12151c] text-slate-200 border border-white/10'
          }`}
        >
          <CheckSquare className="w-4 h-4" /> Checklist công việc ({tasks.length})
        </button>
        <button
          type="button"
          onClick={() => updateParam({ view: 'notes' })}
          className={`px-4 py-2.5 min-h-[44px] sm:min-h-0 rounded-xl text-xs font-semibold inline-flex items-center gap-2 cursor-pointer ${
            view === 'notes' ? 'bg-amber-400 text-slate-950' : 'bg-[#12151c] text-slate-200 border border-white/10'
          }`}
        >
          <StickyNote className="w-4 h-4" /> Ghi chú tự do ({notes.length})
        </button>
      </div>

      <FilterBar
        searchValue={q}
        onSearchChange={(val) => updateParam({ q: val })}
        searchPlaceholder="Tìm công việc hoặc ghi chú..."
        filters={
          view === 'tasks'
            ? [
                {
                  key: 'priority',
                  label: 'Ưu tiên',
                  allLabel: 'Tất cả ưu tiên',
                  value: priority,
                  onChange: (val) => updateParam({ priority: val }),
                  options: [
                    { value: 'high', label: 'Cao' },
                    { value: 'medium', label: 'Trung bình' },
                    { value: 'low', label: 'Thấp' },
                  ],
                },
                {
                  key: 'groupName',
                  label: 'Nhóm',
                  allLabel: 'Tất cả nhóm',
                  value: groupName,
                  onChange: (val) => updateParam({ groupName: val }),
                  options: Object.entries(TASK_GROUPS).map(([v, l]) => ({ value: v, label: l })),
                },
                {
                  key: 'overdue',
                  label: 'Thời hạn',
                  allLabel: 'Mọi thời hạn',
                  value: overdue,
                  onChange: (val) => updateParam({ overdue: val }),
                  options: [{ value: '1', label: 'Chỉ việc quá hạn' }],
                },
              ]
            : []
        }
        hasActiveFilters={Boolean(q || priority || groupName || overdue)}
        onReset={() => updateParam({ q: '', priority: '', groupName: '', overdue: '' })}
      />

      {loading && tasks.length === 0 && notes.length === 0 ? (
        <LoadingSkeleton rows={5} />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : view === 'tasks' ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {TASK_COLS.map((col) => {
            const colTasks = tasks.filter((t) => t.status === col.id);
            return (
              <div
                key={col.id}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (dragTaskId) moveTaskStatus(dragTaskId, col.id);
                  setDragTaskId(null);
                }}
                className="qns-card p-4 space-y-3 min-h-[260px]"
              >
                <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
                  <h2 className="text-sm font-semibold text-white">{col.label}</h2>
                  <span className="px-2 py-0.5 rounded-md bg-white/10 text-xs text-slate-200">{colTasks.length}</span>
                </div>

                <div className="space-y-3">
                  {colTasks.map((t) => (
                    <div
                      key={t.id}
                      draggable={canEdit}
                      onDragStart={() => setDragTaskId(t.id)}
                      className="p-3.5 rounded-xl bg-[#0b0d12] border border-white/10 space-y-2 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex flex-wrap gap-1.5">
                          <StatusBadge code={t.priority} label={getPriorityLabel(t.priority)} />
                          <span className="px-2 py-0.5 rounded bg-white/5 text-slate-300">
                            {TASK_GROUPS[t.group_name] || t.group_name}
                          </span>
                        </div>
                        {canEdit && (
                          <button type="button" onClick={() => handleDeleteTask(t.id)} className="text-slate-400 hover:text-rose-400 cursor-pointer" title="Xoá">
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      <div className="font-semibold text-white text-sm">{t.title}</div>
                      {t.description && <p className="text-slate-300 whitespace-pre-wrap">{t.description}</p>}

                      {t.due_date && (
                        <div className="text-slate-400 inline-flex items-center gap-1">
                          <Calendar className="w-3.5 h-3.5" /> Hạn: {formatDateVN(t.due_date)}
                        </div>
                      )}

                      {t.entity_type && t.entity_id && (
                        <div>
                          <Link
                            to={
                              t.entity_type === 'order'
                                ? `/don-hang/${encodeURIComponent(t.entity_id)}`
                                : t.entity_type === 'product'
                                ? `/san-pham/${encodeURIComponent(t.entity_id)}`
                                : t.entity_type === 'creator'
                                ? `/creator/${t.entity_id}`
                                : '/website-du-an'
                            }
                            className="text-amber-300 hover:underline"
                          >
                            Liên kết: {t.entity_id}
                          </Link>
                        </div>
                      )}

                      {canEdit && (
                        <div className="pt-2 border-t border-white/10 flex flex-wrap gap-1.5">
                          {TASK_COLS.filter((c) => c.id !== t.status).map((c) => (
                            <button
                              key={c.id}
                              type="button"
                              onClick={() => moveTaskStatus(t.id, c.id)}
                              className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-slate-200 cursor-pointer"
                            >
                              Chuyển sang {getTaskStatusLabel(c.id)}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {notes.map((n) => (
            <div key={n.id} className="qns-card p-5 flex flex-col justify-between gap-3 text-xs">
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <h2 className="text-sm font-semibold text-white">{n.title}</h2>
                  {canEdit && (
                    <button type="button" onClick={() => handleDeleteNote(n.id)} className="text-slate-400 hover:text-rose-400 cursor-pointer" title="Xoá">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
                <p className="text-slate-300 whitespace-pre-wrap leading-relaxed">{n.content}</p>
              </div>
              <div className="pt-2 border-t border-white/10 flex justify-between text-slate-400">
                <span>{n.tags || 'Ghi chú'}</span>
                <span>{formatDateVN(n.updated_at)}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      <DetailDrawer open={creatingTask} onClose={() => setCreatingTask(false)} title="Thêm công việc mới">
        <form onSubmit={handleCreateTask} className="space-y-3 text-xs">
          <div>
            <label className="text-slate-300 block mb-1.5" htmlFor="tk-title">Tiêu đề công việc</label>
            <input id="tk-title" required value={taskDraft.title} onChange={(e) => setTaskDraft({ ...taskDraft, title: e.target.value })} className="qns-input w-full px-3 py-2" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-slate-300 block mb-1.5" htmlFor="tk-prio">Ưu tiên</label>
              <select id="tk-prio" value={taskDraft.priority} onChange={(e) => setTaskDraft({ ...taskDraft, priority: e.target.value })} className="qns-input w-full px-3 py-2">
                <option value="high">Cao</option>
                <option value="medium">Trung bình</option>
                <option value="low">Thấp</option>
              </select>
            </div>
            <div>
              <label className="text-slate-300 block mb-1.5" htmlFor="tk-grp">Nhóm việc</label>
              <select id="tk-grp" value={taskDraft.group_name} onChange={(e) => setTaskDraft({ ...taskDraft, group_name: e.target.value })} className="qns-input w-full px-3 py-2">
                {Object.entries(TASK_GROUPS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label className="text-slate-300 block mb-1.5" htmlFor="tk-due">Hạn hoàn thành</label>
            <input id="tk-due" type="date" value={taskDraft.due_date} onChange={(e) => setTaskDraft({ ...taskDraft, due_date: e.target.value })} className="qns-input w-full px-3 py-2" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-slate-300 block mb-1.5" htmlFor="tk-et">Gắn với mục</label>
              <select id="tk-et" value={taskDraft.entity_type} onChange={(e) => setTaskDraft({ ...taskDraft, entity_type: e.target.value })} className="qns-input w-full px-3 py-2">
                <option value="">Không gắn</option>
                <option value="order">Đơn hàng</option>
                <option value="product">Sản phẩm</option>
                <option value="creator">Creator</option>
              </select>
            </div>
            <div>
              <label className="text-slate-300 block mb-1.5" htmlFor="tk-eid">Mã đối tượng</label>
              <input id="tk-eid" value={taskDraft.entity_id} onChange={(e) => setTaskDraft({ ...taskDraft, entity_id: e.target.value })} placeholder="VD: QNS-..., feliz-set" className="qns-input w-full px-3 py-2" />
            </div>
          </div>
          <div>
            <label className="text-slate-300 block mb-1.5" htmlFor="tk-desc">Mô tả chi tiết</label>
            <textarea id="tk-desc" rows={3} value={taskDraft.description} onChange={(e) => setTaskDraft({ ...taskDraft, description: e.target.value })} className="qns-input w-full px-3 py-2" />
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-white/10">
            <button type="button" onClick={() => setCreatingTask(false)} className="px-4 py-2 rounded-xl bg-white/5 text-slate-200 cursor-pointer">Đóng</button>
            <button type="submit" className="px-4 py-2 rounded-xl bg-amber-400 text-slate-950 font-semibold cursor-pointer">Lưu công việc</button>
          </div>
        </form>
      </DetailDrawer>

      <DetailDrawer open={creatingNote} onClose={() => setCreatingNote(false)} title="Thêm ghi chú tự do">
        <form onSubmit={handleCreateNote} className="space-y-3 text-xs">
          <div>
            <label className="text-slate-300 block mb-1.5" htmlFor="nt-title">Tiêu đề ghi chú</label>
            <input id="nt-title" required value={noteDraft.title} onChange={(e) => setNoteDraft({ ...noteDraft, title: e.target.value })} className="qns-input w-full px-3 py-2" />
          </div>
          <div>
            <label className="text-slate-300 block mb-1.5" htmlFor="nt-content">Nội dung</label>
            <textarea id="nt-content" rows={5} value={noteDraft.content} onChange={(e) => setNoteDraft({ ...noteDraft, content: e.target.value })} className="qns-input w-full px-3 py-2" />
          </div>
          <div>
            <label className="text-slate-300 block mb-1.5" htmlFor="nt-tags">Nhãn</label>
            <input id="nt-tags" value={noteDraft.tags} onChange={(e) => setNoteDraft({ ...noteDraft, tags: e.target.value })} className="qns-input w-full px-3 py-2" />
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-white/10">
            <button type="button" onClick={() => setCreatingNote(false)} className="px-4 py-2 rounded-xl bg-white/5 text-slate-200 cursor-pointer">Đóng</button>
            <button type="submit" className="px-4 py-2 rounded-xl bg-amber-400 text-slate-950 font-semibold cursor-pointer">Lưu ghi chú</button>
          </div>
        </form>
      </DetailDrawer>
    </div>
  );
}
