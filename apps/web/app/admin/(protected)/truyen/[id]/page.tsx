import Link from 'next/link';
import { can, type AdminChapter, type AdminStoryDetail } from '@doc-truyen/shared';
import { ChapterListManager } from '@/components/admin/chapter-list-manager';
import { StoryEditor } from '@/components/admin/story-editor';
import { getMe } from '@/lib/admin-session';
import { apiGet } from '@/lib/api-server';
import { formatNumber } from '@/lib/format';

const SITE = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000';

export default async function AdminStoryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [me, story, chapters] = await Promise.all([
    getMe(),
    apiGet<AdminStoryDetail>(`/admin/stories/${id}`),
    apiGet<AdminChapter[]>(`/admin/stories/${id}/chapters`),
  ]);

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Link href="/admin/truyen" className="text-sm text-stone-500 hover:underline">← Danh sách truyện</Link>
          <p className="mt-1 text-sm text-stone-500">
            {chapters.length} chương · {formatNumber(story.viewCount)} lượt đọc
            {story.sourceUrl && <span className="ml-2 text-xs text-stone-400">Clone từ: {story.sourceUrl}</span>}
          </p>
        </div>
        <Link href={`/truyen/${story.slug}`} target="_blank" className="rounded-lg border border-stone-300 px-3 py-2 text-sm hover:bg-stone-100">Xem trên web ↗</Link>
      </header>

      {story.deletedAt && (
        <p className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          Truyện đang trong thùng rác nên không hiện trên web. Khôi phục ở tab Thùng rác của danh sách truyện.
        </p>
      )}

      <StoryEditor story={story} canPublish={can(me?.role, 'stories:publish')} siteUrl={SITE} />

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">
            Chương <span className="text-sm font-normal text-stone-500">({chapters.length})</span>
          </h2>
          <div className="flex gap-2">
            <Link href={`/admin/truyen/${story.id}/chuong/nhap-nhieu`} className="rounded-lg border border-stone-300 px-3 py-2 text-sm hover:bg-stone-100">Nhập nhiều chương</Link>
            <Link href={`/admin/truyen/${story.id}/chuong/moi`} className="rounded-lg bg-brand-600 px-3 py-2 text-sm font-semibold text-white hover:bg-brand-700">+ Thêm chương</Link>
          </div>
        </div>
        <ChapterListManager key={chapters.map((c) => c.id).join()} storyId={story.id} initial={chapters} canDelete={can(me?.role, 'chapters:delete')} />
      </section>
    </div>
  );
}
