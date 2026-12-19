import React from 'react';
import { AlertTriangle, Inbox, RefreshCw } from 'lucide-react';
import { getStatusBadgeClass } from '../../lib/labels';

export function StatusBadge({ code, label, className = '' }) {
  return (
    <span
      className={`inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-medium border whitespace-nowrap ${getStatusBadgeClass(
        code
      )} ${className}`}
    >
      {label || code}
    </span>
  );
}

export function LoadingSkeleton({ rows = 5 }) {
  return (
    <div className="qns-card p-5 space-y-3" aria-busy="true" aria-label="Đang tải dữ liệu">
      <div className="h-5 w-48 rounded-lg bg-white/10 animate-pulse" />
      <div className="space-y-2.5">
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="h-12 rounded-xl bg-white/[0.04] animate-pulse" />
        ))}
      </div>
    </div>
  );
}

export function EmptyState({
  title = 'Chưa có dữ liệu phù hợp',
  description = 'Thử điều chỉnh bộ lọc hoặc đồng bộ lại dữ liệu mới nhất.',
  action,
  icon: Icon = Inbox,
}) {
  return (
    <div className="qns-card p-8 sm:p-10 text-center flex flex-col items-center justify-center gap-3">
      <div className="w-12 h-12 rounded-2xl bg-amber-400/10 border border-amber-400/25 flex items-center justify-center text-amber-300">
        <Icon className="w-6 h-6" />
      </div>
      <div className="space-y-1 max-w-md">
        <h3 className="text-sm font-semibold text-white">{title}</h3>
        <p className="text-xs text-slate-400 leading-relaxed">{description}</p>
      </div>
      {action && <div className="pt-1">{action}</div>}
    </div>
  );
}

export function ErrorState({
  title = 'Không thể tải dữ liệu',
  message = 'Đã xảy ra lỗi kết nối máy chủ.',
  hint = 'Kiểm tra lại kết nối mạng hoặc thử tải lại trang.',
  onRetry,
}) {
  return (
    <div className="qns-card p-6 border-rose-500/30 bg-rose-500/5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div className="flex items-start gap-3">
        <div className="w-10 h-10 rounded-xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center text-rose-300 shrink-0">
          <AlertTriangle className="w-5 h-5" />
        </div>
        <div className="space-y-1">
          <h3 className="text-sm font-semibold text-white">{title}</h3>
          <p className="text-xs text-rose-200">{message}</p>
          {hint && <p className="text-xs text-slate-400">{hint}</p>}
        </div>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="px-4 py-2.5 min-h-[44px] sm:min-h-0 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white inline-flex items-center gap-2 shrink-0 cursor-pointer"
        >
          <RefreshCw className="w-4 h-4" />
          Thử lại
        </button>
      )}
    </div>
  );
}
