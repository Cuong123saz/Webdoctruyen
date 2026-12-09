import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { isSafeTargetUrl, statsKey } from '../src/modules/ads/service.ts';
import { vnDateKey } from '../src/lib/time.ts';
import { CookieJar, createTestApp } from './helpers.ts';

const PNG_1PX = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

function multipartBody(content: Buffer) {
  const boundary = '----ads' + Date.now();
  const head = `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="banner.png"\r\nContent-Type: image/png\r\n\r\n`;
  return {
    payload: Buffer.concat([Buffer.from(head), content, Buffer.from(`\r\n--${boundary}--\r\n`)]),
    contentType: `multipart/form-data; boundary=${boundary}`,
  };
}

type Slot = { id: string; key: string; enabled: boolean; config: Record<string, unknown> };

describe('isSafeTargetUrl', () => {
  it('chỉ nhận https có tên miền, không nhận user:pass', () => {
    expect(isSafeTargetUrl('https://shop.example.com/khuyen-mai?utm_source=doctruyen')).toBe(true);
    expect(isSafeTargetUrl('http://shop.example.com')).toBe(false);
    expect(isSafeTargetUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeTargetUrl('https://user:pass@evil.com')).toBe(false);
    expect(isSafeTargetUrl('https://localhost/')).toBe(false);
    expect(isSafeTargetUrl('//evil.com')).toBe(false);
  });
});

describe('quảng cáo thật: trực tiếp + AdSense', () => {
  let app: FastifyInstance;
  const admin = new CookieJar();
  const editor = new CookieJar();
  let home: Slot;
  let unlock: Slot;

  const as = (jar: CookieJar) => async (method: 'GET' | 'POST' | 'PATCH' | 'PUT', url: string, payload?: object) => {
    const res = await app.inject({ method, url, payload, headers: { cookie: jar.header() } });
    jar.store(res);
    return res;
  };
  const call = as(admin);

  beforeAll(async () => {
    app = await createTestApp();
    await call('POST', '/auth/login', { email: 'admin@demo.local', password: 'admin12345' });
    await as(editor)('POST', '/auth/login', { email: 'editor@demo.local', password: 'editor12345' });
    const slots = (await call('GET', '/admin/ad-slots')).json() as Slot[];
    home = slots.find((s) => s.key === 'home.top')!;
    unlock = slots.find((s) => s.key === 'reader.unlock')!;
  });
  afterAll(async () => {
    // Trả slot về như seed để không ảnh hưởng file test khác dùng chung DB
    await call('PATCH', `/admin/ad-slots/${home.id}`, { enabled: home.enabled, config: home.config });
    await call('PUT', '/admin/site-settings', { adsenseClientId: null });
    await app.close();
  });

  it('từ chối config có trường lạ hoặc link không phải https', async () => {
    const extra = await call('PATCH', `/admin/ad-slots/${home.id}`, { config: { source: 'direct', html: '<script>alert(1)</script>' } });
    expect(extra.statusCode).toBe(400);

    for (const targetUrl of ['http://shop.example.com', 'javascript:alert(1)', 'https://a.com/"><script>']) {
      const res = await call('PATCH', `/admin/ad-slots/${home.id}`, { config: { source: 'direct', sponsor: 'A', targetUrl } });
      expect(res.statusCode, targetUrl).toBe(400);
    }
    const noLink = await call('PATCH', `/admin/ad-slots/${home.id}`, { config: { source: 'direct', sponsor: 'A' } });
    expect(noLink.json().code).toBe('INVALID_AD_CONFIG');
    const userinfo = await call('PATCH', `/admin/ad-slots/${home.id}`, { config: { source: 'direct', sponsor: 'A', targetUrl: 'https://u:p@evil.com' } });
    expect(userinfo.json().code).toBe('INVALID_AD_CONFIG');
  });

  it('AdSense cần mã đơn vị chỉ gồm số; vị trí có thưởng không đổi nguồn được', async () => {
    expect((await call('PATCH', `/admin/ad-slots/${home.id}`, { config: { source: 'adsense' } })).json().code).toBe('INVALID_AD_CONFIG');
    expect((await call('PATCH', `/admin/ad-slots/${home.id}`, { config: { source: 'adsense', adSlotId: '12"><x' } })).statusCode).toBe(400);
    expect((await call('PATCH', `/admin/ad-slots/${home.id}`, { config: { source: 'adsense', adSlotId: '1234567890' } })).statusCode).toBe(200);
    expect((await call('PATCH', `/admin/ad-slots/${unlock.id}`, { config: { source: 'adsense', adSlotId: '1234567890' } })).statusCode).toBe(400);
    expect((await call('PATCH', `/admin/ad-slots/${unlock.id}`, { config: { adUnitPath: 'javascript:alert(1)' } })).statusCode).toBe(400);
  });

  it('upload banner quảng cáo: admin được, biên tập viên bị chặn', async () => {
    const body = multipartBody(PNG_1PX);
    const ok = await app.inject({ method: 'POST', url: '/admin/uploads/ad', payload: body.payload, headers: { cookie: admin.header(), 'content-type': body.contentType } });
    expect(ok.statusCode).toBe(201);
    expect(ok.json().url).toMatch(/^\/api\/uploads\/ads\/[a-f0-9]{24}\.png$/);
    const denied = await app.inject({ method: 'POST', url: '/admin/uploads/ad', payload: body.payload, headers: { cookie: editor.header(), 'content-type': body.contentType } });
    expect(denied.statusCode).toBe(403);
  });

  it('click đi qua API: 302 tới link trong DB, đếm 1 lần mỗi IP, không lộ link ở API công khai', async () => {
    const targetUrl = 'https://shop.example.com/sale?utm_source=doctruyen';
    const patch = await call('PATCH', `/admin/ad-slots/${home.id}`, {
      enabled: true,
      config: { source: 'direct', width: 970, height: 90, imageUrl: '/api/uploads/ads/x.png', sponsor: 'Shop', cta: 'Mua', targetUrl },
    });
    expect(patch.statusCode).toBe(200);

    const pub = ((await app.inject({ method: 'GET', url: '/ads/slots' })).json() as Slot[]).find((s) => s.key === 'home.top')!;
    expect(pub.config.targetUrl).toBeUndefined();
    expect(pub.config.hasLink).toBe(true);

    const key = statsKey(vnDateKey());
    const before = Number((await app.redis.hget(key, 'home.top:click')) ?? 0);

    const click = await app.inject({ method: 'GET', url: '/ads/click/home.top?url=https://evil.com', remoteAddress: '203.0.113.7' });
    expect(click.statusCode).toBe(302);
    expect(click.headers.location).toBe(targetUrl); // query ?url= bị bỏ qua hoàn toàn
    expect(click.headers['cache-control']).toBe('no-store');
    await app.inject({ method: 'GET', url: '/ads/click/home.top', remoteAddress: '203.0.113.7' });
    await app.inject({ method: 'GET', url: '/ads/click/home.top', remoteAddress: '203.0.113.8' });
    expect(Number(await app.redis.hget(key, 'home.top:click'))).toBe(before + 2);

    // Trình duyệt tự báo click cho slot direct: bỏ qua, tránh đếm đôi
    await app.inject({ method: 'POST', url: '/ads/events', payload: { slotKey: 'home.top', type: 'click' } });
    expect(Number(await app.redis.hget(key, 'home.top:click'))).toBe(before + 2);
  });

  it('click slot không tồn tại / đã tắt / không phải direct: về trang chủ web, không ra JSON lỗi', async () => {
    for (const key of ['khong-co', 'reader.unlock']) {
      const res = await app.inject({ method: 'GET', url: `/ads/click/${key}` });
      expect(res.statusCode, key).toBe(302);
      expect(res.headers.location).toBe(`${app.config.WEB_ORIGIN}/`);
    }
    await call('PATCH', `/admin/ad-slots/${home.id}`, { enabled: false });
    const off = await app.inject({ method: 'GET', url: '/ads/click/home.top' });
    expect(off.headers.location).toBe(`${app.config.WEB_ORIGIN}/`);
    expect((await app.inject({ method: 'GET', url: `/ads/click/${encodeURIComponent('https://evil.com')}` })).statusCode).toBe(400);
  });

  it('mã nhà xuất bản AdSense chỉ nhận ca-pub-<16 số>, không đụng GA khi chỉ gửi AdSense', async () => {
    expect((await call('PUT', '/admin/site-settings', { adsenseClientId: '<script>alert(1)</script>' })).statusCode).toBe(400);
    expect((await call('PUT', '/admin/site-settings', { adsenseClientId: 'ca-pub-123' })).statusCode).toBe(400);
    expect((await call('PUT', '/admin/site-settings', {})).statusCode).toBe(400);
    await call('PUT', '/admin/site-settings', { gaMeasurementId: 'G-KEEP1234' });
    const ok = await call('PUT', '/admin/site-settings', { adsenseClientId: 'ca-pub-1234567890123456' });
    expect(ok.statusCode).toBe(200);
    const pub = (await app.inject({ method: 'GET', url: '/site-settings' })).json();
    expect(pub).toEqual({ gaMeasurementId: 'G-KEEP1234', adsenseClientId: 'ca-pub-1234567890123456' });
    await call('PUT', '/admin/site-settings', { gaMeasurementId: null });
  });
});
