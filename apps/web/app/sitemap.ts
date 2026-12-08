import type { MetadataRoute } from 'next';
import type { StorySummary } from '@doc-truyen/shared';

const SITE = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000';
const API = process.env.API_INTERNAL_URL ?? 'http://localhost:4000';

export const dynamic = 'force-dynamic';

/** Sitemap cho trang chủ và trang chi tiết truyện. Sitemap theo chương thêm ở giai đoạn 2. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const res = await fetch(`${API}/stories?sort=latest&limit=50`, { cache: 'no-store' });
  const stories = res.ok ? ((await res.json()) as StorySummary[]) : [];
  return [
    { url: SITE, changeFrequency: 'hourly', priority: 1 },
    ...stories.map((s) => ({
      url: `${SITE}/truyen/${s.slug}`,
      lastModified: s.lastChapterAt ?? undefined,
      changeFrequency: 'daily' as const,
      priority: 0.8,
    })),
  ];
}
