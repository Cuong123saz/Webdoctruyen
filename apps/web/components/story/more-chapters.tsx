'use client';

import Link from 'next/link';
import { useState } from 'react';
import type { StoryToc } from '@doc-truyen/shared';

type Item = StoryToc['chapters'][number];

/** Trang truyện chỉ render 100 chương đầu; phần còn lại tải theo con trỏ khi người đọc bấm. */
export function MoreChapters({ slug, initialCursor }: { slug: string; initialCursor: number | null }) {
  const [items, setItems] = useState<Item[]>([]);
  const [cursor, setCursor] = useState(initialCursor);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);

  if (cursor === null && items.length === 0) return null;

  async function load() {
    if (cursor === null) return;
    setLoading(true);
    setError(false);
    try {
      const res = await fetch(`/api/stories/${encodeURIComponent(slug)}/chapters?after=${cursor}&limit=200`);
      if (!res.ok) throw new Error(String(res.status));
      const page = (await res.json()) as StoryToc;
      setItems((prev) => [...prev, ...page.chapters]);
      setCursor(page.nextCursor);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      {items.map((c) => (
        <li key={c.number} className="border-b border-stone-100">
          <Link href={`/truyen/${slug}/chuong/${c.number}`} className="flex items-center gap-2 py-2.5 text-sm hover:text-brand-600">
            <span className="w-20 shrink-0 text-stone-500">Chương {c.number}</span>
            <span className="flex-1 truncate">{c.title}</span>
            {c.locked && <span className="shrink-0 rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-medium text-amber-800">🔒 QC</span>}
          </Link>
        </li>
      ))}
      {cursor !== null && (
        <li className="pt-3 text-center sm:col-span-2">
          <button onClick={() => void load()} disabled={loading} className="rounded-lg border border-stone-300 px-4 py-2 text-sm hover:bg-stone-100 disabled:opacity-60">
            {loading ? 'Đang tải…' : error ? 'Lỗi, bấm để thử lại' : 'Xem thêm chương'}
          </button>
        </li>
      )}
    </>
  );
}
