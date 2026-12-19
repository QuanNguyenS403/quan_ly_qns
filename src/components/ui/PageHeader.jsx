import React from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, Clock } from 'lucide-react';
import { formatDateTimeVN } from '../../lib/format';
import { getSourceLabel } from '../../lib/labels';

export default function PageHeader({
  groupLabel,
  title,
  description,
  lastUpdatedAt,
  dataSource,
  actions,
  extraBreadcrumbs = [],
}) {
  return (
    <div className="space-y-3">
      <nav aria-label="Đường dẫn trang" className="flex flex-wrap items-center gap-1.5 text-xs text-slate-400">
        <Link to="/tong-quan" className="hover:text-amber-300 transition">
          Trang chủ
        </Link>
        {groupLabel && groupLabel !== title && (
          <>
            <ChevronRight className="w-3.5 h-3.5 text-slate-500" />
            <span>{groupLabel}</span>
          </>
        )}
        <ChevronRight className="w-3.5 h-3.5 text-slate-500" />
        <span className="text-amber-300 font-medium">{title}</span>
        {extraBreadcrumbs.map((b, i) => (
          <React.Fragment key={i}>
            <ChevronRight className="w-3.5 h-3.5 text-slate-500" />
            <span className="text-slate-200 font-medium">{b}</span>
          </React.Fragment>
        ))}
      </nav>

      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-xl sm:text-2xl font-bold text-white tracking-tight">{title}</h1>
          {description && <p className="text-xs sm:text-sm text-slate-300">{description}</p>}
          {(lastUpdatedAt || dataSource) && (
            <div className="inline-flex flex-wrap items-center gap-1.5 text-xs text-slate-400 pt-0.5">
              <Clock className="w-3.5 h-3.5 text-amber-300" />
              <span>
                Cập nhật lần cuối lúc{' '}
                <strong className="text-slate-200 font-medium">
                  {lastUpdatedAt ? formatDateTimeVN(lastUpdatedAt) : 'Chưa đồng bộ'}
                </strong>
                {dataSource ? ` từ ${getSourceLabel(dataSource)}` : ''}
              </span>
            </div>
          )}
        </div>

        {actions && <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>}
      </div>
    </div>
  );
}
