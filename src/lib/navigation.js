import {
  LayoutDashboard,
  ShoppingBag,
  Users,
  Ticket,
  Package,
  Calculator,
  Sparkles,
  Camera,
  FileSpreadsheet,
  MessageSquareQuote,
  Lightbulb,
  Crown,
  Megaphone,
  Globe,
  CheckSquare,
  RefreshCw,
  KeyRound,
  ShieldCheck,
} from 'lucide-react';

export const NAV_GROUPS = [
  {
    id: 'overview',
    label: 'Tổng quan',
    items: [
      {
        id: 'overview',
        path: '/tong-quan',
        label: 'Tổng quan',
        description: 'Theo dõi đơn cần xử lý hôm nay, tồn kho, doanh thu, lãi gộp và trạng thái đồng bộ.',
        icon: LayoutDashboard,
      },
    ],
  },
  {
    id: 'sales',
    label: 'Bán hàng',
    items: [
      {
        id: 'orders',
        path: '/don-hang',
        label: 'Đơn hàng',
        description: 'Quản lý toàn bộ đơn hàng, trạng thái thanh toán, vận chuyển và lịch sử thay đổi.',
        icon: ShoppingBag,
      },
      {
        id: 'customers',
        path: '/khach-hang',
        label: 'Khách hàng',
        description: 'Hồ sơ khách hàng, tổng chi tiêu, lịch sử đơn hàng và ghi chú chăm sóc.',
        icon: Users,
      },
      {
        id: 'vouchers',
        path: '/voucher-chinh-sach',
        label: 'Voucher và chính sách',
        description: 'Quản lý mã giảm giá, phí vận chuyển và quy trình thanh toán VietQR / COD.',
        icon: Ticket,
      },
    ],
  },
  {
    id: 'products',
    label: 'Sản phẩm và kho',
    items: [
      {
        id: 'products',
        path: '/san-pham',
        label: 'Sản phẩm',
        description: 'Danh mục bộ pyjama, giá bán, màu, size, tồn kho chi tiết, chất liệu và ngũ hành.',
        icon: Package,
      },
      {
        id: 'costs',
        path: '/gia-von-chi-phi',
        label: 'Giá vốn và chi phí',
        description: 'Theo dõi nguyên vật liệu, chi phí xưởng, giá vốn từng bộ và lãi gộp sản phẩm.',
        icon: Calculator,
      },
    ],
  },
  {
    id: 'marketing',
    label: 'Marketing và creator',
    items: [
      {
        id: 'creators',
        path: '/creator',
        label: 'Creator',
        description: 'Quản lý danh sách KOL, KOC, đơn đăng ký nhận mẫu và video trả job.',
        icon: Sparkles,
      },
      {
        id: 'lookbook',
        path: '/lookbook-studio',
        label: 'Lookbook và studio',
        description: 'Quản lý mẫu lookbook, địa điểm homestay và studio chụp hình.',
        icon: Camera,
      },
      {
        id: 'marketing-plans',
        path: '/ke-hoach-marketing',
        label: 'Kế hoạch marketing',
        description: 'Tập hợp tài liệu kế hoạch và liên kết triển khai marketing.',
        icon: FileSpreadsheet,
      },
    ],
  },
  {
    id: 'cskh',
    label: 'Chăm sóc khách hàng',
    items: [
      {
        id: 'scripts',
        path: '/kich-ban-chot-don',
        label: 'Kịch bản chốt đơn',
        description: 'Kho kịch bản tư vấn mẫu, đòn bẩy tâm lý và mẹo chốt đơn thực chiến.',
        icon: MessageSquareQuote,
      },
      {
        id: 'insights',
        path: '/insight-khach-hang',
        label: 'Insight khách hàng',
        description: 'Tổng hợp nỗi đau, tâm lý, động cơ ẩn sâu và hướng tư vấn cho shop.',
        icon: Lightbulb,
      },
    ],
  },
  {
    id: 'brand',
    label: 'Thương hiệu và website',
    items: [
      {
        id: 'brand',
        path: '/thuong-hieu',
        label: 'Thương hiệu',
        description: 'Bản gốc định vị, slogan, tuyên ngôn, đối tượng khách và tiêu chuẩn QuanNguyen·S.',
        icon: Crown,
      },
      {
        id: 'content',
        path: '/noi-dung-kenh',
        label: 'Nội dung và kênh',
        description: 'Quản lý bài viết, caption mẫu cho Fanpage, Instagram và TikTok.',
        icon: Megaphone,
      },
      {
        id: 'website',
        path: '/website-du-an',
        label: 'Website và dự án',
        description: 'Theo dõi website quannguyens.com, landing page, Shopify theme và chatbot AI.',
        icon: Globe,
      },
    ],
  },
  {
    id: 'tasks',
    label: 'Công việc',
    items: [
      {
        id: 'checklist',
        path: '/checklist-ghi-chu',
        label: 'Checklist và ghi chú',
        description: 'Theo dõi công việc cần làm, mức ưu tiên, hạn hoàn thành và ghi chú tự do.',
        icon: CheckSquare,
      },
    ],
  },
  {
    id: 'system',
    label: 'Hệ thống',
    adminOnly: true,
    items: [
      {
        id: 'sync-sources',
        path: '/he-thong/nguon-dong-bo',
        label: 'Nguồn và đồng bộ',
        description: 'Quản lý nguồn Google Sheet, sitemap, lịch đồng bộ, nhật ký và độ phủ cột.',
        icon: RefreshCw,
      },
      {
        id: 'api-keys',
        path: '/he-thong/api-khoa',
        label: 'API và khoá',
        description: 'Quản lý endpoint đẩy dữ liệu, khoá API theo hệ thống gọi và tài liệu kết nối.',
        icon: KeyRound,
      },
      {
        id: 'users-security',
        path: '/he-thong/nguoi-dung-bao-mat',
        label: 'Người dùng và bảo mật',
        description: 'Quản lý tài khoản, vai trò truy cập, đổi mật khẩu và nhật ký hành động.',
        icon: ShieldCheck,
      },
    ],
  },
];

export function findNavByPath(pathname) {
  for (const group of NAV_GROUPS) {
    for (const item of group.items) {
      if (pathname === item.path || pathname.startsWith(`${item.path}/`)) {
        return { group, item };
      }
    }
  }
  return { group: NAV_GROUPS[0], item: NAV_GROUPS[0].items[0] };
}
