'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useTransition } from 'react';
import type { AdminStory, AdminStoryListQuery, AdminStoryPage, GenreOption } from '@doc-truyen/shared';
import { api, ClientApiError } from '@/lib/api-client';
import { storyQueryString } from '@/lib/story-query';
import {
  IconArchive,
  IconColumns,
  IconCopy,
  IconExternal,
  IconFilter,
  IconList,
  IconPencil,
  IconPlus,
  IconRestore,
  IconSearch,
  IconSort,
  IconTrash,
} from './icons';

/** Cột ẩn/hiện được. Tiêu đề và Hành động luôn hiện. */
const OPTIONAL_COLUMNS = {
  thumb: 'Ảnh thu nhỏ',
  owner: 'Người tạo',
  genres: 'Danh mục',
  status: 'Trạng thái',
  chapters: 'Số chương',
  views: 'Lượt xem',
  publishedAt: 'Đã xuất bản',
} as const;
type Column = keyof typeof OPTIONAL_COLUMNS;
const DEFAULT_HIDDEN: Column[] = ['chapters'];
const COLUMNS_KEY = 'admin:stories:hidden-columns';

const PUBLISH_FILTER = { PUBLISHED: 'Đã xuất bản', SCHEDULED: 'Hẹn giờ', DRAFT: 'Nháp', HIDDEN: 'Ẩn' } as const;
const STATUS_FILTER = { ONGOING: 'Đang ra', COMPLETED: 'Hoàn thành', PAUSED: 'Tạm dừng' } as const;

function statusBadge(s: AdminStory): { label: string; className: string } {
  if (s.deletedAt) return { label: 'Thùng rác', className: 'bg-red-50 text-red-700' };
  const future = s.publishedAt !== null && new Date(s.publishedAt) > new Date();
  if ((s.publishState === 'PUBLISHED' || s.publishState === 'SCHEDULED') && future) return { label: 'Hẹn giờ', className: 'bg-sky-50 text-sky-700' };
  if (s.publishState === 'PUBLISHED') return { label: 'Đã xuất bản', className: 'bg-emerald-50 text-emerald-700' };
  if (s.publishState === 'HIDDEN') return { label: 'Ẩn', className: 'bg-stone-200 text-stone-700' };
  return { label: 'Nháp', className: 'bg-stone-100 text-stone-600' };
}

const isPublic = (s: AdminStory) => !s.deletedAt && statusBadge(s).label === 'Đã xuất bản';

const dateFmt = new Intl.DateTimeFormat('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });

export function StoriesTable({
  query,
  data,
  genres,
  perms,
}: {
  query: AdminStoryListQuery;
  data: AdminStoryPage;
  genres: GenreOption[];
  perms: { create: boolean; delete: boolean };
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [search, setSearch] = useState(query.q ?? '');
  const [hidden, setHidden] = useState<Column[]>(DEFAULT_HIDDEN);
  const [panel, setPanel] = useState<'filter' | 'columns' | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);

  // Cột ẩn lưu ở trình duyệt; đọc sau khi mount để HTML server và client khớp nhau.
  useEffect(() => {
    try {
      const saved = JSON.parse(window.localStorage.getItem(COLUMNS_KEY) ?? 'null') as unknown;
      if (Array.isArray(saved)) setHidden(saved.filter((c): c is Column => c in OPTIONAL_COLUMNS));
    } catch {
      window.localStorage.removeItem(COLUMNS_KEY);
    }
  }, []);

  // Đóng popover khi bấm ra ngoài
  useEffect(() => {
    if (!panel) return;
    const onDown = (e: MouseEvent) => {
      if (!toolbarRef.current?.contains(e.target as Node)) setPanel(null);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [panel]);

  function navigate(patch: Partial<AdminStoryListQuery>) {
    // Đổi bộ lọc nào cũng quay về trang 1, trừ khi chính patch là đổi trang.
    const next = { ...query, page: 1, ...patch };
    startTransition(() => router.push(`/admin/truyen?${storyQueryString(next)}`, { scroll: false }));
  }

  // Tìm kiếm: chờ người dùng ngừng gõ 350ms mới gọi, tránh mỗi phím một request.
  useEffect(() => {
    if (search.trim() === (query.q ?? '')) return;
    const t = setTimeout(() => navigate({ q: search.trim() || undefined }), 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  const show = (c: Column) => !hidden.includes(c);
  function toggleColumn(c: Column) {
    const next = hidden.includes(c) ? hidden.filter((x) => x !== c) : [...hidden, c];
    setHidden(next);
    window.localStorage.setItem(COLUMNS_KEY, JSON.stringify(next));
  }

  function sortBy(field: AdminStoryListQuery['sort']) {
    const order = query.sort === field && query.order === 'desc' ? 'asc' : 'desc';
    navigate({ sort: field, order });
  }
  const sortDir = (field: AdminStoryListQuery['sort']) => (query.sort === field ? query.order : null);

  async function act(story: AdminStory, fn: () => Promise<unknown>, ok: string) {
    setBusyId(story.id);
    setMsg(null);
    try {
      await fn();
      setMsg({ ok: true, text: ok });
      router.refresh();
    } catch (err) {
      setMsg({ ok: false, text: err instanceof ClientApiError ? err.message : 'Thao tác thất bại' });
    } finally {
      setBusyId(null);
    }
  }

  const duplicate = (s: AdminStory) =>
    act(s, () => api(`/admin/stories/${s.id}/duplicate`, { method: 'POST' }), `Đã nhân bản "${s.title}" thành bản nháp`);
  const trash = (s: AdminStory) => {
    if (!window.confirm(`Chuyển "${s.title}" vào thùng rác? Truyện sẽ ẩn khỏi web, khôi phục được.`)) return;
    void act(s, () => api(`/admin/stories/${s.id}`, { method: 'DELETE' }), 'Đã chuyển vào thùng rác');
  };
  const restore = (s: AdminStory) => act(s, () => api(`/admin/stories/${s.id}/restore`, { method: 'POST' }), `Đã khôi phục "${s.title}"`);
  const purge = (s: AdminStory) => {
    if (!window.confirm(`Xóa VĨNH VIỄN "${s.title}" cùng toàn bộ chương? Không thể hoàn tác.`)) return;
    void act(s, () => api(`/admin/stories/${s.id}/permanent`, { method: 'DELETE' }), 'Đã xóa vĩnh viễn');
  };

  const activeFilters = [query.publishState, query.status, query.genre].filter(Boolean).length;
  const from = data.total === 0 ? 0 : (data.page - 1) * data.pageSize + 1;
  const to = Math.min(data.page * data.pageSize, data.total);
  const lastPage = Math.max(1, Math.ceil(data.total / data.pageSize));

  const th = 'px-3 py-4 text-left text-xs font-semibold uppercase tracking-wide text-stone-500';
  const btn = 'flex h-11 items-center gap-2 rounded-xl border border-stone-200 bg-white px-4 text-sm font-semibold shadow-sm hover:bg-stone-50';

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-serif text-3xl font-bold tracking-tight">Truyện &amp; Chương</h1>
          <p className="mt-1 text-sm text-stone-500">Quản lý truyện, chương và trạng thái xuất bản trên web.</p>
        </div>
        <div ref={toolbarRef} className="relative flex flex-wrap items-center gap-2">
          <label className="flex h-11 w-72 items-center gap-2 rounded-xl border border-stone-200 bg-white px-3 shadow-sm focus-within:border-brand-500">
            <IconSearch className="h-5 w-5 text-stone-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm theo tiêu đề hoặc slug..."
              className="w-full bg-transparent text-sm outline-none"
              aria-label="Tìm theo tiêu đề hoặc slug"
            />
          </label>
          <button type="button" className={btn} onClick={() => setPanel(panel === 'filter' ? null : 'filter')} aria-expanded={panel === 'filter'}>
            <IconFilter /> Bộ lọc
            {activeFilters > 0 && <span className="rounded-full bg-brand-600 px-1.5 text-xs text-white">{activeFilters}</span>}
          </button>
          <button
            type="button"
            className={`${btn} px-3`}
            onClick={() => setPanel(panel === 'columns' ? null : 'columns')}
            aria-expanded={panel === 'columns'}
            aria-label="Chọn cột hiển thị"
            title="Chọn cột hiển thị"
          >
            <IconColumns />
          </button>
          {perms.create && (
            <Link href="/admin/truyen/moi" className="flex h-11 items-center gap-2 rounded-xl bg-brand-600 px-5 text-sm font-semibold text-white shadow-md hover:bg-brand-700">
              <IconPlus /> Truyện mới
            </Link>
          )}

          {panel === 'filter' && (
            <div className="absolute right-0 top-full z-20 mt-2 w-72 space-y-3 rounded-xl border border-stone-200 bg-white p-4 text-sm shadow-lg">
              <FilterSelect label="Trạng thái đăng" value={query.publishState} options={PUBLISH_FILTER} onChange={(v) => navigate({ publishState: v as AdminStoryListQuery['publishState'] })} />
              <FilterSelect label="Tiến độ truyện" value={query.status} options={STATUS_FILTER} onChange={(v) => navigate({ status: v as AdminStoryListQuery['status'] })} />
              <FilterSelect
                label="Danh mục"
                value={query.genre}
                options={Object.fromEntries(genres.map((g) => [g.slug, g.name]))}
                onChange={(v) => navigate({ genre: v })}
              />
              {activeFilters > 0 && (
                <button type="button" className="text-xs text-brand-700 hover:underline" onClick={() => navigate({ publishState: undefined, status: undefined, genre: undefined })}>
                  Xóa bộ lọc
                </button>
              )}
            </div>
          )}
          {panel === 'columns' && (
            <div className="absolute right-0 top-full z-20 mt-2 w-56 space-y-1 rounded-xl border border-stone-200 bg-white p-3 text-sm shadow-lg">
              {(Object.keys(OPTIONAL_COLUMNS) as Column[]).map((c) => (
                <label key={c} className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-stone-50">
                  <input type="checkbox" checked={show(c)} onChange={() => toggleColumn(c)} /> {OPTIONAL_COLUMNS[c]}
                </label>
              ))}
            </div>
          )}
        </div>
      </header>

      <nav className="flex gap-2" aria-label="Lọc theo trạng thái">
        {(
          [
            ['active', 'Đang hoạt động', <IconList key="i" />],
            ['trash', 'Thùng rác', <IconTrash key="i" />],
            ['all', 'Tất cả', <IconArchive key="i" />],
          ] as const
        ).map(([view, label, icon]) => (
          <button
            key={view}
            type="button"
            onClick={() => navigate({ view })}
            aria-pressed={query.view === view}
            className={`flex items-center gap-2 rounded-xl border px-4 py-2 text-sm font-medium ${
              query.view === view ? 'border-stone-900 bg-stone-900 text-white' : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-50'
            }`}
          >
            {icon} {label}
          </button>
        ))}
      </nav>

      {msg && (
        <p role="status" className={`rounded-lg px-3 py-2 text-sm ${msg.ok ? 'bg-emerald-50 text-emerald-800' : 'bg-red-50 text-red-700'}`}>
          {msg.text}
        </p>
      )}

      <section className={`overflow-x-auto rounded-2xl border border-stone-200 bg-white shadow-sm transition-opacity ${pending ? 'opacity-60' : ''}`}>
        <table className="w-full min-w-[820px] text-sm">
          <thead className="border-b border-stone-200 bg-stone-50/70">
            <tr>
              {show('thumb') && <th className={`${th} w-16`}>Ảnh</th>}
              <th className={th}>
                <button type="button" className="flex items-center gap-1 uppercase" onClick={() => sortBy('title')}>
                  Tiêu đề <IconSort dir={sortDir('title')} />
                </button>
              </th>
              {show('owner') && <th className={`${th} whitespace-nowrap`}>Người tạo</th>}
              {show('genres') && <th className={th}>Danh mục</th>}
              {show('status') && <th className={th}>Trạng thái</th>}
              {show('chapters') && <th className={`${th} text-right`}>Chương</th>}
              {show('views') && (
                <th className={th}>
                  <button type="button" className="flex items-center gap-1 text-left uppercase" onClick={() => sortBy('viewCount')}>
                    Lượt xem <IconSort dir={sortDir('viewCount')} />
                  </button>
                </th>
              )}
              {show('publishedAt') && (
                <th className={th}>
                  <button type="button" className="flex items-center gap-1 text-left uppercase" onClick={() => sortBy('publishedAt')}>
                    Đã xuất bản <IconSort dir={sortDir('publishedAt')} />
                  </button>
                </th>
              )}
              <th className={`${th} text-right`}>Hành động</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {data.items.length === 0 && (
              <tr>
                <td colSpan={10} className="px-4 py-16 text-center text-stone-500">
                  {query.view === 'trash' ? 'Thùng rác trống.' : query.q || activeFilters ? 'Không có truyện nào khớp bộ lọc.' : 'Chưa có truyện nào.'}
                </td>
              </tr>
            )}
            {data.items.map((s) => {
              const badge = statusBadge(s);
              const busy = busyId === s.id;
              return (
                <tr key={s.id} className={`align-top hover:bg-stone-50/60 ${busy ? 'opacity-50' : ''}`}>
                  {show('thumb') && (
                    <td className="px-3 py-4">
                      {s.coverUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={s.coverUrl} alt="" loading="lazy" className="h-12 w-12 rounded-xl object-cover ring-1 ring-stone-200" />
                      ) : (
                        <div className="grid h-12 w-12 place-items-center rounded-xl bg-brand-50 font-serif text-lg font-bold text-brand-700 ring-1 ring-brand-100">
                          {s.title.charAt(0).toUpperCase()}
                        </div>
                      )}
                    </td>
                  )}
                  <td className="min-w-[170px] max-w-xs px-3 py-4">
                    <Link href={`/admin/truyen/${s.id}`} className="line-clamp-2 font-semibold text-stone-900 hover:text-brand-700">
                      {s.title}
                    </Link>
                    <p className="mt-0.5 truncate text-xs text-stone-400">/{s.slug}</p>
                  </td>
                  {show('owner') && <td className="whitespace-nowrap px-3 py-4 text-stone-600">{s.ownerName ?? '—'}</td>}
                  {show('genres') && (
                    <td className="px-3 py-4">
                      {s.genres.length === 0 ? (
                        <span className="inline-block whitespace-nowrap rounded-md bg-amber-50 px-2 py-1 text-xs font-medium text-amber-700">Không có danh mục</span>
                      ) : (
                        <div className="flex max-w-[150px] flex-wrap gap-1">
                          {s.genres.map((g) => (
                            <span key={g} className="whitespace-nowrap rounded-md bg-stone-100 px-2 py-1 text-xs text-stone-700">{g}</span>
                          ))}
                        </div>
                      )}
                    </td>
                  )}
                  {show('status') && (
                    <td className="px-3 py-4">
                      <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ${badge.className}`}>{badge.label}</span>
                    </td>
                  )}
                  {show('chapters') && <td className="px-3 py-4 text-right tabular-nums text-stone-600">{s.chapterCount}</td>}
                  {show('views') && <td className="px-3 py-4 tabular-nums text-stone-600">{s.viewCount.toLocaleString('vi-VN')}</td>}
                  {show('publishedAt') && (
                    <td className="whitespace-nowrap px-3 py-4 text-stone-500">{s.publishedAt ? dateFmt.format(new Date(s.publishedAt)) : '—'}</td>
                  )}
                  <td className="px-3 py-4">
                    <div className="flex justify-end gap-0.5 text-stone-500">
                      {s.deletedAt ? (
                        <>
                          {perms.delete && (
                            <ActionButton label="Khôi phục" disabled={busy} onClick={() => void restore(s)}>
                              <IconRestore />
                            </ActionButton>
                          )}
                          {perms.delete && (
                            <ActionButton label="Xóa vĩnh viễn" danger disabled={busy} onClick={() => purge(s)}>
                              <IconTrash className="h-5 w-5" />
                            </ActionButton>
                          )}
                        </>
                      ) : (
                        <>
                          {isPublic(s) ? (
                            <a href={`/truyen/${s.slug}`} target="_blank" rel="noopener" title="Mở trên web" aria-label="Mở trên web" className="rounded-lg p-1.5 hover:bg-stone-100 hover:text-stone-900">
                              <IconExternal />
                            </a>
                          ) : (
                            <span title="Chưa xuất bản, chưa mở được trên web" className="cursor-not-allowed rounded-lg p-1.5 opacity-30">
                              <IconExternal />
                            </span>
                          )}
                          {perms.create && (
                            <ActionButton label="Nhân bản" disabled={busy} onClick={() => void duplicate(s)}>
                              <IconCopy />
                            </ActionButton>
                          )}
                          <Link href={`/admin/truyen/${s.id}`} title="Sửa" aria-label="Sửa" className="rounded-lg p-1.5 hover:bg-stone-100 hover:text-stone-900">
                            <IconPencil />
                          </Link>
                          {perms.delete && (
                            <ActionButton label="Chuyển vào thùng rác" danger disabled={busy} onClick={() => trash(s)}>
                              <IconTrash className="h-5 w-5" />
                            </ActionButton>
                          )}
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      <footer className="flex items-center justify-between text-sm text-stone-500">
        <span>
          {from}–{to} / {data.total.toLocaleString('vi-VN')} truyện
        </span>
        <div className="flex items-center gap-2">
          <button type="button" disabled={data.page <= 1} onClick={() => navigate({ page: data.page - 1 })} className="rounded-lg border border-stone-200 bg-white px-3 py-1.5 disabled:opacity-40">
            ← Trước
          </button>
          <span className="tabular-nums">
            {data.page}/{lastPage}
          </span>
          <button type="button" disabled={data.page >= lastPage} onClick={() => navigate({ page: data.page + 1 })} className="rounded-lg border border-stone-200 bg-white px-3 py-1.5 disabled:opacity-40">
            Sau →
          </button>
        </div>
      </footer>
    </div>
  );
}

function ActionButton({ label, danger, disabled, onClick, children }: { label: string; danger?: boolean; disabled?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={`rounded-lg p-1.5 disabled:opacity-30 ${danger ? 'hover:bg-red-50 hover:text-red-600' : 'hover:bg-stone-100 hover:text-stone-900'}`}
    >
      {children}
    </button>
  );
}

function FilterSelect({ label, value, options, onChange }: { label: string; value: string | undefined; options: Record<string, string>; onChange: (v: string | undefined) => void }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-stone-500">{label}</span>
      <select value={value ?? ''} onChange={(e) => onChange(e.target.value || undefined)} className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2">
        <option value="">Tất cả</option>
        {Object.entries(options).map(([k, v]) => (
          <option key={k} value={k}>{v}</option>
        ))}
      </select>
    </label>
  );
}
