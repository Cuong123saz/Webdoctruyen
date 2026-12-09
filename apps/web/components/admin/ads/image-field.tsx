'use client';

import { useRef, useState } from 'react';

const IMAGE_RE = /^(https:\/\/|\/api\/uploads\/)/;

/**
 * Ô ảnh banner: upload hoặc dán link https, xem trước, và cảnh báo khi tỉ lệ ảnh lệch khung
 * (vd ảnh vuông nhét vào khung 728×90 sẽ bị thu nhỏ, chữ trong ảnh không đọc được).
 */
export function ImageField({
  label,
  value,
  onChange,
  size,
  hint,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  /** Kích thước khung khuyến nghị, vd { w: 728, h: 90 } */
  size?: { w: number; h: number };
  hint?: string;
}) {
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  async function upload(file: File) {
    setError(null);
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch('/api/admin/uploads/ad', { method: 'POST', body: fd, credentials: 'same-origin' });
      const data = (await res.json().catch(() => ({}))) as { url?: string; message?: string };
      if (!res.ok || !data.url) throw new Error(data.message ?? 'Upload thất bại');
      setNatural(null);
      onChange(data.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload thất bại');
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  const v = value.trim();
  const valid = v === '' || IMAGE_RE.test(v);
  const ratioOff =
    natural && size ? Math.abs(natural.w / natural.h - size.w / size.h) / (size.w / size.h) > 0.15 : false;

  return (
    <div className="text-xs">
      <span className="mb-0.5 block font-medium text-stone-700">{label}</span>
      <div className="flex gap-2">
        <input
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="Bấm Upload, hoặc dán link ảnh https://…"
          className={`w-full rounded border px-2 py-1 ${valid ? 'border-stone-300' : 'border-red-400'}`}
        />
        <button type="button" disabled={uploading} onClick={() => fileRef.current?.click()} className="shrink-0 rounded border border-stone-300 bg-white px-2 py-1 disabled:opacity-50">
          {uploading ? 'Đang tải…' : 'Upload'}
        </button>
        {v && (
          <button type="button" onClick={() => onChange('')} className="shrink-0 text-stone-500 hover:text-red-600" aria-label={`Xóa ${label}`}>
            Xóa
          </button>
        )}
        <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => e.target.files?.[0] && void upload(e.target.files[0])} />
      </div>
      {size && (
        <span className="mt-0.5 block text-[11px] text-stone-500">
          Nên dùng ảnh {size.w}×{size.h} px (hoặc gấp đôi {size.w * 2}×{size.h * 2} cho màn hình nét). {hint}
        </span>
      )}
      {!valid && <p className="mt-0.5 text-[11px] text-red-600">Ảnh phải là file đã upload hoặc link bắt đầu bằng https://</p>}
      {error && <p className="mt-0.5 text-[11px] text-red-600">{error}</p>}
      {v && valid && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={v}
          alt={`Xem trước ${label}`}
          onLoad={(e) => setNatural({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
          className="mt-2 max-h-28 rounded border border-stone-200 bg-white object-contain"
        />
      )}
      {ratioOff && natural && size && (
        <p className="mt-1 rounded bg-amber-50 px-2 py-1 text-[11px] text-amber-800">
          Ảnh đang là {natural.w}×{natural.h}, khác tỉ lệ khung {size.w}×{size.h}. Ảnh sẽ bị thu nhỏ và có viền trống, chữ trong ảnh có thể khó đọc.
        </p>
      )}
    </div>
  );
}
