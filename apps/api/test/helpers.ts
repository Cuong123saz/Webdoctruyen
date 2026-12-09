import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { buildApp } from '../src/app.ts';
import { loadEnv } from '../src/config/env.ts';

export async function createTestApp(
  overrides: Record<string, string> = {},
  opts: { startWorkers?: boolean } = {},
): Promise<FastifyInstance> {
  const env = loadEnv({
    NODE_ENV: 'test',
    DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgresql://app:app@localhost:5432/doctruyen_test',
    REDIS_URL: process.env.TEST_REDIS_URL ?? 'redis://localhost:6379/15',
    COOKIE_SECRET: 'test-secret-test-secret-test-secret-123',
    UNLOCK_MIN_AD_SECONDS: '0',
    ...overrides,
  });
  const app = await buildApp(env, { startWorkers: opts.startWorkers ?? false });
  await app.redis.flushdb();
  return app;
}

/** Giữ cookie giữa các request, giống trình duyệt. */
export class CookieJar {
  private jar = new Map<string, string>();

  header(): string {
    return [...this.jar].map(([k, v]) => `${k}=${v}`).join('; ');
  }

  store(res: LightMyRequestResponse): void {
    for (const c of res.cookies) this.jar.set(c.name, c.value);
  }
}
