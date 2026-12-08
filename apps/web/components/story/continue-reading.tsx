'use client';

import Link from 'next/link';
import { useSyncExternalStore } from 'react';
import { readLastChapter } from '@/lib/reading-history';

const subscribe = () => () => {};

/** Nút "Đọc tiếp" dựa trên lịch sử đọc lưu ở trình duyệt (khách chưa cần đăng nhập). */
export function ContinueReading({ slug }: { slug: string }) {
  const last = useSyncExternalStore(subscribe, () => readLastChapter(slug), () => null);
  if (!last) {
    return (
      <Link href={`/truyen/${slug}/chuong/1`} className="rounded-lg bg-brand-600 px-5 py-2.5 font-semibold text-white hover:bg-brand-700">
        Đọc từ đầu
      </Link>
    );
  }
  return (
    <Link href={`/truyen/${slug}/chuong/${last}`} className="rounded-lg bg-brand-600 px-5 py-2.5 font-semibold text-white hover:bg-brand-700">
      Đọc tiếp chương {last}
    </Link>
  );
}
