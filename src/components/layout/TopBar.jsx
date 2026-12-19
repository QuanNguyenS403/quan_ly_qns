import React from 'react';
import { Menu, Search, RefreshCw, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { formatRelativeTimeVN } from '../../lib/format';
import { getRoleLabel } from '../../lib/labels';

export default function TopBar({
  user,
  syncBrief,
  syncing,
  onSyncNow,
  onOpenMobileMenu,
  onOpenSearch,
}) {
  const isAdmin = user?.role === 'admin';
  const hasIssues = Boolean(syncBrief?.hasIssues);

  return (
    <header className="h-16 border-b border-white/10 bg-[#0f1218]/90 backdrop-blur-md px-3 sm:px-6 flex items-center justify-between gap-2 sticky top-0 z-30">
      <div className="flex items-center gap-2.5 min-w-0 flex-1">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Mở menu điều hướng"
          className="lg:hidden p-2.5 min-w-[44px] min-h-[44px] rounded-xl bg-white/5 text-slate-200 hover:bg-white/10 flex items-center justify-center cursor-pointer"
        >
          <Menu className="w-5 h-5" />
        </button>

        <button
          type="button"
          onClick={onOpenSearch}
          className="flex-1 min-w-0 max-w-md flex items-center justify-between gap-2 px-3 py-2 min-h-[44px] sm:min-h-[38px] rounded-xl bg-[#0b0d12] border border-white/10 hover:border-amber-400/40 text-xs text-slate-300 transition cursor-pointer"
        >
          <span className="flex items-center gap-2 truncate">
            <Search className="w-4 h-4 text-amber-300 shrink-0" />
            <span className="truncate">Tìm nhanh đơn, khách, sản phẩm, creator...</span>
          </span>
          <kbd className="hidden sm:inline-block px-2 py-0.5 rounded-md bg-white/10 text-xs font-mono text-slate-300 shrink-0">
            Ctrl+K
          </kbd>
        </button>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {syncBrief && (
          <div
            className={`hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs border ${
              hasIssues
                ? 'bg-amber-500/10 border-amber-500/30 text-amber-200'
                : 'bg-emerald-500/10 border-emerald-500/25 text-emerald-200'
            }`}
          >
            {hasIssues ? (
              <AlertTriangle className="w-3.5 h-3.5 text-amber-300" />
            ) : (
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-300" />
            )}
            <span>
              {syncBrief.lastSyncedAt
                ? `Cập nhật ${formatRelativeTimeVN(syncBrief.lastSyncedAt)}`
                : 'Chưa đồng bộ'}
            </span>
          </div>
        )}

        {isAdmin && (
          <button
            type="button"
            onClick={onSyncNow}
            disabled={syncing}
            className="px-3 py-2 min-h-[44px] sm:min-h-[38px] rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-medium text-slate-100 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-4 h-4 text-amber-300 ${syncing ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">{syncing ? 'Đang đồng bộ...' : 'Đồng bộ'}</span>
          </button>
        )}

        <div className="hidden xl:flex items-center gap-2 pl-2 border-l border-white/10 text-xs">
          <div className="text-right">
            <div className="font-semibold text-white leading-tight">{user?.name}</div>
            <div className="text-xs text-slate-400">{getRoleLabel(user?.role)}</div>
          </div>
        </div>
      </div>
    </header>
  );
}
