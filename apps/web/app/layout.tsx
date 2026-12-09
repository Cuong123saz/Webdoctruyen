import type { Metadata } from 'next';
import Link from 'next/link';
import { Be_Vietnam_Pro, Literata } from 'next/font/google';
import { AdsenseScript } from '@/components/adsense-script';
import { Analytics } from '@/components/analytics';
import { RewardedHost } from '@/components/rewarded-host';
import './globals.css';

const sans = Be_Vietnam_Pro({ subsets: ['vietnamese', 'latin'], weight: ['400', '500', '600', '700'], variable: '--font-be' });
const serif = Literata({ subsets: ['vietnamese', 'latin'], variable: '--font-literata' });

export const metadata: Metadata = {
  title: { default: 'Đọc Truyện', template: '%s · Đọc Truyện' },
  description: 'Đọc truyện chữ online, cập nhật chương mới mỗi ngày.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi" className={`${sans.variable} ${serif.variable}`}>
      <body className="min-h-screen" style={{ fontFamily: 'var(--font-be), system-ui, sans-serif' }}>
        <header className="border-b border-stone-200 bg-white">
          <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4">
            <Link href="/" className="flex items-center gap-2 whitespace-nowrap text-lg font-bold tracking-tight text-stone-900">
              <span className="grid h-8 w-8 place-items-center rounded-lg bg-brand-600 text-white">Đ</span>
              Đọc Truyện
            </Link>
            <nav className="flex items-center gap-5 text-sm text-stone-600">
              <Link href="/" className="hidden hover:text-stone-900 sm:inline">Trang chủ</Link>
              <Link href="/#xep-hang" className="hidden hover:text-stone-900 sm:inline">Xếp hạng</Link>
              <Link href="/admin" className="whitespace-nowrap rounded-md border border-stone-300 px-3 py-1.5 hover:bg-stone-100">Quản trị</Link>
            </nav>
          </div>
        </header>
        {children}
        <RewardedHost />
        <Analytics />
        <AdsenseScript />
      </body>
    </html>
  );
}
