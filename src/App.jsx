import React, { useState, useEffect } from 'react';
import { Routes, Route, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { apiFetch } from './api';
import LoginView from './components/LoginView';
import AppShell from './components/layout/AppShell';
import OverviewPage from './pages/OverviewPage';
import OrdersPage from './pages/OrdersPage';
import CustomersPage from './pages/CustomersPage';
import ProductsPage from './pages/ProductsPage';
import MasterSectionPage from './pages/MasterSectionPage';
import ChecklistNotesPage from './pages/ChecklistNotesPage';
import SectionPlaceholderPage from './pages/SectionPlaceholderPage';
import SystemPage from './pages/SystemPage';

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
        <Route
          path="/voucher-chinh-sach"
          element={
            <SectionPlaceholderPage
              groupLabel="Bán hàng"
              title="Voucher và chính sách"
              description="Quản lý mã giảm giá, phí vận chuyển và quy trình thanh toán VietQR / COD."
              noteCategories={['marketing', 'operations']}
            />
          }
        />

        {/* Sản phẩm và kho */}
        <Route path="/san-pham" element={<ProductsPage />} />
        <Route path="/san-pham/:productId" element={<ProductsPage />} />
        <Route path="/gia-von-chi-phi" element={<MasterSectionPage mode="accounting" />} />

        {/* Marketing và creator */}
        <Route path="/creator" element={<MasterSectionPage mode="creators" />} />
        <Route path="/lookbook-studio" element={<MasterSectionPage mode="lookbook" />} />
        <Route path="/ke-hoach-marketing" element={<MasterSectionPage mode="marketing" />} />

        {/* Chăm sóc khách hàng */}
        <Route path="/kich-ban-chot-don" element={<MasterSectionPage mode="scripts" />} />
        <Route path="/insight-khach-hang" element={<MasterSectionPage mode="insights" />} />

        {/* Thương hiệu và website */}
        <Route
          path="/thuong-hieu"
          element={
            <SectionPlaceholderPage
              groupLabel="Thương hiệu và website"
              title="Thương hiệu"
              description="Bản gốc định vị, slogan, tuyên ngôn, đối tượng khách và tiêu chuẩn QuanNguyen·S."
              noteCategories={['brand']}
            />
          }
        />
        <Route
          path="/noi-dung-kenh"
          element={
            <SectionPlaceholderPage
              groupLabel="Thương hiệu và website"
              title="Nội dung và kênh"
              description="Quản lý bài viết, caption mẫu cho Fanpage, Instagram và TikTok."
              noteCategories={[]}
            />
          }
        />
        <Route
          path="/website-du-an"
          element={
            <SectionPlaceholderPage
              groupLabel="Thương hiệu và website"
              title="Website và dự án"
              description="Theo dõi website quannguyens.com, landing page, Shopify theme và chatbot AI."
              noteCategories={[]}
            />
          }
        />

        {/* Công việc */}
        <Route path="/checklist-ghi-chu" element={<ChecklistNotesPage />} />

        {/* Hệ thống (chỉ admin) */}
        <Route path="/he-thong/nguon-dong-bo" element={<SystemPage mode="sync" />} />
        <Route path="/he-thong/api-khoa" element={<SystemPage mode="api" />} />
        <Route path="/he-thong/nguoi-dung-bao-mat" element={<SystemPage mode="users" />} />

        <Route path="*" element={<Navigate to="/tong-quan" replace />} />
      </Route>
    </Routes>
  );
}
