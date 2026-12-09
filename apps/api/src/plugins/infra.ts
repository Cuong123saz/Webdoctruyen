import fp from 'fastify-plugin';
import { Redis } from 'ioredis';
import { createPrismaClient, type PrismaClient } from '@doc-truyen/db';
import type { Env } from '../config/env.ts';
import { closeRedis } from '../lib/redis.ts';

declare module 'fastify' {
  interface FastifyInstance {
    config: Env;
    prisma: PrismaClient;
    redis: Redis;
  }
}

/** Kết nối PostgreSQL và Redis, đóng gọn khi server tắt. */
export const infraPlugin = fp<{ env: Env }>(
  async (app, { env }) => {
    const prisma = createPrismaClient(env.DATABASE_URL);
    const redis = new Redis(env.REDIS_URL, { maxRetriesPerRequest: 2, lazyConnect: true });
    await redis.connect();
    await prisma.$connect();

    app.decorate('config', env);
    app.decorate('prisma', prisma);
    app.decorate('redis', redis);

    app.addHook('onClose', async () => {
      await prisma.$disconnect();
      await closeRedis(redis);
    });
  },
  { name: 'infra' },
);
