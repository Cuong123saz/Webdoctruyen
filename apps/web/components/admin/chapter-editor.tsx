'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { IMAGE_URL_PATTERN, type AdminChapterDetail, type UploadResult } from '@doc-truyen/shared';
import { IconImage } from './icons';
import { api, ClientApiError } from '@/lib/api-client';

type LockMode = AdminChapterDetail['lockMode'];
type PublishState = AdminChapterDetail['publishState'];

interface Draft {
  title: string;
  contentText: string;
  lockMode: LockMode;
  publishState: PublishState;
  /** '' = không có ảnh đầu chương */
  headerImageUrl: string;
}

const IMAGE_RE = new RegExp(IMAGE_URL_PATTERN);

function splitParagraphs(text: string): string[] {
  return text.replace(/\r\n?/g, '\n').split(/\n\s*\n/).map((p) => p.replace(/\s*\n\s*/g, ' ').trim()).filter(Boolean);
}

/**
 * Soạn chương bằng văn bản thuần: mỗi đoạn cách nhau một dòng trống.
 * Bản nháp tự lưu vào trình duyệt mỗi lần gõ để không mất khi lỡ đóng tab.
 * TipTap thay thế ô soạn này ở giai đoạn 3.
 */
export function ChapterEditor({ storyId, chapter, backHref }: { storyId: string; chapter?: AdminChapterDetail; backHref: string }) {
  const router = useRouter();
  const draftKey = `chapter-draft:${chapter?.id ?? `new:${storyId}`}`;
  const [draft, setDraft] = useState<Draft>({
    title: chapter?.title ?? '',
    contentText: chapter?.contentText ?? '',
    lockMode: chapter?.lockMode ?? 'AUTO',
    publishState: chapter?.publishState ?? 'PUBLISHED',
    headerImageUrl: chapter?.headerImageUrl ?? '',
  });
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const [restored, setRestored] = useState(false);
  const [status, setStatus] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const saved = window.localStorage.getItem(draftKey);
    if (saved) {
      try {
        // Bản nháp lưu trước khi có ảnh đầu chương thì thiếu field này
        setDraft({ headerImageUrl: '', ...(JSON.parse(saved) as Partial<Draft>) } as Draft);
        setRestored(true);
      } catch {
        window.localStorage.removeItem(draftKey);
      }
    }
  }, [draftKey]);

  const update = (patch: Partial<Draft>) =>
    setDraft((d) => {
      const next = { ...d, ...patch };
      window.localStorage.setItem(draftKey, JSON.stringify(next));
      return next;
    });

  const paragraphs = useMemo(() => splitParagraphs(draft.contentText), [draft.contentText]);
  const words = useMemo(() => paragraphs.join(' ').split(/\s+/).filter(Boolean).length, [paragraphs]);

  const imageUrl = draft.headerImageUrl.trim();
  const imageValid = imageUrl === '' || IMAGE_RE.test(imageUrl);

  async function uploadImage(file: File) {
    setStatus(null);
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch('/api/admin/uploads/chapter', { method: 'POST', body: fd, credentials: 'same-origin' });
      const data = (await res.json().catch(() => ({}))) as Partial<UploadResult> & { message?: string };
      if (!res.ok || !data.url) throw new Error(data.message ?? 'Upload thất bại');
      update({ headerImageUrl: data.url });
    } catch (err) {
      setStatus({ kind: 'error', text: err instanceof Error ? err.message : 'Upload thất bại' });
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  async function save() {
    setSaving(true);
    setStatus(null);
    try {
      const saved = await api<AdminChapterDetail>(chapter ? `/admin/chapters/${chapter.id}` : `/admin/stories/${storyId}/chapters`, {
        method: chapter ? 'PUT' : 'POST',
        body: { ...draft, headerImageUrl: imageUrl || null },
      });
      window.localStorage.removeItem(draftKey);
      setRestored(false);
      setStatus({ kind: 'ok', text: `Đã lưu chương ${saved.number}` });
      if (!chapter) router.replace(`/admin/chuong/${saved.id}`);
      router.refresh();
    } catch (err) {
      setStatus({ kind: 'error', text: err instanceof ClientApiError ? err.message : 'Không lưu được' });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link href={backHref} className="text-sm text-stone-500 hover:underline">← Danh sách chương</Link>
          <h1 className="mt-1 text-2xl font-bold">{chapter ? `Sửa chương ${chapter.number}` : 'Thêm chương mới'}</h1>
        </div>
        <div className="flex items-center gap-3">
          {status && <span className={`text-sm ${status.kind === 'ok' ? 'text-emerald-700' : 'text-red-600'}`} role="status">{status.text}</span>}
          <button type="button" onClick={() => void save()} disabled={saving || uploading || !imageValid || !draft.title.trim() || paragraphs.length === 0} className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-50">
            {saving ? 'Đang lưu…' : 'Lưu chương'}
          </button>
        </div>
      </header>

      {restored && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          Đã khôi phục bản nháp chưa lưu từ trình duyệt.{' '}
          <button type="button" className="underline" onClick={() => { window.localStorage.removeItem(draftKey); window.location.reload(); }}>Bỏ bản nháp</button>
        </p>
      )}

      <div className="grid gap-3 rounded-xl border border-stone-200 bg-white p-4 text-sm sm:grid-cols-[1fr_auto_auto]">
        <input value={draft.title} onChange={(e) => update({ title: e.target.value })} placeholder="Tiêu đề chương" className="rounded-lg border border-stone-300 px-3 py-2 text-base font-medium" aria-label="Tiêu đề chương" />
        <select value={draft.lockMode} onChange={(e) => update({ lockMode: e.target.value as LockMode })} className="rounded-lg border border-stone-300 bg-white px-3 py-2" aria-label="Chế độ khóa">
          <option value="AUTO">Khóa: tự động theo truyện</option>
          <option value="FREE">Luôn miễn phí</option>
          <option value="LOCKED">Luôn khóa (cần QC)</option>
        </select>
        <select value={draft.publishState} onChange={(e) => update({ publishState: e.target.value as PublishState })} className="rounded-lg border border-stone-300 bg-white px-3 py-2" aria-label="Trạng thái đăng">
          <option value="PUBLISHED">Đăng ngay</option>
          <option value="DRAFT">Lưu nháp</option>
          <option value="HIDDEN">Ẩn</option>
        </select>
      </div>

      <section className="rounded-xl border border-stone-200 bg-white p-4 text-sm">
        <div className="mb-3 flex items-center justify-between gap-3">
          <div>
            <h2 className="font-semibold">Ảnh đầu chương</h2>
            <p className="text-xs text-stone-500">Hiện phía trên tiêu đề ở trang đọc, kể cả khi chương bị khóa. JPG, PNG, WebP.</p>
          </div>
          {imageUrl && (
            <button type="button" onClick={() => update({ headerImageUrl: '' })} className="rounded-lg px-3 py-1.5 text-xs text-red-700 hover:bg-red-50">
              Gỡ ảnh
            </button>
          )}
        </div>
        <div className="grid gap-4 sm:grid-cols-[240px_1fr]">
          {imageUrl && imageValid ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={imageUrl} alt="Ảnh đầu chương" className="aspect-video w-full rounded-lg object-cover ring-1 ring-stone-200" />
          ) : (
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              disabled={uploading}
              className="grid aspect-video w-full place-items-center rounded-lg border-2 border-dashed border-stone-300 text-stone-500 hover:border-brand-500 hover:text-brand-600"
            >
              <span className="flex flex-col items-center gap-1 text-xs">
                <IconImage className="h-6 w-6" />
                {uploading ? 'Đang tải lên…' : 'Chọn ảnh để tải lên'}
              </span>
            </button>
          )}
          <div className="space-y-2">
            <button type="button" onClick={() => fileRef.current?.click()} disabled={uploading} className="rounded-lg border border-stone-300 px-3 py-2 hover:bg-stone-50 disabled:opacity-50">
              {uploading ? 'Đang tải lên…' : imageUrl ? 'Đổi ảnh khác' : 'Tải ảnh lên'}
            </button>
            <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => e.target.files?.[0] && void uploadImage(e.target.files[0])} />
            <label className="block">
              <span className="mb-1 block text-xs text-stone-500">hoặc dán URL ảnh (https://...)</span>
              <input
                value={draft.headerImageUrl}
                onChange={(e) => update({ headerImageUrl: e.target.value })}
                placeholder="https://..."
                className={`w-full rounded-lg border px-3 py-2 ${imageValid ? 'border-stone-300' : 'border-red-400'}`}
                aria-invalid={!imageValid}
              />
            </label>
            {!imageValid && <p className="text-xs text-red-600">URL phải bắt đầu bằng http:// hoặc https://</p>}
          </div>
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <label className="flex flex-col">
          <span className="mb-1 flex justify-between text-xs text-stone-500">
            <span>Nội dung (cách đoạn bằng một dòng trống)</span>
            <span className="tabular-nums">{paragraphs.length} đoạn · {words.toLocaleString('vi-VN')} chữ</span>
          </span>
          <textarea value={draft.contentText} onChange={(e) => update({ contentText: e.target.value })} rows={24} className="min-h-[480px] flex-1 rounded-xl border border-stone-300 bg-white p-4 font-serif text-[15px] leading-relaxed" />
        </label>
        <div className="flex flex-col">
          <span className="mb-1 text-xs text-stone-500">Xem trước như trên trang đọc</span>
          <div className="reader reader-content min-h-[480px] flex-1 overflow-auto rounded-xl border border-stone-200 p-6" data-theme="sepia" style={{ fontFamily: 'var(--font-literata), Georgia, serif', fontSize: 17, lineHeight: 1.8 }}>
            {imageUrl && imageValid && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={imageUrl} alt="" className="mb-4 max-h-64 w-full rounded-lg object-cover" />
            )}
            <h2 className="mb-4 text-center text-xl font-bold">{draft.title || 'Tiêu đề chương'}</h2>
            {paragraphs.length === 0 ? <p className="opacity-50">Chưa có nội dung.</p> : paragraphs.map((p, i) => <p key={i}>{p}</p>)}
          </div>
        </div>
      </div>
    </div>
  );
}
