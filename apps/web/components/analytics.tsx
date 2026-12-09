import Script from 'next/script';
import { loadSiteSettings } from '@/lib/site-settings';

/** Chèn gtag.js khi admin đã nhập Measurement ID. Không chèn ở trang quản trị. */
export async function Analytics() {
  const { gaMeasurementId: id } = await loadSiteSettings();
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
