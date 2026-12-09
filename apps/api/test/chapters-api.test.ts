import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { CookieJar, createTestApp } from './helpers.ts';

describe('API chương: bulk, sắp xếp, xóa, mục lục, track-view', () => {
  let app: FastifyInstance;
  const jar = new CookieJar();
  let storyId = '';
  const slug = 'truyen-api-chuong';

  const call = async (method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, payload?: object) => {
    const res = await app.inject({ method, url, payload, headers: { cookie: jar.header() } });
    jar.store(res);
    return res;
  };
  const toc = async () =>
    ((await app.inject({ method: 'GET', url: `/stories/${slug}/chapters` })).json() as { chapters: { number: number; title: string }[] })
      .chapters;
  const adminChapters = async () => (await call('GET', `/admin/stories/${storyId}/chapters`)).json() as { id: string; number: number; title: string }[];

  beforeAll(async () => {
    app = await createTestApp({ VIEW_COOLDOWN_SECONDS: '600' });
    await call('POST', '/auth/login', { email: 'editor@demo.local', password: 'editor12345' });
    const story = await call('POST', '/admin/stories', {
      title: 'Truyện API Chương',
      authorName: 'Tác Giả Test',
      description: 'Mô tả',
      genres: ['Thử nghiệm'],
      freeChapterCount: 10,
      status: 'ONGOING',
      publishState: 'PUBLISHED',
    });
    storyId = story.json().id;
  });
  afterAll(async () => {
    await app.close();
  });

  it('bulk tạo nhiều chương trong một lần, bỏ qua chương trùng', async () => {
    const chapters = ['A', 'B', 'C', 'D'].map((t) => ({ title: `Chương ${t}`, contentText: `Nội dung ${t}.` }));
    chapters.push({ title: 'Trùng', contentText: 'Nội dung A.' });
    const res = await call('POST', `/admin/stories/${storyId}/chapters/bulk`, { chapters, publishState: 'PUBLISHED', skipDuplicates: true });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({ created: 4, firstNumber: 1, lastNumber: 4 });
    expect(res.json().skipped).toEqual([{ index: 4, title: 'Trùng', duplicateOf: 1 }]);
  });

  it('bulk không skipDuplicates thì cả lô bị từ chối, không ghi chương nào', async () => {
    const res = await call('POST', `/admin/stories/${storyId}/chapters/bulk`, {
      chapters: [{ title: 'Mới', contentText: 'Hoàn toàn mới.' }, { title: 'Trùng', contentText: 'Nội dung B.' }],
      publishState: 'PUBLISHED',
    });
    expect(res.statusCode).toBe(409);
    expect((await adminChapters()).length).toBe(4);
  });

  it('sắp xếp lại thì số chương đánh lại 1..n', async () => {
    const ids = (await adminChapters()).map((c) => c.id).reverse();
    const res = await call('PUT', `/admin/stories/${storyId}/chapters/order`, { chapterIds: ids });
    expect(res.statusCode).toBe(200);
    expect((await toc()).map((c) => c.title)).toEqual(['Chương D', 'Chương C', 'Chương B', 'Chương A']);
  });

  it('sắp xếp thiếu id bị từ chối', async () => {
    const ids = (await adminChapters()).map((c) => c.id).slice(1);
    const res = await call('PUT', `/admin/stories/${storyId}/chapters/order`, { chapterIds: ids });
    expect(res.statusCode).toBe(400);
    expect(res.json().code).toBe('INVALID_ORDER');
  });

  it('xóa chương thì các chương sau dồn số lên', async () => {
    const second = (await adminChapters()).find((c) => c.number === 2);
    expect((await call('DELETE', `/admin/chapters/${second?.id}`)).statusCode).toBe(204);
    expect((await toc()).map((c) => [c.number, c.title])).toEqual([
      [1, 'Chương D'],
      [2, 'Chương B'],
      [3, 'Chương A'],
    ]);
    const pub = await app.inject({ method: 'GET', url: `/stories/${slug}` });
    expect(pub.json().chapterCount).toBe(3);
  });

  it('đọc chương có prev/next', async () => {
    const res = await app.inject({ method: 'GET', url: `/stories/${slug}/chapters/2` });
    expect(res.json()).toMatchObject({ prevNumber: 1, nextNumber: 3 });
  });

  it('track-view chỉ tính 1 lần trong thời gian cooldown cho cùng người đọc', async () => {
    const reader = new CookieJar();
    const hit = async () => {
      const res = await app.inject({ method: 'POST', url: `/stories/${slug}/chapters/1/track-view`, headers: { cookie: reader.header() } });
      reader.store(res);
      return res.json() as { counted: boolean; cooldownSeconds: number };
    };
    expect(await hit()).toEqual({ counted: true, cooldownSeconds: 600 });
    expect((await hit()).counted).toBe(false);
    // Người đọc khác vẫn được tính
    const other = await app.inject({ method: 'POST', url: `/stories/${slug}/chapters/1/track-view` });
    expect(other.json().counted).toBe(true);
  });

  it('GET chương không còn tự tăng lượt xem', async () => {
    const before = Number((await app.redis.hget('views:story', storyId)) ?? 0);
    await app.inject({ method: 'GET', url: `/stories/${slug}/chapters/1` });
    expect(Number((await app.redis.hget('views:story', storyId)) ?? 0)).toBe(before);
  });
});
