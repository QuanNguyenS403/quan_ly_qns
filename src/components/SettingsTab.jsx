import React, { useState, useEffect } from 'react';
import { Shield, UserPlus, Trash2, KeyRound } from 'lucide-react';
import { apiFetch } from '../api';
import PasswordInput from './PasswordInput';

export default function SettingsTab({ currentUser }) {
  const [users, setUsers] = useState([]);
  const [pwForm, setPwForm] = useState({ currentPassword: '', newPassword: '' });
  const [newUser, setNewUser] = useState({ email: '', name: '', role: 'staff', password: '' });
  const [msg, setMsg] = useState('');

  async function loadUsers() {
    if (currentUser?.role !== 'admin') return;
    try {
      const data = await apiFetch('/api/users');
      setUsers(data.users || []);
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    loadUsers();
  }, [currentUser]);

  async function handleChangePassword(e) {
    e.preventDefault();
    setMsg('');
    try {
      await apiFetch('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify(pwForm),
      });
      setPwForm({ currentPassword: '', newPassword: '' });
      setMsg('Đổi mật khẩu thành công!');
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
      setMsg('Đã tạo tài khoản nhân sự mới.');
      loadUsers();
    } catch (err) {
      setMsg(`Lỗi: ${err.message}`);
    }
  }

  async function handleDeleteUser(id) {
    if (!confirm('Xóa tài khoản này?')) return;
    await apiFetch(`/api/users/${id}`, { method: 'DELETE' });
    loadUsers();
  }

  return (
    <div className="space-y-6 max-w-4xl">
      {msg && <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 text-amber-200 text-xs">{msg}</div>}

      <div className="bg-[#12151c] border border-white/10 rounded-2xl p-5 space-y-4">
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
            className="px-3 py-2 rounded-xl bg-[#0b0d12] border border-white/10 text-white"
          />
          <PasswordInput
            required
            placeholder="Mật khẩu mới (>= 6 ký tự)"
            value={pwForm.newPassword}
            onChange={(e) => setPwForm({ ...pwForm, newPassword: e.target.value })}
            className="px-3 py-2 rounded-xl bg-[#0b0d12] border border-white/10 text-white"
          />
          <button type="submit" className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-semibold cursor-pointer">
            Cập nhật mật khẩu
          </button>
        </form>
      </div>

      {currentUser?.role === 'admin' && (
        <div className="bg-[#12151c] border border-white/10 rounded-2xl p-5 space-y-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Shield className="w-4 h-4 text-emerald-300" />
            Quản lý tài khoản nội bộ (Admin)
          </div>

          <form onSubmit={handleCreateUser} className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 text-xs">
            <input
              type="email"
              required
              placeholder="Email nhân sự"
              value={newUser.email}
              onChange={(e) => setNewUser({ ...newUser, email: e.target.value })}
              className="px-3 py-2 rounded-xl bg-[#0b0d12] border border-white/10 text-white"
            />
            <input
              required
              placeholder="Họ tên"
              value={newUser.name}
              onChange={(e) => setNewUser({ ...newUser, name: e.target.value })}
              className="px-3 py-2 rounded-xl bg-[#0b0d12] border border-white/10 text-white"
            />
            <PasswordInput
              required
              placeholder="Mật khẩu"
              value={newUser.password}
              onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
              className="px-3 py-2 rounded-xl bg-[#0b0d12] border border-white/10 text-white"
            />
            <button type="submit" className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white font-semibold flex items-center justify-center gap-1.5 cursor-pointer">
              <UserPlus className="w-3.5 h-3.5" /> Thêm tài khoản
            </button>
          </form>

          <div className="divide-y divide-white/5 border border-white/10 rounded-xl overflow-hidden text-xs">
            {users.map((u) => {
              const displayRole = u.email === 'vuphuonglinh23102006@gmail.com' ? 'admin' : u.role;
              return (
                <div key={u.id} className="p-3 flex items-center justify-between bg-white/[0.01]">
                  <div>
                    <div className="text-white font-medium">{u.name} <span className="text-amber-300 font-mono text-[11px]">({displayRole})</span></div>
                    <div className="text-slate-400">{u.email}</div>
                  </div>
                  {u.id !== currentUser.id && (
                    <button onClick={() => handleDeleteUser(u.id)} className="text-slate-400 hover:text-rose-400 cursor-pointer">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
