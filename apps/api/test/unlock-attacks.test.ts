import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildPreview } from '../src/modules/chapters/service.ts';
import { CookieJar, createTestApp } from './helpers.ts';

/**
 * Thử tấn công luồng khóa chương. Mỗi test là một cách lách đã tìm ra khi rà soát;
 * test phải đỏ trước khi sửa và xanh sau khi sửa.
 */
describe('tấn công luồng khóa chương', () => {
  let app: FastifyInstance;
  let storyId = '';
  const run = Date.now().toString(36);
  const slug = `truyen-khoa-${run}`;
  const admin = new CookieJar();

  // Mỗi "người đọc" là một cookie jar riêng; ip giả qua X-Forwarded-For (trustProxy bật)
  const reader = (ip = '203.0.113.10') => {
    const jar = new CookieJar();
    const req = async (method: 'GET' | 'POST', url: string, payload?: object) => {
      const res = await app.inject({ method, url, payload, headers: { cookie: jar.header(), 'x-forwarded-for': ip } });
      jar.store(res);
      return res;
    };
    return req;
  };
  const unlock = async (r: ReturnType<typeof reader>, n: number, result: 'granted' | 'no_fill', provider?: string) => {
    await r('GET', `/stories/${slug}/chapters/${n}`);
    const start = await r('POST', '/unlock-sessions', { storySlug: slug, chapterNumber: n });
    if (start.statusCode !== 201) return start;
    return r('POST', `/unlock-sessions/${start.json().sessionId}/complete`, { result, ...(provider && { provider }) });
  };

  beforeAll(async () => {
    app = await createTestApp({
      UNLOCK_MODE: 'duration',
      UNLOCK_MIN_AD_SECONDS: '0',
      UNLOCK_NO_FILL_PER_DAY: '2',
      UNLOCK_MAX_PER_HOUR: '30',
      UNLOCK_MAX_PER_HOUR_PER_IP: '5',
      UNLOCK_ALLOWED_PROVIDERS: 'gpt',
    });
    const login = await app.inject({ method: 'POST', url: '/auth/login', payload: { email: 'editor@demo.local', password: 'editor12345' } });
    admin.store(login);
    const call = (method: 'POST', url: string, payload: object) => app.inject({ method, url, payload, headers: { cookie: admin.header() } });
    storyId = (
      await call('POST', '/admin/stories', {
        title: `Truyện Khóa ${run}`,
        authorName: 'A',
        description: 'x',
        genres: [],
        freeChapterCount: 0,
        status: 'ONGOING',
        publishState: 'PUBLISHED',
      })
    ).json().id;
    const long = Array.from({ length: 12 }, (_, i) => `Đoạn ${i + 1} của chương dài, có đủ chữ để làm phần xem trước bình thường.`).join('\n\n');
    await call('POST', `/admin/stories/${storyId}/chapters/bulk`, {
      publishState: 'PUBLISHED',
      chapters: [
        { title: 'Ngắn', contentText: 'Đoạn một bí mật.\n\nĐoạn hai bí mật.\n\nĐoạn ba BÍ MẬT CUỐI.' },
        { title: 'Một khối', contentText: `${'Câu chuyện dài không xuống dòng. '.repeat(200)}KẾT THÚC BÍ MẬT` },
        ...Array.from({ length: 10 }, (_, i) => ({ title: `Dài ${i}`, contentText: `${long}\n\nKết chương ${i}.` })),
      ],
    });
  });
  afterAll(async () => {
    await app.close();
  });
  beforeEach(async () => {
    await app.redis.flushdb();
  });

  describe('lộ nội dung qua phần xem trước', () => {
    it('chương ngắn 3 đoạn: xem trước không được trả đủ cả 3 đoạn', async () => {
      const body = (await reader()('GET', `/stories/${slug}/chapters/1`)).json();
      expect(body.locked).toBe(true);
      expect(JSON.stringify(body)).not.toContain('BÍ MẬT CUỐI');
    });

    it('chương một khối không xuống dòng: xem trước không được trả cả khối', async () => {
      const body = (await reader()('GET', `/stories/${slug}/chapters/2`)).json();
      expect(JSON.stringify(body)).not.toContain('KẾT THÚC BÍ MẬT');
      expect(body.preview.join('').length).toBeLessThanOrEqual(601);
    });

    it('buildPreview: tối đa 30% nội dung và 600 ký tự, cắt ở ranh giới từ', () => {
      const p = buildPreview(['a'.repeat(50), 'b'.repeat(50), 'c'.repeat(50), 'd'.repeat(50)]);
      expect(p.join('').length).toBeLessThanOrEqual(62); // 30% của 200 = 60, cộng " …"
      const words = buildPreview(['xin chào các bạn đọc thân mến của trang truyện này nhé']);
      expect(words).toEqual(['xin chào các …']); // 30% của 55 ký tự = 16, lùi về khoảng trắng gần nhất
      expect(buildPreview([])).toEqual([]);
    });
  });

  describe('lách mở khóa', () => {
    it('no_fill không được mở khóa vô hạn: vượt hạn mức ngày thì 429', async () => {
      const r = reader('203.0.113.20');
      expect((await unlock(r, 3, 'no_fill', 'gpt')).statusCode).toBe(200);
      expect((await unlock(r, 4, 'no_fill', 'gpt')).statusCode).toBe(200);
      const third = await unlock(r, 5, 'no_fill', 'gpt');
      expect(third.statusCode).toBe(429);
      expect(third.json().code).toBe('NO_FILL_LIMIT');
      // Xem quảng cáo thật vẫn mở được
      expect((await unlock(r, 5, 'granted', 'gpt')).statusCode).toBe(200);
    });

    it('hạn mức no_fill chỉnh được trong CMS, chỉ admin có quyền cài đặt', async () => {
      const boss = new CookieJar();
      boss.store(await app.inject({ method: 'POST', url: '/auth/login', payload: { email: 'admin@demo.local', password: 'admin12345' } }));
      const put = (jar: CookieJar, payload: object) =>
        app.inject({ method: 'PUT', url: '/admin/unlock-settings', payload, headers: { cookie: jar.header() } });
      try {
        // Chưa cài thì lấy từ env
        const initial = await app.inject({ method: 'GET', url: '/admin/unlock-settings', headers: { cookie: boss.header() } });
        expect(initial.json()).toEqual({ noFillPerDay: 2 });
        // Editor không có quyền settings:manage; giá trị ngoài 0..100 bị từ chối
        const editor = new CookieJar();
        editor.store(await app.inject({ method: 'POST', url: '/auth/login', payload: { email: 'editor@demo.local', password: 'editor12345' } }));
        expect((await put(editor, { noFillPerDay: 50 })).statusCode).toBe(403);
        expect((await put(boss, { noFillPerDay: -1 })).statusCode).toBe(400);
        expect((await put(boss, { noFillPerDay: 101 })).statusCode).toBe(400);

        expect((await put(boss, { noFillPerDay: 1 })).json()).toEqual({ noFillPerDay: 1 });
        const r = reader('203.0.113.30');
        expect((await unlock(r, 7, 'no_fill', 'gpt')).statusCode).toBe(200);
        expect((await unlock(r, 8, 'no_fill', 'gpt')).statusCode).toBe(429);

        // 0 = tắt hẳn mở khóa khi không có quảng cáo; đổi xong có hiệu lực ngay (xóa cache)
        await put(boss, { noFillPerDay: 0 });
        expect((await unlock(reader('203.0.113.31'), 7, 'no_fill', 'gpt')).statusCode).toBe(429);
      } finally {
        await app.prisma.siteSetting.deleteMany({ where: { key: 'unlockNoFillPerDay' } });
        await app.redis.del('settings:unlock');
      }
    });

    it('mở khóa do no_fill chỉ có hạn ngắn (1 giờ), không phải 24 giờ', async () => {
      const r = reader('203.0.113.21');
      const res = await unlock(r, 6, 'no_fill', 'gpt');
      const ms = new Date(res.json().unlockedUntil).getTime() - Date.now();
      expect(ms).toBeLessThanOrEqual(3_600_000 + 5000);
    });

    it('xóa cookie để lấy hạn mức mới không qua được giới hạn theo IP', async () => {
      const codes: number[] = [];
      for (let i = 0; i < 7; i++) {
        const r = reader('198.51.100.7'); // cookie mới mỗi lần, cùng IP
        codes.push((await unlock(r, 7 + (i % 5), 'granted', 'gpt')).statusCode);
      }
      expect(codes.slice(0, 5).every((c) => c === 200)).toBe(true);
      expect(codes.slice(5)).toEqual([429, 429]);
    });

    it('production chỉ dùng gpt: gửi provider "mock" bị từ chối', async () => {
      const res = await unlock(reader('203.0.113.30'), 8, 'granted', 'mock');
      expect(res.statusCode).toBe(400);
      expect(res.json().code).toBe('PROVIDER_NOT_ALLOWED');
    });

    it('không mở khóa được chương của truyện chưa xuất bản', async () => {
      // beforeEach xóa Redis (cả phiên đăng nhập) nên đăng nhập lại
      admin.store(await app.inject({ method: 'POST', url: '/auth/login', payload: { email: 'editor@demo.local', password: 'editor12345' } }));
      const call = (method: 'PATCH', url: string, payload: object) => app.inject({ method, url, payload, headers: { cookie: admin.header() } });
      expect((await call('PATCH', `/admin/stories/${storyId}`, { publishState: 'HIDDEN' })).statusCode).toBe(200);
      const r = reader('203.0.113.40');
      const start = await r('POST', '/unlock-sessions', { storySlug: slug, chapterNumber: 9 });
      expect(start.statusCode).toBe(404);
      await call('PATCH', `/admin/stories/${storyId}`, { publishState: 'PUBLISHED' });
    });
  });
});
