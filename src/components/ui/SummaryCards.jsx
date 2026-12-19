import React from 'react';
import { Link } from 'react-router-dom';

export default function SummaryCards({ cards = [], columns = 4 }) {
  const gridClass =
    columns === 3
      ? 'grid-cols-1 sm:grid-cols-3'
      : columns === 2
      ? 'grid-cols-1 sm:grid-cols-2'
      : 'grid-cols-1 sm:grid-cols-2 xl:grid-cols-4';

  return (
    <div className={`grid ${gridClass} gap-4`}>
      {cards.map((c) => {
        const Icon = c.icon;
        const inner = (
          <div
            className={`qns-card p-4 sm:p-5 h-full transition ${
              c.to || c.onClick ? 'hover:border-amber-400/40 hover:bg-[#161a24] cursor-pointer' : ''
            }`}
          >
            <div className="flex items-center justify-between gap-2 mb-2.5">
              <span className="text-xs font-medium text-slate-300">{c.label}</span>
              {Icon && (
                <div
                  className={`w-8 h-8 rounded-xl border flex items-center justify-center shrink-0 ${
                    c.accent || 'text-amber-300 bg-amber-500/10 border-amber-500/25'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                </div>
              )}
            </div>
            <div className="text-xl sm:text-2xl font-bold text-white tracking-tight">{c.value}</div>
            {c.sub && <div className="text-xs text-slate-400 mt-1.5">{c.sub}</div>}
          </div>
        );

        if (c.to) {
          return (
            <Link key={c.label} to={c.to} className="block">
              {inner}
            </Link>
          );
        }
        if (c.onClick) {
          return (
            <button key={c.label} type="button" onClick={c.onClick} className="text-left block w-full">
              {inner}
            </button>
          );
        }
        return <div key={c.label}>{inner}</div>;
      })}
    </div>
  );
}
