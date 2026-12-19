/**
 * Vietnam timezone (Asia/Ho_Chi_Minh, UTC+07:00) date & timestamp helpers.
 * Ensures day boundaries (00:00 to <24:00 VN) stay deterministic regardless of server UTC clock.
 */

const VN_OFFSET_MS = 7 * 60 * 60 * 1000;

export function getVNDateParts(date = new Date()) {
  const vn = new Date(date.getTime() + VN_OFFSET_MS);
  const year = vn.getUTCFullYear();
  const month = String(vn.getUTCMonth() + 1).padStart(2, '0');
  const day = String(vn.getUTCDate()).padStart(2, '0');
  const hour = String(vn.getUTCHours()).padStart(2, '0');
  const minute = String(vn.getUTCMinutes()).padStart(2, '0');
  const second = String(vn.getUTCSeconds()).padStart(2, '0');
  return {
    dateStr: `${year}-${month}-${day}`,
    timeStr: `${hour}:${minute}:${second}`,
    isoVN: `${year}-${month}-${day}T${hour}:${minute}:${second}+07:00`,
  };
}

export function getTodayVN(now = new Date()) {
  return getVNDateParts(now).dateStr;
}

export function getDateDaysAgoVN(days, now = new Date()) {
  const target = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
  return getVNDateParts(target).dateStr;
}

export function nowVNISO(now = new Date()) {
  return getVNDateParts(now).isoVN;
}
