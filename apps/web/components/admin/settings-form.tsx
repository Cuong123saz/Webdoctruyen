'use client';

import { useState } from 'react';
import { GA_MEASUREMENT_ID_PATTERN, type PublicSiteSettings } from '@doc-truyen/shared';
import { api, ClientApiError } from '@/lib/api-client';

const GA_RE = new RegExp(GA_MEASUREMENT_ID_PATTERN);

export function SettingsForm({ initial }: { initial: PublicSiteSettings }) {
  const [value, setValue] = useState(initial.gaMeasurementId ?? '');
  const [saved, setSaved] = useState(initial.gaMeasurementId);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);

  const id = value.trim().toUpperCase();
  const valid = id === '' || GA_RE.test(id);

  async function save() {
    setStatus(null);
    try {
      const res = await api<PublicSiteSettings>('/admin/site-settings', { method: 'PUT', body: { gaMeasurementId: id || null } });
      setSaved(res.gaMeasurementId);
      setStatus({ ok: true, text: res.gaMeasurementId ? 'Đã lưu. Script GA có hiệu lực trong vòng 1 phút.' : 'Đã tắt Google Analytics.' });
    } catch (err) {
      setStatus({ ok: false, text: err instanceof ClientApiError ? err.message : 'Không lưu được' });
    }
  }

  return (
    <div className="space-y-4">
      <section className="space-y-3 rounded-xl border border-stone-200 bg-white p-5">
        <label className="block text-sm">
          <span className="mb-1 block font-medium">GA4 Measurement ID</span>
          <input
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder="G-XXXXXXXXXX"
            className={`w-64 rounded-lg border px-3 py-2 font-mono ${valid ? 'border-stone-300' : 'border-red-400'}`}
            aria-invalid={!valid}
          />
          <span className="mt-1 block text-xs text-stone-500">Lấy trong Google Analytics → Admin → Data streams → Web. Để trống để tắt.</span>
        </label>
        {!valid && <p className="text-sm text-red-600">ID phải có dạng G- và 4 đến 16 ký tự chữ in hoa hoặc số.</p>}
        {status && <p className={`text-sm ${status.ok ? 'text-emerald-700' : 'text-red-600'}`} role="status">{status.text}</p>}
        <button disabled={!valid} onClick={() => void save()} className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-50">
          Lưu
        </button>
      </section>

      <section className="rounded-xl border border-stone-200 bg-white p-5 text-sm">
        <h2 className="font-semibold">Script được chèn vào &lt;head&gt;</h2>
        {saved ? (
          <pre className="mt-2 overflow-x-auto rounded-lg bg-stone-900 p-3 text-xs text-stone-100">{`<script async src="https://www.googletagmanager.com/gtag/js?id=${saved}"></script>
<script>
  window.dataLayer = window.dataLayer || [];
  function gtag(){dataLayer.push(arguments);}
  gtag('js', new Date());
  gtag('config', '${saved}');
</script>`}</pre>
        ) : (
          <p className="mt-2 text-stone-500">Chưa bật.</p>
        )}
        <p className="mt-3 text-xs text-stone-500">
          Vì sao không cho dán script tùy ý? Ô nhập script là cửa cho XSS: ai có quyền admin (hoặc chiếm được tài khoản admin) có thể chèn mã đánh cắp
          phiên của mọi độc giả. Chỉ nhận ID rồi tự sinh script thì an toàn và vẫn đủ cho GA4.
        </p>
      </section>
    </div>
  );
}
