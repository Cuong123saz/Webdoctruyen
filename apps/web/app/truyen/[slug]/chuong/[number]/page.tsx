import type { Metadata } from 'next';
import { notFound, permanentRedirect } from 'next/navigation';
import type { ChapterView, PublicAdSlot } from '@doc-truyen/shared';
import { ChapterReader } from '@/components/reader/chapter-reader';
import { apiGet } from '@/lib/api-server';

type Props = { params: Promise<{ slug: string; number: string }> };

async function load(params: Props['params']) {
  const { slug, number } = await params;
  const n = Number(number);
  if (!Number.isInteger(n) || n < 1) notFound();
  const [chapter, slots] = await Promise.all([
    apiGet<ChapterView>(`/stories/${encodeURIComponent(slug)}/chapters/${n}`),
    apiGet<PublicAdSlot[]>('/ads/slots'),
  ]);
  return { chapter, slots };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { chapter } = await load(params);
  return {
    title: `Chương ${chapter.number}: ${chapter.title} - ${chapter.storyTitle}`,
    alternates: { canonical: `/truyen/${chapter.storySlug}/chuong/${chapter.number}` },
  };
}

export default async function ChapterPage({ params }: Props) {
  const { chapter, slots } = await load(params);
  // Vào bằng slug phụ: chuyển 301 về slug chính để Google chỉ index một địa chỉ.
  if ((await params).slug !== chapter.storySlug) permanentRedirect(`/truyen/${chapter.storySlug}/chuong/${chapter.number}`);
  return <ChapterReader key={`${chapter.storySlug}:${chapter.number}`} initial={chapter} slots={slots} />;
}
