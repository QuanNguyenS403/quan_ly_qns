import React, { useState } from 'react';
import { Lock, Mail, ArrowRight, ShieldCheck, Sparkles } from 'lucide-react';
import { apiFetch } from '../api';

export default function LoginView({ onLogin }) {
  const [email, setEmail] = useState('admin@quannguyens.com');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const data = await apiFetch('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      onLogin(data.user);
    } catch (err) {
      setError(err.message || 'Đăng nhập thất bại');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#090b0f] px-4 py-10 relative overflow-hidden">
      {/* Subtle ambient glow */}
      <div className="pointer-events-none absolute -top-40 left-1/2 -translate-x-1/2 w-[620px] h-[360px] rounded-full bg-amber-500/10 blur-[120px]" />
      <div className="pointer-events-none absolute bottom-0 right-0 w-[400px] h-[300px] rounded-full bg-rose-500/10 blur-[120px]" />

      <div className="w-full max-w-md relative z-10">
        <div className="text-center mb-8">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/10 border border-amber-500/20 text-amber-300 text-xs font-medium mb-4">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Hệ Thống Quản Trị Nội Bộ</span>
          </div>
          <h1 className="font-serif-brand text-4xl sm:text-5xl font-semibold tracking-wide text-white">
            QuanNguyenS
          </h1>
          <p className="text-xs uppercase tracking-[0.28em] text-amber-300/80 mt-1.5">
            Style To Be Lived In · QNS Atelier
          </p>
        </div>

        <div className="bg-[#12151c]/95 border border-white/10 rounded-2xl p-6 sm:p-8 shadow-2xl backdrop-blur-xl">
          <div className="mb-6">
            <h2 className="text-lg font-semibold text-white">Đăng nhập hệ thống</h2>
            <p className="text-sm text-slate-400 mt-1">
              Vui lòng xác thực tài khoản nội bộ để truy cập dữ liệu shop <span className="text-amber-300">quannguyens.com</span>.
            </p>
          </div>

          {error && (
            <div className="mb-4 p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-sm">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Email quản trị</label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@quannguyens.com"
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#0b0d12] border border-white/10 text-white text-sm focus:outline-none focus:border-amber-400/60 transition"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Mật khẩu</label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••••••"
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#0b0d12] border border-white/10 text-white text-sm focus:outline-none focus:border-amber-400/60 transition"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 text-slate-950 font-semibold text-sm flex items-center justify-center gap-2 transition disabled:opacity-60 cursor-pointer"
            >
              {loading ? 'Đang xác thực...' : 'Truy cập Dashboard'}
              {!loading && <ArrowRight className="w-4 h-4" />}
            </button>
          </form>

          <div className="mt-6 pt-5 border-t border-white/10 flex items-start gap-2.5 text-xs text-slate-400">
            <Sparkles className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <div>
              Tài khoản mặc định khi khởi tạo lần đầu: <code className="text-slate-200">admin@quannguyens.com</code> /{' '}
              <code className="text-slate-200">QnsAdmin@2026</code>. Hãy đổi mật khẩu trong mục Cài đặt sau khi đăng nhập.
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
