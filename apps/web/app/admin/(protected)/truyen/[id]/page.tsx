import Link from 'next/link';
import type { AdminChapter, AdminStory } from '@doc-truyen/shared';
import { StorySettingsForm } from '@/components/admin/story-settings-form';
import { apiGet } from '@/lib/api-server';

const LOCK_LABEL = { AUTO: 'Tự động', FREE: 'Luôn miễn phí', LOCKED: 'Luôn khóa' } as const;
const PUBLISH_LABEL = { DRAFT: 'Nháp', SCHEDULED: 'Hẹn giờ', PUBLISHED: 'Đã đăng', HIDDEN: 'Ẩn' } as const;

export default async function AdminStoryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [story, chapters] = await Promise.all([apiGet<AdminStory>(`/admin/stories/${id}`), apiGet<AdminChapter[]>(`/admin/stories/${id}/chapters`)]);

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Link href="/admin/truyen" className="text-sm text-stone-500 hover:underline">← Danh sách truyện</Link>
          <h1 className="mt-1 text-2xl font-bold">{story.title}</h1>
          <p className="text-sm text-stone-500">{story.authorName} · {chapters.length} chương</p>
        </div>
        <div className="flex gap-2">
          <Link href={`/truyen/${story.slug}`} className="rounded-lg border border-stone-300 px-3 py-2 text-sm hover:bg-stone-100">Xem trên web</Link>
          <Link href={`/admin/truyen/${story.id}/chuong/moi`} className="rounded-lg bg-brand-600 px-3 py-2 text-sm font-semibold text-white hover:bg-brand-700">+ Thêm chương</Link>
        </div>
      </header>

      <StorySettingsForm story={story} />

      <section className="overflow-hidden rounded-xl border border-stone-200 bg-white">
        <table className="w-full text-sm">
          <thead className="bg-stone-50 text-left text-xs uppercase tracking-wide text-stone-500">
            <tr>
              <th className="px-4 py-3">#</th>
              <th className="px-4 py-3">Tiêu đề</th>
              <th className="px-4 py-3">Khóa</th>
              <th className="px-4 py-3">Trạng thái</th>
              <th className="px-4 py-3 text-right">Số chữ</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {chapters.map((c) => (
              <tr key={c.id}>
                <td className="px-4 py-2.5 tabular-nums text-stone-500">{c.number}</td>
                <td className="px-4 py-2.5">
                  <Link href={`/admin/chuong/${c.id}`} className="hover:text-brand-600">{c.title}</Link>
                </td>
                <td className="px-4 py-2.5">
                  {c.locked ? <span className="rounded bg-amber-100 px-1.5 py-0.5 text-xs text-amber-800">🔒 QC</span> : <span className="text-xs text-stone-500">Miễn phí</span>}
                  <span className="ml-2 text-xs text-stone-400">{LOCK_LABEL[c.lockMode]}</span>
                </td>
                <td className="px-4 py-2.5">{PUBLISH_LABEL[c.publishState]}</td>
                <td className="px-4 py-2.5 text-right tabular-nums">{c.wordCount.toLocaleString('vi-VN')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
