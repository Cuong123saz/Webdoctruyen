import {
  isChapterLockedByRule,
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

  async function getStoryOrThrow(id: string) {
    const story = await prisma.story.findUnique({ where: { id }, select: { id: true, slug: true, freeChapterCount: true } });
    if (!story) throw notFound('Truyện');
    return story;
  }

  return {
    /* ---------- Ad slots ---------- */
    async listAdSlots(): Promise<AdminAdSlot[]> {
      const rows = await prisma.adSlot.findMany({ orderBy: { key: 'asc' } });
      return rows.map((r) => ({
        id: r.id,
        key: r.key,
        name: r.name,
        format: r.format,
        enabled: r.enabled,
        device: r.device,
        config: (r.config ?? {}) as Record<string, unknown>,
        updatedAt: r.updatedAt.toISOString(),
      }));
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
    },

    /* ---------- Stories ---------- */
    async listStories(): Promise<AdminStory[]> {
      const rows = await prisma.story.findMany({ orderBy: { updatedAt: 'desc' }, select: storySelect });
      return rows.map(toAdminStory);
    },

    async getStory(id: string): Promise<AdminStory> {
      const row = await prisma.story.findUnique({ where: { id }, select: storySelect });
      if (!row) throw notFound('Truyện');
      return toAdminStory(row);
    },

    async createStory(body: CreateStoryBody): Promise<AdminStory> {
      const slug = slugify(body.title);
      if (!slug) throw new AppError(400, 'INVALID_TITLE', 'Tên truyện không tạo được đường dẫn hợp lệ');
      const taken = await prisma.story.findUnique({ where: { slug }, select: { id: true } });
      if (taken) throw new AppError(409, 'SLUG_TAKEN', `Đã có truyện với đường dẫn "${slug}"`);

      const authorSlug = slugify(body.authorName);
      const genres = [...new Set(body.genres.map((g) => g.trim()).filter(Boolean))];

      const row = await prisma.story.create({
        data: {
          title: body.title.trim(),
          slug,
          description: body.description.trim(),
          status: body.status,
          publishState: body.publishState,
          freeChapterCount: body.freeChapterCount,
          author: {
            connectOrCreate: { where: { slug: authorSlug }, create: { name: body.authorName.trim(), slug: authorSlug } },
          },
          genres: {
            create: genres.map((name) => ({
              genre: { connectOrCreate: { where: { slug: slugify(name) }, create: { name, slug: slugify(name) } } },
            })),
          },
        },
        select: storySelect,
      });
      return toAdminStory(row);
    },

    async updateStory(id: string, body: UpdateStoryBody): Promise<AdminStory> {
      const story = await getStoryOrThrow(id);
      const row = await prisma.story.update({ where: { id }, data: body, select: storySelect });
      await chapters.invalidateStory(story.slug);
      return toAdminStory(row);
    },

    /* ---------- Chapters ---------- */
    async listChapters(storyId: string): Promise<AdminChapter[]> {
      const story = await getStoryOrThrow(storyId);
      const rows = await prisma.chapter.findMany({ where: { storyId }, orderBy: { number: 'asc' }, select: chapterSelect });
      return rows.map((c) => ({
        ...c,
        locked: isChapterLockedByRule(c.lockMode, c.number, story.freeChapterCount),
        updatedAt: c.updatedAt.toISOString(),
      }));
    },

    async getChapter(id: string): Promise<AdminChapterDetail> {
      const c = await prisma.chapter.findUnique({
        where: { id },
        select: { ...chapterSelect, storyId: true, contentText: true, story: { select: { freeChapterCount: true } } },
      });
      if (!c) throw notFound('Chương');
      const { story, ...rest } = c;
      return {
        ...rest,
        locked: isChapterLockedByRule(c.lockMode, c.number, story.freeChapterCount),
        updatedAt: c.updatedAt.toISOString(),
      };
    },

    async createChapter(storyId: string, body: UpsertChapterBody): Promise<AdminChapterDetail> {
      const story = await getStoryOrThrow(storyId);
      const rendered = renderChapter(body.contentText);
      if (rendered.paragraphs.length === 0) throw new AppError(400, 'EMPTY_CONTENT', 'Nội dung chương trống');

      const duplicate = await prisma.chapter.findFirst({ where: { storyId, contentHash: rendered.hash }, select: { number: true } });
      if (duplicate) {
        throw new AppError(409, 'DUPLICATE_CHAPTER', `Nội dung trùng với chương ${duplicate.number}`);
      }

      const created = await prisma.$transaction(async (tx) => {
        const last = await tx.chapter.findFirst({ where: { storyId }, orderBy: { number: 'desc' }, select: { number: true } });
        const chapter = await tx.chapter.create({
          data: {
            storyId,
            number: (last?.number ?? 0) + 1,
            title: body.title.trim(),
            contentText: body.contentText,
            contentHtml: rendered.html,
            contentHash: rendered.hash,
            wordCount: rendered.wordCount,
            lockMode: body.lockMode,
            publishState: body.publishState,
          },
          select: { id: true },
        });
        await refreshStoryCounters(tx, storyId);
        return chapter;
      });
      await chapters.invalidateStory(story.slug);
      return this.getChapter(created.id);
    },

    async updateChapter(id: string, body: UpsertChapterBody): Promise<AdminChapterDetail> {
      const existing = await prisma.chapter.findUnique({ where: { id }, select: { storyId: true, story: { select: { slug: true } } } });
      if (!existing) throw notFound('Chương');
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
        await refreshStoryCounters(tx, existing.storyId);
      });
      await chapters.invalidateStory(existing.story.slug);
      return this.getChapter(id);
    },
  };
}
