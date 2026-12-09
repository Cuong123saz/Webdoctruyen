'use client';

import { useState } from 'react';
import { ADSENSE_CLIENT_INPUT_PATTERN, GA_MEASUREMENT_ID_PATTERN, normalizeAdsenseClient, type PublicSiteSettings } from '@doc-truyen/shared';
import { api, ClientApiError } from '@/lib/api-client';

const GA_RE = new RegExp(GA_MEASUREMENT_ID_PATTERN);
const ADSENSE_RE = new RegExp(ADSENSE_CLIENT_INPUT_PATTERN);

export function SettingsForm({ initial }: { initial: PublicSiteSettings }) {
  const [ga, setGa] = useState(initial.gaMeasurementId ?? '');
  const [adsense, setAdsense] = useState(initial.adsenseClientId ?? '');
  const [saved, setSaved] = useState(initial);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);

  const gaId = ga.trim().toUpperCase();
  // AdSense hiển thị "pub-…", thẻ script cần "ca-pub-…": nhận cả hai, tự thêm "ca-".
  const adsenseRaw = adsense.trim().toLowerCase();
  const adsenseValid = adsenseRaw === '' || ADSENSE_RE.test(adsenseRaw);
  const adsenseId = adsenseRaw && adsenseValid ? normalizeAdsenseClient(adsenseRaw) : adsenseRaw;
  const gaValid = gaId === '' || GA_RE.test(gaId);

  async function save() {
    setStatus(null);
    try {
      const res = await api<PublicSiteSettings>('/admin/site-settings', {
        method: 'PUT',
        body: { gaMeasurementId: gaId || null, adsenseClientId: adsenseId || null },
      });
      setSaved(res);
      setStatus({ ok: true, text: 'Đã lưu. Script có hiệu lực trên site trong vòng 1 phút.' });
    } catch (err) {
      setStatus({ ok: false, text: err instanceof ClientApiError ? err.message : 'Không lưu được' });
    }
  }

  return (
    <div className="space-y-4">
      <section className="space-y-4 rounded-xl border border-stone-200 bg-white p-5">
        <label className="block text-sm">
          <span className="mb-1 block font-medium">GA4 Measurement ID</span>
          <input
            value={ga}
            onChange={(e) => setGa(e.target.value)}
            placeholder="G-XXXXXXXXXX"
            className={`w-64 rounded-lg border px-3 py-2 font-mono ${gaValid ? 'border-stone-300' : 'border-red-400'}`}
            aria-invalid={!gaValid}
          />
          <span className="mt-1 block text-xs text-stone-500">Lấy trong Google Analytics → Admin → Data streams → Web. Để trống để tắt.</span>
          {!gaValid && <span className="mt-1 block text-sm text-red-600">ID phải có dạng G- và 4 đến 16 ký tự chữ in hoa hoặc số.</span>}
        </label>

        <label className="block text-sm">
          <span className="mb-1 block font-medium">Mã nhà xuất bản Google AdSense</span>
          <input
            value={adsense}
            onChange={(e) => setAdsense(e.target.value)}
            placeholder="pub-1234567890123456"
            className={`w-72 rounded-lg border px-3 py-2 font-mono ${adsenseValid ? 'border-stone-300' : 'border-red-400'}`}
            aria-invalid={!adsenseValid}
          />
          <span className="mt-1 block text-xs text-stone-500">
            AdSense → Tài khoản → Thông tin tài khoản → Mã nhà xuất bản. Dán nguyên "pub-…" là được. Site tự chèn script AdSense và tự sinh /ads.txt. Mã từng vị trí nhập ở mục Quảng cáo.
          </span>
          {!adsenseValid && <span className="mt-1 block text-sm text-red-600">Mã phải có dạng pub- (hoặc ca-pub-) và đúng 16 chữ số, vd pub-1234567890123456.</span>}
        </label>

        {status && <p className={`text-sm ${status.ok ? 'text-emerald-700' : 'text-red-600'}`} role="status">{status.text}</p>}
        <button disabled={!gaValid || !adsenseValid} onClick={() => void save()} className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-50">
          Lưu
        </button>
      </section>

      <section className="rounded-xl border border-stone-200 bg-white p-5 text-sm">
        <h2 className="font-semibold">Script được chèn vào trang</h2>
        {saved.gaMeasurementId || saved.adsenseClientId ? (
          <pre className="mt-2 overflow-x-auto rounded-lg bg-stone-900 p-3 text-xs text-stone-100">
            {saved.gaMeasurementId &&
              `<script async src="https://www.googletagmanager.com/gtag/js?id=${saved.gaMeasurementId}"></script>
<script>
  window.dataLayer = window.dataLayer || [];
  function gtag(){dataLayer.push(arguments);}
  gtag('js', new Date());
  gtag('config', '${saved.gaMeasurementId}');
</script>
`}
            {saved.adsenseClientId &&
              `<script async crossorigin="anonymous"
  src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${saved.adsenseClientId}"></script>

/ads.txt:
google.com, ${saved.adsenseClientId.replace(/^ca-/, '')}, DIRECT, f08c47fec0942fa0`}
          </pre>
        ) : (
          <p className="mt-2 text-stone-500">Chưa bật.</p>
        )}
        <p className="mt-3 text-xs text-stone-500">
          Vì sao không cho dán script tùy ý? Ô nhập script là cửa cho XSS: ai có quyền admin (hoặc chiếm được tài khoản admin) có thể chèn mã đánh cắp
          phiên của mọi độc giả. Chỉ nhận ID rồi tự sinh script thì an toàn và vẫn đủ cho GA4 và AdSense.
        </p>
      </section>
    </div>
  );
}
