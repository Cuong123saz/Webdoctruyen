import { Type } from '@sinclair/typebox';
import type { FastifyPluginAsyncTypebox } from '@fastify/type-provider-typebox';
import {
  AdminAdSlot,
  AdminChapter,
  AdminChapterDetail,
  AdminStory,
  AdStats,
  CreateStoryBody,
  ErrorResponse,
  UpdateAdSlotBody,
  UpdateStoryBody,
  UpsertChapterBody,
} from '@doc-truyen/shared';
import { createAdsService } from '../ads/service.ts';
import { createChaptersService } from '../chapters/service.ts';
import { createAdminService } from './service.ts';

const Id = Type.Object({ id: Type.String({ minLength: 1, maxLength: 64 }) });
const errors = { 400: ErrorResponse, 401: ErrorResponse, 403: ErrorResponse, 404: ErrorResponse, 409: ErrorResponse };

/** Mọi route trong plugin này yêu cầu vai trò ADMIN. */
export const adminRoutes: FastifyPluginAsyncTypebox = async (app) => {
  const ads = createAdsService(app.prisma, app.redis);
  const service = createAdminService(app.prisma, ads, createChaptersService(app.prisma, app.redis));

  app.addHook('preHandler', app.requireRole('ADMIN'));

  app.get('/ad-slots', { schema: { tags: ['admin'], response: { 200: Type.Array(AdminAdSlot), ...errors } } }, () =>
    service.listAdSlots(),
  );

  app.patch(
    '/ad-slots/:id',
    { schema: { tags: ['admin'], params: Id, body: UpdateAdSlotBody, response: { 200: AdminAdSlot, ...errors } } },
    (request) => service.updateAdSlot(request.params.id, request.body),
  );

  app.get(
    '/stats/ads',
    {
      schema: {
        tags: ['admin'],
        querystring: Type.Object({ date: Type.Optional(Type.String({ pattern: '^\\d{4}-\\d{2}-\\d{2}$' })) }),
        response: { 200: AdStats, ...errors },
      },
    },
    (request) => ads.stats(request.query.date),
  );

  app.get('/stories', { schema: { tags: ['admin'], response: { 200: Type.Array(AdminStory), ...errors } } }, () =>
    service.listStories(),
  );

  app.post(
    '/stories',
    { schema: { tags: ['admin'], body: CreateStoryBody, response: { 201: AdminStory, ...errors } } },
    async (request, reply) => reply.status(201).send(await service.createStory(request.body)),
  );

  app.get(
    '/stories/:id',
    { schema: { tags: ['admin'], params: Id, response: { 200: AdminStory, ...errors } } },
    (request) => service.getStory(request.params.id),
  );

  app.patch(
    '/stories/:id',
    { schema: { tags: ['admin'], params: Id, body: UpdateStoryBody, response: { 200: AdminStory, ...errors } } },
    (request) => service.updateStory(request.params.id, request.body),
  );

  app.get(
    '/stories/:id/chapters',
    { schema: { tags: ['admin'], params: Id, response: { 200: Type.Array(AdminChapter), ...errors } } },
    (request) => service.listChapters(request.params.id),
  );

  app.post(
    '/stories/:id/chapters',
    { schema: { tags: ['admin'], params: Id, body: UpsertChapterBody, response: { 201: AdminChapterDetail, ...errors } } },
    async (request, reply) => reply.status(201).send(await service.createChapter(request.params.id, request.body)),
  );

  app.get(
    '/chapters/:id',
    { schema: { tags: ['admin'], params: Id, response: { 200: AdminChapterDetail, ...errors } } },
    (request) => service.getChapter(request.params.id),
  );

  app.put(
    '/chapters/:id',
    { schema: { tags: ['admin'], params: Id, body: UpsertChapterBody, response: { 200: AdminChapterDetail, ...errors } } },
    (request) => service.updateChapter(request.params.id, request.body),
  );
};
