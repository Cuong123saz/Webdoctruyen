import {
  can,
  isChapterLockedByRule,
  type BulkChaptersBody,
  type BulkChaptersResult,
  type AdminAdSlot,
  type AdminChapter,
  type AdminChapterDetail,
  type AdminStory,
  type CreateStoryBody,
  type UpdateAdSlotBody,
  type UpdateStoryBody,
  type UpsertChapterBody,
} from '@doc-truyen/shared';
import { renderChapter, type Prisma, type PrismaClient } from '@doc-truyen/db';
import { AppError, notFound } from '../../lib/errors.ts';
import type { AdsService } from '../ads/service.ts';
import type { ChaptersService } from '../chapters/service.ts';
import type { SessionUser } from '../../plugins/viewer.ts';

export function slugify(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 120);
}

const storySelect = {
  id: true,
  slug: true,
  title: true,
  status: true,
  publishState: true,
  freeChapterCount: true,
  chapterCount: true,
  sourceUrl: true,
  updatedAt: true,
  author: { select: { name: true } },
} satisfies Prisma.StorySelect;

function toAdminStory(s: Prisma.StoryGetPayload<{ select: typeof storySelect }>): AdminStory {
  return {
    id: s.id,
    slug: s.slug,
    title: s.title,
    authorName: s.author.name,
    status: s.status,
    publishState: s.publishState,
    freeChapterCount: s.freeChapterCount,
    chapterCount: s.chapterCount,
    sourceUrl: s.sourceUrl,
    updatedAt: s.updatedAt.toISOString(),
  };
}

const chapterSelect = {
  id: true,
  number: true,
  title: true,
  wordCount: true,
  lockMode: true,
  publishState: true,
  updatedAt: true,
} satisfies Prisma.ChapterSelect;

export function createAdminService(prisma: PrismaClient, ads: AdsService, chapters: ChaptersService) {
  /** Cập nhật số liệu phi chuẩn hóa của truyện trong cùng transaction với thay đổi chương. */
  async function refreshStoryCounters(tx: Prisma.TransactionClient, storyId: string): Promise<void> {
    const published = { storyId, publishState: 'PUBLISHED' as const };
    const [count, latest] = await Promise.all([
      tx.chapter.count({ where: published }),
      tx.chapter.findFirst({ where: published, orderBy: { createdAt: 'desc' }, select: { createdAt: true } }),
    ]);
    await tx.story.update({ where: { id: storyId }, data: { chapterCount: count, lastChapterAt: latest?.createdAt ?? null } });
  }

  /**
   * Kiểm tra quyền trên một truyện cụ thể: có stories:edit-any, hoặc là chủ truyện.
   * Trả 404 thay vì 403 cho truyện người khác để không lộ truyện nào tồn tại.
   */
  async function storyForActor(actor: SessionUser, id: string) {
    const story = await prisma.story.findUnique({
      where: { id },
      select: { id: true, slug: true, freeChapterCount: true, ownerId: true },
    });
    if (!story) throw notFound('Truyện');
    if (!can(actor.role, 'stories:edit-any') && story.ownerId !== actor.id) throw notFound('Truyện');
    return story;
  }

  async function chapterForActor(actor: SessionUser, id: string) {
    const chapter = await prisma.chapter.findUnique({ where: { id }, select: { id: true, storyId: true, number: true } });
    if (!chapter) throw notFound('Chương');
    const story = await storyForActor(actor, chapter.storyId);
    return { chapter, story };
  }

  function toAdminSlot(r: Prisma.AdSlotGetPayload<object>): AdminAdSlot {
    return {
      id: r.id,
      key: r.key,
      name: r.name,
      format: r.format,
      enabled: r.enabled,
      device: r.device,
      config: (r.config ?? {}) as Record<string, unknown>,
      updatedAt: r.updatedAt.toISOString(),
    };
  }

  /**
   * Đánh số lại chương theo thứ tự id cho trước. Hai bước (số âm tạm rồi số dương)
   * để không vi phạm unique (storyId, number) giữa chừng.
   */
  async function renumber(tx: Prisma.TransactionClient, orderedIds: string[]): Promise<void> {
    if (orderedIds.length === 0) return;
    await tx.$executeRaw`
      UPDATE "Chapter" AS c SET "number" = -(v.ord::int)
      FROM unnest(${orderedIds}::text[]) WITH ORDINALITY AS v(id, ord)
      WHERE c.id = v.id`;
    await tx.$executeRaw`UPDATE "Chapter" SET "number" = -"number" WHERE id = ANY(${orderedIds}::text[])`;
  }

  const service = {
    /* ---------- Ad slots ---------- */
    async listAdSlots(): Promise<AdminAdSlot[]> {
      const rows = await prisma.adSlot.findMany({ orderBy: { key: 'asc' } });
      return rows.map(toAdminSlot);
    },

    async updateAdSlot(id: string, body: UpdateAdSlotBody): Promise<AdminAdSlot> {
      const exists = await prisma.adSlot.findUnique({ where: { id }, select: { id: true } });
      if (!exists) throw notFound('Vị trí quảng cáo');
      const data: Prisma.AdSlotUpdateInput = {};
      if (body.enabled !== undefined) data.enabled = body.enabled;
      if (body.device !== undefined) data.device = body.device;
      if (body.config !== undefined) data.config = body.config as Prisma.InputJsonValue;
      const r = await prisma.adSlot.update({ where: { id }, data });
      await ads.invalidateSlots();
      return toAdminSlot(r);
    },

    /* ---------- Stories ---------- */
    async listStories(actor: SessionUser): Promise<AdminStory[]> {
      const rows = await prisma.story.findMany({
        where: can(actor.role, 'stories:edit-any') ? {} : { ownerId: actor.id },
        orderBy: { updatedAt: 'desc' },
        select: storySelect,
      });
      return rows.map(toAdminStory);
    },

    async getStory(actor: SessionUser, id: string): Promise<AdminStory> {
      await storyForActor(actor, id);
      const row = await prisma.story.findUniqueOrThrow({ where: { id }, select: storySelect });
      return toAdminStory(row);
    },

    async createStory(actor: SessionUser, body: CreateStoryBody, extra: { sourceUrl?: string } = {}): Promise<AdminStory> {
      const base = slugify(body.title);
      if (!base) throw new AppError(400, 'INVALID_TITLE', 'Tên truyện không tạo được đường dẫn hợp lệ');
      let slug = base;
      if (extra.sourceUrl) {
        // Truyện clone: tự thêm hậu tố nếu trùng slug thay vì báo lỗi.
        for (let i = 2; await prisma.story.findUnique({ where: { slug }, select: { id: true } }); i++) slug = `${base}-${i}`;
      } else if (await prisma.story.findUnique({ where: { slug }, select: { id: true } })) {
        throw new AppError(409, 'SLUG_TAKEN', `Đã có truyện với đường dẫn "${slug}"`);
      }
      if (body.publishState === 'PUBLISHED' && !can(actor.role, 'stories:publish')) {
        throw new AppError(403, 'FORBIDDEN', 'Bạn không có quyền đăng truyện');
      }

      const authorSlug = slugify(body.authorName) || 'khong-ro';
      const genres = [...new Set(body.genres.map((g) => g.trim()).filter(Boolean))];

      const row = await prisma.story.create({
        data: {
          title: body.title.trim(),
          slug,
          description: body.description.trim(),
          status: body.status,
          publishState: body.publishState,
          freeChapterCount: body.freeChapterCount,
          sourceUrl: extra.sourceUrl ?? null,
          owner: { connect: { id: actor.id } },
          author: {
            connectOrCreate: { where: { slug: authorSlug }, create: { name: body.authorName.trim(), slug: authorSlug } },
          },
          genres: {
            create: genres
              .filter((name) => slugify(name))
              .map((name) => ({
                genre: { connectOrCreate: { where: { slug: slugify(name) }, create: { name, slug: slugify(name) } } },
              })),
          },
        },
        select: storySelect,
      });
      return toAdminStory(row);
    },

    async updateStory(actor: SessionUser, id: string, body: UpdateStoryBody): Promise<AdminStory> {
      const story = await storyForActor(actor, id);
      if (body.publishState !== undefined && !can(actor.role, 'stories:publish')) {
        throw new AppError(403, 'FORBIDDEN', 'Bạn không có quyền đổi trạng thái đăng');
      }
      const row = await prisma.story.update({ where: { id }, data: body, select: storySelect });
      await chapters.invalidateStory(story.slug);
      return toAdminStory(row);
    },

    /* ---------- Chapters ---------- */
    async listChapters(actor: SessionUser, storyId: string): Promise<AdminChapter[]> {
      const story = await storyForActor(actor, storyId);
      const rows = await prisma.chapter.findMany({ where: { storyId }, orderBy: { number: 'asc' }, select: chapterSelect });
      return rows.map((c) => ({
        ...c,
        locked: isChapterLockedByRule(c.lockMode, c.number, story.freeChapterCount),
        updatedAt: c.updatedAt.toISOString(),
      }));
    },

    async getChapter(actor: SessionUser, id: string): Promise<AdminChapterDetail> {
      await chapterForActor(actor, id);
      const c = await prisma.chapter.findUniqueOrThrow({
        where: { id },
        select: { ...chapterSelect, storyId: true, contentText: true, story: { select: { freeChapterCount: true } } },
      });
      const { story, ...rest } = c;
      return {
        ...rest,
        locked: isChapterLockedByRule(c.lockMode, c.number, story.freeChapterCount),
        updatedAt: c.updatedAt.toISOString(),
      };
    },

    async createChapter(actor: SessionUser, storyId: string, body: UpsertChapterBody): Promise<AdminChapterDetail> {
      const result = await service.bulkCreateChapters(actor, storyId, {
        chapters: [{ title: body.title, contentText: body.contentText, lockMode: body.lockMode }],
        publishState: body.publishState,
      });
      const created = await prisma.chapter.findUniqueOrThrow({
        where: { storyId_number: { storyId, number: result.lastNumber ?? 0 } },
        select: { id: true },
      });
      return service.getChapter(actor, created.id);
    },

    /**
     * Tạo nhiều chương theo đúng thứ tự trong mảng, nối tiếp số chương cuối.
     * Chạy trong một transaction: lỗi ở chương nào thì cả lô không được ghi.
     */
    async bulkCreateChapters(actor: SessionUser, storyId: string, body: BulkChaptersBody): Promise<BulkChaptersResult> {
      const story = await storyForActor(actor, storyId);
      if (body.publishState === 'PUBLISHED' && !can(actor.role, 'stories:publish')) {
        throw new AppError(403, 'FORBIDDEN', 'Bạn không có quyền đăng chương');
      }

      const rendered = body.chapters.map((c, index) => {
        const r = renderChapter(c.contentText);
        if (r.paragraphs.length === 0) throw new AppError(400, 'EMPTY_CONTENT', `Chương thứ ${index + 1} trong lô không có nội dung`);
        return { ...c, ...r, index };
      });

      const existing = await prisma.chapter.findMany({ where: { storyId }, select: { contentHash: true, number: true } });
      const seen = new Map(existing.map((e) => [e.contentHash, e.number]));
      const skipped: BulkChaptersResult['skipped'] = [];

      const result = await prisma.$transaction(async (tx) => {
        const last = await tx.chapter.findFirst({ where: { storyId }, orderBy: { number: 'desc' }, select: { number: true } });
        let next = (last?.number ?? 0) + 1;
        const first = next;
        for (const c of rendered) {
          const dup = seen.get(c.hash);
          if (dup !== undefined) {
            if (!body.skipDuplicates) {
              throw new AppError(409, 'DUPLICATE_CHAPTER', `Chương "${c.title}" trùng nội dung với chương ${dup}`);
            }
            skipped.push({ index: c.index, title: c.title, duplicateOf: dup });
            continue;
          }
          await tx.chapter.create({
            data: {
              storyId,
              number: next,
              title: c.title.trim(),
              contentText: c.contentText,
              contentHtml: c.html,
              contentHash: c.hash,
              wordCount: c.wordCount,
              lockMode: c.lockMode ?? 'AUTO',
              publishState: body.publishState,
            },
          });
          seen.set(c.hash, next);
          next++;
        }
        await refreshStoryCounters(tx, storyId);
        const created = next - first;
        return { created, firstNumber: created ? first : null, lastNumber: created ? next - 1 : null };
      }, { timeout: 60_000 });

      await chapters.invalidateStory(story.slug);
      return { ...result, skipped };
    },

    async updateChapter(actor: SessionUser, id: string, body: UpsertChapterBody): Promise<AdminChapterDetail> {
      const { chapter, story } = await chapterForActor(actor, id);
      if (body.publishState === 'PUBLISHED' && !can(actor.role, 'stories:publish')) {
        throw new AppError(403, 'FORBIDDEN', 'Bạn không có quyền đăng chương');
      }
      const rendered = renderChapter(body.contentText);
      if (rendered.paragraphs.length === 0) throw new AppError(400, 'EMPTY_CONTENT', 'Nội dung chương trống');

      await prisma.$transaction(async (tx) => {
        await tx.chapter.update({
          where: { id },
          data: {
            title: body.title.trim(),
            contentText: body.contentText,
            contentHtml: rendered.html,
            contentHash: rendered.hash,
            wordCount: rendered.wordCount,
            lockMode: body.lockMode,
            publishState: body.publishState,
          },
        });
        await refreshStoryCounters(tx, chapter.storyId);
      });
      await chapters.invalidateStory(story.slug);
      return service.getChapter(actor, id);
    },

    /** Sắp xếp lại: client gửi toàn bộ id chương theo thứ tự mới, thiếu hoặc thừa id đều bị từ chối. */
    async reorderChapters(actor: SessionUser, storyId: string, chapterIds: string[]): Promise<AdminChapter[]> {
      const story = await storyForActor(actor, storyId);
      const current = await prisma.chapter.findMany({ where: { storyId }, select: { id: true } });
      const currentIds = new Set(current.map((c) => c.id));
      if (chapterIds.length !== currentIds.size || chapterIds.some((id) => !currentIds.has(id))) {
        throw new AppError(400, 'INVALID_ORDER', 'Danh sách phải chứa đúng và đủ id các chương của truyện');
      }
      await prisma.$transaction((tx) => renumber(tx, chapterIds), { timeout: 60_000 });
      await chapters.invalidateStory(story.slug);
      return service.listChapters(actor, storyId);
    },

    /** Xóa một chương và đánh lại số thứ tự các chương sau nó. */
    async deleteChapter(actor: SessionUser, id: string): Promise<void> {
      const { chapter, story } = await chapterForActor(actor, id);
      await prisma.$transaction(async (tx) => {
        await tx.chapter.delete({ where: { id } });
        const rest = await tx.chapter.findMany({ where: { storyId: chapter.storyId }, orderBy: { number: 'asc' }, select: { id: true } });
        await renumber(tx, rest.map((r) => r.id));
        await refreshStoryCounters(tx, chapter.storyId);
      }, { timeout: 60_000 });
      await chapters.invalidateStory(story.slug);
    },
  };
  return service;
}

export type AdminService = ReturnType<typeof createAdminService>;
