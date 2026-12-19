import React, { useState, useMemo } from 'react';
import {
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Columns3,
  Download,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { LoadingSkeleton, EmptyState, ErrorState } from './StateBlocks';

function escapeCsvCell(val) {
  const s = val === null || val === undefined ? '' : String(val);
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export default function DataTable({
  tableId = 'qns-table',
  columns = [],
  rows = [],
  rowKey = (r) => r.id,
  loading = false,
  error = null,
  onRetry,
  emptyTitle,
  emptyDescription,
  emptyAction,
  pagination,
  onPageChange,
  onPageSizeChange,
  sortBy,
  sortDir,
  onSortChange,
  onRowClick,
  renderMobileCard,
  exportFileName,
  canExport = true,
  totalSummaryLabel,
}) {
  const storageKey = `qns_cols_${tableId}`;
  const defaultVisible = useMemo(
    () => columns.filter((c) => !c.defaultHidden).map((c) => c.key),
    [columns]
  );

  const [visibleKeys, setVisibleKeys] = useState(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore storage errors
    }
    return defaultVisible;
  });

  const [showColMenu, setShowColMenu] = useState(false);

  const activeColumns = useMemo(
    () => columns.filter((c) => visibleKeys.includes(c.key) || c.alwaysVisible),
    [columns, visibleKeys]
  );

  const optionalColsCount = columns.filter((c) => !c.alwaysVisible).length;
  const visibleOptionalCount = activeColumns.filter((c) => !c.alwaysVisible).length;
  const isSeverelyCollapsed = optionalColsCount >= 2 && visibleOptionalCount === 0;

  function resetColumns() {
    setVisibleKeys(defaultVisible);
    try {
      localStorage.removeItem(storageKey);
    } catch {
      // ignore
    }
  }

  function toggleColumn(key) {
    setVisibleKeys((prev) => {
      const exists = prev.includes(key);
      const next = exists ? prev.filter((k) => k !== key) : [...prev, key];
      if (next.length === 0) return prev;
      try {
        localStorage.setItem(storageKey, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }

  function handleExportCsv() {
    const exportCols = activeColumns.filter((c) => !c.noExport);
    const headerLine = exportCols.map((c) => escapeCsvCell(c.label)).join(',');
    const bodyLines = rows.map((row) =>
      exportCols
        .map((c) => {
          const val = c.exportValue ? c.exportValue(row) : row[c.key];
          return escapeCsvCell(val);
        })
        .join(',')
    );
    const csv = '\uFEFF' + [headerLine, ...bodyLines].join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${exportFileName || tableId}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  if (loading && rows.length === 0) {
    return <LoadingSkeleton rows={6} />;
  }

  if (error) {
    return <ErrorState message={error} onRetry={onRetry} />;
  }

  const total = pagination?.total ?? rows.length;
  const page = pagination?.page ?? 1;
  const pageSize = pagination?.pageSize ?? 25;
  const totalPages = Math.max(1, pagination?.totalPages ?? Math.ceil(total / pageSize));

  return (
    <div className="space-y-3">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300">
        <div>
          Hiển thị <strong className="text-white">{rows.length}</strong> /{' '}
          <strong className="text-white">{total}</strong> bản ghi
          {totalSummaryLabel && <span className="ml-2 text-amber-300 font-medium">· {totalSummaryLabel}</span>}
        </div>

        <div className="flex items-center gap-2 relative">
          {isSeverelyCollapsed && (
            <button
              type="button"
              onClick={resetColumns}
              className="px-3 py-1.5 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-200 text-xs font-medium hover:bg-amber-500/20 cursor-pointer"
            >
              Khôi phục cột chuẩn
            </button>
          )}
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowColMenu((v) => !v)}
              aria-expanded={showColMenu}
              className="px-3 py-2 min-h-[44px] sm:min-h-[36px] rounded-xl bg-[#12151c] hover:bg-white/5 border border-white/10 text-xs text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Columns3 className="w-3.5 h-3.5 text-amber-300" />
              Chọn cột
            </button>
            {showColMenu && (
              <div className="absolute right-0 mt-1.5 w-60 bg-[#171b24] border border-white/15 rounded-xl p-2 shadow-2xl z-30 space-y-1">
                {columns
                  .filter((c) => !c.alwaysVisible)
                  .map((c) => (
                    <label
                      key={c.key}
                      className="flex items-center gap-2 px-2.5 py-2 rounded-lg hover:bg-white/5 text-xs text-slate-200 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={visibleKeys.includes(c.key)}
                        onChange={() => toggleColumn(c.key)}
                        className="accent-amber-400 w-4 h-4"
                      />
                      <span>{c.label}</span>
                    </label>
                  ))}
                <div className="pt-1.5 mt-1 border-t border-white/10">
                  <button
                    type="button"
                    onClick={() => {
                      resetColumns();
                      setShowColMenu(false);
                    }}
                    className="w-full px-2.5 py-1.5 rounded-lg text-left text-xs text-amber-300 hover:bg-white/5 font-medium cursor-pointer"
                  >
                    Khôi phục cột chuẩn
                  </button>
                </div>
              </div>
            )}
          </div>

          {canExport && exportFileName && rows.length > 0 && (
            <button
              type="button"
              onClick={handleExportCsv}
              title={`Xuất ${rows.length} dòng trên trang hiện tại`}
              className="px-3 py-2 min-h-[44px] sm:min-h-[36px] rounded-xl bg-[#12151c] hover:bg-white/5 border border-white/10 text-xs text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-amber-300" />
              Xuất CSV ({rows.length} dòng trang này)
            </button>
          )}
        </div>
      </div>

      {rows.length === 0 ? (
        <EmptyState title={emptyTitle} description={emptyDescription} action={emptyAction} />
      ) : (
        <>
          {/* Mobile 375px Cards */}
          <div className="md:hidden space-y-3">
            {rows.map((row) =>
              renderMobileCard ? (
                <div key={rowKey(row)}>{renderMobileCard(row)}</div>
              ) : (
                <div
                  key={rowKey(row)}
                  onClick={() => onRowClick?.(row)}
                  className={`qns-card p-4 space-y-2 ${onRowClick ? 'cursor-pointer active:bg-white/5' : ''}`}
                >
                  {activeColumns.map((col) => (
                    <div key={col.key} className="flex items-start justify-between gap-3 text-xs">
                      <span className="text-slate-400 shrink-0">{col.label}:</span>
                      <div className="text-right text-slate-100">
                        {col.render ? col.render(row) : row[col.key] ?? '—'}
                      </div>
                    </div>
                  ))}
                </div>
              )
            )}
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block qns-card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-white/10 bg-white/[0.03] text-slate-300">
                    {activeColumns.map((col) => {
                      const isSorted = sortBy === col.sortKey || sortBy === col.key;
                      return (
                        <th key={col.key} className={`p-3.5 font-semibold whitespace-nowrap ${col.thClass || ''}`}>
                          {col.sortable && onSortChange ? (
                            <button
                              type="button"
                              onClick={() => {
                                const key = col.sortKey || col.key;
                                const nextDir = isSorted && sortDir === 'desc' ? 'asc' : 'desc';
                                onSortChange(key, nextDir);
                              }}
                              className="inline-flex items-center gap-1 hover:text-amber-300 cursor-pointer"
                            >
                              <span>{col.label}</span>
                              {isSorted ? (
                                sortDir === 'asc' ? (
                                  <ArrowUp className="w-3.5 h-3.5 text-amber-300" />
                                ) : (
                                  <ArrowDown className="w-3.5 h-3.5 text-amber-300" />
                                )
                              ) : (
                                <ArrowUpDown className="w-3.5 h-3.5 text-slate-400" />
                              )}
                            </button>
                          ) : (
                            col.label
                          )}
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {rows.map((row) => (
                    <tr
                      key={rowKey(row)}
                      onClick={() => onRowClick?.(row)}
                      className={`hover:bg-white/[0.03] transition ${onRowClick ? 'cursor-pointer' : ''}`}
                    >
                      {activeColumns.map((col) => (
                        <td key={col.key} className={`p-3.5 text-slate-200 ${col.tdClass || ''}`}>
                          {col.render ? col.render(row) : row[col.key] ?? '—'}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* Server-side Pagination */}
      {pagination && onPageChange && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1 text-xs text-slate-300">
          <div className="flex items-center gap-2">
            <span>Số dòng mỗi trang:</span>
            <select
              aria-label="Số dòng mỗi trang"
              value={pageSize}
              onChange={(e) => onPageSizeChange?.(Number(e.target.value))}
              className="qns-input px-2.5 py-1.5 min-h-[44px] sm:min-h-[34px] cursor-pointer"
            >
              {[10, 25, 50, 100].map((sz) => (
                <option key={sz} value={sz}>
                  {sz}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => onPageChange(page - 1)}
              className="px-3 py-2 min-h-[44px] sm:min-h-[36px] rounded-xl bg-[#12151c] border border-white/10 text-slate-200 hover:bg-white/5 disabled:opacity-40 inline-flex items-center gap-1 cursor-pointer disabled:cursor-not-allowed"
            >
              <ChevronLeft className="w-4 h-4" />
              Trước
            </button>
            <span className="px-2">
              Trang <strong className="text-white">{page}</strong> / {totalPages}
            </span>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => onPageChange(page + 1)}
              className="px-3 py-2 min-h-[44px] sm:min-h-[36px] rounded-xl bg-[#12151c] border border-white/10 text-slate-200 hover:bg-white/5 disabled:opacity-40 inline-flex items-center gap-1 cursor-pointer disabled:cursor-not-allowed"
            >
              Sau
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
