'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { AdminStory } from '@doc-truyen/shared';
import { api, ClientApiError } from '@/lib/api-client';

export function CreateStoryForm() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(f: FormData) {
    setError(null);
    try {
      const story = await api<AdminStory>('/admin/stories', {
        method: 'POST',
        body: {
          title: String(f.get('title') ?? ''),
          authorName: String(f.get('authorName') ?? ''),
          description: String(f.get('description') ?? ''),
          genres: String(f.get('genres') ?? '').split(',').map((g) => g.trim()).filter(Boolean),
          freeChapterCount: Number(f.get('freeChapterCount') ?? 20),
          status: 'ONGOING',
          publishState: f.get('publish') ? 'PUBLISHED' : 'DRAFT',
        },
      });
      router.push(`/admin/truyen/${story.id}`);
    } catch (err) {
      setError(err instanceof ClientApiError ? err.message : 'Không tạo được truyện');
    }
  }

  return (
    <form action={onSubmit} className="space-y-3 rounded-xl border border-stone-200 bg-white p-5">
      <h2 className="font-semibold">Thêm truyện mới</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <input name="title" required placeholder="Tên truyện" className="rounded-lg border border-stone-300 px-3 py-2 text-sm" />
        <input name="authorName" required placeholder="Bút danh tác giả" className="rounded-lg border border-stone-300 px-3 py-2 text-sm" />
        <input name="genres" placeholder="Thể loại, cách nhau bằng dấu phẩy" className="rounded-lg border border-stone-300 px-3 py-2 text-sm" />
        <label className="flex items-center gap-2 text-sm text-stone-600">
          Số chương miễn phí
          <input name="freeChapterCount" type="number" min={0} defaultValue={20} className="w-24 rounded-lg border border-stone-300 px-3 py-2" />
        </label>
      </div>
      <textarea name="description" rows={3} placeholder="Giới thiệu truyện" className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm" />
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="publish" defaultChecked /> Đăng công khai ngay
      </label>
      {error && <p className="text-sm text-red-600" role="alert">{error}</p>}
      <button className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700">Tạo truyện</button>
    </form>
  );
}
