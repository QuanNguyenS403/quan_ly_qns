import React, { useState, useEffect, useCallback } from 'react';
import { Outlet } from 'react-router-dom';
import Sidebar from './Sidebar';
import TopBar from './TopBar';
import GlobalSearchModal from './GlobalSearchModal';
import { apiFetch } from '../../api';

export default function AppShell({ user, onLogout }) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [syncBrief, setSyncBrief] = useState(null);
  const [syncing, setSyncing] = useState(false);
  const [toast, setToast] = useState('');
  const [refreshTick, setRefreshTick] = useState(0);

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

  // Auto-refresh via Server-Sent Events when sync or webhook updates data
  useEffect(() => {
    const es = new EventSource('/api/sync/events', { withCredentials: true });
    es.addEventListener('data_updated', () => {
      triggerRefresh();
      setToast('Có dữ liệu mới được cập nhật tự động.');
      setTimeout(() => setToast(''), 3500);
    });
    return () => es.close();
  }, [triggerRefresh]);

  async function handleSyncNow() {
    if (user?.role !== 'admin') return;
    setSyncing(true);
    try {
      await apiFetch('/api/sync/sheets', { method: 'POST', body: JSON.stringify({}) });
      await apiFetch('/api/sync/website', { method: 'POST' });
      triggerRefresh();
      setToast('Đã đồng bộ dữ liệu mới nhất.');
      setTimeout(() => setToast(''), 3000);
    } catch (err) {
      setToast(`Đồng bộ thất bại: ${err.message}`);
      setTimeout(() => setToast(''), 4000);
    } finally {
      setSyncing(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#0b0d11] text-slate-100 flex">
      <Sidebar
        user={user}
        collapsed={collapsed}
        onToggleCollapse={() => setCollapsed((v) => !v)}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
        onLogout={onLogout}
      />

      <div className="flex-1 flex flex-col min-w-0">
        <TopBar
          user={user}
          syncBrief={syncBrief}
          syncing={syncing}
          onSyncNow={handleSyncNow}
          onOpenMobileMenu={() => setMobileOpen(true)}
          onOpenSearch={() => setSearchOpen(true)}
        />

        {toast && (
          <div className="mx-4 sm:mx-6 mt-3 px-4 py-2.5 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-200 text-xs font-medium">
            {toast}
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto">
          <Outlet context={{ user, refreshTick, triggerRefresh, syncBrief }} />
        </main>
      </div>

      <GlobalSearchModal open={searchOpen} onClose={() => setSearchOpen(false)} />
    </div>
  );
}
