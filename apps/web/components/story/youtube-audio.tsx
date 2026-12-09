'use client';

import { useState } from 'react';
import { youtubeVideoId } from '@doc-truyen/shared';

/**
 * Trình nghe audio từ YouTube. Chỉ tải iframe khi người đọc bấm nghe:
 * không kéo script YouTube (~1 MB, cookie bên thứ ba) vào mọi lượt đọc.
 * Dùng youtube-nocookie và dựng URL từ video id đã validate, không nhúng URL người dùng nhập.
 */
export function YoutubeAudio({ url, className = '' }: { url: string | null; className?: string }) {
  const [open, setOpen] = useState(false);
  const id = youtubeVideoId(url);
  if (!id) return null;
  return (
    <div className={`rounded-xl border border-current/10 bg-black/[0.03] p-3 text-sm ${className}`}>
      {open ? (
        <iframe
          src={`https://www.youtube-nocookie.com/embed/${id}?autoplay=1`}
          title="Audio truyện"
          allow="autoplay; encrypted-media"
          className="aspect-video w-full rounded-lg"
        />
      ) : (
        <button type="button" onClick={() => setOpen(true)} className="flex w-full items-center gap-2 text-left font-medium">
          <span className="grid h-8 w-8 place-items-center rounded-full bg-red-600 text-white">▶</span>
          Nghe bản audio của truyện
          <span className="ml-auto text-xs opacity-60">YouTube</span>
        </button>
      )}
    </div>
  );
}
