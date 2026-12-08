import Link from 'next/link';
import type { AdminStory } from '@doc-truyen/shared';
import { CreateStoryForm } from '@/components/admin/create-story-form';
import { apiGet } from '@/lib/api-server';

const PUBLISH_LABEL = { DRAFT: 'Nháp', SCHEDULED: 'Hẹn giờ', PUBLISHED: 'Đã đăng', HIDDEN: 'Ẩn' } as const;

export default async function AdminStoriesPage() {
  const stories = await apiGet<AdminStory[]>('/admin/stories');
  return (
    <div className="space-y-6">
      <header className="flex items-end justify-between">
        <div>
          <h1 className="text-2xl font-bold">Truyện và chương</h1>
          <p className="text-sm text-stone-500">{stories.length} truyện</p>
        </div>
      </header>
      <section className="overflow-hidden rounded-xl border border-stone-200 bg-white">
        <table className="w-full text-sm">
          <thead className="bg-stone-50 text-left text-xs uppercase tracking-wide text-stone-500">
            <tr>
              <th className="px-4 py-3">Truyện</th>
              <th className="px-4 py-3">Trạng thái</th>
              <th className="px-4 py-3 text-right">Chương</th>
              <th className="px-4 py-3 text-right">Miễn phí</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {stories.map((s) => (
              <tr key={s.id}>
                <td className="px-4 py-3">
                  <Link href={`/admin/truyen/${s.id}`} className="font-medium hover:text-brand-600">{s.title}</Link>
                  <p className="text-xs text-stone-500">{s.authorName}</p>
                </td>
                <td className="px-4 py-3">{PUBLISH_LABEL[s.publishState]}</td>
                <td className="px-4 py-3 text-right tabular-nums">{s.chapterCount}</td>
                <td className="px-4 py-3 text-right tabular-nums">{s.freeChapterCount} chương đầu</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <CreateStoryForm />
    </div>
  );
}
