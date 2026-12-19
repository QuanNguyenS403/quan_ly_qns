import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import Sidebar from './Sidebar';
import TopBar from './TopBar';
import GlobalSearchModal from './GlobalSearchModal';
import { apiFetch } from '../../api';
import { findNavByPath } from '../../lib/navigation';

export default function AppShell({ user, onLogout }) {
  const location = useLocation();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [syncBrief, setSyncBrief] = useState(null);
  const [toast, setToast] = useState('');
  const [refreshTick, setRefreshTick] = useState(0);
  const menuButtonRef = useRef(null);

  // Set page title without exposing customer PII in browser tab
  useEffect(() => {
    const { item } = findNavByPath(location.pathname, location.search);
    document.title = item?.label ? `${item.label} · QuanNguyenS (QNS)` : 'QuanNguyenS (QNS) — Quản trị nội bộ';
  }, [location.pathname, location.search]);

  const loadSyncBrief = useCallback(async () => {
    try {
      const data = await apiFetch('/api/meta/sync-brief');
      setSyncBrief(data);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadSyncBrief();
  }, [loadSyncBrief, refreshTick]);

  // Ctrl+K / Cmd+K shortcut
  useEffect(() => {
    function onKeyDown(e) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen(true);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const triggerRefresh = useCallback(() => {
    setRefreshTick((t) => t + 1);
  }, []);

  useEffect(() => {
    const es = new EventSource('/api/sync/events', { withCredentials: true });
    es.addEventListener('data_updated', () => {
      triggerRefresh();
      setToast('Có dữ liệu mới được cập nhật tự động.');
      setTimeout(() => setToast(''), 3500);
    });
    return () => es.close();
  }, [triggerRefresh]);

  function handleCloseMobile() {
    setMobileOpen(false);
    setTimeout(() => menuButtonRef.current?.focus(), 20);
  }

  return (
    <div className="min-h-screen bg-[#0b0d11] text-slate-100 flex overflow-x-hidden">
      <Sidebar
        user={user}
        collapsed={collapsed}
        onToggleCollapse={() => setCollapsed((v) => !v)}
        mobileOpen={mobileOpen}
        onCloseMobile={handleCloseMobile}
        onLogout={onLogout}
      />

      <div className="flex-1 flex flex-col min-w-0">
        <TopBar
          user={user}
          syncBrief={syncBrief}
          onOpenMobileMenu={() => setMobileOpen(true)}
          onOpenSearch={() => setSearchOpen(true)}
          menuButtonRef={menuButtonRef}
        />

        {toast && (
          <div className="mx-4 sm:mx-6 mt-3 px-4 py-2.5 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-200 text-xs font-medium">
            {toast}
          </div>
        )}

        <main className="flex-1 min-w-0 p-4 sm:p-6 max-w-7xl w-full mx-auto">
          <Outlet context={{ user, refreshTick, triggerRefresh, syncBrief }} />
        </main>
      </div>

      <GlobalSearchModal open={searchOpen} onClose={() => setSearchOpen(false)} />
    </div>
  );
}
