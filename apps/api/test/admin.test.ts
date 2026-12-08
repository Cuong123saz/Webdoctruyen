import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { CookieJar, createTestApp } from './helpers.ts';

describe('admin', () => {
  let app: FastifyInstance;
  const jar = new CookieJar();

  beforeAll(async () => {
    app = await createTestApp();
  });
  afterAll(async () => {
    await app.close();
  });

  const call = async (method: 'GET' | 'POST' | 'PATCH' | 'PUT', url: string, payload?: object) => {
    const res = await app.inject({ method, url, payload, headers: { cookie: jar.header() } });
    jar.store(res);
    return res;
  };

  it('chặn khi chưa đăng nhập', async () => {
    const res = await app.inject({ method: 'GET', url: '/admin/ad-slots' });
    expect(res.statusCode).toBe(401);
  });

  it('sai mật khẩu trả 401 với thông báo chung', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email: 'admin@demo.local', password: 'sai' },
    });
    expect(res.statusCode).toBe(401);
    expect(res.json().code).toBe('INVALID_CREDENTIALS');
  });

  it('đăng nhập, tắt một slot thì slot biến mất khỏi API công khai', async () => {
    const login = await call('POST', '/auth/login', { email: 'admin@demo.local', password: 'admin12345' });
    expect(login.statusCode).toBe(200);
    expect(login.json()).not.toHaveProperty('passwordHash');

    const before = (await call('GET', '/ads/slots')).json() as { key: string }[];
    expect(before.some((s) => s.key === 'reader.mid')).toBe(true);

    const slots = (await call('GET', '/admin/ad-slots')).json() as { id: string; key: string }[];
    const mid = slots.find((s) => s.key === 'reader.mid');
    expect(mid).toBeDefined();
    const patch = await call('PATCH', `/admin/ad-slots/${mid?.id}`, { enabled: false });
    expect(patch.statusCode).toBe(200);

    const after = (await call('GET', '/ads/slots')).json() as { key: string }[];
    expect(after.some((s) => s.key === 'reader.mid')).toBe(false);

    await call('PATCH', `/admin/ad-slots/${mid?.id}`, { enabled: true });
  });

  it('tạo truyện, thêm chương, chặn chương trùng nội dung', async () => {
    const story = await call('POST', '/admin/stories', {
      title: 'Truyện Kiểm Thử',
      authorName: 'Tác Giả Test',
      description: 'Mô tả',
      genres: ['Thử nghiệm'],
      freeChapterCount: 1,
      status: 'ONGOING',
      publishState: 'PUBLISHED',
    });
    expect(story.statusCode).toBe(201);
    const { id, slug } = story.json();
    expect(slug).toBe('truyen-kiem-thu');

    const body = { title: 'Mở đầu', contentText: 'Đoạn một.\n\nĐoạn hai.', lockMode: 'AUTO', publishState: 'PUBLISHED' };
    const c1 = await call('POST', `/admin/stories/${id}/chapters`, body);
    expect(c1.statusCode).toBe(201);
    expect(c1.json().number).toBe(1);

    const dup = await call('POST', `/admin/stories/${id}/chapters`, { ...body, title: 'Bản sao' });
    expect(dup.statusCode).toBe(409);
    expect(dup.json().code).toBe('DUPLICATE_CHAPTER');

    const c2 = await call('POST', `/admin/stories/${id}/chapters`, { ...body, contentText: 'Nội dung khác.' });
    expect(c2.json().number).toBe(2);
    expect(c2.json().locked).toBe(true);

    const pub = await app.inject({ method: 'GET', url: `/stories/${slug}` });
    expect(pub.json().chapterCount).toBe(2);
  });

  it('validate body: thiếu trường bắt buộc trả 400', async () => {
    const res = await call('POST', '/admin/stories', { title: '' });
    expect(res.statusCode).toBe(400);
    expect(res.json().code).toBe('VALIDATION_ERROR');
  });
});
