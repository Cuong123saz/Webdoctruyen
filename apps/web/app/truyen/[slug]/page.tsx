import type { Metadata } from 'next';
import Link from 'next/link';
import { permanentRedirect, redirect } from 'next/navigation';
import { MoreChapters } from '@/components/story/more-chapters';
import { YoutubeAudio } from '@/components/story/youtube-audio';
import type { StoryDetail } from '@doc-truyen/shared';
import { ContinueReading } from '@/components/story/continue-reading';
import { StoryCover } from '@/components/story/cover';
import { apiGet } from '@/lib/api-server';
import { formatNumber, STATUS_LABEL, timeAgo } from '@/lib/format';

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const story = await apiGet<StoryDetail>(`/stories/${encodeURIComponent(slug)}`);
  const title = story.seoTitle ?? story.title;
  const description = story.seoDescription ?? story.description.slice(0, 160);
  return {
    // absolute: tiêu đề SEO admin nhập là tiêu đề cuối cùng, không gắn thêm hậu tố site
    title: story.seoTitle ? { absolute: story.seoTitle } : story.title,
    description,
    alternates: { canonical: `/truyen/${story.slug}` },
    openGraph: { title, description, type: 'book', ...(story.coverUrl && { images: [story.coverUrl] }) },
  };
}

export default async function StoryPage({ params }: Props) {
  const { slug } = await params;
  const story = await apiGet<StoryDetail>(`/stories/${encodeURIComponent(slug)}`);
  if (slug !== story.slug) permanentRedirect(`/truyen/${story.slug}`);
  const first = story.chapters[0];
  if (story.skipIntro && first) redirect(`/truyen/${story.slug}/chuong/${first.number}`);
  // Đếm theo luật khóa thay vì đếm trong danh sách: danh sách chỉ là trang đầu.
  const lockedCount = Math.max(0, story.chapterCount - story.freeChapterCount);
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Book',
    name: story.title,
    author: { '@type': 'Person', name: story.authorName },
    genre: story.genres,
    description: story.description,
  };

  return (
    <main className="mx-auto max-w-5xl px-4 py-8">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />
      <nav className="mb-4 text-sm text-stone-500">
        <Link href="/" className="hover:text-stone-800">Trang chủ</Link> / <span className="text-stone-800">{story.title}</span>
      </nav>

      <section className="grid gap-8 rounded-2xl border border-stone-200 bg-white p-6 md:grid-cols-[200px_1fr]">
        <StoryCover title={story.title} slug={story.slug} coverUrl={story.coverUrl} />
        <div>
          <h1 className="font-[family-name:var(--font-literata)] text-3xl font-bold">{story.title}</h1>
          <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
            <dt className="text-stone-500">Tác giả</dt>
            <dd className="font-medium">{story.authorName}</dd>
            <dt className="text-stone-500">Thể loại</dt>
            <dd className="flex flex-wrap gap-1.5">
              {story.genres.map((g) => (
                <span key={g} className="rounded-full bg-stone-100 px-2 py-0.5 text-xs">{g}</span>
              ))}
            </dd>
            <dt className="text-stone-500">Trạng thái</dt>
            <dd>{STATUS_LABEL[story.status]}</dd>
            <dt className="text-stone-500">Số chương</dt>
            <dd>{story.chapterCount} chương · cập nhật {timeAgo(story.lastChapterAt)}</dd>
            <dt className="text-stone-500">Lượt đọc</dt>
            <dd>{formatNumber(story.viewCount)}</dd>
          </dl>
          <p className="mt-4 whitespace-pre-line leading-relaxed text-stone-700">{story.description}</p>
          <YoutubeAudio url={story.youtubeAudioUrl} className="mt-4 max-w-md" />
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <ContinueReading slug={story.slug} />
            {lockedCount > 0 && (
              <span className="text-sm text-stone-500">
                {story.freeChapterCount} chương đầu miễn phí · {lockedCount} chương mở khóa bằng quảng cáo
              </span>
            )}
          </div>
        </div>
      </section>

      <section className="mt-8" id="danh-sach">
        <h2 className="mb-3 text-xl font-bold">Danh sách chương</h2>
        <ol className="grid gap-x-6 rounded-2xl border border-stone-200 bg-white p-4 sm:grid-cols-2">
          {story.chapters.map((c) => (
            <li key={c.number} className="border-b border-stone-100 last:border-0 sm:[&:nth-last-child(2)]:border-0">
              <Link href={`/truyen/${story.slug}/chuong/${c.number}`} className="flex items-center gap-2 py-2.5 text-sm hover:text-brand-600">
                <span className="w-20 shrink-0 text-stone-500">Chương {c.number}</span>
                <span className="flex-1 truncate">{c.title}</span>
                {c.locked && (
                  <span title="Mở khóa bằng quảng cáo" className="shrink-0 rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-medium text-amber-800">
                    🔒 QC
                  </span>
                )}
              </Link>
            </li>
          ))}
          <MoreChapters slug={story.slug} initialCursor={story.chaptersNextCursor} />
        </ol>
      </section>
    </main>
  );
}
