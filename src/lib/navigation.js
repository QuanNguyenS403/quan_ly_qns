import {
  LayoutDashboard,
  ShoppingBag,
  Users,
  Ticket,
  Package,
  Layers,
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
  StickyNote,
  RefreshCw,
  KeyRound,
  ShieldCheck,
  Shield,
} from 'lucide-react';

/**
 * 6 business entry points + 1 Admin footer (Section 3 of v1.0 restructuring plan).
 * Preserves all 18 canonical routes so existing bookmarks & links remain 100% compatible.
 */
export const NAV_GROUPS = [
  {
    id: 'today',
    label: 'Hôm nay',
    items: [
      {
        id: 'overview',
        path: '/tong-quan',
        label: 'Việc cần xử lý & Báo cáo',
        description: 'Ưu tiên việc cần xử lý ngay (mọi ngày) tách riêng khỏi báo cáo doanh thu theo kỳ.',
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
        description: 'Hàng đợi chuyển khoản, COD, thiếu vận đơn và chi tiết từng đơn hàng.',
        icon: ShoppingBag,
      },
      {
        id: 'customers',
        path: '/khach-hang',
        label: 'Khách hàng',
        description: 'Hồ sơ khách hàng, tách giá trị đặt và thực thu, lịch sử mua.',
        icon: Users,
      },
      {
        id: 'vouchers',
        path: '/voucher-chinh-sach',
        label: 'Voucher & chính sách',
        description: 'Quản lý mã giảm giá và chính sách vận chuyển, VietQR, COD, đổi size.',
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
        label: 'Danh mục',
        description: 'Danh mục mẫu pyjama, giá bán, chất liệu, ngũ hành và dữ liệu cần bổ sung.',
        icon: Package,
      },
      {
        id: 'inventory-sku',
        path: '/san-pham?view=inventory',
        matchPath: '/san-pham',
        matchQuery: 'view=inventory',
        label: 'Tồn theo SKU',
        description: 'Kiểm tra tồn khả dụng từng màu/size, trạng thái chưa xác minh và lịch sử biến động.',
        icon: Layers,
      },
      {
        id: 'costs',
        path: '/gia-von-chi-phi',
        label: 'Giá vốn & chi phí',
        description: 'Giá vốn theo lô, 24 khoản chi và đối soát tỷ lệ khớp giá vốn.',
        icon: Calculator,
      },
    ],
  },
  {
    id: 'consulting',
    label: 'Tư vấn',
    items: [
      {
        id: 'scripts',
        path: '/kich-ban-chot-don',
        label: 'Kịch bản',
        description: 'Tìm nhanh lời đáp đã duyệt gửi khách, ghim của tôi và hướng dẫn tâm lý.',
        icon: MessageSquareQuote,
      },
      {
        id: 'insights',
        path: '/insight-khach-hang',
        label: 'Nhu cầu khách hàng',
        description: '157 insight khách hàng phân theo tần suất chuẩn hóa và liên kết kịch bản.',
        icon: Lightbulb,
      },
      {
        id: 'policies-shortcut',
        path: '/voucher-chinh-sach?tab=policies',
        matchPath: '/voucher-chinh-sach',
        matchQuery: 'tab=policies',
        label: 'Chính sách áp dụng',
        description: 'Tra nhanh chính sách đổi size, phí ship và quy trình thanh toán có hiệu lực.',
        icon: Shield,
      },
    ],
  },
  {
    id: 'marketing',
    label: 'Marketing',
    items: [
      {
        id: 'campaigns',
        path: '/ke-hoach-marketing',
        label: 'Chiến dịch',
        description: 'Tài liệu hiện hành mỗi chiến dịch, phạm vi kênh và công việc liên quan.',
        icon: FileSpreadsheet,
      },
      {
        id: 'creators',
        path: '/creator',
        label: 'Creator',
        description: 'KOL, KOC, đăng ký nhận mẫu, video trả job và đối soát minh bạch.',
        icon: Sparkles,
      },
      {
        id: 'content',
        path: '/noi-dung-kenh',
        label: 'Nội dung & kênh',
        description: 'Bài viết và lịch đăng cho Fanpage, Instagram, TikTok, Threads.',
        icon: Megaphone,
      },
      {
        id: 'lookbook',
        path: '/lookbook-studio',
        label: 'Lookbook & studio',
        description: 'Tách riêng Người mẫu, Địa điểm/Studio và Buổi chụp kèm so sánh đơn giá.',
        icon: Camera,
      },
      {
        id: 'brand',
        path: '/thuong-hieu',
        label: 'Thương hiệu',
        description: 'Định vị, slogan, đối tượng mục tiêu, chất liệu và nhận diện chuẩn.',
        icon: Crown,
      },
    ],
  },
  {
    id: 'work',
    label: 'Công việc',
    items: [
      {
        id: 'checklist',
        path: '/checklist-ghi-chu',
        label: 'Việc của tôi',
        description: 'Checklist công việc theo trạng thái, hạn hoàn thành và điều khiển bàn phím.',
        icon: CheckSquare,
      },
      {
        id: 'projects',
        path: '/website-du-an',
        label: 'Dự án',
        description: 'Theo dõi website quannguyens.com, landing page, chatbot và tiến độ việc liên quan.',
        icon: Globe,
      },
      {
        id: 'notes',
        path: '/checklist-ghi-chu?view=notes',
        matchPath: '/checklist-ghi-chu',
        matchQuery: 'view=notes',
        label: 'Ghi chú',
        description: 'Ghi chú tự do có thể chuyển thành công việc hai chiều.',
        icon: StickyNote,
      },
    ],
  },
  {
    id: 'admin',
    label: 'Quản trị',
    adminOnly: true,
    isFooterGroup: true,
    items: [
      {
        id: 'sync-sources',
        path: '/he-thong/nguon-dong-bo',
        label: 'Đồng bộ',
        description: 'Tình trạng nguồn dữ liệu, ngoại lệ đồng bộ và cấu hình ánh xạ quản trị.',
        icon: RefreshCw,
      },
      {
        id: 'api-keys',
        path: '/he-thong/api-khoa',
        label: 'Tích hợp',
        description: 'Kết nối ứng dụng, khoá API và hướng dẫn webhook theo loại dữ liệu.',
        icon: KeyRound,
      },
      {
        id: 'users-security',
        path: '/he-thong/nguoi-dung-bao-mat',
        label: 'Thành viên & Nhật ký',
        description: 'Quản lý thành viên theo vai trò công việc và nhật ký thay đổi hệ thống.',
        icon: ShieldCheck,
      },
    ],
  },
];

export const ALL_NAV_ITEMS = NAV_GROUPS.flatMap((g) => g.items.map((it) => ({ ...it, group: g })));

export function findNavByPath(pathname, search = '') {
  const cleanSearch = String(search || '').replace(/^\?/, '');
  for (const group of NAV_GROUPS) {
    for (const item of group.items) {
      if (item.matchQuery && pathname === item.matchPath && cleanSearch.includes(item.matchQuery)) {
        return { group, item };
      }
    }
  }
  for (const group of NAV_GROUPS) {
    for (const item of group.items) {
      if (!item.matchQuery && (pathname === item.path || pathname.startsWith(`${item.path}/`))) {
        return { group, item };
      }
    }
  }
  return { group: NAV_GROUPS[0], item: NAV_GROUPS[0].items[0] };
}
