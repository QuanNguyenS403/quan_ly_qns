import React from 'react';
import { useOutletContext, Link } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import PageHeader from '../components/ui/PageHeader';
import SystemSyncPage from './SystemSyncPage';
import SystemApiKeysPage from './SystemApiKeysPage';
import SystemUsersSecurityPage from './SystemUsersSecurityPage';

const SYSTEM_META = {
  sync: {
    title: 'Nguồn và đồng bộ',
    description: 'Quản lý nguồn Google Sheet, sitemap, lịch đồng bộ, nhật ký và độ phủ dữ liệu.',
  },
  api: {
    title: 'API và khoá',
    description: 'Quản lý endpoint đẩy dữ liệu, khoá API theo hệ thống gọi và tài liệu tích hợp.',
  },
  users: {
    title: 'Người dùng và bảo mật',
    description: 'Quản lý tài khoản, vai trò truy cập, đổi mật khẩu và nhật ký hành động.',
  },
};

export default function SystemPage({ mode }) {
  const { user, triggerRefresh, syncBrief } = useOutletContext();
  const meta = SYSTEM_META[mode] || SYSTEM_META.sync;

  if (user?.role !== 'admin') {
    return (
      <div className="space-y-5">
        <PageHeader groupLabel="Hệ thống" title={meta.title} description={meta.description} />
        <div className="qns-card p-8 text-center flex flex-col items-center gap-3 border-rose-500/30">
          <div className="w-12 h-12 rounded-2xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center text-rose-300">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <h2 className="text-sm font-semibold text-white">Không có quyền truy cập</h2>
          <p className="text-xs text-slate-300 max-w-md">
            Khu vực Hệ thống chỉ dành cho Quản trị viên. Vui lòng quay lại trang làm việc của bạn.
          </p>
          <Link to="/tong-quan" className="px-4 py-2.5 rounded-xl bg-amber-400 text-slate-950 text-xs font-semibold">
            Về Tổng quan
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <PageHeader
        groupLabel="Hệ thống"
        title={meta.title}
        description={meta.description}
        lastUpdatedAt={syncBrief?.lastSyncedAt}
      />
      {mode === 'users' ? (
        <SystemUsersSecurityPage currentUser={user} />
      ) : mode === 'api' ? (
        <SystemApiKeysPage />
      ) : (
        <SystemSyncPage onRefreshAll={triggerRefresh} />
      )}
    </div>
  );
}
