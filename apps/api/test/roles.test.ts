import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { CookieJar, createTestApp } from './helpers.ts';

type Method = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';

describe('phân quyền, token, cài đặt', () => {
  let app: FastifyInstance;
  // Email riêng cho mỗi lần chạy: seed không xóa user tạo trong test.
  const run = Date.now().toString(36);

  beforeAll(async () => {
    app = await createTestApp();
  });
  afterAll(async () => {
    await app.close();
  });

  async function login(email: string, password: string) {
    const jar = new CookieJar();
    const res = await app.inject({ method: 'POST', url: '/auth/login', payload: { email, password } });
    expect(res.statusCode).toBe(200);
    jar.store(res);
    return (method: Method, url: string, payload?: object) =>
      app.inject({ method, url, payload, headers: { cookie: jar.header() } });
  }

  async function storyIdBySlug(as: Awaited<ReturnType<typeof login>>, slug: string) {
    const list = (await as('GET', `/admin/stories?q=${slug}`)).json() as { items: { id: string; slug: string }[] };
    return list.items.find((s) => s.slug === slug)?.id;
  }

  it('AUTHOR chỉ thấy và sửa truyện của mình, truyện người khác trả 404', async () => {
    const author = await login('tacgia@demo.local', 'tacgia12345');
    const list = (await author('GET', '/admin/stories')).json() as { items: { slug: string }[]; total: number };
    expect(list.total).toBe(2);
    expect(list.items.map((s) => s.slug).sort()).toEqual(['mua-ha-khong-tro-lai', 'ngon-den-cuoi-pho']);

    const admin = await login('admin@demo.local', 'admin12345');
    const otherId = await storyIdBySlug(admin, 'kiem-khach-song-hong');
    const res = await author('PATCH', `/admin/stories/${otherId}`, { title: 'Chiếm quyền' });
    expect(res.statusCode).toBe(404);
  });

  it('AUTHOR không quản lý được quảng cáo, không xóa được chương', async () => {
    const author = await login('tacgia@demo.local', 'tacgia12345');
    expect((await author('GET', '/admin/ad-slots')).statusCode).toBe(403);
    expect((await author('DELETE', '/admin/chapters/khong-ton-tai')).statusCode).toBe(403);
  });

  it('EDITOR sửa được mọi truyện nhưng không vào được quảng cáo, người dùng, cài đặt', async () => {
    const editor = await login('editor@demo.local', 'editor12345');
    expect(((await editor('GET', '/admin/stories')).json() as { total: number }).total).toBeGreaterThanOrEqual(4);
    expect((await editor('GET', '/admin/ad-slots')).statusCode).toBe(403);
    expect((await editor('GET', '/admin/users')).statusCode).toBe(403);
    expect((await editor('PUT', '/admin/site-settings', { gaMeasurementId: 'G-ABC1234' })).statusCode).toBe(403);
  });

  it('READER không vào được trang quản trị', async () => {
    const reader = await login('docgia@demo.local', 'docgia12345');
    expect((await reader('GET', '/admin/stories')).statusCode).toBe(403);
  });

  it('đăng ký luôn tạo READER dù client gửi role', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/auth/register',
      payload: { email: `moi-${run}@demo.local`, password: 'matkhau123', displayName: 'Bạn Mới', role: 'ADMIN' },
    });
    expect(res.statusCode).toBe(201);
    expect(res.json().role).toBe('READER');
  });

  it('ADMIN đổi role, quyền mới có hiệu lực ngay (cache bị xóa)', async () => {
    const admin = await login('admin@demo.local', 'admin12345');
    const created = await admin('POST', '/admin/users', {
      email: `nv-${run}@demo.local`,
      password: 'matkhau123',
      displayName: 'Nhân Viên',
      role: 'READER',
    });
    expect(created.statusCode).toBe(201);
    const staff = await login(`nv-${run}@demo.local`, 'matkhau123');
    expect((await staff('GET', '/admin/stories')).statusCode).toBe(403);

    await admin('PATCH', `/admin/users/${created.json().id}/role`, { role: 'EDITOR' });
    expect((await staff('GET', '/admin/stories')).statusCode).toBe(200);
  });

  it('ADMIN không tự hạ quyền của chính mình', async () => {
    const admin = await login('admin@demo.local', 'admin12345');
    const me = (await admin('GET', '/auth/me')).json() as { id: string };
    const res = await admin('PATCH', `/admin/users/${me.id}/role`, { role: 'READER' });
    expect(res.statusCode).toBe(409);
  });

  it('GA chỉ nhận Measurement ID, từ chối script', async () => {
    const admin = await login('admin@demo.local', 'admin12345');
    const bad = await admin('PUT', '/admin/site-settings', { gaMeasurementId: '<script>alert(1)</script>' });
    expect(bad.statusCode).toBe(400);
    const ok = await admin('PUT', '/admin/site-settings', { gaMeasurementId: 'G-TEST12345' });
    expect(ok.statusCode).toBe(200);
    expect((await app.inject({ method: 'GET', url: '/site-settings' })).json().gaMeasurementId).toBe('G-TEST12345');
    await admin('PUT', '/admin/site-settings', { gaMeasurementId: null });
    expect((await app.inject({ method: 'GET', url: '/site-settings' })).json().gaMeasurementId).toBeNull();
  });

  it('Bearer token: dùng được, không tự tạo token khác, thu hồi xong là 401', async () => {
    const author = await login('tacgia@demo.local', 'tacgia12345');
    const created = await author('POST', '/me/tokens', { name: 'CI' });
    expect(created.statusCode).toBe(201);
    const { token, id } = created.json() as { token: string; id: string };
    expect(token.startsWith('dt_')).toBe(true);

    const listed = (await author('GET', '/me/tokens')).json() as { prefix: string }[];
    expect(JSON.stringify(listed)).not.toContain(token); // không bao giờ trả lại token đầy đủ

    const bearer = { authorization: `Bearer ${token}` };
    const stories = await app.inject({ method: 'GET', url: '/admin/stories', headers: bearer });
    expect(stories.statusCode).toBe(200);
    const escalate = await app.inject({ method: 'POST', url: '/me/tokens', headers: bearer, payload: { name: 'x' } });
    expect(escalate.statusCode).toBe(403);

    expect((await author('DELETE', `/me/tokens/${id}`)).statusCode).toBe(204);
    const after = await app.inject({ method: 'GET', url: '/admin/stories', headers: bearer });
    expect(after.statusCode).toBe(401);
  });

  it('Bearer sai trả 401, không rơi về khách ẩn danh', async () => {
    const res = await app.inject({ method: 'GET', url: '/stories', headers: { authorization: 'Bearer dt_sai' } });
    expect(res.statusCode).toBe(401);
  });
});
