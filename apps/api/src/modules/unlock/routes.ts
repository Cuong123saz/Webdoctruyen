import { Type } from '@sinclair/typebox';
import type { FastifyPluginAsyncTypebox } from '@fastify/type-provider-typebox';
import { ChapterView, CompleteUnlockBody, CreateUnlockSessionBody, ErrorResponse, UnlockSession } from '@doc-truyen/shared';
import { createTurnstileVerifier } from '../../lib/turnstile.ts';
import { createAdsService } from '../ads/service.ts';
import { createChaptersService } from '../chapters/service.ts';
import { createUnlockService } from './service.ts';
import { createUnlockSettings } from './settings.ts';

export const unlockRoutes: FastifyPluginAsyncTypebox = async (app) => {
  const service = createUnlockService({
    prisma: app.prisma,
    redis: app.redis,
    env: app.config,
    chapters: createChaptersService(app.prisma, app.redis, { unlockMode: app.config.UNLOCK_MODE }),
    ads: createAdsService(app.prisma, app.redis),
    settings: createUnlockSettings(app.prisma, app.redis, { noFillPerDay: app.config.UNLOCK_NO_FILL_PER_DAY }),
    captcha: app.config.TURNSTILE_SECRET_KEY ? createTurnstileVerifier(app.config.TURNSTILE_SECRET_KEY) : null,
  });
  if (!app.config.TURNSTILE_SECRET_KEY && app.config.NODE_ENV === 'production') {
    app.log.warn('TURNSTILE_SECRET_KEY chưa đặt: mở khóa chương không có xác minh phía server, bot gọi thẳng API được');
  }

  const errors = { 400: ErrorResponse, 401: ErrorResponse, 403: ErrorResponse, 404: ErrorResponse, 409: ErrorResponse, 410: ErrorResponse, 429: ErrorResponse };

  app.post(
    '/unlock-sessions',
    {
      config: { rateLimit: { max: 20, timeWindow: '1 minute' } },
      schema: { tags: ['unlock'], body: CreateUnlockSessionBody, response: { 201: UnlockSession, ...errors } },
    },
    async (request, reply) => {
      const session = await service.start(request.body.storySlug, request.body.chapterNumber, request.viewer, request.ip, request.body.captchaToken);
      return reply.status(201).send(session);
    },
  );

  app.post(
    '/unlock-sessions/:sessionId/complete',
    {
      config: { rateLimit: { max: 20, timeWindow: '1 minute' } },
      schema: {
        tags: ['unlock'],
        params: Type.Object({ sessionId: Type.String({ format: 'uuid' }) }),
        body: Type.Composite([
          CompleteUnlockBody,
          Type.Object({ provider: Type.String({ minLength: 1, maxLength: 20 }) }),
        ]),
        response: { 200: ChapterView, ...errors },
      },
    },
    async (request) =>
      service.complete(request.params.sessionId, request.body.result, request.body.provider, request.viewer, request.ip),
  );
};
