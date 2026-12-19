import React from 'react';
import { NavLink } from 'react-router-dom';
import { ExternalLink, LogOut, PanelLeftClose, PanelLeftOpen, X } from 'lucide-react';
import { NAV_GROUPS } from '../../lib/navigation';
import { getRoleLabel } from '../../lib/labels';

function SidebarContent({ user, collapsed, onToggleCollapse, onCloseMobile, onLogout }) {
  const isAdmin = user?.role === 'admin';
  const visibleGroups = NAV_GROUPS.filter((g) => !g.adminOnly || isAdmin);

  return (
    <div className="flex flex-col h-full justify-between">
      <div className="space-y-4 overflow-y-auto pr-1">
        {/* Brand header */}
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/10">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/logo.jpg"
              alt="QuanNguyenS Logo"
              className="w-9 h-9 rounded-xl object-cover border border-amber-400/35 shrink-0"
            />
            {!collapsed && (
              <div className="min-w-0">
                <div className="font-serif-brand text-xl font-semibold text-white tracking-wide leading-tight truncate">
                  QuanNguyen·S
                </div>
                <div className="text-xs text-amber-300 truncate">Quản trị nội bộ</div>
              </div>
            )}
          </div>

          {onToggleCollapse && (
            <button
              type="button"
              onClick={onToggleCollapse}
              title={collapsed ? 'Mở rộng thanh bên' : 'Thu gọn thanh bên'}
              aria-label={collapsed ? 'Mở rộng thanh bên' : 'Thu gọn thanh bên'}
              className="hidden lg:flex p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer shrink-0"
            >
              {collapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
            </button>
          )}

          {onCloseMobile && (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Đóng menu"
              className="lg:hidden p-2 min-w-[44px] min-h-[44px] rounded-xl text-slate-300 hover:text-white flex items-center justify-center cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        {/* 8 Navigation Groups */}
        <nav aria-label="Điều hướng chính" className="space-y-4">
          {visibleGroups.map((group) => (
            <div key={group.id} className="space-y-1">
              {!collapsed && (
                <div className="px-2.5 text-xs font-semibold text-slate-400 tracking-wide">
                  {group.label}
                </div>
              )}
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  return (
                    <NavLink
                      key={item.id}
                      to={item.path}
                      onClick={() => onCloseMobile?.()}
                      title={collapsed ? item.label : undefined}
                      className={({ isActive }) =>
                        `flex items-center gap-3 px-3 py-2.5 min-h-[44px] sm:min-h-[38px] rounded-xl text-xs font-medium transition ${
                          collapsed ? 'justify-center px-2' : ''
                        } ${
                          isActive
                            ? 'bg-amber-400/15 text-amber-300 border border-amber-400/30 font-semibold'
                            : 'text-slate-200 hover:bg-white/5 hover:text-white border border-transparent'
                        }`
                      }
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      {!collapsed && <span className="truncate">{item.label}</span>}
                    </NavLink>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>
      </div>

      {/* Footer */}
      <div className="space-y-2.5 pt-3 border-t border-white/10 shrink-0">
        {!collapsed && (
          <a
            href="https://quannguyens.com"
            target="_blank"
            rel="noreferrer"
            className="flex items-center justify-between px-3 py-2.5 min-h-[44px] sm:min-h-0 rounded-xl bg-white/[0.03] hover:bg-white/[0.08] text-xs text-slate-200 border border-white/10 transition"
          >
            <span>quannguyens.com</span>
            <ExternalLink className="w-3.5 h-3.5 text-amber-300" />
          </a>
        )}

        <div className={`flex items-center ${collapsed ? 'justify-center' : 'justify-between px-1.5'} gap-2`}>
          {!collapsed && (
            <div className="min-w-0">
              <div className="text-xs font-semibold text-white truncate">{user?.name}</div>
              <div className="text-xs text-slate-400 truncate">{getRoleLabel(user?.role)}</div>
            </div>
          )}
          <button
            type="button"
            onClick={onLogout}
            title="Đăng xuất"
            aria-label="Đăng xuất"
            className="p-2 min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 rounded-xl text-slate-300 hover:text-rose-300 hover:bg-rose-500/10 flex items-center justify-center cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

export default function Sidebar({
  user,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
  onLogout,
}) {
  return (
    <>
      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:flex lg:flex-col border-r border-white/10 bg-[#0f1218] p-3.5 shrink-0 sticky top-0 h-screen transition-all duration-200 ${
          collapsed ? 'lg:w-[74px]' : 'lg:w-64'
        }`}
      >
        <SidebarContent
          user={user}
          collapsed={collapsed}
          onToggleCollapse={onToggleCollapse}
          onLogout={onLogout}
        />
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden bg-black/75 backdrop-blur-sm flex"
          onClick={(e) => {
            if (e.target === e.currentTarget) onCloseMobile();
          }}
        >
          <div className="w-72 max-w-[85vw] bg-[#0f1218] border-r border-white/10 p-4 h-full">
            <SidebarContent
              user={user}
              collapsed={false}
              onCloseMobile={onCloseMobile}
              onLogout={onLogout}
            />
          </div>
        </div>
      )}
    </>
  );
}
