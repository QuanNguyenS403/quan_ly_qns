import React, { useState, useEffect, useCallback } from 'react';
import {
  LayoutDashboard,
  Package,
  ShoppingBag,
  Users,
  ClipboardList,
  RefreshCw,
  Settings,
  LogOut,
  ExternalLink,
  Menu,
  X,
  Layers,
} from 'lucide-react';
import { apiFetch } from './api';
import LoginView from './components/LoginView';
import OverviewTab from './components/OverviewTab';
import ProductsTab from './components/ProductsTab';
import OrdersTab from './components/OrdersTab';
import CustomersTab from './components/CustomersTab';
import NotesTab from './components/NotesTab';
import MasterOpsTab from './components/MasterOpsTab';
import SyncSheetsTab from './components/SyncSheetsTab';
import SettingsTab from './components/SettingsTab';

const NAV_ITEMS = [
  { id: 'overview', label: 'Tổng quan', icon: LayoutDashboard },
  { id: 'orders', label: 'Đơn hàng', icon: ShoppingBag },
  { id: 'products', label: 'Sản phẩm Pyjama', icon: Package },
  { id: 'customers', label: 'Khách hàng CRM', icon: Users },
  { id: 'master', label: 'Vận hành & CSKH', icon: Layers },
  { id: 'notes', label: 'Ghi chú & Setup', icon: ClipboardList },
  { id: 'sync', label: 'Đồng bộ & API', icon: RefreshCw },
  { id: 'settings', label: 'Tài khoản & Bảo mật', icon: Settings },
];

export default function App() {
  const [user, setUser] = useState(undefined); // undefined = checking, null = logged out
  const [activeTab, setActiveTab] = useState('overview');
  const [mobileMenu, setMobileMenu] = useState(false);

  const [summary, setSummary] = useState(null);
  const [products, setProducts] = useState([]);
  const [orders, setOrders] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [notes, setNotes] = useState([]);
  const [masterData, setMasterData] = useState(null);
  const [syncing, setSyncing] = useState(false);

  const loadAllData = useCallback(async () => {
    try {
      const [sum, prod, ord, cust, nt, master] = await Promise.all([
        apiFetch('/api/dashboard/summary'),
        apiFetch('/api/products'),
        apiFetch('/api/orders'),
        apiFetch('/api/customers'),
        apiFetch('/api/notes'),
        apiFetch('/api/master-data'),
      ]);
      setSummary(sum);
      setProducts(prod.products || []);
      setOrders(ord.orders || []);
      setCustomers(cust.customers || []);
      setNotes(nt.notes || []);
      setMasterData(master);
    } catch (err) {
      if (err.status === 401) {
        setUser(null);
      }
    }
  }, []);

  useEffect(() => {
    apiFetch('/api/auth/me')
      .then((data) => {
        setUser(data.user);
      })
      .catch(() => {
        setUser(null);
      });
  }, []);

  useEffect(() => {
    if (user) {
      loadAllData();
    }
  }, [user, loadAllData]);

  async function handleLogout() {
    await apiFetch('/api/auth/logout', { method: 'POST' });
    setUser(null);
    setSummary(null);
  }

  async function handleSyncAll() {
    setSyncing(true);
    try {
      await apiFetch('/api/sync/sheets', { method: 'POST', body: JSON.stringify({}) });
      await apiFetch('/api/sync/website', { method: 'POST' });
      await loadAllData();
    } finally {
      setSyncing(false);
    }
  }

  if (user === undefined) {
    return (
      <div className="min-h-screen bg-[#0b0d11] flex items-center justify-center text-sm text-slate-400">
        Đang kiểm tra phiên đăng nhập...
      </div>
    );
  }

  if (!user) {
    return <LoginView onLogin={(u) => setUser(u)} />;
  }

  const activeTitle = NAV_ITEMS.find((n) => n.id === activeTab)?.label || 'Dashboard';

  return (
    <div className="min-h-screen bg-[#0b0d11] text-slate-100 flex">
      {/* Sidebar Desktop */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col border-r border-white/10 bg-[#0f1218] p-4 justify-between shrink-0">
        <div>
          <div className="px-2 py-3 mb-5 border-b border-white/10 flex items-center gap-3">
            <img
              src="/logo.jpg"
              alt="QuanNguyenS Logo"
              className="w-10 h-10 rounded-xl object-cover border border-amber-400/30 shrink-0"
            />
            <div className="min-w-0">
              <div className="font-serif-brand text-xl font-semibold text-white tracking-wide leading-tight">QuanNguyenS</div>
              <div className="text-[10px] uppercase tracking-[0.18em] text-amber-300/80 mt-0.5">QNS Internal Hub</div>
            </div>
          </div>

          <nav className="space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveTab(item.id)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-medium transition cursor-pointer ${
                    active
                      ? 'bg-amber-400/15 text-amber-300 border border-amber-400/25'
                      : 'text-slate-300 hover:bg-white/5 hover:text-white border border-transparent'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="space-y-3 pt-4 border-t border-white/10">
          <a
            href="https://quannguyens.com"
            target="_blank"
            rel="noreferrer"
            className="flex items-center justify-between px-3 py-2 rounded-xl bg-white/[0.03] hover:bg-white/[0.07] text-xs text-slate-300 border border-white/10"
          >
            <span>quannguyens.com</span>
            <ExternalLink className="w-3.5 h-3.5 text-amber-300" />
          </a>

          <div className="px-2 flex items-center justify-between">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-white truncate">{user.name}</div>
              <div className="text-[11px] text-slate-400 truncate">{user.email}</div>
            </div>
            <button
              onClick={handleLogout}
              title="Đăng xuất"
              className="p-2 rounded-lg text-slate-400 hover:text-rose-300 hover:bg-rose-500/10 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenu && (
        <div className="fixed inset-0 z-50 lg:hidden bg-black/70 backdrop-blur-sm flex">
          <div className="w-64 bg-[#0f1218] border-r border-white/10 p-4 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-5 pb-3 border-b border-white/10">
                <div className="flex items-center gap-2.5">
                  <img
                    src="/logo.jpg"
                    alt="QuanNguyenS Logo"
                    className="w-8 h-8 rounded-lg object-cover border border-amber-400/30 shrink-0"
                  />
                  <span className="font-serif-brand text-xl font-semibold text-white">QuanNguyenS</span>
                </div>
                <button onClick={() => setMobileMenu(false)} className="text-slate-400">
                  <X className="w-5 h-5" />
                </button>
              </div>
              <nav className="space-y-1">
                {NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => {
                        setActiveTab(item.id);
                        setMobileMenu(false);
                      }}
                      className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-medium ${
                        active ? 'bg-amber-400/15 text-amber-300' : 'text-slate-300'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </nav>
            </div>
            <button
              onClick={handleLogout}
              className="flex items-center gap-2 px-3 py-2 rounded-xl text-xs text-rose-300 bg-rose-500/10"
            >
              <LogOut className="w-4 h-4" /> Đăng xuất
            </button>
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 border-b border-white/10 bg-[#0f1218]/80 backdrop-blur-md px-4 sm:px-6 flex items-center justify-between sticky top-0 z-30">
          <div className="flex items-center gap-3">
            <button onClick={() => setMobileMenu(true)} className="lg:hidden p-2 rounded-lg bg-white/5 text-slate-200">
              <Menu className="w-5 h-5" />
            </button>
            <div>
              <h1 className="text-base sm:text-lg font-semibold text-white">{activeTitle}</h1>
              <p className="text-[11px] text-slate-400 hidden sm:block">
                Quản lý dữ liệu vận hành, đơn hàng, sản phẩm & đồng bộ API cho quannguyens.com
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              onClick={handleSyncAll}
              disabled={syncing}
              className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-slate-200 flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-amber-300 ${syncing ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">{syncing ? 'Đang đồng bộ...' : 'Đồng bộ'}</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto">
          {activeTab === 'overview' && (
            <OverviewTab summary={summary} onSyncAll={handleSyncAll} syncing={syncing} onNavigate={setActiveTab} />
          )}
          {activeTab === 'orders' && <OrdersTab orders={orders} onRefresh={loadAllData} />}
          {activeTab === 'products' && <ProductsTab products={products} onRefresh={loadAllData} />}
          {activeTab === 'customers' && <CustomersTab customers={customers} onRefresh={loadAllData} />}
          {activeTab === 'master' && <MasterOpsTab masterData={masterData} />}
          {activeTab === 'notes' && <NotesTab notes={notes} onRefresh={loadAllData} />}
          {activeTab === 'sync' && <SyncSheetsTab onRefreshAll={loadAllData} currentUser={user} />}
          {activeTab === 'settings' && <SettingsTab currentUser={user} />}
        </main>
      </div>
    </div>
  );
}
