'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { AdminChapter } from '@doc-truyen/shared';
import { api, ClientApiError } from '@/lib/api-client';

const LOCK_LABEL = { AUTO: 'Tự động', FREE: 'Luôn miễn phí', LOCKED: 'Luôn khóa' } as const;
const PUBLISH_LABEL = { DRAFT: 'Nháp', SCHEDULED: 'Hẹn giờ', PUBLISHED: 'Đã đăng', HIDDEN: 'Ẩn' } as const;

export function ChapterListManager({ storyId, initial, canDelete }: { storyId: string; initial: AdminChapter[]; canDelete: boolean }) {
  const router = useRouter();
  const [order, setOrder] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const dirty = order.some((c, i) => c.id !== initial[i]?.id);

  function moveTo(from: number, to: number) {
    if (from === to || to < 0 || to >= order.length) return;
    const next = [...order];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item!);
    setOrder(next);
  }
  const move = (i: number, delta: -1 | 1) => moveTo(i, i + delta);

  async function run(fn: () => Promise<unknown>, fallback: string) {
    setError(null);
    setBusy(true);
    try {
      await fn();
      router.refresh();
    } catch (err) {
      setError(err instanceof ClientApiError ? err.message : fallback);
    } finally {
      setBusy(false);
    }
  }

  const saveOrder = () =>
    run(() => api(`/admin/stories/${storyId}/chapters/order`, { method: 'PUT', body: { chapterIds: order.map((c) => c.id) } }), 'Không lưu được thứ tự');

  const remove = (c: AdminChapter) => {
    if (!window.confirm(`Xóa chương ${c.number}: "${c.title}"? Các chương sau sẽ dồn số lên.`)) return;
    void run(async () => {
      await api(`/admin/chapters/${c.id}`, { method: 'DELETE' });
      setOrder((list) => list.filter((x) => x.id !== c.id));
    }, 'Không xóa được chương');
  };

  return (
    <section className="overflow-hidden rounded-xl border border-stone-200 bg-white">
      {(dirty || error) && (
        <div className="flex items-center justify-between gap-3 border-b border-stone-100 bg-amber-50 px-4 py-2 text-sm">
          {error ? <span className="text-red-700" role="alert">{error}</span> : <span className="text-amber-900">Thứ tự đã thay đổi, chưa lưu.</span>}
          {dirty && (
            <span className="flex gap-2">
              <button onClick={() => setOrder(initial)} className="rounded-lg border border-stone-300 px-3 py-1 text-xs hover:bg-white">Hoàn tác</button>
              <button disabled={busy} onClick={() => void saveOrder()} className="rounded-lg bg-brand-600 px-3 py-1 text-xs font-semibold text-white disabled:opacity-60">
                Lưu thứ tự
              </button>
            </span>
          )}
        </div>
      )}
      <table className="w-full text-sm">
        <thead className="bg-stone-50 text-left text-xs uppercase tracking-wide text-stone-500">
          <tr>
            <th className="w-8 px-2 py-3" aria-label="Kéo để sắp xếp" />
            <th className="px-2 py-3">#</th>
            <th className="px-2 py-3">Ảnh</th>
            <th className="px-4 py-3">Tiêu đề</th>
            <th className="px-4 py-3">Khóa</th>
            <th className="px-4 py-3">Trạng thái</th>
            <th className="px-4 py-3 text-right">Số chữ</th>
            <th className="px-4 py-3 text-right">Lượt xem</th>
            <th className="px-4 py-3 text-right">Thao tác</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-stone-100">
          {order.map((c, i) => (
            <tr
              key={c.id}
              draggable={!busy}
              onDragStart={(e) => {
                setDragIndex(i);
                e.dataTransfer.effectAllowed = 'move';
              }}
              onDragOver={(e) => {
                e.preventDefault();
                if (dragIndex !== null && dragIndex !== i) {
                  moveTo(dragIndex, i);
                  setDragIndex(i);
                }
              }}
              onDragEnd={() => setDragIndex(null)}
              className={dragIndex === i ? 'bg-brand-50 opacity-70' : ''}
            >
              <td className="cursor-grab px-2 py-2.5 text-center text-stone-400 active:cursor-grabbing" title="Kéo để sắp xếp">⠿</td>
              <td className="px-2 py-2.5 tabular-nums">
                <span className={c.number !== i + 1 ? 'font-semibold text-amber-700' : 'text-stone-500'}>{String(i + 1).padStart(2, '0')}</span>
              </td>
              <td className="px-2 py-2.5">
                <Link href={`/admin/chuong/${c.id}`} title={c.headerImageUrl ? 'Đổi ảnh đầu chương' : 'Thêm ảnh đầu chương'}>
                  {c.headerImageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={c.headerImageUrl} alt="" loading="lazy" className="h-9 w-14 rounded-md object-cover ring-1 ring-stone-200" />
                  ) : (
                    <span className="grid h-9 w-14 place-items-center rounded-md border border-dashed border-stone-300 text-xs text-stone-400">+ ảnh</span>
                  )}
                </Link>
              </td>
              <td className="px-4 py-2.5">
                <Link href={`/admin/chuong/${c.id}`} className="hover:text-brand-600">{c.title}</Link>
              </td>
              <td className="px-4 py-2.5">
                {c.locked ? <span className="rounded bg-amber-100 px-1.5 py-0.5 text-xs text-amber-800">🔒 QC</span> : <span className="text-xs text-stone-500">Miễn phí</span>}
                <span className="ml-2 text-xs text-stone-400">{LOCK_LABEL[c.lockMode]}</span>
              </td>
              <td className="px-4 py-2.5">{PUBLISH_LABEL[c.publishState]}</td>
              <td className="px-4 py-2.5 text-right tabular-nums">{c.wordCount.toLocaleString('vi-VN')}</td>
              <td className="px-4 py-2.5 text-right tabular-nums text-stone-500">👁 {c.viewCount.toLocaleString('vi-VN')}</td>
              <td className="whitespace-nowrap px-4 py-2.5 text-right">
                <button aria-label="Lên" disabled={i === 0 || busy} onClick={() => move(i, -1)} className="rounded px-1.5 text-stone-500 hover:bg-stone-100 disabled:opacity-30">↑</button>
                <button aria-label="Xuống" disabled={i === order.length - 1 || busy} onClick={() => move(i, 1)} className="rounded px-1.5 text-stone-500 hover:bg-stone-100 disabled:opacity-30">↓</button>
                {canDelete && (
                  <button disabled={busy || dirty} onClick={() => remove(c)} className="ml-2 rounded px-2 py-0.5 text-xs text-red-700 hover:bg-red-50 disabled:opacity-30">
                    Xóa
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
