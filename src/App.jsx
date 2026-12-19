import React, { useState, useEffect } from 'react';
import { Routes, Route, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { apiFetch } from './api';
import LoginView from './components/LoginView';
import AppShell from './components/layout/AppShell';
import OverviewPage from './pages/OverviewPage';
import OrdersPage from './pages/OrdersPage';
import CustomersPage from './pages/CustomersPage';
import VouchersPoliciesPage from './pages/VouchersPoliciesPage';
import ProductsPage from './pages/ProductsPage';
import CostsPage from './pages/CostsPage';
import CreatorsPage from './pages/CreatorsPage';
import LookbookStudioPage from './pages/LookbookStudioPage';
import MarketingPlansPage from './pages/MarketingPlansPage';
import CskhScriptsPage from './pages/CskhScriptsPage';
import CskhInsightsPage from './pages/CskhInsightsPage';
import BrandPage from './pages/BrandPage';
import ContentChannelsPage from './pages/ContentChannelsPage';
import WebsiteProjectsPage from './pages/WebsiteProjectsPage';
import ChecklistNotesPage from './pages/ChecklistNotesPage';
import SystemPage from './pages/SystemPage';
import ProfilePage from './pages/ProfilePage';

export default function App() {
  const [user, setUser] = useState(undefined); // undefined = checking, null = logged out
  const location = useLocation();
  const navigate = useNavigate();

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
    function handleUnauthorized() {
      setUser(null);
    }
    window.addEventListener('qns:unauthorized', handleUnauthorized);
    return () => window.removeEventListener('qns:unauthorized', handleUnauthorized);
  }, []);

  async function handleLogout() {
    await apiFetch('/api/auth/logout', { method: 'POST' });
    setUser(null);
    navigate('/dang-nhap', { replace: true });
  }

  if (user === undefined) {
    return (
      <div className="min-h-screen bg-[#0b0d11] flex items-center justify-center text-sm text-slate-300">
        Đang kiểm tra phiên đăng nhập...
      </div>
    );
  }

  if (!user) {
    const returnTo =
      location.pathname && location.pathname !== '/dang-nhap'
        ? `${location.pathname}${location.search || ''}`
        : '/tong-quan';

    return (
      <LoginView
        onLogin={(loggedInUser) => {
          setUser(loggedInUser);
          navigate(returnTo, { replace: true });
        }}
      />
    );
  }

  return (
    <Routes>
      <Route element={<AppShell user={user} onLogout={handleLogout} />}>
        <Route path="/" element={<Navigate to="/tong-quan" replace />} />
        <Route path="/dang-nhap" element={<Navigate to="/tong-quan" replace />} />
        <Route path="/tong-quan" element={<OverviewPage />} />

        {/* Bán hàng */}
        <Route path="/don-hang" element={<OrdersPage />} />
        <Route path="/don-hang/:orderCode" element={<OrdersPage />} />
        <Route path="/khach-hang" element={<CustomersPage />} />
        <Route path="/khach-hang/:customerId" element={<CustomersPage />} />
        <Route path="/voucher-chinh-sach" element={<VouchersPoliciesPage />} />

        {/* Sản phẩm và kho */}
        <Route path="/san-pham" element={<ProductsPage />} />
        <Route path="/san-pham/:productId" element={<ProductsPage />} />
        <Route path="/gia-von-chi-phi" element={<CostsPage />} />

        {/* Marketing và creator */}
        <Route path="/creator" element={<CreatorsPage />} />
        <Route path="/creator/:creatorId" element={<CreatorsPage />} />
        <Route path="/lookbook-studio" element={<LookbookStudioPage />} />
        <Route path="/ke-hoach-marketing" element={<MarketingPlansPage />} />

        {/* Chăm sóc khách hàng */}
        <Route path="/kich-ban-chot-don" element={<CskhScriptsPage />} />
        <Route path="/kich-ban-chot-don/:scriptId" element={<CskhScriptsPage />} />
        <Route path="/insight-khach-hang" element={<CskhInsightsPage />} />

        {/* Thương hiệu và website */}
        <Route path="/thuong-hieu" element={<BrandPage />} />
        <Route path="/noi-dung-kenh" element={<ContentChannelsPage />} />
        <Route path="/website-du-an" element={<WebsiteProjectsPage />} />

        {/* Công việc */}
        <Route path="/checklist-ghi-chu" element={<ChecklistNotesPage />} />

        {/* Hệ thống (chỉ admin) & Hồ sơ cá nhân */}
        <Route path="/tai-khoan" element={<ProfilePage />} />
        <Route path="/he-thong/nguon-dong-bo" element={<SystemPage mode="sync" />} />
        <Route path="/he-thong/api-khoa" element={<SystemPage mode="api" />} />
        <Route path="/he-thong/nguoi-dung-bao-mat" element={<SystemPage mode="users" />} />
        <Route path="/he-thong/tai-khoan-bao-mat" element={<Navigate to="/he-thong/nguoi-dung-bao-mat" replace />} />

        <Route path="*" element={<Navigate to="/tong-quan" replace />} />
      </Route>
    </Routes>
  );
}
