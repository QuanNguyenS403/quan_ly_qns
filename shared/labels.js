/**
 * Single source of truth for Vietnamese display labels and semantic tones.
 * DB stores stable enum codes; UI always displays mapped Vietnamese labels.
 */

export const ORDER_STATUS_LABELS = {
  PROCESSING: 'Đang xử lý',
  CONFIRMED: 'Đã xác nhận',
  SHIPPED: 'Đang giao',
  DELIVERED: 'Đã giao',
  COMPLETED: 'Đã giao',
  CANCELLED: 'Đã huỷ',
};

export const PAYMENT_STATUS_LABELS = {
  UNPAID: 'Chưa thanh toán (COD)',
  AWAITING_PAYMENT: 'Chờ thanh toán',
  PAID: 'Đã thanh toán',
  REFUNDED: 'Đã hoàn tiền',
};

export const TASK_STATUS_LABELS = {
  todo: 'Cần làm',
  in_progress: 'Đang làm',
  done: 'Xong',
  reference: 'Tài liệu tham khảo',
};

export const PRIORITY_LABELS = {
  high: 'Cao',
  medium: 'Trung bình',
  low: 'Thấp',
};

export const ROLE_LABELS = {
  admin: 'Quản trị viên',
  staff: 'Nhân viên',
  viewer: 'Chỉ xem',
};

export const SOURCE_LABELS = {
  sheet: 'Google Sheet',
  website: 'Website',
  webhook: 'API đẩy vào',
  manual: 'Nhập tay',
  system_seed: 'Thiết lập hệ thống',
};

export const SYNC_STATUS_LABELS = {
  success: 'Thành công',
  partial: 'Lỗi một phần',
  error: 'Lỗi đồng bộ',
  unauthorized: 'Chưa cấp quyền truy cập',
  pending: 'Chưa đồng bộ',
};

export function getOrderStatusLabel(code) {
  if (!code) return 'Chưa rõ';
  return ORDER_STATUS_LABELS[code] || code;
}

export function getPaymentStatusLabel(code) {
  if (!code) return 'Chưa rõ';
  return PAYMENT_STATUS_LABELS[code] || code;
}

export function getTaskStatusLabel(code) {
  if (!code) return 'Chưa rõ';
  return TASK_STATUS_LABELS[code] || code;
}

export function getPriorityLabel(code) {
  if (!code) return 'Trung bình';
  return PRIORITY_LABELS[code] || code;
}

export function getRoleLabel(role) {
  if (!role) return 'Nhân viên';
  return ROLE_LABELS[role] || role;
}

export function getSourceLabel(source) {
  if (!source) return 'Hệ thống';
  return SOURCE_LABELS[source] || source;
}

export function getSyncStatusLabel(status) {
  if (!status) return 'Chưa rõ';
  return SYNC_STATUS_LABELS[status] || status;
}

export function getStatusBadgeClass(code) {
  switch (code) {
    case 'CONFIRMED':
    case 'DELIVERED':
    case 'COMPLETED':
    case 'PAID':
    case 'done':
    case 'success':
      return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30';
    case 'SHIPPED':
    case 'in_progress':
    case 'website':
      return 'bg-sky-500/15 text-sky-300 border-sky-500/30';
    case 'PROCESSING':
    case 'AWAITING_PAYMENT':
    case 'UNPAID':
    case 'todo':
    case 'medium':
    case 'partial':
    case 'unauthorized':
    case 'pending':
      return 'bg-amber-500/15 text-amber-300 border-amber-500/30';
    case 'CANCELLED':
    case 'REFUNDED':
    case 'high':
    case 'error':
      return 'bg-rose-500/15 text-rose-300 border-rose-500/30';
    default:
      return 'bg-white/10 text-slate-200 border-white/15';
  }
}
