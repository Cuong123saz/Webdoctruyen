import Link from 'next/link';
import { can, type AdminChapter, type AdminStory } from '@doc-truyen/shared';
import { ChapterListManager } from '@/components/admin/chapter-list-manager';
import { StorySettingsForm } from '@/components/admin/story-settings-form';
import { getMe } from '@/lib/admin-session';
import { apiGet } from '@/lib/api-server';

export default async function AdminStoryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [me, story, chapters] = await Promise.all([getMe(), apiGet<AdminStory>(`/admin/stories/${id}`), apiGet<AdminChapter[]>(`/admin/stories/${id}/chapters`)]);

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Link href="/admin/truyen" className="text-sm text-stone-500 hover:underline">← Danh sách truyện</Link>
          <h1 className="mt-1 text-2xl font-bold">{story.title}</h1>
          <p className="text-sm text-stone-500">{story.authorName} · {chapters.length} chương</p>
          {story.sourceUrl && <p className="text-xs text-stone-400">Clone từ: {story.sourceUrl}</p>}
        </div>
        <div className="flex gap-2">
          <Link href={`/truyen/${story.slug}`} className="rounded-lg border border-stone-300 px-3 py-2 text-sm hover:bg-stone-100">Xem trên web</Link>
          <Link href={`/admin/truyen/${story.id}/chuong/nhap-nhieu`} className="rounded-lg border border-stone-300 px-3 py-2 text-sm hover:bg-stone-100">Nhập nhiều chương</Link>
          <Link href={`/admin/truyen/${story.id}/chuong/moi`} className="rounded-lg bg-brand-600 px-3 py-2 text-sm font-semibold text-white hover:bg-brand-700">+ Thêm chương</Link>
        </div>
      </header>

      <StorySettingsForm story={story} />

      <ChapterListManager key={chapters.map((c) => c.id).join()} storyId={story.id} initial={chapters} canDelete={can(me?.role, 'chapters:delete')} />
    </div>
  );
}
