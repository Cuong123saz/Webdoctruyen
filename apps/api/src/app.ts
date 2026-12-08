import Fastify, { type FastifyInstance } from 'fastify';
import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import swagger from '@fastify/swagger';
import type { TypeBoxTypeProvider } from '@fastify/type-provider-typebox';
import type { Env } from './config/env.ts';
import { errorsPlugin } from './plugins/errors.ts';
import { infraPlugin } from './plugins/infra.ts';
import { viewerPlugin } from './plugins/viewer.ts';
import { adminRoutes } from './modules/admin/routes.ts';
import { adsRoutes } from './modules/ads/routes.ts';
import { authRoutes } from './modules/auth/routes.ts';
import { chaptersRoutes } from './modules/chapters/routes.ts';
import { storiesRoutes } from './modules/stories/routes.ts';
import { unlockRoutes } from './modules/unlock/routes.ts';

export async function buildApp(env: Env): Promise<FastifyInstance> {
  const app = Fastify({
    logger:
      env.NODE_ENV === 'test'
        ? false
        : {
            level: env.LOG_LEVEL,
            redact: ['req.headers.cookie', 'req.headers.authorization'],
            ...(env.NODE_ENV === 'development' ? { transport: { target: 'pino-pretty' } } : {}),
          },
    trustProxy: true,
    ajv: { customOptions: { removeAdditional: 'all', coerceTypes: true, useDefaults: true } },
  }).withTypeProvider<TypeBoxTypeProvider>();

  await app.register(errorsPlugin);
  await app.register(infraPlugin, { env });
  await app.register(cookie, { secret: env.COOKIE_SECRET });
  await app.register(cors, { origin: env.WEB_ORIGIN, credentials: true });
  await app.register(rateLimit, { global: false, redis: app.redis });
  await app.register(swagger, { openapi: { info: { title: 'Doc Truyen API', version: '0.1.0' } } });
  await app.register(viewerPlugin);

  app.get('/health', { schema: { hide: true } }, async () => {
    await app.prisma.$queryRaw`SELECT 1`;
    await app.redis.ping();
    return { status: 'ok' };
  });
  app.get('/openapi.json', { schema: { hide: true } }, async () => app.swagger());

  await app.register(storiesRoutes);
  await app.register(chaptersRoutes);
  await app.register(adsRoutes);
  await app.register(unlockRoutes);
  await app.register(authRoutes);
  await app.register(adminRoutes, { prefix: '/admin' });

  return app;
}
