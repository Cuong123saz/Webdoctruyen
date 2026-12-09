import Fastify, { type FastifyInstance } from 'fastify';
import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import type { TypeBoxTypeProvider } from '@fastify/type-provider-typebox';
import { docsEnabled, parseTrustProxy, type Env } from './config/env.ts';
import { errorsPlugin } from './plugins/errors.ts';
import { infraPlugin } from './plugins/infra.ts';
import { viewerPlugin } from './plugins/viewer.ts';
import { adminRoutes } from './modules/admin/routes.ts';
import { adsRoutes } from './modules/ads/routes.ts';
import { authRoutes } from './modules/auth/routes.ts';
import { chaptersRoutes } from './modules/chapters/routes.ts';
import { storiesRoutes } from './modules/stories/routes.ts';
import { unlockRoutes } from './modules/unlock/routes.ts';
import { cloneRoutes } from './modules/clone/routes.ts';
import { settingsRoutes } from './modules/settings/routes.ts';
import { tokensRoutes } from './modules/tokens/routes.ts';
import { usersRoutes } from './modules/users/routes.ts';
import { uploadsRoutes } from './modules/uploads/routes.ts';

export async function buildApp(env: Env, opts: { startWorkers?: boolean } = {}): Promise<FastifyInstance> {
  const app = Fastify({
    logger:
      env.NODE_ENV === 'test'
        ? false
        : {
            level: env.LOG_LEVEL,
            redact: ['req.headers.cookie', 'req.headers.authorization'],
            ...(env.NODE_ENV === 'development' ? { transport: { target: 'pino-pretty' } } : {}),
          },
    // Chỉ tin X-Forwarded-For từ proxy đã cấu hình; xem TRUST_PROXY trong config/env.ts.
    trustProxy: parseTrustProxy(env.TRUST_PROXY),
    ajv: { customOptions: { removeAdditional: 'all', coerceTypes: true, useDefaults: true } },
  }).withTypeProvider<TypeBoxTypeProvider>();

  await app.register(errorsPlugin);
  await app.register(infraPlugin, { env });
  await app.register(cookie, { secret: env.COOKIE_SECRET });
  await app.register(cors, { origin: env.WEB_ORIGIN, credentials: true });
  await app.register(rateLimit, { global: false, redis: app.redis });
  const docs = docsEnabled(env);
  // Không có /docs ở production: lộ toàn bộ route quản trị giúp kẻ tấn công dò đường.
  if (docs) await app.register(swagger, {
    openapi: {
      info: { title: 'Doc Truyen API', version: '0.2.0', description: 'Xác thực: cookie phiên (web) hoặc header `Authorization: Bearer dt_...` (tạo token ở trang Quản trị → API và token).' },
      servers: [
        { url: '/api', description: 'Qua web (cùng domain, khuyên dùng)' },
        { url: '/', description: 'Gọi thẳng API' },
      ],
      components: { securitySchemes: { bearer: { type: 'http', scheme: 'bearer' } } },
      security: [{ bearer: [] }],
    },
  });
  if (docs) await app.register(swaggerUi, { routePrefix: '/docs', uiConfig: { docExpansion: 'list', persistAuthorization: true } });
  await app.register(viewerPlugin);

  app.get('/health', { schema: { hide: true } }, async () => {
    await app.prisma.$queryRaw`SELECT 1`;
    await app.redis.ping();
    return { status: 'ok' };
  });
  if (docs) app.get('/openapi.json', { schema: { hide: true } }, async () => app.swagger());

  await app.register(storiesRoutes);
  await app.register(chaptersRoutes);
  await app.register(adsRoutes);
  await app.register(unlockRoutes);
  await app.register(authRoutes);
  await app.register(settingsRoutes);
  await app.register(uploadsRoutes);
  await app.register(adminRoutes, { prefix: '/admin' });
  await app.register(usersRoutes, { prefix: '/admin' });
  await app.register(tokensRoutes, { prefix: '/me' });
  await app.register(cloneRoutes, { prefix: '/admin', startWorker: opts.startWorkers ?? true });

  return app;
}
