import { AD_TARGET_URL_PATTERN } from '@doc-truyen/shared';

const TARGET_RE = new RegExp(AD_TARGET_URL_PATTERN);

/**
 * Kiểm tra link đích với thông báo dễ hiểu cho người không rành kỹ thuật.
 * Trả về lỗi (hoặc null) và gợi ý sửa nếu đoán được ý người nhập.
 */
export function checkTargetUrl(raw: string): { error: string | null; suggestion: string | null } {
  const v = raw.trim();
  if (!v) return { error: 'Chưa nhập link đích', suggestion: null };
  if (/^http:\/\//i.test(v)) return { error: 'Link phải bắt đầu bằng https:// (bản an toàn)', suggestion: v.replace(/^http:\/\//i, 'https://') };
  if (!/^[a-z]+:/i.test(v)) {
    const fixed = `https://${v.replace(/^\/+/, '')}`;
    return { error: 'Thiếu https:// ở đầu link', suggestion: TARGET_RE.test(fixed) && fixed.includes('.') ? fixed : null };
  }
  if (!TARGET_RE.test(v)) return { error: 'Link phải bắt đầu bằng https://, vd https://shop.vn/khuyen-mai', suggestion: null };
  try {
    if (!new URL(v).hostname.includes('.')) return { error: 'Link thiếu tên miền, vd shop.vn', suggestion: null };
  } catch {
    return { error: 'Link không hợp lệ', suggestion: null };
  }
  return { error: null, suggestion: null };
}

const VN_DAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' });
const DAY_MS = 86_400_000;

/** Ngày "YYYY-MM-DD" (giờ VN) → đầu ngày đó, ISO. Dùng cho ngày bắt đầu. */
export const startOfVnDay = (d: string): string => new Date(`${d}T00:00:00+07:00`).toISOString();
/** Ngày kết thúc người dùng chọn là ngày CUỐI còn chạy: lưu mốc 00:00 hôm sau (API coi endsAt là mốc loại trừ). */
export const endOfVnDay = (d: string): string => new Date(new Date(`${d}T00:00:00+07:00`).getTime() + DAY_MS).toISOString();
export const isoToVnDay = (iso: string | null): string => (iso ? VN_DAY.format(new Date(iso)) : '');
export const endIsoToVnDay = (iso: string | null): string => (iso ? VN_DAY.format(new Date(new Date(iso).getTime() - DAY_MS)) : '');

export const fmtDay = (d: string): string => {
  const [y, m, day] = d.split('-');
  return `${day}/${m}/${y}`;
};

export const ctr = (impressions: number, clicks: number): string => (impressions > 0 ? `${((clicks / impressions) * 100).toFixed(2)}%` : '—');
