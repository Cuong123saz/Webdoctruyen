import Script from 'next/script';
import { loadSiteSettings } from '@/lib/site-settings';

/**
 * Nạp adsbygoogle.js một lần cho cả site khi admin đã nhập mã nhà xuất bản (ca-pub-...).
 * Google cần thấy script này trên trang để duyệt site. Các ô <ins class="adsbygoogle"> do <AdSlot> vẽ.
 */
export async function AdsenseScript() {
  const { adsenseClientId: client } = await loadSiteSettings();
  if (!client) return null;
  return (
    <Script
      id="adsense"
      src={`https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${client}`}
      strategy="afterInteractive"
      crossOrigin="anonymous"
    />
  );
}
