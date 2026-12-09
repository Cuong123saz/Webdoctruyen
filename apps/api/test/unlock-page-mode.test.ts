import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { CookieJar, createTestApp } from './helpers.ts';

const STORY = 'ngon-den-cuoi-pho'; // seed: 20 chương miễn phí

/** Chế độ mặc định: mở khóa chỉ cho lượt xem hiện tại, tải lại trang là khóa lại. */
describe('mở khóa theo lượt xem (UNLOCK_MODE=page)', () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    app = await createTestApp({ UNLOCK_MIN_AD_SECONDS: '0' }); // không đặt UNLOCK_MODE: kiểm tra luôn giá trị mặc định
  });
  afterAll(async () => {
    await app.close();
  });

  const reader = () => {
    const jar = new CookieJar();
    return async (method: 'GET' | 'POST', url: string, payload?: object) => {
      const res = await app.inject({ method, url, payload, headers: { cookie: jar.header() } });
      jar.store(res);
      return res;
    };
  };
  const unlock = async (r: ReturnType<typeof reader>, n: number) => {
    await r('GET', `/stories/${STORY}/chapters/${n}`);
    const { sessionId } = (await r('POST', '/unlock-sessions', { storySlug: STORY, chapterNumber: n })).json();
    return r('POST', `/unlock-sessions/${sessionId}/complete`, { result: 'granted', provider: 'mock' });
  };

  it('xem quảng cáo xong nhận nội dung ngay trong response, không cần tải lại', async () => {
    const done = await unlock(reader(), 22);
    expect(done.statusCode).toBe(200);
    expect(done.json()).toMatchObject({ locked: false, unlockedUntil: null });
    expect(done.json().paragraphs.length).toBeGreaterThan(3);
  });

  it('tải lại trang (GET lại chương) thì khóa lại', async () => {
    const r = reader();
    await unlock(r, 23);
    const again = (await r('GET', `/stories/${STORY}/chapters/23`)).json();
    expect(again.locked).toBe(true);
    expect(again).not.toHaveProperty('paragraphs');
  });

  it('không ghi quyền đọc nào vào DB', async () => {
    const before = await app.prisma.chapterUnlock.count();
    await unlock(reader(), 24);
    expect(await app.prisma.chapterUnlock.count()).toBe(before);
  });

  it('dòng ChapterUnlock cũ (từ chế độ duration) không mở được chương', async () => {
    const r = reader();
    const first = await r('GET', `/stories/${STORY}/chapters/25`);
    const anonId = first.cookies.find((c) => c.name === 'aid')?.value.split('.')[0] ?? '';
    const chapter = await app.prisma.chapter.findFirstOrThrow({ where: { story: { slug: STORY }, number: 25 } });
    await app.prisma.chapterUnlock.create({ data: { chapterId: chapter.id, anonId, provider: 'mock', expiresAt: new Date(Date.now() + 3_600_000) } });
    expect((await r('GET', `/stories/${STORY}/chapters/25`)).json().locked).toBe(true);
  });

  it('lượt đọc sau khi mở khóa vẫn được tính một lần', async () => {
    const r = reader();
    await unlock(r, 26);
    expect((await r('POST', `/stories/${STORY}/chapters/26/track-view`)).json().counted).toBe(true);
    expect((await r('POST', `/stories/${STORY}/chapters/26/track-view`)).json().counted).toBe(false);
    // người chưa mở khóa thì không tính
    expect((await reader()('POST', `/stories/${STORY}/chapters/26/track-view`)).json().counted).toBe(false);
  });
});
