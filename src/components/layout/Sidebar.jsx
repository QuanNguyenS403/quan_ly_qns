import React, { useState, useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  ExternalLink,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  X,
  ChevronDown,
  Pin,
  UserCog,
} from 'lucide-react';
import { NAV_GROUPS, ALL_NAV_ITEMS, findNavByPath } from '../../lib/navigation';
import { getJobRoleLabel } from '../../lib/labels';

function isItemActive(item, pathname, search) {
  const cleanSearch = String(search || '').replace(/^\?/, '');
  if (item.matchQuery) {
    return pathname === item.matchPath && cleanSearch.includes(item.matchQuery);
  }
  if (item.path === '/san-pham' && cleanSearch.includes('view=inventory')) return false;
  if (item.path === '/voucher-chinh-sach' && cleanSearch.includes('tab=policies')) return false;
  if (item.path === '/checklist-ghi-chu' && cleanSearch.includes('view=notes')) return false;
  return pathname === item.path || pathname.startsWith(`${item.path}/`);
}

function SidebarContent({ user, collapsed, onToggleCollapse, onCloseMobile, onLogout }) {
  const location = useLocation();
  const isAdmin = user?.role === 'admin';
  const visibleGroups = NAV_GROUPS.filter((g) => !g.adminOnly || isAdmin);
  const { group: activeGroup } = findNavByPath(location.pathname, location.search);

  const groupStorageKey = `qns_sidebar_open_groups_${user?.id || 'default'}`;
  const [openGroupIds, setOpenGroupIds] = useState(() => {
    const initial = activeGroup?.id ? [activeGroup.id] : ['today'];
    try {
      const saved = localStorage.getItem(groupStorageKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          return activeGroup?.id && !parsed.includes(activeGroup.id)
            ? [...parsed, activeGroup.id]
            : parsed;
        }
      }
    } catch {
      // ignore
    }
    return initial;
  });

  useEffect(() => {
    if (!activeGroup?.id) return;
    setOpenGroupIds((prev) => {
      if (prev.includes(activeGroup.id)) return prev;
      const next = [...prev, activeGroup.id];
      try {
        localStorage.setItem(groupStorageKey, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, [activeGroup?.id, groupStorageKey]);

  function toggleGroup(groupId) {
    setOpenGroupIds((prev) => {
      const next = prev.includes(groupId) ? prev.filter((id) => id !== groupId) : [...prev, groupId];
      try {
        localStorage.setItem(groupStorageKey, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }

  const pinStorageKey = `qns_pins_${user?.id || 'default'}`;
  const [pinnedIds, setPinnedIds] = useState(() => {
    try {
      const saved = localStorage.getItem(pinStorageKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed.slice(0, 3);
      }
    } catch {
      // ignore
    }
    return ['orders', 'scripts', 'inventory-sku'];
  });

  function togglePin(e, itemId) {
    e.preventDefault();
    e.stopPropagation();
    setPinnedIds((prev) => {
      const exists = prev.includes(itemId);
      const next = exists ? prev.filter((id) => id !== itemId) : [...prev, itemId].slice(-3);
      try {
        localStorage.setItem(pinStorageKey, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }

  const pinnedItems = pinnedIds
    .map((id) => ALL_NAV_ITEMS.find((it) => it.id === id))
    .filter((it) => it && (!it.group?.adminOnly || isAdmin));

  return (
    <div className="flex flex-col h-full justify-between">
      <div className="space-y-3 overflow-y-auto pr-1">
        {/* Brand header */}
        <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-white/10">
          <Link to="/tong-quan" onClick={() => onCloseMobile?.()} className="flex items-center gap-2.5 min-w-0">
            <img
              src="/logo.jpg"
              alt="QuanNguyenS Logo"
              className="w-8 h-8 rounded-xl object-cover border border-amber-400/35 shrink-0"
            />
            {!collapsed && (
              <div className="min-w-0">
                <div className="font-serif-brand text-lg font-semibold text-white tracking-wide leading-tight truncate">
                  QuanNguyen·S
                </div>
                <div className="text-[11px] text-amber-300 truncate">Quản trị nội bộ</div>
              </div>
            )}
          </Link>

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

        {/* Pinned shortcuts (max 3 per user) */}
        {!collapsed && pinnedItems.length > 0 && (
          <div className="space-y-1.5 pb-2.5 border-b border-white/10">
            <div className="px-2.5 text-xs font-semibold text-slate-400 uppercase tracking-wider flex items-center justify-between">
              <span>Lối tắt đã ghim</span>
              <span className="text-[11px] text-slate-500">{pinnedItems.length}/3</span>
            </div>
            <div className="space-y-1">
              {pinnedItems.map((item) => {
                const Icon = item.icon;
                const active = isItemActive(item, location.pathname, location.search);
                return (
                  <Link
                    key={`pin-${item.id}`}
                    to={item.path}
                    onClick={() => onCloseMobile?.()}
                    className={`flex items-center justify-between gap-2 px-3 py-2 min-h-[40px] rounded-xl text-sm transition ${
                      active
                        ? 'bg-amber-400/15 text-amber-300 font-semibold'
                        : 'text-slate-300 hover:bg-white/5 hover:text-white'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon className="w-4 h-4 shrink-0 text-amber-300" />
                      <span className="truncate">{item.label}</span>
                    </span>
                    <button
                      type="button"
                      onClick={(e) => togglePin(e, item.id)}
                      title="Bỏ ghim lối tắt"
                      aria-label={`Bỏ ghim ${item.label}`}
                      className="text-amber-300 hover:text-rose-300 p-1 cursor-pointer"
                    >
                      <Pin className="w-3.5 h-3.5 fill-current" />
                    </button>
                  </Link>
                );
              })}
            </div>
          </div>
        )}

        {/* Manual-collapse group navigation + Footer Admin */}
        <nav aria-label="Điều hướng chính" className="space-y-2">
          {visibleGroups.map((group) => {
            const isExpanded = collapsed || openGroupIds.includes(group.id);
            const hasActive = group.items.some((it) => isItemActive(it, location.pathname, location.search));
            return (
              <div
                key={group.id}
                className={group.isFooterGroup ? 'pt-2.5 mt-2.5 border-t border-white/10 space-y-1' : 'space-y-1'}
              >
                {!collapsed && (
                  <button
                    type="button"
                    onClick={() => toggleGroup(group.id)}
                    aria-expanded={isExpanded}
                    className={`w-full flex items-center justify-between px-3 py-2.5 min-h-[42px] rounded-xl text-sm font-semibold tracking-wide transition cursor-pointer ${
                      hasActive ? 'text-amber-300 bg-white/[0.04]' : 'text-slate-200 hover:text-white hover:bg-white/[0.04]'
                    }`}
                  >
                    <span>{group.label}</span>
                    <ChevronDown
                      className={`w-4 h-4 transition-transform ${isExpanded ? 'rotate-180 text-amber-300' : 'text-slate-400'}`}
                    />
                  </button>
                )}

                {isExpanded && (
                  <div className="space-y-1 pl-1.5">
                    {group.items.map((item) => {
                      const Icon = item.icon;
                      const active = isItemActive(item, location.pathname, location.search);
                      const isPinned = pinnedIds.includes(item.id);
                      return (
                        <div key={item.id} className="group flex items-center gap-1">
                          <Link
                            to={item.path}
                            onClick={() => onCloseMobile?.()}
                            title={collapsed ? item.label : undefined}
                            className={`flex-1 min-w-0 flex items-center gap-3 px-3 py-2.5 min-h-[44px] sm:min-h-[42px] rounded-xl text-sm font-medium transition ${
                              collapsed ? 'justify-center px-2' : ''
                            } ${
                              active
                                ? 'bg-amber-400/15 text-amber-300 border border-amber-400/30 font-semibold'
                                : 'text-slate-200 hover:bg-white/5 hover:text-white border border-transparent'
                            }`}
                          >
                            <Icon className="w-[18px] h-[18px] shrink-0" />
                            {!collapsed && <span className="truncate">{item.label}</span>}
                          </Link>
                          {!collapsed && (
                            <button
                              type="button"
                              onClick={(e) => togglePin(e, item.id)}
                              title={isPinned ? 'Bỏ ghim' : 'Ghim lối tắt (tối đa 3)'}
                              aria-label={isPinned ? `Bỏ ghim ${item.label}` : `Ghim ${item.label}`}
                              className={`p-1.5 rounded-lg transition cursor-pointer ${
                                isPinned
                                  ? 'text-amber-300 opacity-100'
                                  : 'text-slate-500 opacity-0 group-hover:opacity-100 hover:text-amber-300'
                              }`}
                            >
                              <Pin className={`w-3.5 h-3.5 ${isPinned ? 'fill-current' : ''}`} />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </nav>
      </div>

      {/* Footer */}
      <div className="space-y-2 pt-2.5 border-t border-white/10 shrink-0">
        {!collapsed && (
          <a
            href="https://quannguyens.com"
            target="_blank"
            rel="noreferrer"
            className="flex items-center justify-between px-3 py-2 rounded-xl bg-white/[0.03] hover:bg-white/[0.08] text-xs text-slate-200 border border-white/10 transition"
          >
            <span>quannguyens.com</span>
            <ExternalLink className="w-3.5 h-3.5 text-amber-300" />
          </a>
        )}

        <div className={`flex items-center ${collapsed ? 'justify-center' : 'justify-between px-1'} gap-1.5`}>
          {!collapsed && (
            <Link to="/tai-khoan" onClick={() => onCloseMobile?.()} className="min-w-0 flex-1 group">
              <div className="text-xs font-semibold text-white truncate group-hover:text-amber-300 transition">
                {user?.name}
              </div>
              <div className="text-[11px] text-slate-400 truncate">
                {getJobRoleLabel(user?.job_role, user?.role)}
              </div>
            </Link>
          )}
          <Link
            to="/tai-khoan"
            onClick={() => onCloseMobile?.()}
            title="Hồ sơ cá nhân & Đổi mật khẩu"
            aria-label="Hồ sơ cá nhân"
            className="p-2 rounded-xl text-slate-300 hover:text-amber-300 hover:bg-white/5 flex items-center justify-center"
          >
            <UserCog className="w-4 h-4" />
          </Link>
          <button
            type="button"
            onClick={onLogout}
            title="Đăng xuất"
            aria-label="Đăng xuất"
            className="p-2 rounded-xl text-slate-300 hover:text-rose-300 hover:bg-rose-500/10 flex items-center justify-center cursor-pointer"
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
  useEffect(() => {
    if (!mobileOpen) return;
    function onKeyDown(e) {
      if (e.key === 'Escape') onCloseMobile?.();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileOpen, onCloseMobile]);

  return (
    <>
      <aside
        className={`hidden lg:flex lg:flex-col border-r border-white/10 bg-[#0f1218] p-3.5 shrink-0 sticky top-0 h-screen transition-all duration-200 ${
          collapsed ? 'lg:w-[76px]' : 'lg:w-[276px]'
        }`}
      >
        <SidebarContent
          user={user}
          collapsed={collapsed}
          onToggleCollapse={onToggleCollapse}
          onLogout={onLogout}
        />
      </aside>

      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden bg-black/75 backdrop-blur-sm flex"
          onClick={(e) => {
            if (e.target === e.currentTarget) onCloseMobile();
          }}
        >
          <div className="w-80 max-w-[88vw] bg-[#0f1218] border-r border-white/10 p-4 h-full">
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
