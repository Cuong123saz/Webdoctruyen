import { Type } from '@sinclair/typebox';
import type { FastifyPluginAsyncTypebox } from '@fastify/type-provider-typebox';
import {
  AdCampaignReport,
  AdminAdCampaign,
  AdSlotHistory,
  CreateAdCampaignBody,
  UpdateAdCampaignBody,
  AdminAdSlot,
  AdminChapter,
  AdminChapterDetail,
  AdminStory,
  AdminStoryDetail,
  AdminStoryListQuery,
  AdminStoryPage,
  GenreOption,
  AddAliasBody,
  RandomAliasesBody,
  StoryAliases,
  Slug,
  AdStats,
  DailyStat,
  BulkChaptersBody,
  BulkChaptersResult,
  CreateStoryBody,
  ErrorResponse,
  ReorderChaptersBody,
  UpdateAdSlotBody,
  UpdateStoryBody,
  UpsertChapterBody,
} from '@doc-truyen/shared';
import type { FastifyRequest } from 'fastify';
import { AppError } from '../../lib/errors.ts';
import type { SessionUser } from '../../plugins/viewer.ts';
import { campaignCsv, createCampaignsService, toAdminCampaign } from '../ads/campaigns.ts';
import { createAdsService } from '../ads/service.ts';
import { createChaptersService } from '../chapters/service.ts';
import { createAdminService } from './service.ts';

const Id = Type.Object({ id: Type.String({ minLength: 1, maxLength: 64 }) });
const errors = { 400: ErrorResponse, 401: ErrorResponse, 403: ErrorResponse, 404: ErrorResponse, 409: ErrorResponse };

/** Người thực hiện thao tác. preHandler requirePermission đã bảo đảm có user. */
export function actorOf(request: FastifyRequest): SessionUser {
  const user = request.viewer.user;
  if (!user) throw new AppError(401, 'UNAUTHENTICATED', 'Bạn cần đăng nhập');
  return user;
}

/**
 * Route quản trị nội dung và quảng cáo. Mỗi route khai báo đúng một quyền;
 * quyền theo từng truyện (chủ truyện hay không) kiểm tra trong service.
 */
export const adminRoutes: FastifyPluginAsyncTypebox = async (app) => {
  const ads = createAdsService(app.prisma, app.redis);
  const service = createAdminService(app.prisma, ads, createChaptersService(app.prisma, app.redis, { unlockMode: app.config.UNLOCK_MODE }));
  const need = app.requirePermission;

  /* ---------- Quảng cáo ---------- */
  app.get('/ad-slots', { preHandler: need('ads:manage'), schema: { tags: ['admin-ads'], response: { 200: Type.Array(AdminAdSlot), ...errors } } }, () =>
    service.listAdSlots(),
  );

  app.patch(
    '/ad-slots/:id',
    { preHandler: need('ads:manage'), schema: { tags: ['admin-ads'], params: Id, body: UpdateAdSlotBody, response: { 200: AdminAdSlot, ...errors } } },
    (request) => service.updateAdSlot(request.params.id, request.body),
  );

  /* ---------- Chiến dịch quảng cáo trực tiếp ---------- */
  const campaigns = createCampaignsService(app.prisma, ads);
  const manageAds = { preHandler: need('ads:manage') };

  app.post(
    '/ad-slots/:id/campaigns',
    { ...manageAds, schema: { tags: ['admin-ads'], params: Id, body: CreateAdCampaignBody, response: { 201: AdminAdCampaign, ...errors } } },
    async (request, reply) => reply.status(201).send(await campaigns.create(request.params.id, request.body)),
  );

  app.patch(
    '/ad-campaigns/:id',
    { ...manageAds, schema: { tags: ['admin-ads'], params: Id, body: UpdateAdCampaignBody, response: { 200: AdminAdCampaign, ...errors } } },
    (request) => campaigns.update(request.params.id, request.body),
  );

  app.delete(
    '/ad-campaigns/:id',
    { ...manageAds, schema: { tags: ['admin-ads'], params: Id, response: { 204: Type.Null(), ...errors } } },
    async (request, reply) => {
      await campaigns.remove(request.params.id);
      return reply.status(204).send(null);
    },
  );

  const Days = Type.Object({ days: Type.Integer({ minimum: 1, maximum: 366, default: 30 }) });

  app.get(
    '/ad-campaigns/:id/report',
    {
      preHandler: need('stats:view'),
      schema: { tags: ['admin-ads'], description: 'Báo cáo theo ngày cho nhà tài trợ: hiển thị, nhấp.', params: Id, querystring: Days, response: { 200: AdCampaignReport, ...errors } },
    },
    async (request) => {
      const c = await campaigns.get(request.params.id);
      const days = await ads.campaignDays(c.id, request.query.days);
      return {
        campaign: toAdminCampaign(c),
        slotKey: c.slot.key,
        slotName: c.slot.name,
        from: days[0]!.date,
        to: days.at(-1)!.date,
        days,
        totals: { impressions: days.reduce((a, d) => a + d.impressions, 0), clicks: days.reduce((a, d) => a + d.clicks, 0) },
      };
    },
  );

  app.get(
    '/ad-campaigns/:id/report.csv',
    { preHandler: need('stats:view'), schema: { tags: ['admin-ads'], description: 'Báo cáo dạng CSV (mở bằng Excel).', params: Id, querystring: Days } },
    async (request, reply) => {
      const c = await campaigns.get(request.params.id);
      const days = await ads.campaignDays(c.id, request.query.days);
      // Tên file chỉ gồm ký tự an toàn: không ghép tên chiến dịch (chữ tự do) vào header.
      return reply
        .header('content-type', 'text/csv; charset=utf-8')
        .header('content-disposition', `attachment; filename="bao-cao-quang-cao-${c.id}.csv"`)
        .send(campaignCsv(c.name, days));
    },
  );

  app.get(
    '/stats/ads/history',
    { preHandler: need('stats:view'), schema: { tags: ['admin-ads'], querystring: Days, response: { 200: AdSlotHistory, ...errors } } },
    (request) => ads.slotHistory(request.query.days),
  );

  app.get(
    '/stats/ads',
    {
      preHandler: need('stats:view'),
      schema: {
        tags: ['admin-ads'],
        querystring: Type.Object({ date: Type.Optional(Type.String({ pattern: '^\\d{4}-\\d{2}-\\d{2}$' })) }),
        response: { 200: AdStats, ...errors },
      },
    },
    (request) => ads.stats(request.query.date),
  );

  app.get(
    '/stats/daily',
    {
      preHandler: need('stats:view'),
      schema: {
        tags: ['admin-ads'],
        description: 'Số liệu theo ngày (quảng cáo, mở khóa, lượt xem) từ bảng tổng hợp. Hôm nay có thể trễ tối đa 10 phút.',
        querystring: Type.Object({ days: Type.Integer({ minimum: 1, maximum: 366, default: 30 }) }),
        response: { 200: Type.Array(DailyStat), ...errors },
      },
    },
    (request) => ads.series(request.query.days),
  );

  /* ---------- Truyện ---------- */
  app.get(
    '/stories',
    {
      preHandler: need('stories:edit-own'),
      schema: {
        tags: ['admin-stories'],
        description: 'Danh sách truyện có phân trang. Tác giả chỉ thấy truyện của mình.',
        querystring: AdminStoryListQuery,
        response: { 200: AdminStoryPage, ...errors },
      },
    },
    (request) => service.listStories(actorOf(request), request.query),
  );

  app.get('/genres', { preHandler: need('stories:edit-own'), schema: { tags: ['admin-stories'], response: { 200: Type.Array(GenreOption), ...errors } } }, () =>
    service.listGenres(),
  );

  app.post(
    '/stories/:id/duplicate',
    {
      preHandler: need('stories:create'),
      schema: { tags: ['admin-stories'], description: 'Nhân bản truyện (kèm chương) thành bản nháp mới.', params: Id, response: { 201: AdminStory, ...errors } },
    },
    async (request, reply) => reply.status(201).send(await service.duplicateStory(actorOf(request), request.params.id)),
  );

  app.delete(
    '/stories/:id',
    {
      preHandler: need('stories:delete'),
      schema: { tags: ['admin-stories'], description: 'Đưa truyện vào thùng rác (ẩn khỏi web, khôi phục được).', params: Id, response: { 200: AdminStory, ...errors } },
    },
    (request) => service.trashStory(actorOf(request), request.params.id),
  );

  app.post(
    '/stories/:id/restore',
    { preHandler: need('stories:delete'), schema: { tags: ['admin-stories'], description: 'Khôi phục truyện từ thùng rác.', params: Id, response: { 200: AdminStory, ...errors } } },
    (request) => service.restoreStory(actorOf(request), request.params.id),
  );

  app.delete(
    '/stories/:id/permanent',
    {
      preHandler: need('stories:delete'),
      schema: { tags: ['admin-stories'], description: 'Xóa vĩnh viễn truyện đang trong thùng rác.', params: Id, response: { 204: Type.Null(), ...errors } },
    },
    async (request, reply) => {
      await service.purgeStory(actorOf(request), request.params.id);
      return reply.status(204).send(null);
    },
  );

  app.post(
    '/stories',
    { preHandler: need('stories:create'), schema: { tags: ['admin-stories'], body: CreateStoryBody, response: { 201: AdminStory, ...errors } } },
    async (request, reply) => reply.status(201).send(await service.createStory(actorOf(request), request.body)),
  );

  app.get(
    '/stories/:id',
    { preHandler: need('stories:edit-own'), schema: { tags: ['admin-stories'], params: Id, response: { 200: AdminStoryDetail, ...errors } } },
    (request) => service.getStory(actorOf(request), request.params.id),
  );

  app.patch(
    '/stories/:id',
    { preHandler: need('stories:edit-own'), schema: { tags: ['admin-stories'], params: Id, body: UpdateStoryBody, response: { 200: AdminStoryDetail, ...errors } } },
    (request) => service.updateStory(actorOf(request), request.params.id, request.body),
  );

  /* ---------- Slug phụ ---------- */
  const aliasSchema = { tags: ['admin-stories'], params: Id, response: { 200: StoryAliases, ...errors } };

  app.post(
    '/stories/:id/aliases',
    { preHandler: need('stories:edit-own'), schema: { ...aliasSchema, body: AddAliasBody, description: 'Thêm slug phụ. Slug chính và slug phụ không được trùng giữa các truyện.' } },
    async (request) => ({ aliases: await service.addAlias(actorOf(request), request.params.id, request.body.slug) }),
  );

  app.post(
    '/stories/:id/aliases/random',
    { preHandler: need('stories:edit-own'), schema: { ...aliasSchema, body: RandomAliasesBody, description: 'Sinh ngẫu nhiên n slug phụ (tối đa 20 mỗi truyện).' } },
    async (request) => ({ aliases: await service.randomAliases(actorOf(request), request.params.id, request.body.count) }),
  );

  app.delete(
    '/stories/:id/aliases/:slug',
    {
      preHandler: need('stories:edit-own'),
      schema: { ...aliasSchema, params: Type.Composite([Id, Type.Object({ slug: Slug })]) },
    },
    async (request) => ({ aliases: await service.removeAlias(actorOf(request), request.params.id, request.params.slug) }),
  );

  /* ---------- Chương ---------- */
  app.get(
    '/stories/:id/chapters',
    { preHandler: need('stories:edit-own'), schema: { tags: ['admin-chapters'], params: Id, response: { 200: Type.Array(AdminChapter), ...errors } } },
    (request) => service.listChapters(actorOf(request), request.params.id),
  );

  app.post(
    '/stories/:id/chapters',
    { preHandler: need('stories:edit-own'), schema: { tags: ['admin-chapters'], params: Id, body: UpsertChapterBody, response: { 201: AdminChapterDetail, ...errors } } },
    async (request, reply) => reply.status(201).send(await service.createChapter(actorOf(request), request.params.id, request.body)),
  );

  app.post(
    '/stories/:id/chapters/bulk',
    {
      preHandler: need('stories:edit-own'),
      bodyLimit: 20 * 1024 * 1024,
      schema: {
        tags: ['admin-chapters'],
        description: 'Tạo nhiều chương theo thứ tự trong mảng, nối tiếp chương cuối. Cả lô thành công hoặc không ghi gì.',
        params: Id,
        body: BulkChaptersBody,
        response: { 201: BulkChaptersResult, ...errors },
      },
    },
    async (request, reply) => reply.status(201).send(await service.bulkCreateChapters(actorOf(request), request.params.id, request.body)),
  );

  app.put(
    '/stories/:id/chapters/order',
    {
      preHandler: need('stories:edit-own'),
      schema: {
        tags: ['admin-chapters'],
        description: 'Sắp xếp lại: gửi toàn bộ id chương theo thứ tự mới, server đánh số lại từ 1.',
        params: Id,
        body: ReorderChaptersBody,
        response: { 200: Type.Array(AdminChapter), ...errors },
      },
    },
    (request) => service.reorderChapters(actorOf(request), request.params.id, request.body.chapterIds),
  );

  app.get(
    '/chapters/:id',
    { preHandler: need('stories:edit-own'), schema: { tags: ['admin-chapters'], params: Id, response: { 200: AdminChapterDetail, ...errors } } },
    (request) => service.getChapter(actorOf(request), request.params.id),
  );

  app.put(
    '/chapters/:id',
    { preHandler: need('stories:edit-own'), schema: { tags: ['admin-chapters'], params: Id, body: UpsertChapterBody, response: { 200: AdminChapterDetail, ...errors } } },
    (request) => service.updateChapter(actorOf(request), request.params.id, request.body),
  );

  app.delete(
    '/chapters/:id',
    {
      preHandler: need('chapters:delete'),
      schema: { tags: ['admin-chapters'], description: 'Xóa chương và đánh lại số các chương sau.', params: Id, response: { 204: Type.Null(), ...errors } },
    },
    async (request, reply) => {
      await service.deleteChapter(actorOf(request), request.params.id);
      return reply.status(204).send(null);
    },
  );
};
