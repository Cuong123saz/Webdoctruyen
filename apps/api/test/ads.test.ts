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
    await app.prisma.adCampaign.deleteMany({ where: { slotId: home.id } });
    await call('PUT', '/admin/site-settings', { adsenseClientId: null });
    await app.close();
  });

  it('trường lạ trong config bị gỡ bỏ, không bao giờ được lưu (không có ô nào nhận HTML/script)', async () => {
    // ajv removeAdditional: 'all' cắt mọi trường ngoài schema trước khi vào handler
    const extra = await call('PATCH', `/admin/ad-slots/${home.id}`, { config: { source: 'demo', html: '<script>alert(1)</script>' } });
    expect(extra.statusCode).toBe(200);
    expect(extra.json().config).not.toHaveProperty('html');
  });

  it('chiến dịch: chỉ nhận link https có tên miền, cần ảnh hoặc tên nhà tài trợ, ngày kết thúc sau ngày bắt đầu', async () => {
    const create = (body: object) => call('POST', `/admin/ad-slots/${home.id}/campaigns`, { name: 'Test', ...body });
    for (const targetUrl of ['http://shop.example.com', 'javascript:alert(1)', 'https://a.com/"><script>']) {
      expect((await create({ sponsor: 'A', targetUrl })).statusCode, targetUrl).toBe(400);
    }
    expect((await create({ sponsor: 'A', targetUrl: 'https://u:p@evil.com' })).json().code).toBe('INVALID_AD_CAMPAIGN');
    expect((await create({ targetUrl: 'https://shop.example.com' })).json().code).toBe('INVALID_AD_CAMPAIGN');
    const badDates = await create({ sponsor: 'A', targetUrl: 'https://shop.example.com', startsAt: '2026-12-31T00:00:00Z', endsAt: '2026-12-01T00:00:00Z' });
    expect(badDates.json().code).toBe('INVALID_AD_CAMPAIGN');
    expect((await call('POST', `/admin/ad-slots/${unlock.id}/campaigns`, { name: 'X', sponsor: 'A', targetUrl: 'https://shop.example.com' })).statusCode).toBe(400);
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

  it('xoay vòng + lịch chạy: chỉ chiến dịch trong lịch ra API công khai, không lộ link đích', async () => {
    const day = 86_400_000;
    await call('PATCH', `/admin/ad-slots/${home.id}`, { enabled: true, config: { source: 'direct', width: 970, height: 90 } });
    const mk = async (name: string, extra: object) =>
      (await call('POST', `/admin/ad-slots/${home.id}/campaigns`, { name, sponsor: name, targetUrl: `https://${name}.example.com/`, ...extra })).json() as { id: string; status: string };
    const running = await mk('dangchay', { weight: 3, imageUrl: '/api/uploads/ads/a.png', mobileImageUrl: '/api/uploads/ads/m.png' });
    const later = await mk('saunay', { startsAt: new Date(Date.now() + day).toISOString() });
    const ended = await mk('hethan', { endsAt: new Date(Date.now() - day).toISOString() });
    const paused = await mk('tamdung', { enabled: false });
    expect([running.status, later.status, ended.status, paused.status]).toEqual(['running', 'scheduled', 'ended', 'paused']);

    const pub = ((await app.inject({ method: 'GET', url: '/ads/slots' })).json() as (Slot & { campaigns: { id: string; weight: number; mobileImageUrl: string }[] })[]).find((s) => s.key === 'home.top')!;
    expect(pub.campaigns.map((c) => c.id)).toEqual([running.id]);
    expect(pub.campaigns[0]).toMatchObject({ weight: 3, mobileImageUrl: '/api/uploads/ads/m.png' });
    expect(JSON.stringify(pub)).not.toContain('example.com');

    // Chiến dịch hết hạn/chưa tới ngày: click về trang chủ, không tới link
    for (const c of [later, ended, paused]) {
      const res = await app.inject({ method: 'GET', url: `/ads/click/home.top/${c.id}` });
      expect(res.headers.location).toBe(`${app.config.WEB_ORIGIN}/`);
    }
  });

  it('click đi qua API: 302 tới link trong DB, đếm 1 lần mỗi IP, có số theo chiến dịch và CSV báo cáo', async () => {
    const slot = ((await call('GET', '/admin/ad-slots')).json() as (Slot & { campaigns: { id: string; name: string }[] })[]).find((s) => s.key === 'home.top')!;
    const c = slot.campaigns.find((x) => x.name === 'dangchay')!;
    const key = statsKey(vnDateKey());
    const before = Number((await app.redis.hget(key, `c:${c.id}:click`)) ?? 0);

    const click = await app.inject({ method: 'GET', url: `/ads/click/home.top/${c.id}?url=https://evil.com`, remoteAddress: '203.0.113.7' });
    expect(click.statusCode).toBe(302);
    expect(click.headers.location).toBe('https://dangchay.example.com/'); // query ?url= bị bỏ qua hoàn toàn
    expect(click.headers['cache-control']).toBe('no-store');
    await app.inject({ method: 'GET', url: `/ads/click/home.top/${c.id}`, remoteAddress: '203.0.113.7' });
    await app.inject({ method: 'GET', url: `/ads/click/home.top/${c.id}`, remoteAddress: '203.0.113.8' });
    expect(Number(await app.redis.hget(key, `c:${c.id}:click`))).toBe(before + 2);

    // Trình duyệt tự báo click cho slot direct: bỏ qua, tránh đếm đôi. Hiển thị thì đếm cả theo chiến dịch.
    await app.inject({ method: 'POST', url: '/ads/events', payload: { slotKey: 'home.top', type: 'click', campaignId: c.id } });
    expect(Number(await app.redis.hget(key, `c:${c.id}:click`))).toBe(before + 2);
    await app.inject({ method: 'POST', url: '/ads/events', payload: { slotKey: 'home.top', type: 'impression', campaignId: c.id } });
    await app.inject({ method: 'POST', url: '/ads/events', payload: { slotKey: 'home.top', type: 'impression', campaignId: 'cua-slot-khac' } });
    expect(await app.redis.hget(key, 'c:cua-slot-khac:impression')).toBeNull();

    const report = (await call('GET', `/admin/ad-campaigns/${c.id}/report?days=7`)).json();
    expect(report.days).toHaveLength(7);
    expect(report.totals.clicks).toBeGreaterThanOrEqual(2);
    expect(report.totals.impressions).toBeGreaterThanOrEqual(1);
    const history = (await call('GET', '/admin/stats/ads/history?days=7')).json();
    expect(history.slots.find((s: { slotKey: string }) => s.slotKey === 'home.top').days.at(-1).clicks).toBeGreaterThanOrEqual(2);

    const csv = await call('GET', `/admin/ad-campaigns/${c.id}/report.csv?days=7`);
    expect(csv.headers['content-type']).toContain('text/csv');
    expect(csv.body).toContain('"Ngày","Hiển thị","Nhấp","CTR"');
    expect((await as(editor)('GET', `/admin/ad-campaigns/${c.id}/report.csv`)).statusCode).toBe(200); // biên tập viên có stats:view
    expect((await as(editor)('PATCH', `/admin/ad-campaigns/${c.id}`, { weight: 5 })).statusCode).toBe(403);
  });

  it('click chiến dịch không tồn tại / slot tắt / key bậy: về trang chủ hoặc 400, không ra JSON lỗi cho người đọc', async () => {
    for (const url of ['/ads/click/khong-co/abc', '/ads/click/reader.unlock/abc']) {
      const res = await app.inject({ method: 'GET', url });
      expect(res.statusCode, url).toBe(302);
      expect(res.headers.location).toBe(`${app.config.WEB_ORIGIN}/`);
    }
    expect((await app.inject({ method: 'GET', url: `/ads/click/${encodeURIComponent('https://evil.com')}/abc` })).statusCode).toBe(400);
  });

  it('mã nhà xuất bản AdSense nhận pub-/ca-pub- + 16 số, không đụng GA khi chỉ gửi AdSense', async () => {
    expect((await call('PUT', '/admin/site-settings', { adsenseClientId: '<script>alert(1)</script>' })).statusCode).toBe(400);
    expect((await call('PUT', '/admin/site-settings', { adsenseClientId: 'ca-pub-123' })).statusCode).toBe(400);
    // Dán đúng thứ AdSense hiển thị ("pub-…") cũng được, lưu dạng ca-pub-…
    expect((await call('PUT', '/admin/site-settings', { adsenseClientId: 'pub-6543210987654321' })).json().adsenseClientId).toBe('ca-pub-6543210987654321');
    expect((await call('PUT', '/admin/site-settings', {})).statusCode).toBe(400);
    await call('PUT', '/admin/site-settings', { gaMeasurementId: 'G-KEEP1234' });
    const ok = await call('PUT', '/admin/site-settings', { adsenseClientId: 'ca-pub-1234567890123456' });
    expect(ok.statusCode).toBe(200);
    const pub = (await app.inject({ method: 'GET', url: '/site-settings' })).json();
    expect(pub).toEqual({ gaMeasurementId: 'G-KEEP1234', adsenseClientId: 'ca-pub-1234567890123456' });
    await call('PUT', '/admin/site-settings', { gaMeasurementId: null });
  });
});
