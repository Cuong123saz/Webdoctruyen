import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { CookieJar, createTestApp } from './helpers.ts';

const STORY = 'ngon-den-cuoi-pho'; // seed: 20 chương miễn phí, 30 chương

describe('mở khóa chương bằng quảng cáo (chế độ duration: giữ mở khóa 24 giờ)', () => {
  let app: FastifyInstance;
  let jar: CookieJar;

  beforeAll(async () => {
    app = await createTestApp({ UNLOCK_MODE: 'duration' });
  });
  afterAll(async () => {
    await app.close();
  });
  beforeEach(async () => {
    jar = new CookieJar();
    await app.redis.flushdb();
  });

  const get = async (url: string) => {
    const res = await app.inject({ method: 'GET', url, headers: { cookie: jar.header() } });
    jar.store(res);
    return res;
  };
  const post = async (url: string, payload: object) => {
    const res = await app.inject({ method: 'POST', url, payload, headers: { cookie: jar.header() } });
    jar.store(res);
    return res;
  };

  it('chương miễn phí trả đủ nội dung', async () => {
    const res = await get(`/stories/${STORY}/chapters/20`);
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.locked).toBe(false);
    expect(body.paragraphs.length).toBeGreaterThan(5);
  });

  it('chương khóa chỉ trả tối đa 3 đoạn xem trước, không lộ nội dung', async () => {
    const res = await get(`/stories/${STORY}/chapters/21`);
    const body = res.json();
    expect(body.locked).toBe(true);
    expect(body.preview.length).toBeGreaterThan(0);
    expect(body.preview.length).toBeLessThanOrEqual(3);
    expect(body).not.toHaveProperty('paragraphs');
  });

  it('xem quảng cáo xong thì mở khóa, và giữ mở khóa cho người xem đó', async () => {
    await get(`/stories/${STORY}/chapters/21`);
    const start = await post('/unlock-sessions', { storySlug: STORY, chapterNumber: 21 });
    expect(start.statusCode).toBe(201);
    const { sessionId } = start.json();

    const done = await post(`/unlock-sessions/${sessionId}/complete`, { result: 'granted', provider: 'mock' });
    expect(done.statusCode).toBe(200);
    expect(done.json().locked).toBe(false);

    const again = await get(`/stories/${STORY}/chapters/21`);
    expect(again.json().locked).toBe(false);
    expect(again.json().unlockedUntil).toBeTruthy();
  });

  it('người xem khác không dùng được mở khóa hay phiên của người kia', async () => {
    await get(`/stories/${STORY}/chapters/22`);
    const { sessionId } = (await post('/unlock-sessions', { storySlug: STORY, chapterNumber: 22 })).json();

    const stranger = await app.inject({
      method: 'POST',
      url: `/unlock-sessions/${sessionId}/complete`,
      payload: { result: 'granted', provider: 'mock' },
    });
    expect(stranger.statusCode).toBe(403);
  });

  it('mỗi phiên chỉ dùng được một lần', async () => {
    await get(`/stories/${STORY}/chapters/23`);
    const { sessionId } = (await post('/unlock-sessions', { storySlug: STORY, chapterNumber: 23 })).json();
    expect((await post(`/unlock-sessions/${sessionId}/complete`, { result: 'granted', provider: 'mock' })).statusCode).toBe(200);
    const replay = await post(`/unlock-sessions/${sessionId}/complete`, { result: 'granted', provider: 'mock' });
    expect(replay.statusCode).toBe(410);
    expect(replay.json().code).toBe('UNLOCK_SESSION_EXPIRED');
  });

  it('không cho mở khóa chương miễn phí', async () => {
    const res = await post('/unlock-sessions', { storySlug: STORY, chapterNumber: 1 });
    expect(res.statusCode).toBe(409);
    expect(res.json().code).toBe('CHAPTER_NOT_LOCKED');
  });
});

describe('thời gian xem quảng cáo tối thiểu', () => {
  let app: FastifyInstance;
  beforeAll(async () => {
    app = await createTestApp({ UNLOCK_MIN_AD_SECONDS: '30' });
  });
  afterAll(async () => {
    await app.close();
  });

  it('từ chối hoàn tất ngay khi quảng cáo chưa chạy đủ thời gian', async () => {
    const jar = new CookieJar();
    const first = await app.inject({ method: 'GET', url: `/stories/${STORY}/chapters/24` });
    jar.store(first);
    const start = await app.inject({
      method: 'POST',
      url: '/unlock-sessions',
      payload: { storySlug: STORY, chapterNumber: 24 },
      headers: { cookie: jar.header() },
    });
    const res = await app.inject({
      method: 'POST',
      url: `/unlock-sessions/${start.json().sessionId}/complete`,
      payload: { result: 'granted', provider: 'mock' },
      headers: { cookie: jar.header() },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().code).toBe('AD_NOT_FINISHED');
  });

  it('no_fill vẫn mở khóa ngay để người đọc không bị kẹt', async () => {
    const jar = new CookieJar();
    jar.store(await app.inject({ method: 'GET', url: `/stories/${STORY}/chapters/25` }));
    const start = await app.inject({
      method: 'POST',
      url: '/unlock-sessions',
      payload: { storySlug: STORY, chapterNumber: 25 },
      headers: { cookie: jar.header() },
    });
    const res = await app.inject({
      method: 'POST',
      url: `/unlock-sessions/${start.json().sessionId}/complete`,
      payload: { result: 'no_fill', provider: 'mock' },
      headers: { cookie: jar.header() },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().locked).toBe(false);
  });
});
