import React, { useEffect } from 'react';
import { X } from 'lucide-react';

export default function DetailDrawer({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  widthClass = 'max-w-2xl',
}) {
  useEffect(() => {
    if (!open) return;
    function onKeyDown(e) {
      if (e.key === 'Escape') onClose?.();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={title || 'Chi tiết'}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div
        className={`w-full ${widthClass} bg-[#0f1218] border-l border-white/15 h-full flex flex-col shadow-2xl`}
      >
        <div className="px-5 py-4 border-b border-white/10 flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            {subtitle && <div className="text-xs font-mono text-amber-300 mb-0.5">{subtitle}</div>}
            <h2 className="text-lg font-bold text-white truncate">{title}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng ngăn chi tiết"
            className="p-2.5 min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">{children}</div>

        {footer && (
          <div className="px-5 py-4 border-t border-white/10 bg-[#12151c] shrink-0">{footer}</div>
        )}
      </div>
    </div>
  );
}
