'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { AdminStory } from '@doc-truyen/shared';
import { api, ClientApiError } from '@/lib/api-client';

export function StorySettingsForm({ story }: { story: AdminStory }) {
  const router = useRouter();
  const [status, setStatus] = useState<string | null>(null);

  async function onSubmit(f: FormData) {
    setStatus(null);
    try {
      await api(`/admin/stories/${story.id}`, {
        method: 'PATCH',
        body: {
          freeChapterCount: Number(f.get('freeChapterCount')),
          publishState: String(f.get('publishState')),
          status: String(f.get('status')),
        },
      });
      setStatus('Đã lưu');
      router.refresh();
    } catch (err) {
      setStatus(err instanceof ClientApiError ? err.message : 'Không lưu được');
    }
  }

  return (
    <form action={onSubmit} className="flex flex-wrap items-end gap-4 rounded-xl border border-stone-200 bg-white p-4 text-sm">
      <label className="space-y-1">
        <span className="block text-xs text-stone-500">Số chương đầu miễn phí</span>
        <input name="freeChapterCount" type="number" min={0} defaultValue={story.freeChapterCount} className="w-28 rounded-lg border border-stone-300 px-3 py-2" />
      </label>
      <label className="space-y-1">
        <span className="block text-xs text-stone-500">Tiến độ</span>
        <select name="status" defaultValue={story.status} className="rounded-lg border border-stone-300 bg-white px-3 py-2">
          <option value="ONGOING">Đang ra</option>
          <option value="COMPLETED">Hoàn thành</option>
          <option value="PAUSED">Tạm dừng</option>
        </select>
      </label>
      <label className="space-y-1">
        <span className="block text-xs text-stone-500">Hiển thị</span>
        <select name="publishState" defaultValue={story.publishState} className="rounded-lg border border-stone-300 bg-white px-3 py-2">
          <option value="PUBLISHED">Đã đăng</option>
          <option value="DRAFT">Nháp</option>
          <option value="HIDDEN">Ẩn</option>
        </select>
      </label>
      <button className="rounded-lg bg-stone-900 px-4 py-2 font-medium text-white hover:bg-stone-700">Lưu cài đặt</button>
      {status && <span className="text-stone-600">{status}</span>}
    </form>
  );
}
