import { Type } from '@sinclair/typebox';
import type { FastifyPluginAsyncTypebox } from '@fastify/type-provider-typebox';
import { CloneAccepted, CloneJob, CloneStoryBody, ErrorResponse } from '@doc-truyen/shared';
import { actorOf } from '../admin/routes.ts';
import { createAdminService } from '../admin/service.ts';
import { createAdsService } from '../ads/service.ts';
import { createChaptersService } from '../chapters/service.ts';
import { createCloneService } from './service.ts';

const errors = { 400: ErrorResponse, 401: ErrorResponse, 403: ErrorResponse, 404: ErrorResponse };

export const cloneRoutes: FastifyPluginAsyncTypebox<{ startWorker: boolean }> = async (app, opts) => {
  const admin = createAdminService(app.prisma, createAdsService(app.prisma, app.redis), createChaptersService(app.prisma, app.redis, { unlockMode: app.config.UNLOCK_MODE }));
  const clone = createCloneService(app, admin);
  if (opts.startWorker) clone.startWorker();
  app.addHook('onClose', () => clone.close());

  app.post(
    '/stories/clone',
    {
      preHandler: app.requirePermission('stories:clone'),
      config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
      schema: {
        tags: ['admin-stories'],
        description:
          'Đưa việc clone truyện từ URL vào hàng đợi. 202: đã xếp hàng; 200: URL này đã được clone trước đó. Truyện clone luôn ở trạng thái nháp.',
        body: CloneStoryBody,
        response: { 200: CloneAccepted, 202: CloneAccepted, ...errors },
      },
    },
    async (request, reply) => {
      const result = await clone.enqueue(request.body.url, actorOf(request), request.body.maxChapters);
      return reply.status(result.status).send(result.body);
    },
  );

  app.get(
    '/clone-jobs/:jobId',
    {
      preHandler: app.requirePermission('stories:clone'),
      schema: { tags: ['admin-stories'], params: Type.Object({ jobId: Type.String({ maxLength: 64 }) }), response: { 200: CloneJob, ...errors } },
    },
    (request) => clone.status(request.params.jobId, actorOf(request)),
  );
};
