import 'server-only';
import { ADSENSE_CLIENT_PATTERN, GA_MEASUREMENT_ID_PATTERN, type PublicSiteSettings } from '@doc-truyen/shared';

const API = process.env.API_INTERNAL_URL ?? 'http://localhost:4000';
const GA_RE = new RegExp(GA_MEASUREMENT_ID_PATTERN);
const ADSENSE_RE = new RegExp(ADSENSE_CLIENT_PATTERN);
const EMPTY: PublicSiteSettings = { gaMeasurementId: null, adsenseClientId: null };

/**
 * Cài đặt site công khai, cache 60 giây. Các ID được nội suy vào thẻ script
 * nên kiểm tra lại bằng regex ở web: không tin dữ liệu chưa validate, kể cả từ API của mình.
 * API lỗi thì trả rỗng (tắt GA/AdSense), không làm sập trang.
 */
export async function loadSiteSettings(): Promise<PublicSiteSettings> {
  try {
    const res = await fetch(`${API}/site-settings`, { next: { revalidate: 60 } });
    if (!res.ok) return EMPTY;
    const s = (await res.json()) as Partial<PublicSiteSettings>;
    return {
      gaMeasurementId: s.gaMeasurementId && GA_RE.test(s.gaMeasurementId) ? s.gaMeasurementId : null,
      adsenseClientId: s.adsenseClientId && ADSENSE_RE.test(s.adsenseClientId) ? s.adsenseClientId : null,
    };
  } catch {
    return EMPTY;
  }
}
