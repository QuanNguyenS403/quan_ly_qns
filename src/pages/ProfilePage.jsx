import React, { useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { KeyRound, UserCog } from 'lucide-react';
import { apiFetch } from '../api';
import PageHeader from '../components/ui/PageHeader';
import PasswordInput from '../components/PasswordInput';
import { getJobRoleLabel, getRoleLabel } from '../lib/labels';

export default function ProfilePage() {
  const { user } = useOutletContext();
  const [pwForm, setPwForm] = useState({ currentPassword: '', newPassword: '' });
  const [msg, setMsg] = useState('');
  const [saving, setSaving] = useState(false);

  async function handleChangePassword(e) {
    e.preventDefault();
    setMsg('');
    setSaving(true);
    try {
      await apiFetch('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify(pwForm),
      });
      setPwForm({ currentPassword: '', newPassword: '' });
      setMsg('Đổi mật khẩu thành công! Các phiên đăng nhập trên thiết bị khác đã được thu hồi.');
    } catch (err) {
      setMsg(`Lỗi: ${err.message}`);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6 max-w-2xl">
      <PageHeader
        groupLabel="Tài khoản cá nhân"
        title="Hồ sơ & Đổi mật khẩu"
        description="Thông tin tài khoản đang đăng nhập và đổi mật khẩu cá nhân (tách riêng khỏi khu quản trị thành viên)."
      />

      <div className="qns-card p-5 space-y-2 text-xs">
        <div className="flex items-center gap-2 text-sm font-semibold text-white">
          <UserCog className="w-4 h-4 text-amber-300" />
          Thông tin phiên làm việc
        </div>
        <div className="text-slate-300">Họ tên: <strong className="text-white">{user?.name}</strong></div>
        <div className="text-slate-300">Email: <strong className="text-white">{user?.email}</strong></div>
        <div className="text-slate-300">
          Vai trò hệ thống: <strong className="text-amber-300">{getRoleLabel(user?.role)}</strong>
          {user?.job_role && <span className="ml-2 text-slate-400">({getJobRoleLabel(user.job_role, user.role)})</span>}
        </div>
      </div>

      {msg && (
        <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 text-amber-200 text-xs">{msg}</div>
      )}

      <div className="qns-card p-5 space-y-4">
        <div className="flex items-center gap-2 text-sm font-semibold text-white">
          <KeyRound className="w-4 h-4 text-amber-300" />
          Đổi mật khẩu cá nhân
        </div>
        <form onSubmit={handleChangePassword} className="space-y-3 text-xs">
          <div>
            <label className="text-slate-300 block mb-1.5" htmlFor="prof-cur-pw">Mật khẩu hiện tại</label>
            <PasswordInput
              id="prof-cur-pw"
              required
              placeholder="Nhập mật khẩu hiện tại"
              value={pwForm.currentPassword}
              onChange={(e) => setPwForm({ ...pwForm, currentPassword: e.target.value })}
              className="qns-input px-3 py-2 text-white"
            />
          </div>
          <div>
            <label className="text-slate-300 block mb-1.5" htmlFor="prof-new-pw">Mật khẩu mới (tối thiểu 10 ký tự)</label>
            <PasswordInput
              id="prof-new-pw"
              required
              minLength={10}
              placeholder="Nhập mật khẩu mới (>= 10 ký tự)"
              value={pwForm.newPassword}
              onChange={(e) => setPwForm({ ...pwForm, newPassword: e.target.value })}
              className="qns-input px-3 py-2 text-white"
            />
          </div>
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-semibold cursor-pointer"
          >
            {saving ? 'Đang cập nhật...' : 'Cập nhật mật khẩu'}
          </button>
        </form>
      </div>
    </div>
  );
}
