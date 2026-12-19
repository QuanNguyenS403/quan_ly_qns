import React, { useState, useEffect, useCallback } from 'react';
import { Link, useOutletContext, useSearchParams } from 'react-router-dom';
import {
  CheckSquare,
  StickyNote,
  Plus,
  Trash2,
  Calendar,
  ArrowRightCircle,
  X,
} from 'lucide-react';
import { apiFetch, formatDateVN } from '../api';
import PageHeader from '../components/ui/PageHeader';
import FilterBar from '../components/ui/FilterBar';
import DetailDrawer from '../components/ui/DetailDrawer';
import { LoadingSkeleton, ErrorState, StatusBadge } from '../components/ui/StateBlocks';
import { getPriorityLabel, getTaskStatusLabel } from '../lib/labels';

const TASK_COLS = [
  { id: 'todo', label: 'Cần làm' },
  { id: 'in_progress', label: 'Đang làm' },
  { id: 'done', label: 'Đã xong' },
];

const TASK_GROUPS = {
  general: 'Chung',
  orders: 'Đơn hàng',
  products: 'Sản phẩm',
  cskh: 'Tư vấn CSKH',
  marketing: 'Marketing',
  creator: 'Creator',
  website: 'Website & Hệ thống',
};

export default function ChecklistNotesPage() {
  const { user, refreshTick, triggerRefresh } = useOutletContext();
  const [searchParams, setSearchParams] = useSearchParams();

  const view = searchParams.get('view') || 'tasks';
  const q = searchParams.get('q') || '';
  const priority = searchParams.get('priority') || '';
  const groupName = searchParams.get('groupName') || '';
  const overdue = searchParams.get('overdue') || '';
  const projectId = searchParams.get('projectId') || '';

  const [tasks, setTasks] = useState([]);
  const [notes, setNotes] = useState([]);
  const [tasksLoaded, setTasksLoaded] = useState(false);
  const [notesLoaded, setNotesLoaded] = useState(false);
  const [tasksError, setTasksError] = useState('');
  const [notesError, setNotesError] = useState('');
  const [loadingTasks, setLoadingTasks] = useState(true);
  const [loadingNotes, setLoadingNotes] = useState(true);

  const [creatingTask, setCreatingTask] = useState(false);
  const [taskDraft, setTaskDraft] = useState({
    title: '',
    description: '',
    priority: 'medium',
    group_name: 'general',
    due_date: '',
    assignee_name: '',
    entity_type: '',
    entity_id: '',
  });
  const [creatingNote, setCreatingNote] = useState(false);
  const [noteDraft, setNoteDraft] = useState({ title: '', content: '', category: 'general', tags: '' });
  const [dragTaskId, setDragTaskId] = useState(null);
  const [convertingNoteId, setConvertingNoteId] = useState(null);
  const [actionMsg, setActionMsg] = useState('');

  const canEdit = user?.role !== 'viewer';

  function updateParam(updates) {
    const next = new URLSearchParams(searchParams);
    Object.entries(updates).forEach(([k, v]) => {
      if (v === '' || v == null) next.delete(k);
      else next.set(k, String(v));
    });
    setSearchParams(next, { replace: true });
  }

  const loadTasks = useCallback(async () => {
    setLoadingTasks(true);
    setTasksError('');
    try {
      const tQs = new URLSearchParams({
        ...(q ? { q } : {}),
        ...(priority ? { priority } : {}),
        ...(groupName ? { groupName } : {}),
        ...(overdue ? { overdue } : {}),
        ...(projectId ? { projectId } : {}),
      });
      const res = await apiFetch(`/api/tasks?${tQs.toString()}`);
      setTasks(res.tasks || []);
      setTasksLoaded(true);
    } catch (err) {
      setTasksError(err.message || 'Không thể tải danh sách công việc');
      setTasksLoaded(false);
    } finally {
      setLoadingTasks(false);
    }
  }, [q, priority, groupName, overdue, projectId]);

  const loadNotes = useCallback(async () => {
    setLoadingNotes(true);
    setNotesError('');
    try {
      const nQs = new URLSearchParams({ ...(q ? { q } : {}) });
      const res = await apiFetch(`/api/notes?${nQs.toString()}`);
      setNotes(res.notes || []);
      setNotesLoaded(true);
    } catch (err) {
      setNotesError(err.message || 'Không thể tải ghi chú tự do');
      setNotesLoaded(false);
    } finally {
      setLoadingNotes(false);
    }
  }, [q]);

  const loadAll = useCallback(() => {
    return Promise.allSettled([loadTasks(), loadNotes()]);
  }, [loadTasks, loadNotes]);

  useEffect(() => {
    loadAll();
  }, [loadAll, refreshTick]);

  async function moveTaskStatus(task, nextStatus) {
    try {
      await apiFetch(`/api/tasks/${task.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus, expectedVersion: task.version }),
      });
      await loadTasks();
      triggerRefresh();
    } catch (err) {
      if (err.status === 409) {
        alert('Công việc này vừa được cập nhật ở phiên khác. Danh sách sẽ tải lại.');
        loadTasks();
      } else {
        alert(err.message);
      }
    }
  }

  async function handleCreateTask(e) {
    e.preventDefault();
    try {
      await apiFetch('/api/tasks', {
        method: 'POST',
        body: JSON.stringify({
          ...taskDraft,
          requestId: `task:${Date.now()}:${taskDraft.title.slice(0, 30)}`,
        }),
      });
      setCreatingTask(false);
      setTaskDraft({
        title: '',
        description: '',
        priority: 'medium',
        group_name: 'general',
        due_date: '',
        assignee_name: '',
        entity_type: '',
        entity_id: '',
      });
      await loadTasks();
      triggerRefresh();
    } catch (err) {
      alert(err.message);
    }
  }

  async function handleDeleteTask(id) {
    if (!confirm('Xoá công việc này?')) return;
    await apiFetch(`/api/tasks/${id}`, { method: 'DELETE' });
    await loadTasks();
    triggerRefresh();
  }

  async function handleCreateNote(e) {
    e.preventDefault();
    try {
      await apiFetch('/api/notes', { method: 'POST', body: JSON.stringify(noteDraft) });
      setCreatingNote(false);
      setNoteDraft({ title: '', content: '', category: 'general', tags: '' });
      await loadNotes();
    } catch (err) {
      alert(err.message);
    }
  }

  async function handleDeleteNote(id) {
    if (!confirm('Xoá ghi chú này?')) return;
    await apiFetch(`/api/notes/${id}`, { method: 'DELETE' });
    await loadNotes();
  }

  async function convertNoteToTask(note) {
    setConvertingNoteId(note.id);
    setActionMsg('');
    try {
      const res = await apiFetch(`/api/notes/${note.id}/to-task`, { method: 'POST' });
      setActionMsg(
        res.deduplicated
          ? `Ghi chú "${note.title}" đã được liên kết với công việc #${res.task?.id} trước đó.`
          : `Đã tạo công việc "${res.task?.title}" từ ghi chú.`
      );
      await loadAll();
      triggerRefresh();
    } catch (err) {
      alert(err.message || 'Không thể chuyển ghi chú thành công việc');
    } finally {
      setConvertingNoteId(null);
    }
  }

  return (
    <div className="space-y-4">
      <PageHeader
        groupLabel="Công việc"
        title="Checklist & Ghi chú"
        description="Bảng công việc theo dõi tiến độ hàng ngày, hỗ trợ bàn phím lẫn kéo thả và chuyển ghi chú thành đầu việc."
        actions={
          canEdit && (
            <div className="flex flex-wrap gap-2">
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
                className="px-4 py-2.5 min-h-[44px] sm:min-h-0 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" /> Thêm ghi chú
              </button>
            </div>
          )
        }
      />

      {actionMsg && (
        <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-200 text-xs flex items-center justify-between gap-2">
          <span>{actionMsg}</span>
          <button type="button" onClick={() => updateParam({ view: 'tasks' })} className="underline font-semibold cursor-pointer">
            Xem bên Checklist
          </button>
        </div>
      )}

      {projectId && (
        <div className="p-3 rounded-xl bg-sky-500/10 border border-sky-500/30 text-sky-200 text-xs flex items-center justify-between gap-2">
          <span>Đang lọc các việc thuộc dự án #{projectId}.</span>
          <button
            type="button"
            onClick={() => updateParam({ projectId: '' })}
            className="inline-flex items-center gap-1 text-slate-200 hover:text-white cursor-pointer"
          >
            <X className="w-3.5 h-3.5" /> Bỏ lọc dự án
          </button>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => updateParam({ view: 'tasks' })}
          className={`px-4 py-2 rounded-xl text-xs font-medium inline-flex items-center gap-2 border cursor-pointer ${
            view === 'tasks'
              ? 'bg-amber-400/15 border-amber-400/40 text-amber-300'
              : 'bg-[#12151c] border-white/10 text-slate-300'
          }`}
        >
          <CheckSquare className="w-4 h-4" />
          Bảng công việc ({tasksError ? 'Chưa xác định' : tasksLoaded ? tasks.length : '...'})
        </button>
        <button
          type="button"
          onClick={() => updateParam({ view: 'notes' })}
          className={`px-4 py-2 rounded-xl text-xs font-medium inline-flex items-center gap-2 border cursor-pointer ${
            view === 'notes'
              ? 'bg-amber-400/15 border-amber-400/40 text-amber-300'
              : 'bg-[#12151c] border-white/10 text-slate-300'
          }`}
        >
          <StickyNote className="w-4 h-4" />
          Ghi chú tự do ({notesError ? 'Chưa xác định' : notesLoaded ? notes.length : '...'})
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
        hasActiveFilters={Boolean(q || priority || groupName || overdue || projectId)}
        onReset={() => updateParam({ q: '', priority: '', groupName: '', overdue: '', projectId: '' })}
      />

      {view === 'tasks' ? (
        loadingTasks && !tasksLoaded ? (
          <LoadingSkeleton rows={5} />
        ) : tasksError ? (
          <ErrorState message={`Không thể tải danh sách công việc: ${tasksError}`} onRetry={loadTasks} />
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {TASK_COLS.map((col) => {
              const colTasks = tasks.filter((t) => t.status === col.id);
              return (
                <div
                  key={col.id}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => {
                    const dragged = tasks.find((t) => t.id === dragTaskId);
                    if (dragged) moveTaskStatus(dragged, col.id);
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
                            <button
                              type="button"
                              onClick={() => handleDeleteTask(t.id)}
                              className="text-slate-400 hover:text-rose-400 cursor-pointer"
                              title="Xoá"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>

                        <div className="font-semibold text-white text-sm">{t.title}</div>
                        {t.description && <p className="text-slate-300 whitespace-pre-wrap">{t.description}</p>}

                        <div className="flex flex-wrap items-center gap-3 text-slate-400">
                          {t.due_date && (
                            <span className="inline-flex items-center gap-1">
                              <Calendar className="w-3.5 h-3.5" /> Hạn: {formatDateVN(t.due_date)}
                            </span>
                          )}
                          {t.assignee_name && <span>Phụ trách: {t.assignee_name}</span>}
                        </div>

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
                              Liên kết: {t.entity_type} · {t.entity_id}
                            </Link>
                          </div>
                        )}

                        {canEdit && (
                          <div className="pt-2 border-t border-white/10 flex flex-wrap items-center gap-1.5">
                            <select
                              aria-label={`Đổi trạng thái cho ${t.title}`}
                              value={t.status}
                              onChange={(e) => moveTaskStatus(t, e.target.value)}
                              className="qns-input px-2 py-1 text-[11px]"
                            >
                              {TASK_COLS.map((c) => (
                                <option key={c.id} value={c.id}>{c.label}</option>
                              ))}
                            </select>
                            {TASK_COLS.filter((c) => c.id !== t.status).map((c) => (
                              <button
                                key={c.id}
                                type="button"
                                onClick={() => moveTaskStatus(t, c.id)}
                                className="px-2 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-slate-200 cursor-pointer"
                              >
                                → {getTaskStatusLabel(c.id)}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                    {colTasks.length === 0 && (
                      <div className="text-xs text-slate-500 py-4 text-center">Chưa có việc ở cột này</div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : loadingNotes && !notesLoaded ? (
        <LoadingSkeleton rows={4} />
      ) : notesError ? (
        <ErrorState message={`Không thể tải ghi chú tự do: ${notesError}`} onRetry={loadNotes} />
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
              <div className="pt-2.5 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-slate-400">
                <div>
                  <span>{n.tags || 'Ghi chú'}</span> · <span>{formatDateVN(n.updated_at)}</span>
                </div>
                {canEdit && (
                  n.linked_task_id ? (
                    <span className="text-emerald-300">Đã liên kết việc #{n.linked_task_id}</span>
                  ) : (
                    <button
                      type="button"
                      disabled={convertingNoteId === n.id}
                      onClick={() => convertNoteToTask(n)}
                      className="px-2.5 py-1 rounded-lg bg-amber-400/15 hover:bg-amber-400/25 text-amber-300 font-medium inline-flex items-center gap-1 cursor-pointer"
                    >
                      <ArrowRightCircle className="w-3.5 h-3.5" />
                      {convertingNoteId === n.id ? 'Đang tạo...' : 'Chuyển thành công việc'}
                    </button>
                  )
                )}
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
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-slate-300 block mb-1.5" htmlFor="tk-due">Hạn hoàn thành</label>
              <input id="tk-due" type="date" value={taskDraft.due_date} onChange={(e) => setTaskDraft({ ...taskDraft, due_date: e.target.value })} className="qns-input w-full px-3 py-2" />
            </div>
            <div>
              <label className="text-slate-300 block mb-1.5" htmlFor="tk-owner">Người phụ trách</label>
              <input id="tk-owner" value={taskDraft.assignee_name} onChange={(e) => setTaskDraft({ ...taskDraft, assignee_name: e.target.value })} className="qns-input w-full px-3 py-2" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-slate-300 block mb-1.5" htmlFor="tk-et">Gắn với mục</label>
              <select id="tk-et" value={taskDraft.entity_type} onChange={(e) => setTaskDraft({ ...taskDraft, entity_type: e.target.value })} className="qns-input w-full px-3 py-2">
                <option value="">Không gắn</option>
                <option value="order">Đơn hàng</option>
                <option value="product">Sản phẩm</option>
                <option value="creator">Creator</option>
                <option value="project">Dự án</option>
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
