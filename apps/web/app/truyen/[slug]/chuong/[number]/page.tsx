import type { Metadata } from 'next';
import { notFound, permanentRedirect } from 'next/navigation';
import type { ChapterView, PublicAdSlot } from '@doc-truyen/shared';
import { ChapterReader } from '@/components/reader/chapter-reader';
import Script from 'next/script';
import { AD_PROVIDER_NAME, pickCampaign } from '@/lib/ads';
import { apiGet } from '@/lib/api-server';
import { loadSiteSettings } from '@/lib/site-settings';

type Props = { params: Promise<{ slug: string; number: string }> };

async function load(params: Props['params']) {
  const { slug, number } = await params;
  const n = Number(number);
  if (!Number.isInteger(n) || n < 1) notFound();
  const [chapter, slots, settings] = await Promise.all([
    apiGet<ChapterView>(`/stories/${encodeURIComponent(slug)}/chapters/${n}`),
    apiGet<PublicAdSlot[]>('/ads/slots'),
    loadSiteSettings(),
  ]);
  // Mỗi lượt tải trang chọn 1 chiến dịch cho mỗi vị trí: xoay vòng giữa các nhà tài trợ.
  const rotated = slots.map((s) => {
    const pick = pickCampaign(s.campaigns);
    return { ...s, campaigns: pick ? [pick] : [] };
  });
  return { chapter, slots: rotated, adsenseClient: settings.adsenseClientId };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { chapter } = await load(params);
  return {
    title: `Chương ${chapter.number}: ${chapter.title} - ${chapter.storyTitle}`,
    alternates: { canonical: `/truyen/${chapter.storySlug}/chuong/${chapter.number}` },
  };
}

export default async function ChapterPage({ params }: Props) {
  const { chapter, slots, adsenseClient } = await load(params);
  // Vào bằng slug phụ: chuyển 301 về slug chính để Google chỉ index một địa chỉ.
  if ((await params).slug !== chapter.storySlug) permanentRedirect(`/truyen/${chapter.storySlug}/chuong/${chapter.number}`);
  return (
    <>
      {/* Quảng cáo có thưởng thật (mở khóa chương) chạy qua Google Publisher Tag. */}
      {AD_PROVIDER_NAME === 'gpt' && <Script id="gpt" src="https://securepagead2.googlesyndication.com/tag/js/gpt.js" strategy="afterInteractive" />}
      <ChapterReader key={`${chapter.storySlug}:${chapter.number}`} initial={chapter} slots={slots} adsenseClient={adsenseClient} />
    </>
  );
}
