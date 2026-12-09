import { clientIp, parseHops } from '../../web/forwarded-ip.mjs';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { loadEnv } from '../src/config/env.ts';
import { createTurnstileVerifier } from '../src/lib/turnstile.ts';
import { createAdsService } from '../src/modules/ads/service.ts';
import { createChaptersService } from '../src/modules/chapters/service.ts';
import { createUnlockService } from '../src/modules/unlock/service.ts';
import { createUnlockSettings } from '../src/modules/unlock/settings.ts';
import type { Viewer } from '../src/plugins/viewer.ts';
import { createTestApp } from './helpers.ts';

const STORY = 'ngon-den-cuoi-pho'; // seed: 20 chương miễn phí, 30 chương

const base = {
  DATABASE_URL: 'postgresql://x@localhost/x',
  REDIS_URL: 'redis://localhost',
  COOKIE_SECRET: 'prod-secret-prod-secret-prod-secret-123',
};
const prod = (extra: Record<string, string> = {}) => loadEnv({ ...base, NODE_ENV: 'production', UNLOCK_ALLOWED_PROVIDERS: 'gpt', ...extra });

describe('P0-5: production không khởi động với cấu hình nguy hiểm', () => {
  it('cấu hình sạch thì chạy được', () => {
    expect(() => prod()).not.toThrow();
  });

  it('provider "mock" bị cấm (mặc định .env.example là mock,gpt)', () => {
    expect(() => loadEnv({ ...base, NODE_ENV: 'production' })).toThrow(/mock/);
    expect(() => prod({ UNLOCK_ALLOWED_PROVIDERS: 'gpt, mock' })).toThrow(/mock/);
  });

  it('cấm SSRF mở, COOKIE_SECRET mẫu, thời gian quảng cáo quá ngắn', () => {
    expect(() => prod({ CLONE_ALLOW_PRIVATE_HOSTS: 'true' })).toThrow(/SSRF/);
    expect(() => prod({ COOKIE_SECRET: 'change-me-to-a-long-random-string-at-least-32-chars' })).toThrow(/COOKIE_SECRET/);
    expect(() => prod({ UNLOCK_MIN_AD_SECONDS: '1' })).toThrow(/UNLOCK_MIN_AD_SECONDS/);
  });

  it('dev/test vẫn dùng mock được', () => {
    expect(() => loadEnv({ ...base, NODE_ENV: 'development' })).not.toThrow();
  });
});

describe('P0-5: /docs không công khai ở production', () => {
  let prodApp: FastifyInstance;
  let testApp: FastifyInstance;
  beforeAll(async () => {
    prodApp = await createTestApp({ NODE_ENV: 'production', UNLOCK_ALLOWED_PROVIDERS: 'gpt', UNLOCK_MIN_AD_SECONDS: '5', LOG_LEVEL: 'silent' });
    testApp = await createTestApp();
  });
  afterAll(async () => {
    await prodApp.close();
    await testApp.close();
  });

  it('production: /docs và /openapi.json trả 404', async () => {
    expect((await prodApp.inject({ method: 'GET', url: '/docs' })).statusCode).toBe(404);
    expect((await prodApp.inject({ method: 'GET', url: '/openapi.json' })).statusCode).toBe(404);
  });

  it('dev/test: vẫn có /openapi.json', async () => {
    expect((await testApp.inject({ method: 'GET', url: '/openapi.json' })).statusCode).toBe(200);
  });

  it('DOCS_ENABLED=true bật lại được khi thật sự cần', () => {
    expect(prod({ DOCS_ENABLED: 'true' }).DOCS_ENABLED).toBe(true);
  });
});

describe('P0-3: không lách rate limit bằng X-Forwarded-For giả', () => {
  let app: FastifyInstance;
  beforeAll(async () => {
    app = await createTestApp();
  });
  afterAll(async () => {
    await app.close();
  });
  beforeEach(async () => {
    await app.redis.flushdb();
  });

  const login = (remoteAddress: string, xff: string) =>
    app.inject({
      method: 'POST',
      url: '/auth/login',
      remoteAddress,
      headers: { 'x-forwarded-for': xff },
      payload: { email: 'khong-ton-tai@demo.local', password: 'sai-mat-khau' },
    });

  it('TRUST_PROXY=true bị từ chối ngay khi khởi động', () => {
    expect(() => loadEnv({ ...base, TRUST_PROXY: 'true' })).toThrow(/TRUST_PROXY/);
  });

  it('client gọi thẳng API (không qua proxy tin cậy): header XFF bị bỏ qua', async () => {
    const codes: number[] = [];
    for (let i = 0; i < 12; i++) codes.push((await login('203.0.113.50', `10.0.0.${i}`)).statusCode);
    expect(codes.slice(0, 10).every((c) => c === 401)).toBe(true);
    expect(codes.slice(10)).toEqual([429, 429]);
  });

  it('qua proxy tin cậy (Next trên loopback): đổi phần XFF do client tự thêm cũng không lách được', async () => {
    // Next nối IP thật vào cuối; phần bên trái là thứ client tự gửi lên.
    const codes: number[] = [];
    for (let i = 0; i < 12; i++) codes.push((await login('127.0.0.1', `1.2.3.${i}, 198.51.100.77`)).statusCode);
    expect(codes.slice(10)).toEqual([429, 429]);
  });
});

describe('P0-4: làm cứng mở khóa chương', () => {
  let app: FastifyInstance;
  beforeAll(async () => {
    app = await createTestApp({ UNLOCK_MAX_PER_DAY: '2', UNLOCK_MAX_PER_HOUR: '30' });
  });
  afterAll(async () => {
    await app.close();
  });
  beforeEach(async () => {
    await app.redis.flushdb();
  });

  const viewer = (anonId: string): Viewer => ({ anonId, user: null, via: 'anonymous' });
  const service = (captcha: ((token: string, ip: string) => Promise<boolean>) | null) =>
    createUnlockService({
      prisma: app.prisma,
      redis: app.redis,
      env: app.config,
      chapters: createChaptersService(app.prisma, app.redis, { unlockMode: app.config.UNLOCK_MODE }),
      ads: createAdsService(app.prisma, app.redis),
      settings: createUnlockSettings(app.prisma, app.redis, { noFillPerDay: 3 }),
      captcha,
    });

  it('trần theo ngày: đổi chương vẫn bị chặn khi vượt UNLOCK_MAX_PER_DAY', async () => {
    const start = (n: number) =>
      app.inject({ method: 'POST', url: '/unlock-sessions', remoteAddress: '203.0.113.60', headers: { cookie: '' }, payload: { storySlug: STORY, chapterNumber: n } });
    // cùng một người xem: giữ cookie aid
    const first = await start(21);
    expect(first.statusCode).toBe(201);
    const aid = first.cookies.find((c) => c.name === 'aid')?.value ?? '';
    const again = (n: number) =>
      app.inject({ method: 'POST', url: '/unlock-sessions', remoteAddress: '203.0.113.60', headers: { cookie: `aid=${aid}` }, payload: { storySlug: STORY, chapterNumber: n } });
    expect((await again(22)).statusCode).toBe(201);
    const third = await again(23);
    expect(third.statusCode).toBe(429);
    expect(third.json().code).toBe('UNLOCK_DAILY_LIMIT');
  });

  it('bật captcha: thiếu token 400, token sai 403, token đúng mới có phiên', async () => {
    const seen: string[] = [];
    const svc = service(async (token, ip) => {
      seen.push(`${token}@${ip}`);
      return token === 'ok-token';
    });
    await expect(svc.start(STORY, 21, viewer('a1'), '203.0.113.70')).rejects.toMatchObject({ statusCode: 400, code: 'CAPTCHA_REQUIRED' });
    await expect(svc.start(STORY, 21, viewer('a2'), '203.0.113.70', 'bad')).rejects.toMatchObject({ statusCode: 403, code: 'CAPTCHA_FAILED' });
    await expect(svc.start(STORY, 21, viewer('a3'), '203.0.113.71', 'ok-token')).resolves.toHaveProperty('sessionId');
    // IP thật được gửi cho Cloudflare để đối chiếu
    expect(seen).toEqual(['bad@203.0.113.70', 'ok-token@203.0.113.71']);
  });

  it('complete không còn ngầm mặc định provider "mock"', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/unlock-sessions/00000000-0000-4000-8000-000000000000/complete',
      payload: { result: 'granted' },
    });
    expect(res.statusCode).toBe(400);
  });

  it('Turnstile verifier: fail closed khi Cloudflare lỗi hoặc trả success=false', async () => {
    const ok = createTurnstileVerifier('s', (async () => new Response(JSON.stringify({ success: true }))) as typeof fetch);
    const no = createTurnstileVerifier('s', (async () => new Response(JSON.stringify({ success: false }))) as typeof fetch);
    const down = createTurnstileVerifier('s', (async () => {
      throw new Error('network');
    }) as typeof fetch);
    const err500 = createTurnstileVerifier('s', (async () => new Response('x', { status: 500 })) as typeof fetch);
    expect(await ok('t', '1.1.1.1')).toBe(true);
    expect(await no('t', '1.1.1.1')).toBe(false);
    expect(await down('t', '1.1.1.1')).toBe(false);
    expect(await err500('t', '1.1.1.1')).toBe(false);
  });
});

describe('P0: web chuẩn hóa X-Forwarded-For trước khi chuyển sang API', () => {
  it('Next nhận thẳng từ Internet (hops=0): bỏ header client gửi, dùng IP socket', () => {
    expect(clientIp('198.51.100.7', '9.9.9.1', 0)).toBe('198.51.100.7');
    expect(clientIp('198.51.100.7', undefined, 0)).toBe('198.51.100.7');
  });

  it('sau 1 proxy (nginx): chỉ lấy IP do nginx ghi, bỏ phần client tự chèn phía trước', () => {
    expect(clientIp('127.0.0.1', '9.9.9.1, 9.9.9.2, 198.51.100.7', 1)).toBe('198.51.100.7');
    expect(clientIp('127.0.0.1', '198.51.100.7', 1)).toBe('198.51.100.7');
    expect(clientIp('127.0.0.1', ['9.9.9.1', '198.51.100.7'], 1)).toBe('198.51.100.7');
    expect(clientIp('127.0.0.1', undefined, 1)).toBe('127.0.0.1');
  });

  it('sau 2 proxy (Cloudflare → nginx)', () => {
    expect(clientIp('127.0.0.1', 'gia-mao, 198.51.100.7, 172.70.1.1', 2)).toBe('198.51.100.7');
  });

  it('WEB_TRUST_PROXY_HOPS lạ thì dừng khởi động', () => {
    expect(parseHops(undefined)).toBe(0);
    expect(parseHops('1')).toBe(1);
    expect(() => parseHops('true')).toThrow(/WEB_TRUST_PROXY_HOPS/);
  });
});
