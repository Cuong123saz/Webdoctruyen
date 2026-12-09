'use client';

import { useRouter } from 'next/navigation';
import { useMemo, useRef, useState } from 'react';
import { SLUG_PATTERN, YOUTUBE_URL_PATTERN, youtubeVideoId, type AdminStoryDetail, type StoryAliases, type UploadResult } from '@doc-truyen/shared';
import { ClientApiError, api } from '@/lib/api-client';

const SLUG_RE = new RegExp(SLUG_PATTERN);
const YT_RE = new RegExp(YOUTUBE_URL_PATTERN);
const SEO_TITLE_MAX = 60;
const SEO_DESC_MAX = 160;

const input = 'w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm focus:border-brand-500 focus:outline-none';
const card = 'space-y-4 rounded-xl border border-stone-200 bg-white p-5';
const label = 'mb-1 block text-xs font-semibold uppercase tracking-wide text-stone-500';

/** datetime-local cần "YYYY-MM-DDTHH:mm" theo giờ máy người dùng */
function toLocalInput(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function slugify(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);
}

type Form = {
  title: string;
  slug: string;
  authorName: string;
  description: string;
  genres: string;
  coverUrl: string;
  status: AdminStoryDetail['status'];
  publishState: AdminStoryDetail['publishState'];
  publishedAt: string;
  freeChapterCount: number;
  skipIntro: boolean;
  youtubeAudioUrl: string;
  seoTitle: string;
  seoDescription: string;
};

function fromStory(s: AdminStoryDetail): Form {
  return {
    title: s.title,
    slug: s.slug,
    authorName: s.authorName,
    description: s.description,
    genres: s.genres.join(', '),
    coverUrl: s.coverUrl ?? '',
    status: s.status,
    publishState: s.publishState,
    publishedAt: toLocalInput(s.publishedAt),
    freeChapterCount: s.freeChapterCount,
    skipIntro: s.skipIntro,
    youtubeAudioUrl: s.youtubeAudioUrl ?? '',
    seoTitle: s.seoTitle ?? '',
    seoDescription: s.seoDescription ?? '',
  };
}

export function StoryEditor({ story, canPublish, siteUrl }: { story: AdminStoryDetail; canPublish: boolean; siteUrl: string }) {
  const router = useRouter();
  const [form, setForm] = useState<Form>(() => fromStory(story));
  const [saved, setSaved] = useState<Form>(() => fromStory(story));
  const [slugUnlocked, setSlugUnlocked] = useState(false);
  const [aliases, setAliases] = useState(story.aliases);
  const [aliasInput, setAliasInput] = useState('');
  const [aliasCount, setAliasCount] = useState(3);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }));
  const dirty = JSON.stringify(form) !== JSON.stringify(saved);
  const fail = (err: unknown, fallback: string) => setMsg({ ok: false, text: err instanceof ClientApiError ? err.message : fallback });

  const slugValid = SLUG_RE.test(form.slug);
  const ytValid = form.youtubeAudioUrl === '' || YT_RE.test(form.youtubeAudioUrl.trim());
  const ytId = youtubeVideoId(form.youtubeAudioUrl.trim());
  const scheduled = form.publishState === 'PUBLISHED' && form.publishedAt !== '' && new Date(form.publishedAt) > new Date();

  const seoTitle = form.seoTitle || form.title;
  const seoDesc = form.seoDescription || form.description.slice(0, SEO_DESC_MAX);
  const publicPath = `/truyen/${form.slug}`;

  const changes = useMemo(() => {
    const out: Record<string, unknown> = {};
    const diff = <K extends keyof Form>(k: K) => form[k] !== saved[k];
    if (diff('title')) out.title = form.title;
    if (diff('slug')) out.slug = form.slug;
    if (diff('authorName')) out.authorName = form.authorName;
    if (diff('description')) out.description = form.description;
    if (diff('genres')) out.genres = form.genres.split(',').map((g) => g.trim()).filter(Boolean);
    if (diff('coverUrl')) out.coverUrl = form.coverUrl.trim() || null;
    if (diff('status')) out.status = form.status;
    if (diff('freeChapterCount')) out.freeChapterCount = form.freeChapterCount;
    if (diff('skipIntro')) out.skipIntro = form.skipIntro;
    if (diff('youtubeAudioUrl')) out.youtubeAudioUrl = form.youtubeAudioUrl.trim() || null;
    if (diff('seoTitle')) out.seoTitle = form.seoTitle || null;
    if (diff('seoDescription')) out.seoDescription = form.seoDescription || null;
    if (canPublish && diff('publishState')) out.publishState = form.publishState;
    if (canPublish && diff('publishedAt')) out.publishedAt = form.publishedAt ? new Date(form.publishedAt).toISOString() : null;
    return out;
  }, [form, saved, canPublish]);

  async function save() {
    setMsg(null);
    setBusy(true);
    try {
      const updated = await api<AdminStoryDetail>(`/admin/stories/${story.id}`, { method: 'PATCH', body: changes });
      const next = fromStory(updated);
      setForm(next);
      setSaved(next);
      setAliases(updated.aliases);
      setSlugUnlocked(false);
      setMsg({ ok: true, text: changes.slug ? 'Đã lưu. Slug cũ được giữ làm slug phụ, link cũ vẫn mở được.' : 'Đã lưu' });
      router.refresh();
    } catch (err) {
      fail(err, 'Không lưu được');
    } finally {
      setBusy(false);
    }
  }

  async function aliasCall(path: string, method: 'POST' | 'DELETE', body?: unknown) {
    setMsg(null);
    try {
      const res = await api<StoryAliases>(`/admin/stories/${story.id}/aliases${path}`, { method, body });
      setAliases(res.aliases);
      return true;
    } catch (err) {
      fail(err, 'Không cập nhật được slug phụ');
      return false;
    }
  }

  async function upload(file: File) {
    setMsg(null);
    const fd = new FormData();
    fd.append('file', file);
    const res = await fetch('/api/admin/uploads/cover', { method: 'POST', body: fd, credentials: 'same-origin' });
    const data = (await res.json().catch(() => ({}))) as Partial<UploadResult> & { message?: string };
    if (!res.ok || !data.url) return setMsg({ ok: false, text: data.message ?? 'Upload thất bại' });
    set('coverUrl', data.url);
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
      {/* Cột trái: nội dung */}
      <div className="min-w-0 space-y-5">
        <input
          value={form.title}
          onChange={(e) => set('title', e.target.value)}
          aria-label="Tên truyện"
          className="w-full border-b border-stone-200 bg-transparent pb-2 font-[family-name:var(--font-literata)] text-3xl font-bold focus:border-brand-500 focus:outline-none"
        />

        <div className="flex flex-wrap items-center gap-2">
          <div className={`flex min-w-0 flex-1 items-center gap-1 rounded-full border px-3 py-1.5 text-sm ${slugValid ? 'border-stone-200 bg-white' : 'border-red-400 bg-red-50'}`}>
            <span className="text-stone-400">/truyen/</span>
            <input
              value={form.slug}
              disabled={!slugUnlocked}
              onChange={(e) => set('slug', e.target.value.toLowerCase())}
              aria-label="Slug"
              className="min-w-0 flex-1 bg-transparent font-medium focus:outline-none disabled:text-stone-700"
            />
          </div>
          {slugUnlocked ? (
            <button type="button" onClick={() => set('slug', slugify(form.title))} className="rounded-full border border-stone-300 px-3 py-1.5 text-xs hover:bg-stone-100">
              Tạo từ tên
            </button>
          ) : (
            <button type="button" onClick={() => setSlugUnlocked(true)} className="rounded-full bg-brand-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-700">
              🔓 Tùy chỉnh
            </button>
          )}
        </div>
        {slugUnlocked && (
          <p className="-mt-3 text-xs text-amber-700">
            Đổi slug làm đổi link truyện. Slug cũ tự được giữ làm slug phụ và chuyển hướng 301, nên link cũ trên Google không chết.
          </p>
        )}

        <section className="space-y-2 rounded-xl border border-stone-200 bg-stone-50 p-3">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-medium">Slug thay thế</span>
            <span className="text-xs text-stone-500">Link phụ cùng mở truyện này (dùng cho quảng bá, chạy ads)</span>
            <span className="ml-auto flex items-center gap-2">
              <label className="flex items-center gap-1 text-xs text-stone-500">
                SL
                <input type="number" min={1} max={10} value={aliasCount} onChange={(e) => setAliasCount(Number(e.target.value))} className="w-14 rounded-lg border border-stone-300 px-2 py-1 text-sm" />
              </label>
              <button type="button" onClick={() => void aliasCall('/random', 'POST', { count: aliasCount })} className="rounded-full bg-brand-600 px-3 py-1 text-xs font-semibold text-white hover:bg-brand-700">
                ✨ Tạo ngẫu nhiên
              </button>
            </span>
          </div>
          <form
            className="flex gap-2"
            onSubmit={async (e) => {
              e.preventDefault();
              if (await aliasCall('', 'POST', { slug: aliasInput.trim() })) setAliasInput('');
            }}
          >
            <input value={aliasInput} onChange={(e) => setAliasInput(e.target.value.toLowerCase())} placeholder="vd: truyen-hot-thang-12" pattern={SLUG_PATTERN} className={`${input} py-1.5`} />
            <button className="whitespace-nowrap rounded-lg border border-stone-300 bg-white px-3 text-xs font-semibold hover:bg-stone-100">+ Thêm alias</button>
          </form>
          {aliases.length > 0 && (
            <ul className="flex flex-wrap gap-1.5">
              {aliases.map((a) => (
                <li key={a} className="flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-xs ring-1 ring-stone-200">
                  <a href={`/truyen/${a}`} target="_blank" rel="noreferrer" className="font-mono hover:text-brand-600">{a}</a>
                  <button type="button" aria-label={`Xóa ${a}`} onClick={() => void aliasCall(`/${a}`, 'DELETE')} className="text-stone-400 hover:text-red-600">×</button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" checked={form.skipIntro} onChange={(e) => set('skipIntro', e.target.checked)} className="mt-0.5" />
          <span>
            <span className="font-medium">Bỏ qua giới thiệu, chuyển thẳng tới Chương 1</span>
            <span className="block text-xs text-stone-500">Độc giả mở link truyện sẽ vào luôn Chương 1 thay vì trang giới thiệu.</span>
          </span>
        </label>

        <section className={card}>
          <label className="block">
            <span className={label}>URL audio YouTube</span>
            <input value={form.youtubeAudioUrl} onChange={(e) => set('youtubeAudioUrl', e.target.value)} placeholder="https://www.youtube.com/watch?v=..." className={`${input} ${ytValid ? '' : 'border-red-400'}`} />
          </label>
          {!ytValid && <p className="text-xs text-red-600">Chỉ nhận link video YouTube (youtube.com/watch, youtu.be, shorts).</p>}
          {ytId && <p className="text-xs text-stone-500">Trình nghe hiện ở trang giới thiệu và đầu mỗi chương. Video ID: <code>{ytId}</code></p>}
        </section>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className={label}>Tác giả</span>
            <input value={form.authorName} onChange={(e) => set('authorName', e.target.value)} className={input} />
          </label>
          <label className="block">
            <span className={label}>Thể loại (cách nhau bằng dấu phẩy)</span>
            <input value={form.genres} onChange={(e) => set('genres', e.target.value)} className={input} />
          </label>
        </div>

        <label className="block">
          <span className={label}>Giới thiệu / mô tả</span>
          <textarea value={form.description} onChange={(e) => set('description', e.target.value)} rows={8} maxLength={5000} className={input} />
          <span className="mt-1 block text-right text-xs text-stone-400">{form.description.length}/5000</span>
        </label>
      </div>

      {/* Cột phải: ảnh, xuất bản, SEO */}
      <aside className="space-y-5">
        <section className={card}>
          <h2 className="text-sm font-semibold uppercase tracking-wide">Ảnh đại diện</h2>
          {form.coverUrl ? (
            <div className="relative">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={form.coverUrl} alt="Ảnh bìa" className="aspect-[3/4] w-full rounded-lg object-cover" />
              <button type="button" aria-label="Bỏ ảnh" onClick={() => set('coverUrl', '')} className="absolute right-2 top-2 grid h-7 w-7 place-items-center rounded-full bg-white text-red-600 shadow">×</button>
            </div>
          ) : (
            <button type="button" onClick={() => fileRef.current?.click()} className="grid aspect-[3/4] w-full place-items-center rounded-lg border-2 border-dashed border-stone-300 text-sm text-stone-500 hover:border-brand-500 hover:text-brand-600">
              Bấm để tải ảnh lên
              <span className="block text-xs">JPG, PNG, WebP · tối đa 2 MB</span>
            </button>
          )}
          <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => e.target.files?.[0] && void upload(e.target.files[0])} />
          <p className="text-center text-[11px] uppercase tracking-wider text-stone-400">hoặc dán URL</p>
          <input value={form.coverUrl} onChange={(e) => set('coverUrl', e.target.value)} placeholder="https://..." className={input} />
        </section>

        <section className={card}>
          <h2 className="text-sm font-semibold uppercase tracking-wide">Thiết lập xuất bản</h2>
          <label className="block">
            <span className={label}>Hiển thị</span>
            <select value={form.publishState} disabled={!canPublish} onChange={(e) => set('publishState', e.target.value as Form['publishState'])} className={input}>
              <option value="DRAFT">Nháp</option>
              <option value="PUBLISHED">Đã xuất bản</option>
              <option value="HIDDEN">Ẩn</option>
            </select>
          </label>
          <label className="block">
            <span className={label}>Ngày xuất bản</span>
            <input type="datetime-local" value={form.publishedAt} disabled={!canPublish} onChange={(e) => set('publishedAt', e.target.value)} className={input} />
            <span className="mt-1 block text-xs text-stone-500">
              {scheduled ? '⏰ Hẹn giờ: truyện tự hiện ra khi tới thời điểm này.' : 'Để trống hoặc chọn thời điểm đã qua để hiện ngay.'}
            </span>
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className={label}>Tiến độ</span>
              <select value={form.status} onChange={(e) => set('status', e.target.value as Form['status'])} className={input}>
                <option value="ONGOING">Đang ra</option>
                <option value="COMPLETED">Hoàn thành</option>
                <option value="PAUSED">Tạm dừng</option>
              </select>
            </label>
            <label className="block">
              <span className={label}>Chương miễn phí</span>
              <input type="number" min={0} value={form.freeChapterCount} onChange={(e) => set('freeChapterCount', Number(e.target.value))} className={input} />
            </label>
          </div>
          {!canPublish && <p className="text-xs text-stone-500">Bạn không có quyền đổi trạng thái đăng.</p>}
        </section>

        <section className={card}>
          <h2 className="text-sm font-semibold uppercase tracking-wide">Cài đặt SEO</h2>
          <label className="block">
            <span className={`${label} flex justify-between`}>
              Tiêu đề SEO
              <span className={seoTitle.length > SEO_TITLE_MAX ? 'text-amber-600' : ''}>{seoTitle.length}/{SEO_TITLE_MAX}</span>
            </span>
            <input value={form.seoTitle} onChange={(e) => set('seoTitle', e.target.value)} placeholder={`Mặc định: ${form.title}`} maxLength={200} className={input} />
          </label>
          <label className="block">
            <span className={`${label} flex justify-between`}>
              Mô tả SEO
              <span className={form.seoDescription.length > SEO_DESC_MAX ? 'text-amber-600' : ''}>{form.seoDescription.length}/{SEO_DESC_MAX}</span>
            </span>
            <textarea value={form.seoDescription} onChange={(e) => set('seoDescription', e.target.value)} rows={3} maxLength={400} placeholder="Mặc định: tự trích từ giới thiệu" className={input} />
          </label>
          {(seoTitle.length > SEO_TITLE_MAX || form.seoDescription.length > SEO_DESC_MAX) && (
            <p className="text-xs text-amber-700">Google sẽ cắt phần vượt quá. Vẫn lưu được, nhưng nên rút gọn.</p>
          )}
          <div className="rounded-lg border border-stone-200 p-3">
            <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-stone-400">Xem trước tìm kiếm</p>
            <p className="truncate text-[17px] leading-snug text-[#1a0dab]">{seoTitle.length > SEO_TITLE_MAX ? `${seoTitle.slice(0, SEO_TITLE_MAX)}…` : seoTitle}</p>
            <p className="truncate text-xs text-[#006621]">{siteUrl.replace(/^https?:\/\//, '')}{publicPath}</p>
            <p className="line-clamp-2 text-xs text-stone-600">{seoDesc.length > SEO_DESC_MAX ? `${seoDesc.slice(0, SEO_DESC_MAX)}…` : seoDesc || 'Nhập mô tả để xem hiển thị trên Google…'}</p>
          </div>
        </section>
      </aside>

      {/* Thanh lưu dính đáy */}
      <div className="sticky bottom-3 z-10 flex items-center justify-between gap-3 rounded-xl border border-stone-200 bg-white/95 px-4 py-3 shadow-lg backdrop-blur lg:col-span-2">
        <span className={`text-sm ${msg ? (msg.ok ? 'text-emerald-700' : 'text-red-600') : 'text-stone-500'}`} role="status">
          {msg?.text ?? (dirty ? 'Có thay đổi chưa lưu' : 'Đã lưu mọi thay đổi')}
        </span>
        <span className="flex gap-2">
          {dirty && (
            <button type="button" onClick={() => setForm(saved)} className="rounded-lg border border-stone-300 px-3 py-2 text-sm hover:bg-stone-100">Hoàn tác</button>
          )}
          <button
            type="button"
            disabled={!dirty || busy || !slugValid || !ytValid || !form.title.trim()}
            onClick={() => void save()}
            className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
          >
            {busy ? 'Đang lưu…' : 'Lưu thay đổi'}
          </button>
        </span>
      </div>
    </div>
  );
}
