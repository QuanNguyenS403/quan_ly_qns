import React, { useState, useEffect, useCallback } from 'react';
import { Shield, UserPlus, Trash2, KeyRound, History } from 'lucide-react';
import { apiFetch, formatDateTimeVN } from '../api';
import { getRoleLabel } from '../lib/labels';
import PasswordInput from '../components/PasswordInput';

export default function SystemUsersSecurityPage({ currentUser }) {
  const [users, setUsers] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);
  const [pwForm, setPwForm] = useState({ currentPassword: '', newPassword: '' });
  const [newUser, setNewUser] = useState({ email: '', name: '', role: 'staff', password: '' });
  const [msg, setMsg] = useState('');
  const [auditQ, setAuditQ] = useState('');

  const loadData = useCallback(async () => {
    try {
      const [uRes, aRes] = await Promise.all([
        apiFetch('/api/users'),
        apiFetch(`/api/audit-logs?q=${encodeURIComponent(auditQ)}`),
      ]);
      setUsers(uRes.users || []);
      setAuditLogs(aRes.logs || []);
    } catch {
      // ignore
    }
  }, [auditQ]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleChangePassword(e) {
    e.preventDefault();
    setMsg('');
    try {
      await apiFetch('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify(pwForm),
      });
      setPwForm({ currentPassword: '', newPassword: '' });
      setMsg('Đổi mật khẩu thành công! Các phiên đăng nhập khác đã được đăng xuất.');
    } catch (err) {
      setMsg(`Lỗi: ${err.message}`);
    }
  }

  async function handleCreateUser(e) {
    e.preventDefault();
    setMsg('');
    try {
      await apiFetch('/api/users', { method: 'POST', body: JSON.stringify(newUser) });
      setNewUser({ email: '', name: '', role: 'staff', password: '' });
      setMsg('Đã tạo tài khoản nội bộ mới.');
      loadData();
    } catch (err) {
      setMsg(`Lỗi: ${err.message}`);
    }
  }

  async function handleDeleteUser(id) {
    if (!confirm('Xoá tài khoản này?')) return;
    await apiFetch(`/api/users/${id}`, { method: 'DELETE' });
    loadData();
  }

  return (
    <div className="space-y-6">
      {msg && <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs">{msg}</div>}

      <div className="qns-card p-5 space-y-4">
        <div className="flex items-center gap-2 text-sm font-semibold text-white">
          <KeyRound className="w-4 h-4 text-amber-300" />
          Đổi mật khẩu tài khoản ({currentUser?.email})
        </div>
        <form onSubmit={handleChangePassword} className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <PasswordInput
            required
            placeholder="Mật khẩu hiện tại"
            value={pwForm.currentPassword}
            onChange={(e) => setPwForm({ ...pwForm, currentPassword: e.target.value })}
            className="qns-input px-3 py-2"
          />
          <PasswordInput
            required
            placeholder="Mật khẩu mới (tối thiểu 10 ký tự)"
            value={pwForm.newPassword}
            onChange={(e) => setPwForm({ ...pwForm, newPassword: e.target.value })}
            className="qns-input px-3 py-2"
          />
          <button type="submit" className="px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-semibold cursor-pointer">
            Cập nhật mật khẩu
          </button>
        </form>
      </div>

      <div className="qns-card p-5 space-y-4">
        <div className="flex items-center gap-2 text-sm font-semibold text-white">
          <Shield className="w-4 h-4 text-emerald-300" />
          Quản lý tài khoản & vai trò
        </div>

        <form onSubmit={handleCreateUser} className="grid grid-cols-1 sm:grid-cols-5 gap-2.5 text-xs">
          <input
            type="email"
            required
            placeholder="Email nhân sự"
            value={newUser.email}
            onChange={(e) => setNewUser({ ...newUser, email: e.target.value })}
            className="qns-input px-3 py-2"
          />
          <input
            required
            placeholder="Họ tên"
            value={newUser.name}
            onChange={(e) => setNewUser({ ...newUser, name: e.target.value })}
            className="qns-input px-3 py-2"
          />
          <select
            value={newUser.role}
            onChange={(e) => setNewUser({ ...newUser, role: e.target.value })}
            className="qns-input px-3 py-2"
          >
            <option value="staff">Nhân viên</option>
            <option value="viewer">Chỉ xem</option>
            <option value="admin">Quản trị viên</option>
          </select>
          <PasswordInput
            required
            placeholder="Mật khẩu (>= 10 ký tự)"
            value={newUser.password}
            onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
            className="qns-input px-3 py-2"
          />
          <button type="submit" className="px-3 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-white font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer">
            <UserPlus className="w-3.5 h-3.5" /> Thêm tài khoản
          </button>
        </form>

        <div className="divide-y divide-white/5 border border-white/10 rounded-xl overflow-hidden text-xs">
          {users.map((u) => (
            <div key={u.id} className="p-3.5 flex items-center justify-between bg-white/[0.01]">
              <div>
                <div className="text-white font-medium">
                  {u.name} <span className="text-amber-300 font-semibold">({getRoleLabel(u.role)})</span>
                </div>
                <div className="text-slate-400">
                  {u.email} {u.last_login_at ? `· Đăng nhập cuối: ${formatDateTimeVN(u.last_login_at)}` : ''}
                </div>
              </div>
              {u.id !== currentUser.id && (
                <button type="button" onClick={() => handleDeleteUser(u.id)} className="text-slate-400 hover:text-rose-400 p-2 cursor-pointer" title="Xoá">
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Audit Log */}
      <div className="qns-card p-5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <History className="w-4 h-4 text-sky-300" />
            Nhật ký hành động ({auditLogs.length})
          </div>
          <input
            value={auditQ}
            onChange={(e) => setAuditQ(e.target.value)}
            placeholder="Lọc theo email, hành động, mã đối tượng..."
            className="qns-input px-3 py-1.5 sm:w-72"
          />
        </div>
        <div className="overflow-x-auto max-h-96">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-white/10 text-slate-300">
                <th className="pb-2">Thời gian</th>
                <th className="pb-2">Người thực hiện</th>
                <th className="pb-2">Hành động</th>
                <th className="pb-2">Đối tượng</th>
                <th className="pb-2">Chi tiết thay đổi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {auditLogs.map((l) => (
                <tr key={l.id}>
                  <td className="py-2.5 text-slate-400 whitespace-nowrap">{formatDateTimeVN(l.created_at)}</td>
                  <td className="py-2.5 text-white">{l.user_email || 'Hệ thống'}</td>
                  <td className="py-2.5 font-mono text-amber-300">{l.action}</td>
                  <td className="py-2.5 text-sky-300">{l.entity_type} · {l.entity_id}</td>
                  <td className="py-2.5 text-slate-300 max-w-md truncate">{l.new_value_json || l.old_value_json || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
