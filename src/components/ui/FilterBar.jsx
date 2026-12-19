import React from 'react';
import { Search, RotateCcw } from 'lucide-react';

export default function FilterBar({
  searchValue = '',
  onSearchChange,
  searchPlaceholder = 'Tìm kiếm...',
  filters = [],
  sortOptions = [],
  sortValue = '',
  onSortChange,
  hasActiveFilters = false,
  onReset,
  children,
}) {
  return (
    <div className="qns-card p-3.5 sm:p-4 space-y-3">
      <div className="flex flex-col lg:flex-row gap-2.5">
        {onSearchChange && (
          <div className="relative flex-1 min-w-[220px]">
            <label className="sr-only" htmlFor="qns-filter-search">
              {searchPlaceholder}
            </label>
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="qns-filter-search"
              type="search"
              value={searchValue}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={searchPlaceholder}
              className="qns-input w-full pl-10 pr-3 py-2 min-h-[44px] sm:min-h-[40px]"
            />
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          {filters.map((f) => (
            <div key={f.key} className="flex items-center">
              <label className="sr-only" htmlFor={`filter-${f.key}`}>
                {f.label}
              </label>
              {f.type === 'date' ? (
                <input
                  id={`filter-${f.key}`}
                  type="date"
                  aria-label={f.label}
                  title={f.label}
                  value={f.value || ''}
                  onChange={(e) => f.onChange(e.target.value)}
                  className="qns-input px-3 py-2 min-h-[44px] sm:min-h-[40px]"
                />
              ) : (
                <select
                  id={`filter-${f.key}`}
                  aria-label={f.label}
                  value={f.value || ''}
                  onChange={(e) => f.onChange(e.target.value)}
                  className="qns-input px-3 py-2 min-h-[44px] sm:min-h-[40px] cursor-pointer"
                >
                  <option value="">{f.allLabel || f.label}</option>
                  {(f.options || []).map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              )}
            </div>
          ))}

          {sortOptions.length > 0 && onSortChange && (
            <div>
              <label className="sr-only" htmlFor="filter-sort">
                Sắp xếp
              </label>
              <select
                id="filter-sort"
                aria-label="Sắp xếp"
                value={sortValue}
                onChange={(e) => onSortChange(e.target.value)}
                className="qns-input px-3 py-2 min-h-[44px] sm:min-h-[40px] cursor-pointer"
              >
                {sortOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          )}

          {hasActiveFilters && onReset && (
            <button
              type="button"
              onClick={onReset}
              className="px-3 py-2 min-h-[44px] sm:min-h-[40px] rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-medium text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Xoá lọc
            </button>
          )}
        </div>
      </div>

      {children}
    </div>
  );
}
