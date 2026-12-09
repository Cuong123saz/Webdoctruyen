import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import type { AdminStory, AdminStoryPage, ChapterView } from '@doc-truyen/shared';
import { CookieJar, createTestApp } from './helpers.ts';

type Method = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';

const PNG_1PX = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

describe('quản lý truyện: danh sách, thùng rác, nhân bản, ảnh đầu chương', () => {
  let app: FastifyInstance;
  const run = Date.now().toString(36);

  async function login(email: string, password: string) {
    const jar = new CookieJar();
    const res = await app.inject({ method: 'POST', url: '/auth/login', payload: { email, password } });
    expect(res.statusCode).toBe(200);
    jar.store(res);
    return (method: Method, url: string, payload?: object) => app.inject({ method, url, payload, headers: { cookie: jar.header() } });
  }
  let editor: Awaited<ReturnType<typeof login>>;
  let author: Awaited<ReturnType<typeof login>>;
  let storyId = '';
  const slug = `quan-ly-${run}`;

  beforeAll(async () => {
    app = await createTestApp({ UPLOAD_DIR: mkdtempSync(join(tmpdir(), 'dt-up-')) });
    editor = await login('editor@demo.local', 'editor12345');
    author = await login('tacgia@demo.local', 'tacgia12345');
    const created = await editor('POST', '/admin/stories', {
      title: `Quản lý ${run}`,
      authorName: 'Tác Giả',
      description: 'Mô tả',
      genres: ['Ngôn tình'],
      freeChapterCount: 5,
      status: 'ONGOING',
      publishState: 'PUBLISHED',
    });
    expect(created.statusCode).toBe(201);
    storyId = (created.json() as AdminStory).id;
    expect((created.json() as AdminStory).publishedAt).not.toBeNull();
  });
  afterAll(async () => {
    await app.close();
  });

  it('tìm theo tiêu đề hoặc slug, trả kèm người tạo, danh mục, lượt xem', async () => {
    const byTitle = (await editor('GET', `/admin/stories?q=${encodeURIComponent(`quản lý ${run}`)}`)).json() as AdminStoryPage;
    expect(byTitle.items.map((s) => s.id)).toEqual([storyId]);
    const bySlug = (await editor('GET', `/admin/stories?q=${slug}`)).json() as AdminStoryPage;
    const item = bySlug.items[0]!;
    expect(item.id).toBe(storyId);
    expect(item.ownerName).toBeTruthy();
    expect(item.genres).toEqual(['Ngôn tình']);
    expect(item.viewCount).toBe(0);
  });

  it('lọc theo danh mục, trạng thái, sắp xếp theo lượt xem và phân trang', async () => {
    const byGenre = (await editor('GET', '/admin/stories?genre=ngon-tinh&pageSize=100')).json() as AdminStoryPage;
    expect(byGenre.items.every((s) => s.genres.includes('Ngôn tình'))).toBe(true);

    const drafts = (await editor('GET', '/admin/stories?publishState=DRAFT&pageSize=100')).json() as AdminStoryPage;
    expect(drafts.items.every((s) => s.publishState === 'DRAFT')).toBe(true);

    const sorted = (await editor('GET', '/admin/stories?sort=viewCount&order=desc&pageSize=100')).json() as AdminStoryPage;
    const views = sorted.items.map((s) => s.viewCount);
    expect(views).toEqual([...views].sort((a, b) => b - a));

    const page1 = (await editor('GET', '/admin/stories?pageSize=2&page=1')).json() as AdminStoryPage;
    const page2 = (await editor('GET', '/admin/stories?pageSize=2&page=2')).json() as AdminStoryPage;
    expect(page1.items).toHaveLength(2);
    expect(page1.total).toBe(page2.total);
    expect(page1.items.map((s) => s.id)).not.toContain(page2.items[0]?.id);
  });

  it('sort lạ bị schema từ chối, không lọt vào orderBy', async () => {
    expect((await editor('GET', '/admin/stories?sort=passwordHash')).statusCode).toBe(400);
  });

  it('AUTHOR không xóa, không nhân bản được truyện người khác', async () => {
    expect((await author('DELETE', `/admin/stories/${storyId}`)).statusCode).toBe(403);
    expect((await author('POST', `/admin/stories/${storyId}/duplicate`)).statusCode).toBe(404);
  });

  it('nhân bản thành bản nháp mới, chép cả chương', async () => {
    const ch = await editor('POST', `/admin/stories/${storyId}/chapters`, { title: 'Một', contentText: 'Nội dung chương một.', lockMode: 'AUTO', publishState: 'PUBLISHED' });
    expect(ch.statusCode).toBe(201);
    const dup = await editor('POST', `/admin/stories/${storyId}/duplicate`);
    expect(dup.statusCode).toBe(201);
    const copy = dup.json() as AdminStory;
    expect(copy.slug).toBe(`${slug}-ban-sao`);
    expect(copy.publishState).toBe('DRAFT');
    expect(copy.viewCount).toBe(0);
    expect(copy.genres).toEqual(['Ngôn tình']);
    const chapters = (await editor('GET', `/admin/stories/${copy.id}/chapters`)).json() as { title: string }[];
    expect(chapters.map((c) => c.title)).toEqual(['Một']);
    // Nhân bản lần 2 không đụng slug
    expect(((await editor('POST', `/admin/stories/${storyId}/duplicate`)).json() as AdminStory).slug).toBe(`${slug}-ban-sao-2`);
    // Nhân bản từ bản sao không cộng dồn hậu tố
    const again = (await editor('POST', `/admin/stories/${copy.id}/duplicate`)).json() as AdminStory;
    expect(again.slug).toBe(`${slug}-ban-sao-3`);
    expect(again.title).toBe(`Quản lý ${run} (bản sao)`);
  });

  it('thùng rác: ẩn khỏi web, khôi phục được, xóa vĩnh viễn chỉ khi đã ở thùng rác', async () => {
    expect((await editor('DELETE', `/admin/stories/${storyId}/permanent`)).statusCode).toBe(409);

    const trashed = await editor('DELETE', `/admin/stories/${storyId}`);
    expect(trashed.statusCode).toBe(200);
    expect((trashed.json() as AdminStory).deletedAt).not.toBeNull();
    expect((await app.inject({ method: 'GET', url: `/stories/${slug}` })).statusCode).toBe(404);
    expect((await app.inject({ method: 'GET', url: `/stories/${slug}/chapters/1` })).statusCode).toBe(404);

    const active = (await editor('GET', `/admin/stories?q=${slug}`)).json() as AdminStoryPage;
    expect(active.items.map((s) => s.id)).not.toContain(storyId);
    const trash = (await editor('GET', `/admin/stories?view=trash&q=${slug}`)).json() as AdminStoryPage;
    expect(trash.items.map((s) => s.id)).toEqual([storyId]);
    const all = (await editor('GET', `/admin/stories?view=all&q=${slug}`)).json() as AdminStoryPage;
    expect(all.total).toBe(4);

    expect((await editor('POST', `/admin/stories/${storyId}/restore`)).statusCode).toBe(200);
    expect((await app.inject({ method: 'GET', url: `/stories/${slug}` })).statusCode).toBe(200);

    const copyId = ((await editor('GET', `/admin/stories?q=${slug}-ban-sao-2`)).json() as AdminStoryPage).items[0]!.id;
    await editor('DELETE', `/admin/stories/${copyId}`);
    expect((await editor('DELETE', `/admin/stories/${copyId}/permanent`)).statusCode).toBe(204);
    expect((await editor('GET', `/admin/stories/${copyId}`)).statusCode).toBe(404);
  });

  it('ảnh đầu chương: upload, lưu vào chương, hiện trên trang đọc', async () => {
    const boundary = `----t${run}`;
    const payload = Buffer.concat([
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="a.png"\r\nContent-Type: image/png\r\n\r\n`),
      PNG_1PX,
      Buffer.from(`\r\n--${boundary}--\r\n`),
    ]);
    const cookie = (await app.inject({ method: 'POST', url: '/auth/login', payload: { email: 'editor@demo.local', password: 'editor12345' } })).cookies
      .map((c) => `${c.name}=${c.value}`)
      .join('; ');
    const up = await app.inject({ method: 'POST', url: '/admin/uploads/chapter', payload, headers: { cookie, 'content-type': `multipart/form-data; boundary=${boundary}` } });
    expect(up.statusCode).toBe(201);
    const { url } = up.json() as { url: string };
    expect(url).toMatch(/^\/api\/uploads\/chapters\/[a-f0-9]{24}\.png$/);
    expect((await app.inject({ method: 'POST', url: '/admin/uploads/khac', payload, headers: { cookie, 'content-type': `multipart/form-data; boundary=${boundary}` } })).statusCode).toBe(400);

    const [chapter] = (await editor('GET', `/admin/stories/${storyId}/chapters`)).json() as { id: string }[];
    const base = { title: 'Một', contentText: 'Nội dung chương một.', lockMode: 'AUTO', publishState: 'PUBLISHED' };

    expect((await editor('PUT', `/admin/chapters/${chapter!.id}`, { ...base, headerImageUrl: 'javascript:alert(1)' })).statusCode).toBe(400);
    expect((await editor('PUT', `/admin/chapters/${chapter!.id}`, { ...base, headerImageUrl: url })).statusCode).toBe(200);
    const view = (await app.inject({ method: 'GET', url: `/stories/${slug}/chapters/1` })).json() as ChapterView;
    expect(view.headerImageUrl).toBe(url);

    // Không gửi headerImageUrl = giữ nguyên ảnh
    await editor('PUT', `/admin/chapters/${chapter!.id}`, { ...base, title: 'Một (sửa)' });
    expect(((await editor('GET', `/admin/chapters/${chapter!.id}`)).json() as { headerImageUrl: string | null }).headerImageUrl).toBe(url);

    // null = gỡ ảnh, cache trang đọc được làm mới
    await editor('PUT', `/admin/chapters/${chapter!.id}`, { ...base, headerImageUrl: null });
    const after = (await app.inject({ method: 'GET', url: `/stories/${slug}/chapters/1` })).json() as ChapterView;
    expect(after.headerImageUrl).toBeNull();
  });
});
