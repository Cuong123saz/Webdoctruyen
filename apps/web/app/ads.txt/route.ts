import { loadSiteSettings } from '@/lib/site-settings';

/**
 * /ads.txt: khai báo ai được bán quảng cáo trên site. Thiếu file này AdSense sẽ cảnh báo và giảm doanh thu.
 * Sinh tự động từ mã nhà xuất bản trong Cài đặt. f08c47fec0942fa0 là ID cố định của Google.
 */
export const revalidate = 300;

export async function GET(): Promise<Response> {
  const { adsenseClientId } = await loadSiteSettings();
  const body = adsenseClientId ? `google.com, ${adsenseClientId.replace(/^ca-/, '')}, DIRECT, f08c47fec0942fa0\n` : '';
  return new Response(body, { headers: { 'content-type': 'text/plain; charset=utf-8' } });
}
