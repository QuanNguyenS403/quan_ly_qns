import React, { useState } from 'react';
import { Plus, Search, Trash2, CheckCircle2, Clock, BookOpen, X } from 'lucide-react';
import { apiFetch } from '../api';
import { getTaskStatusLabel, getPriorityLabel } from '../lib/labels';

const CATEGORIES = [
  { id: '', label: 'Tất cả' },
  { id: 'setup', label: 'Thiết lập & Checklist' },
  { id: 'brand', label: 'Thương hiệu' },
  { id: 'operations', label: 'Vận hành' },
  { id: 'marketing', label: 'Marketing & Voucher' },
  { id: 'tech_api', label: 'Kỹ thuật & Kết nối' },
  { id: 'general', label: 'Ghi chú chung' },
];

const CATEGORY_LABELS = Object.fromEntries(CATEGORIES.filter((c) => c.id).map((c) => [c.id, c.label]));

export default function NotesTab({ notes, onRefresh }) {
  const [category, setCategory] = useState('');
  const [q, setQ] = useState('');
  const [creating, setCreating] = useState(false);
  const [draft, setDraft] = useState({
    category: 'setup',
    title: '',
    content: '',
    status: 'todo',
    priority: 'medium',
    tags: '',
  });

  const filtered = notes.filter((n) => {
    if (category && n.category !== category) return false;
    const s = q.trim().toLowerCase();
    if (!s) return true;
    return (
      (n.title || '').toLowerCase().includes(s) ||
      (n.content || '').toLowerCase().includes(s) ||
      (n.tags || '').toLowerCase().includes(s)
    );
  });

  async function handleCreate(e) {
    e.preventDefault();
    await apiFetch('/api/notes', { method: 'POST', body: JSON.stringify(draft) });
    setCreating(false);
    setDraft({ category: 'setup', title: '', content: '', status: 'todo', priority: 'medium', tags: '' });
    onRefresh();
  }

  async function toggleStatus(n) {
    const next = n.status === 'todo' ? 'in_progress' : n.status === 'in_progress' ? 'done' : 'todo';
    await apiFetch(`/api/notes/${n.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: next }),
    });
    onRefresh();
  }

  async function handleDelete(id) {
    if (!confirm('Xóa ghi chú này?')) return;
    await apiFetch(`/api/notes/${id}`, { method: 'DELETE' });
    onRefresh();
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {CATEGORIES.map((c) => (
            <button
              key={c.id}
              onClick={() => setCategory(c.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-medium transition cursor-pointer ${
                category === c.id
                  ? 'bg-amber-400 text-slate-950 font-semibold'
                  : 'bg-[#12151c] text-slate-300 border border-white/10 hover:bg-white/5'
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2.5">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Tìm ghi chú..."
              className="pl-9 pr-3 py-1.5 rounded-xl bg-[#12151c] border border-white/10 text-xs text-white focus:outline-none"
            />
          </div>
          <button
            onClick={() => setCreating(true)}
            className="px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" /> Thêm ghi chú / Setup
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {filtered.map((n) => (
          <div key={n.id} className="bg-[#12151c] border border-white/10 rounded-2xl p-5 flex flex-col justify-between gap-3">
            <div>
              <div className="flex items-start justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2.5 py-0.5 rounded-md bg-white/5 text-slate-200 text-xs font-medium border border-white/10">
                    {CATEGORY_LABELS[n.category] || n.category}
                  </span>
                  <span
                    className={`px-2.5 py-0.5 rounded-md text-xs font-medium ${
                      n.priority === 'high'
                        ? 'bg-rose-500/15 text-rose-300'
                        : n.priority === 'medium'
                        ? 'bg-amber-500/15 text-amber-300'
                        : 'bg-slate-500/15 text-slate-300'
                    }`}
                  >
                    {getPriorityLabel(n.priority)}
                  </span>
                </div>
                <button onClick={() => handleDelete(n.id)} className="text-slate-400 hover:text-rose-400 cursor-pointer">
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
              <h3 className="text-sm font-semibold text-white mt-2.5">{n.title}</h3>
              <p className="text-xs text-slate-300 mt-1.5 whitespace-pre-wrap leading-relaxed">{n.content}</p>
            </div>

            <div className="pt-3 border-t border-white/10 flex items-center justify-between text-xs">
              <button
                onClick={() => toggleStatus(n)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-medium cursor-pointer ${
                  n.status === 'done'
                    ? 'bg-emerald-500/15 text-emerald-300'
                    : n.status === 'todo'
                    ? 'bg-amber-500/15 text-amber-300'
                    : n.status === 'in_progress'
                    ? 'bg-sky-500/15 text-sky-300'
                    : 'bg-white/5 text-slate-200'
                }`}
              >
                {n.status === 'done' ? <CheckCircle2 className="w-3.5 h-3.5" /> : n.status === 'reference' ? <BookOpen className="w-3.5 h-3.5" /> : <Clock className="w-3.5 h-3.5" />}
                {getTaskStatusLabel(n.status)}
              </button>
              <span className="text-slate-400">{n.tags}</span>
            </div>
          </div>
        ))}
      </div>

      {creating && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#12151c] border border-white/10 rounded-2xl w-full max-w-lg p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-semibold text-white">Thêm ghi chú / Mục setup mới</h3>
              <button onClick={() => setCreating(false)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-slate-400 block mb-1">Phân loại</label>
                  <select
                    value={draft.category}
                    onChange={(e) => setDraft({ ...draft, category: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg bg-[#0b0d12] border border-white/10 text-white"
                  >
                    <option value="setup">Setup & Checklist</option>
                    <option value="brand">Thương hiệu</option>
                    <option value="operations">Vận hành</option>
                    <option value="marketing">Marketing & Voucher</option>
                    <option value="tech_api">Tech & API</option>
                    <option value="general">Ghi chú chung</option>
                  </select>
                </div>
                <div>
                  <label className="text-slate-400 block mb-1">Độ ưu tiên</label>
                  <select
                    value={draft.priority}
                    onChange={(e) => setDraft({ ...draft, priority: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg bg-[#0b0d12] border border-white/10 text-white"
                  >
                    <option value="high">Cao (High)</option>
                    <option value="medium">Trung bình</option>
                    <option value="low">Thấp</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="text-slate-400 block mb-1">Tiêu đề</label>
                <input
                  required
                  value={draft.title}
                  onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg bg-[#0b0d12] border border-white/10 text-white"
                />
              </div>
              <div>
                <label className="text-slate-400 block mb-1">Nội dung chi tiết</label>
                <textarea
                  rows={4}
                  value={draft.content}
                  onChange={(e) => setDraft({ ...draft, content: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg bg-[#0b0d12] border border-white/10 text-white"
                />
              </div>
              <div>
                <label className="text-slate-400 block mb-1">Tags (cách nhau bởi dấu phẩy)</label>
                <input
                  value={draft.tags}
                  onChange={(e) => setDraft({ ...draft, tags: e.target.value })}
                  placeholder="setup, quannguyens, policy"
                  className="w-full px-3 py-2 rounded-lg bg-[#0b0d12] border border-white/10 text-white"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setCreating(false)} className="px-4 py-2 rounded-xl bg-white/5 text-slate-300 cursor-pointer">
                  Hủy
                </button>
                <button type="submit" className="px-4 py-2 rounded-xl bg-amber-400 text-slate-950 font-semibold cursor-pointer">
                  Lưu ghi chú
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
