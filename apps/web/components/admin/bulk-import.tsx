'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import type { BulkChaptersResult } from '@doc-truyen/shared';
import { api, ClientApiError } from '@/lib/api-client';
import { splitChapters } from '@/lib/split-chapters';

const SAMPLE = `Chương 1: Mở đầu
Đoạn thứ nhất.

Đoạn thứ hai.

Chương 2: Gặp gỡ
Nội dung chương hai...`;

export function BulkImport({ storyId, storyTitle }: { storyId: string; storyTitle: string }) {
  const router = useRouter();
  const [text, setText] = useState('');
  const [publish, setPublish] = useState(false);
  const [result, setResult] = useState<BulkChaptersResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const parsed = useMemo(() => splitChapters(text), [text]);

  async function submit() {
    setError(null);
    setSaving(true);
    try {
      const res = await api<BulkChaptersResult>(`/admin/stories/${storyId}/chapters/bulk`, {
        method: 'POST',
        body: { chapters: parsed, publishState: publish ? 'PUBLISHED' : 'DRAFT', skipDuplicates: true },
      });
      setResult(res);
      setText('');
      router.refresh();
    } catch (err) {
      setError(err instanceof ClientApiError ? err.message : 'Không nhập được');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      <header>
        <Link href={`/admin/truyen/${storyId}`} className="text-sm text-stone-500 hover:underline">← {storyTitle}</Link>
        <h1 className="mt-1 text-2xl font-bold">Nhập nhiều chương</h1>
        <p className="text-sm text-stone-500">Dán toàn bộ văn bản. Mỗi chương bắt đầu bằng một dòng “Chương N: Tên chương”. Chương được thêm nối tiếp sau chương cuối.</p>
      </header>
      <div className="grid gap-4 lg:grid-cols-[1fr_280px]">
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={22}
          placeholder={SAMPLE}
          className="w-full rounded-xl border border-stone-300 p-4 font-mono text-sm"
        />
        <aside className="space-y-3 rounded-xl border border-stone-200 bg-white p-4 text-sm">
          <p className="font-semibold">Nhận diện được {parsed.length} chương</p>
          <ol className="max-h-80 list-decimal space-y-1 overflow-y-auto pl-5 text-stone-600">
            {parsed.map((c, i) => (
              <li key={i}>
                {c.title} <span className="text-xs text-stone-400">({c.contentText.split(/\s+/).length} chữ)</span>
              </li>
            ))}
          </ol>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={publish} onChange={(e) => setPublish(e.target.checked)} /> Đăng ngay (bỏ chọn để lưu nháp)
          </label>
          {error && <p className="text-red-600" role="alert">{error}</p>}
          <button
            disabled={parsed.length === 0 || parsed.length > 500 || saving}
            onClick={() => void submit()}
            className="w-full rounded-lg bg-brand-600 py-2 font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
          >
            {saving ? 'Đang nhập…' : `Nhập ${parsed.length} chương`}
          </button>
          {parsed.length > 500 && <p className="text-xs text-red-600">Tối đa 500 chương mỗi lần.</p>}
          {result && (
            <p className="rounded-lg bg-emerald-50 p-2 text-emerald-800">
              Đã thêm {result.created} chương{result.firstNumber ? ` (số ${result.firstNumber}–${result.lastNumber})` : ''}.
              {result.skipped.length > 0 && ` Bỏ qua ${result.skipped.length} chương trùng nội dung.`}
            </p>
          )}
        </aside>
      </div>
    </div>
  );
}
