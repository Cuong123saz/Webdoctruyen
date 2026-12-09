'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { CloneAccepted, CloneJob } from '@doc-truyen/shared';
import { api, ClientApiError } from '@/lib/api-client';

const STATE_LABEL: Record<string, string> = {
  waiting: 'Đang chờ',
  delayed: 'Đang chờ',
  active: 'Đang tải',
  completed: 'Hoàn tất',
  failed: 'Lỗi',
};

export function CloneForm() {
  const [jobId, setJobId] = useState<string | null>(null);
  const [job, setJob] = useState<CloneJob | null>(null);
  const [existing, setExisting] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (!jobId) return;
    let stop = false;
    const tick = async () => {
      try {
        const j = await api<CloneJob>(`/admin/clone-jobs/${jobId}`);
        if (stop) return;
        setJob(j);
        if (j.state !== 'completed' && j.state !== 'failed') setTimeout(() => void tick(), 1500);
      } catch (err) {
        if (!stop) setError(err instanceof ClientApiError ? err.message : 'Không đọc được tiến độ');
      }
    };
    void tick();
    return () => {
      stop = true;
    };
  }, [jobId]);

  async function submit(f: FormData) {
    setError(null);
    setExisting(null);
    setJob(null);
    setPending(true);
    try {
      const max = Number(f.get('maxChapters'));
      const res = await api<CloneAccepted>('/admin/stories/clone', {
        method: 'POST',
        body: { url: String(f.get('url')).trim(), confirmRights: f.get('confirmRights') === 'on', ...(max > 0 ? { maxChapters: max } : {}) },
      });
      if (res.status === 'already_cloned') setExisting(res.storyId);
      else setJobId(res.jobId);
    } catch (err) {
      setError(err instanceof ClientApiError ? (err.code === 'VALIDATION_ERROR' ? 'Kiểm tra lại URL và xác nhận quyền đăng lại.' : err.message) : 'Không gửi được yêu cầu');
    } finally {
      setPending(false);
    }
  }

  const pct = job && job.progress.total > 0 ? Math.round((job.progress.done / job.progress.total) * 100) : 0;

  return (
    <div className="space-y-4">
      <form action={submit} className="space-y-3 rounded-xl border border-stone-200 bg-white p-5">
        <input name="url" type="url" required placeholder="https://site-nguon.com/truyen/ten-truyen" className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm" />
        <label className="flex items-center gap-2 text-sm text-stone-600">
          Tối đa
          <input name="maxChapters" type="number" min={1} max={500} defaultValue={50} className="w-24 rounded-lg border border-stone-300 px-3 py-2" />
          chương
        </label>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" name="confirmRights" required className="mt-1" />
          <span>Tôi xác nhận mình là tác giả hoặc đã được chủ sở hữu cho phép đăng lại nội dung này.</span>
        </label>
        {error && <p className="text-sm text-red-600" role="alert">{error}</p>}
        <button disabled={pending} className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-60">
          {pending ? 'Đang gửi…' : 'Bắt đầu clone'}
        </button>
      </form>

      {existing && (
        <p className="rounded-lg bg-sky-50 px-4 py-3 text-sm text-sky-900">
          URL này đã được clone trước đó. <Link href={`/admin/truyen/${existing}`} className="font-semibold underline">Mở truyện</Link>
        </p>
      )}

      {job && (
        <section className="space-y-2 rounded-xl border border-stone-200 bg-white p-5 text-sm">
          <div className="flex justify-between">
            <span className="font-medium">{STATE_LABEL[job.state] ?? job.state}</span>
            <span className="tabular-nums text-stone-500">{job.progress.done}/{job.progress.total} chương</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-stone-100">
            <div className="h-full bg-brand-600 transition-all" style={{ width: `${job.state === 'completed' ? 100 : pct}%` }} />
          </div>
          {job.error && <p className="text-red-600">{job.error}</p>}
          {job.storyId && (
            <Link href={`/admin/truyen/${job.storyId}`} className="inline-block font-semibold text-brand-600 hover:underline">
              Mở truyện vừa clone →
            </Link>
          )}
        </section>
      )}
    </div>
  );
}
