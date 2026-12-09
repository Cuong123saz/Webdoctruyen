import Script from 'next/script';
import { GA_MEASUREMENT_ID_PATTERN, type PublicSiteSettings } from '@doc-truyen/shared';

const API = process.env.API_INTERNAL_URL ?? 'http://localhost:4000';
const GA_RE = new RegExp(GA_MEASUREMENT_ID_PATTERN);

async function loadGaId(): Promise<string | null> {
  try {
    const res = await fetch(`${API}/site-settings`, { next: { revalidate: 60 } });
    if (!res.ok) return null;
    const { gaMeasurementId } = (await res.json()) as PublicSiteSettings;
    // Kiểm tra lại ở web: ID được nội suy vào script nên không tin dữ liệu chưa validate.
    return gaMeasurementId && GA_RE.test(gaMeasurementId) ? gaMeasurementId : null;
  } catch {
    return null; // API lỗi thì bỏ GA, không làm sập trang
  }
}

/** Chèn gtag.js khi admin đã nhập Measurement ID. Không chèn ở trang quản trị. */
export async function Analytics() {
  const id = await loadGaId();
  if (!id) return null;
  return (
    <>
      <Script src={`https://www.googletagmanager.com/gtag/js?id=${id}`} strategy="afterInteractive" />
      <Script id="ga-init" strategy="afterInteractive">
        {`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}
if(!location.pathname.startsWith('/admin')){gtag('js',new Date());gtag('config','${id}');}`}
      </Script>
    </>
  );
}
