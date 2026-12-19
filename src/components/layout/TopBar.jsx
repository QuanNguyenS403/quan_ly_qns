import React from 'react';
import { Link } from 'react-router-dom';
import { Menu, Search, AlertTriangle, CheckCircle2, UserCog } from 'lucide-react';
import { formatRelativeTimeVN } from '../../lib/format';
import { getJobRoleLabel } from '../../lib/labels';

export default function TopBar({
  user,
  syncBrief,
  onOpenMobileMenu,
  onOpenSearch,
  menuButtonRef,
}) {
  const isAdmin = user?.role === 'admin';
  const hasIssues = Boolean(syncBrief?.hasIssues);

  const freshnessBadge = (
    <span
      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs border transition ${
        hasIssues
          ? 'bg-amber-500/10 border-amber-500/30 text-amber-200 hover:bg-amber-500/15'
          : 'bg-emerald-500/10 border-emerald-500/25 text-emerald-200 hover:bg-emerald-500/15'
      }`}
    >
      {hasIssues ? (
        <AlertTriangle className="w-3.5 h-3.5 text-amber-300 shrink-0" />
      ) : (
        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
      )}
      <span className="truncate">
        {syncBrief?.lastSyncedAt
          ? `${hasIssues ? 'Có nguồn lỗi · ' : ''}Cập nhật ${formatRelativeTimeVN(syncBrief.lastSyncedAt)}`
          : 'Chưa đồng bộ'}
      </span>
    </span>
  );

  return (
    <header className="h-16 border-b border-white/10 bg-[#0f1218]/90 backdrop-blur-md px-3 sm:px-6 flex items-center justify-between gap-2 sticky top-0 z-30">
      <div className="flex items-center gap-2.5 min-w-0 flex-1">
        <button
          ref={menuButtonRef}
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
            <span className="truncate">Tìm nhanh đơn, khách, sản phẩm, SKU, kịch bản...</span>
          </span>
          <kbd className="hidden sm:inline-block px-2 py-0.5 rounded-md bg-white/10 text-xs font-mono text-slate-300 shrink-0">
            Ctrl+K
          </kbd>
        </button>
      </div>

      <div className="flex items-center gap-2 shrink-0 min-w-0">
        {syncBrief && (
          isAdmin ? (
            <Link to="/he-thong/nguon-dong-bo" title="Xem tình trạng từng nguồn dữ liệu" className="hidden md:inline-flex max-w-[230px]">
              {freshnessBadge}
            </Link>
          ) : (
            <div className="hidden md:inline-flex max-w-[230px]" title="Tình trạng cập nhật dữ liệu hệ thống">
              {freshnessBadge}
            </div>
          )
        )}

        <Link
          to="/tai-khoan"
          className="hidden xl:flex items-center gap-2 pl-2 border-l border-white/10 text-xs hover:text-amber-300 transition"
        >
          <UserCog className="w-4 h-4 text-slate-400" />
          <div className="text-right">
            <div className="font-semibold text-white leading-tight">{user?.name}</div>
            <div className="text-xs text-slate-400">{getJobRoleLabel(user?.job_role, user?.role)}</div>
          </div>
        </Link>
      </div>
    </header>
  );
}
