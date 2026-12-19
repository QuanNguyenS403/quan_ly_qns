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

export const JOB_ROLE_LABELS = {
  owner: 'Chủ shop',
  sales_cskh: 'Bán hàng & CSKH',
  warehouse: 'Kho & Vận đơn',
  marketing: 'Marketing & Creator',
  reconciliation: 'Đối soát & Kế toán',
  tech_admin: 'Quản trị kỹ thuật',
  viewer: 'Chỉ xem',
};

export const STOCK_STATE_LABELS = {
  unknown: 'Chưa xác minh (thiếu dữ liệu)',
  negative: 'Tồn âm (cần xử lý)',
  out: 'Hết hàng (0 bộ)',
  low: 'Sắp hết (1–4 bộ)',
  ok: 'Đủ hàng',
};

export const APPROVAL_STATUS_LABELS = {
  pending: 'Chờ duyệt',
  approved: 'Đã duyệt',
  rejected: 'Từ chối',
  rescheduled: 'Hẹn lại',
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

export function getJobRoleLabel(jobRole, fallbackRole) {
  if (jobRole && JOB_ROLE_LABELS[jobRole]) return JOB_ROLE_LABELS[jobRole];
  return getRoleLabel(fallbackRole);
}

export function getStockStateLabel(state) {
  return STOCK_STATE_LABELS[state] || 'Chưa rõ';
}

export function getApprovalStatusLabel(state) {
  return APPROVAL_STATUS_LABELS[state] || 'Chờ duyệt';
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
    case 'ok':
    case 'approved':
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
    case 'low':
    case 'rescheduled':
      return 'bg-amber-500/15 text-amber-300 border-amber-500/30';
    case 'CANCELLED':
    case 'REFUNDED':
    case 'high':
    case 'error':
    case 'out':
    case 'negative':
    case 'rejected':
      return 'bg-rose-500/15 text-rose-300 border-rose-500/30';
    case 'unknown':
      return 'bg-slate-500/15 text-slate-300 border-slate-500/30';
    default:
      return 'bg-white/10 text-slate-200 border-white/15';
  }
}
