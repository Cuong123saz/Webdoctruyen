import {
  can,
  isChapterLockedByRule,
  type BulkChaptersBody,
  type BulkChaptersResult,
  type AdminAdSlot,
  type AdSlotConfig,
  type AdminChapter,
  type AdminChapterDetail,
  type AdminStory,
  type AdminStoryDetail,
  type AdminStoryListQuery,
  type AdminStoryPage,
  type CreateStoryBody,
  type GenreOption,
  type UpdateAdSlotBody,
  type UpdateStoryBody,
  type UpsertChapterBody,
} from '@doc-truyen/shared';
import { randomBytes } from 'node:crypto';
import { renderChapter, type Prisma, type PrismaClient } from '@doc-truyen/db';
import { AppError, notFound } from '../../lib/errors.ts';
import { toAdminCampaign } from '../ads/campaigns.ts';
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

/**
 * Ràng buộc chéo giữa các trường config mà JSON Schema khó diễn đạt rõ.
 * Schema đã chặn kiểu dữ liệu và pattern; ở đây chặn tổ hợp vô nghĩa.
 */
export function assertAdConfig(format: AdminAdSlot['format'], config: AdSlotConfig): void {
  const source = config.source ?? 'demo';
  const bad = (message: string): never => {
    throw new AppError(400, 'INVALID_AD_CONFIG', message);
  };
  if (format === 'REWARDED' && source !== 'demo') bad('Vị trí có thưởng dùng Google Ad Manager (adUnitPath), không chọn nguồn trực tiếp/AdSense');
  if (source === 'adsense' && !config.adSlotId) bad('Nguồn AdSense cần mã đơn vị quảng cáo (data-ad-slot)');
}

const SLOT_ORDER = ['reader.top', 'reader.mid', 'reader.bottom', 'reader.side', 'reader.unlock', 'home.top'];

const storySelect = {
  id: true,
  slug: true,
  title: true,
  coverUrl: true,
  status: true,
  publishState: true,
  freeChapterCount: true,
  chapterCount: true,
  viewCount: true,
  sourceUrl: true,
  publishedAt: true,
  deletedAt: true,
  createdAt: true,
  updatedAt: true,
  author: { select: { name: true } },
  owner: { select: { displayName: true } },
  genres: { select: { genre: { select: { name: true } } } },
} satisfies Prisma.StorySelect;

function toAdminStory(s: Prisma.StoryGetPayload<{ select: typeof storySelect }>): AdminStory {
  return {
    id: s.id,
    slug: s.slug,
    title: s.title,
    authorName: s.author.name,
    ownerName: s.owner?.displayName ?? null,
    coverUrl: s.coverUrl,
    genres: s.genres.map((g) => g.genre.name),
    status: s.status,
    publishState: s.publishState,
    freeChapterCount: s.freeChapterCount,
    chapterCount: s.chapterCount,
    viewCount: Number(s.viewCount),
    sourceUrl: s.sourceUrl,
    publishedAt: s.publishedAt?.toISOString() ?? null,
    deletedAt: s.deletedAt?.toISOString() ?? null,
    createdAt: s.createdAt.toISOString(),
    updatedAt: s.updatedAt.toISOString(),
  };
}

/** Trường được phép sắp xếp. Map tường minh, không bao giờ đưa thẳng chuỗi từ query vào orderBy. */
function storyOrderBy(sort: AdminStoryListQuery['sort'], order: AdminStoryListQuery['order']): Prisma.StoryOrderByWithRelationInput[] {
  const primary: Prisma.StoryOrderByWithRelationInput =
    sort === 'publishedAt' ? { publishedAt: { sort: order, nulls: 'last' } } : { [sort]: order };
  // Thêm id để thứ tự ổn định khi trùng giá trị (phân trang không lặp/sót dòng).
  return [primary, { id: order }];
}

const MAX_ALIASES = 20;

const storyDetailSelect = {
  ...storySelect,
  description: true,
  seoTitle: true,
  seoDescription: true,
  skipIntro: true,
  youtubeAudioUrl: true,
  aliases: { orderBy: { createdAt: 'asc' }, select: { slug: true } },
} satisfies Prisma.StorySelect;

function toAdminStoryDetail(s: Prisma.StoryGetPayload<{ select: typeof storyDetailSelect }>): AdminStoryDetail {
  return {
    ...toAdminStory(s),
    description: s.description,
    seoTitle: s.seoTitle,
    seoDescription: s.seoDescription,
    skipIntro: s.skipIntro,
    youtubeAudioUrl: s.youtubeAudioUrl,
    aliases: s.aliases.map((a) => a.slug),
  };
}

const chapterSelect = {
  id: true,
  number: true,
  title: true,
  wordCount: true,
  lockMode: true,
  publishState: true,
  viewCount: true,
  headerImageUrl: true,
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

  async function slugInUse(slug: string): Promise<boolean> {
    const [story, alias] = await Promise.all([
      prisma.story.findUnique({ where: { slug }, select: { id: true } }),
      prisma.storySlugAlias.findUnique({ where: { slug }, select: { slug: true } }),
    ]);
    return Boolean(story ?? alias);
  }

  async function listAliases(storyId: string): Promise<string[]> {
    const rows = await prisma.storySlugAlias.findMany({ where: { storyId }, orderBy: { createdAt: 'asc' }, select: { slug: true } });
    return rows.map((r) => r.slug);
  }

  /** Slug chính và slug phụ dùng chung một không gian tên: không được trùng nhau giữa các truyện. */
  async function assertSlugFree(slug: string, storyId: string): Promise<void> {
    const [story, alias] = await Promise.all([
      prisma.story.findUnique({ where: { slug }, select: { id: true } }),
      prisma.storySlugAlias.findUnique({ where: { slug }, select: { storyId: true } }),
    ]);
    if ((story && story.id !== storyId) || (alias && alias.storyId !== storyId)) {
      throw new AppError(409, 'SLUG_TAKEN', `Đường dẫn "${slug}" đã được dùng`);
    }
  }

  function toAdminSlot(r: Prisma.AdSlotGetPayload<{ include: { campaigns: true } }>): AdminAdSlot {
    return {
      id: r.id,
      key: r.key,
      name: r.name,
      format: r.format,
      enabled: r.enabled,
      device: r.device,
      config: (r.config ?? {}) as Record<string, unknown>,
      updatedAt: r.updatedAt.toISOString(),
      campaigns: r.campaigns.map((c) => toAdminCampaign(c)),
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
      const rows = await prisma.adSlot.findMany({ include: { campaigns: { orderBy: { createdAt: 'asc' } } } });
      // Xếp theo thứ tự xuất hiện trên trang, không theo chữ cái
      const pos = (key: string) => (SLOT_ORDER.indexOf(key) + 1 || SLOT_ORDER.length + 1);
      return rows.sort((a, b) => pos(a.key) - pos(b.key) || a.key.localeCompare(b.key)).map(toAdminSlot);
    },

    async updateAdSlot(id: string, body: UpdateAdSlotBody): Promise<AdminAdSlot> {
      const exists = await prisma.adSlot.findUnique({ where: { id }, select: { id: true, format: true } });
      if (!exists) throw notFound('Vị trí quảng cáo');
      const data: Prisma.AdSlotUpdateInput = {};
      if (body.enabled !== undefined) data.enabled = body.enabled;
      if (body.device !== undefined) data.device = body.device;
      if (body.config !== undefined) {
        assertAdConfig(exists.format, body.config);
        data.config = body.config as Prisma.InputJsonValue;
      }
      const r = await prisma.adSlot.update({ where: { id }, data, include: { campaigns: { orderBy: { createdAt: 'asc' } } } });
      await ads.invalidateSlots();
      return toAdminSlot(r);
    },

    /* ---------- Stories ---------- */
    /**
     * Danh sách truyện cho CMS: lọc, tìm, sắp xếp, phân trang ở DB.
     * Người không có stories:edit-any chỉ thấy truyện của mình (lọc ở WHERE, không lọc sau khi lấy).
     */
    async listStories(actor: SessionUser, query: AdminStoryListQuery): Promise<AdminStoryPage> {
      const and: Prisma.StoryWhereInput[] = [];
      if (!can(actor.role, 'stories:edit-any')) and.push({ ownerId: actor.id });
      if (query.view === 'active') and.push({ deletedAt: null });
      if (query.view === 'trash') and.push({ deletedAt: { not: null } });
      const q = query.q?.trim();
      if (q) {
        and.push({ OR: [{ title: { contains: q, mode: 'insensitive' } }, { slug: { contains: slugify(q) || q, mode: 'insensitive' } }] });
      }
      if (query.publishState) and.push({ publishState: query.publishState });
      if (query.status) and.push({ status: query.status });
      if (query.genre) and.push({ genres: { some: { genre: { slug: query.genre } } } });
      const where: Prisma.StoryWhereInput = { AND: and };

      const [total, rows] = await prisma.$transaction([
        prisma.story.count({ where }),
        prisma.story.findMany({
          where,
          orderBy: storyOrderBy(query.sort, query.order),
          skip: (query.page - 1) * query.pageSize,
          take: query.pageSize,
          select: storySelect,
        }),
      ]);
      return { items: rows.map(toAdminStory), total, page: query.page, pageSize: query.pageSize };
    },

    /** Thể loại cho bộ lọc "Danh mục". */
    async listGenres(): Promise<GenreOption[]> {
      return prisma.genre.findMany({ orderBy: { name: 'asc' }, select: { name: true, slug: true } });
    },

    /** Đưa vào thùng rác. Không xóa dữ liệu: slug vẫn giữ chỗ, khôi phục được. */
    async trashStory(actor: SessionUser, id: string): Promise<AdminStory> {
      const story = await storyForActor(actor, id);
      const row = await prisma.story.update({ where: { id }, data: { deletedAt: new Date() }, select: storySelect });
      await chapters.invalidateStory(story.slug);
      return toAdminStory(row);
    },

    async restoreStory(actor: SessionUser, id: string): Promise<AdminStory> {
      const story = await storyForActor(actor, id);
      const row = await prisma.story.update({ where: { id }, data: { deletedAt: null }, select: storySelect });
      await chapters.invalidateStory(story.slug);
      return toAdminStory(row);
    },

    /** Xóa vĩnh viễn: chỉ cho truyện đã nằm trong thùng rác, tránh lỡ tay xóa truyện đang chạy. */
    async purgeStory(actor: SessionUser, id: string): Promise<void> {
      const story = await storyForActor(actor, id);
      const row = await prisma.story.findUniqueOrThrow({ where: { id }, select: { deletedAt: true } });
      if (!row.deletedAt) throw new AppError(409, 'NOT_IN_TRASH', 'Chỉ xóa vĩnh viễn được truyện đã ở trong thùng rác');
      // ReadingHistory, Bookmark, Chapter, alias... đều onDelete: Cascade.
      await prisma.story.delete({ where: { id } });
      await chapters.invalidateStory(story.slug);
    },

    /**
     * Nhân bản truyện thành bản nháp mới của người thao tác, chép cả chương (giữ trạng thái chương).
     * Chép chương bằng INSERT ... SELECT trong DB: truyện vài nghìn chương cũng chỉ một câu lệnh.
     */
    async duplicateStory(actor: SessionUser, id: string): Promise<AdminStory> {
      await storyForActor(actor, id);
      const src = await prisma.story.findUniqueOrThrow({
        where: { id },
        select: {
          title: true,
          slug: true,
          description: true,
          coverUrl: true,
          status: true,
          freeChapterCount: true,
          seoTitle: true,
          seoDescription: true,
          skipIntro: true,
          youtubeAudioUrl: true,
          authorId: true,
          genres: { select: { genreId: true } },
        },
      });
      // Nhân bản từ một bản sao: bỏ hậu tố cũ để không thành "-ban-sao-ban-sao".
      const rootSlug = src.slug.replace(/-ban-sao(?:-\d+)?$/, '');
      const rootTitle = src.title.replace(/ \(bản sao\)$/, '');
      const base = `${rootSlug.slice(0, 110)}-ban-sao`;
      let slug = base;
      for (let i = 2; await slugInUse(slug); i++) slug = `${base}-${i}`;

      const copy = await prisma.$transaction(async (tx) => {
        const created = await tx.story.create({
          data: {
            title: `${rootTitle} (bản sao)`.slice(0, 200),
            slug,
            description: src.description,
            coverUrl: src.coverUrl,
            status: src.status,
            publishState: 'DRAFT',
            freeChapterCount: src.freeChapterCount,
            seoTitle: src.seoTitle,
            seoDescription: src.seoDescription,
            skipIntro: src.skipIntro,
            youtubeAudioUrl: src.youtubeAudioUrl,
            author: { connect: { id: src.authorId } },
            owner: { connect: { id: actor.id } },
            genres: { create: src.genres.map((g) => ({ genre: { connect: { id: g.genreId } } })) },
          },
          select: { id: true },
        });
        await tx.$executeRaw`
          INSERT INTO "Chapter" ("id", "storyId", "number", "title", "contentText", "contentHash", "wordCount",
                                 "headerImageUrl", "lockMode", "publishState", "publishAt", "createdAt", "updatedAt")
          SELECT gen_random_uuid()::text, ${created.id}, "number", "title", "contentText", "contentHash", "wordCount",
                 "headerImageUrl", "lockMode", "publishState", "publishAt", now(), now()
          FROM "Chapter" WHERE "storyId" = ${id}`;
        await refreshStoryCounters(tx, created.id);
        return tx.story.findUniqueOrThrow({ where: { id: created.id }, select: storySelect });
      }, { timeout: 60_000 });
      return toAdminStory(copy);
    },

    async getStory(actor: SessionUser, id: string): Promise<AdminStoryDetail> {
      await storyForActor(actor, id);
      const row = await prisma.story.findUniqueOrThrow({ where: { id }, select: storyDetailSelect });
      return toAdminStoryDetail(row);
    },

    async createStory(actor: SessionUser, body: CreateStoryBody, extra: { sourceUrl?: string } = {}): Promise<AdminStory> {
      const base = slugify(body.title);
      if (!base) throw new AppError(400, 'INVALID_TITLE', 'Tên truyện không tạo được đường dẫn hợp lệ');
      let slug = base;
      if (extra.sourceUrl) {
        // Truyện clone: tự thêm hậu tố nếu trùng slug thay vì báo lỗi.
        for (let i = 2; await slugInUse(slug); i++) slug = `${base}-${i}`;
      } else if (await slugInUse(slug)) {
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
          // Đăng ngay = ngày xuất bản là bây giờ, để cột "Đã xuất bản" có giá trị
          publishedAt: body.publishState === 'PUBLISHED' ? new Date() : null,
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

    async updateStory(actor: SessionUser, id: string, body: UpdateStoryBody): Promise<AdminStoryDetail> {
      const story = await storyForActor(actor, id);
      const current = await prisma.story.findUniqueOrThrow({ where: { id }, select: { publishedAt: true } });
      const touchesPublish = body.publishState !== undefined || body.publishedAt !== undefined;
      if (touchesPublish && !can(actor.role, 'stories:publish')) {
        throw new AppError(403, 'FORBIDDEN', 'Bạn không có quyền đổi trạng thái đăng');
      }
      const { slug, authorName, genres, publishedAt, title, description, seoTitle, seoDescription, ...plain } = body;
      const newSlug = slug !== undefined && slug !== story.slug ? slug : null;
      if (newSlug) await assertSlugFree(newSlug, id);

      const data: Prisma.StoryUpdateInput = {
        ...plain,
        ...(title !== undefined && { title: title.trim() }),
        ...(description !== undefined && { description: description.trim() }),
        // Chuỗi rỗng = dùng mặc định, lưu null thay vì ''
        ...(seoTitle !== undefined && { seoTitle: seoTitle?.trim() || null }),
        ...(seoDescription !== undefined && { seoDescription: seoDescription?.trim() || null }),
        ...(publishedAt !== undefined && { publishedAt: publishedAt ? new Date(publishedAt) : null }),
        ...(newSlug && { slug: newSlug }),
      };
      // Chuyển sang PUBLISHED mà chưa từng có ngày xuất bản: ghi nhận ngày đăng là bây giờ.
      if (body.publishState === 'PUBLISHED' && publishedAt === undefined && !current.publishedAt) data.publishedAt = new Date();
      if (authorName !== undefined) {
        const authorSlug = slugify(authorName) || 'khong-ro';
        data.author = { connectOrCreate: { where: { slug: authorSlug }, create: { name: authorName.trim(), slug: authorSlug } } };
      }

      const row = await prisma.$transaction(async (tx) => {
        if (newSlug) {
          // Slug cũ thành slug phụ: link cũ trên Google, mạng xã hội vẫn mở được (301 về slug mới).
          await tx.storySlugAlias.deleteMany({ where: { slug: newSlug, storyId: id } });
          await tx.storySlugAlias.create({ data: { slug: story.slug, storyId: id } });
        }
        if (genres !== undefined) {
          const names = [...new Set(genres.map((g) => g.trim()).filter((g) => slugify(g)))];
          await tx.storyGenre.deleteMany({ where: { storyId: id } });
          data.genres = {
            create: names.map((name) => ({
              genre: { connectOrCreate: { where: { slug: slugify(name) }, create: { name, slug: slugify(name) } } },
            })),
          };
        }
        return tx.story.update({ where: { id }, data, select: storyDetailSelect });
      });
      await chapters.invalidateStory(story.slug);
      if (newSlug) await chapters.invalidateStory(newSlug);
      return toAdminStoryDetail(row);
    },

    /* ---------- Slug phụ ---------- */
    async addAlias(actor: SessionUser, storyId: string, slug: string): Promise<string[]> {
      const story = await storyForActor(actor, storyId);
      if (slug === story.slug) throw new AppError(409, 'SLUG_TAKEN', 'Đây đang là slug chính của truyện');
      await assertSlugFree(slug, storyId);
      await prisma.storySlugAlias.create({ data: { slug, storyId } });
      return listAliases(storyId);
    },

    /** Sinh n slug phụ dạng <slug-chính>-<6 ký tự ngẫu nhiên>, bỏ qua nếu trùng. */
    async randomAliases(actor: SessionUser, storyId: string, count: number): Promise<string[]> {
      const story = await storyForActor(actor, storyId);
      if ((await prisma.storySlugAlias.count({ where: { storyId } })) + count > MAX_ALIASES) {
        throw new AppError(400, 'TOO_MANY_ALIASES', `Mỗi truyện tối đa ${MAX_ALIASES} slug phụ`);
      }
      const base = story.slug.slice(0, 100);
      const slugs = Array.from({ length: count }, () => `${base}-${randomBytes(4).toString('base64url').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 6) || 'x'}`);
      await prisma.storySlugAlias.createMany({ data: slugs.map((slug) => ({ slug, storyId })), skipDuplicates: true });
      return listAliases(storyId);
    },

    async removeAlias(actor: SessionUser, storyId: string, slug: string): Promise<string[]> {
      await storyForActor(actor, storyId);
      const res = await prisma.storySlugAlias.deleteMany({ where: { slug, storyId } });
      if (res.count === 0) throw notFound('Slug phụ');
      return listAliases(storyId);
    },

    /* ---------- Chapters ---------- */
    async listChapters(actor: SessionUser, storyId: string): Promise<AdminChapter[]> {
      const story = await storyForActor(actor, storyId);
      const rows = await prisma.chapter.findMany({ where: { storyId }, orderBy: { number: 'asc' }, select: chapterSelect });
      return rows.map((c) => ({
        ...c,
        locked: isChapterLockedByRule(c.lockMode, c.number, story.freeChapterCount),
        viewCount: Number(c.viewCount),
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
        viewCount: Number(c.viewCount),
        updatedAt: c.updatedAt.toISOString(),
      };
    },

    async createChapter(actor: SessionUser, storyId: string, body: UpsertChapterBody): Promise<AdminChapterDetail> {
      const result = await service.bulkCreateChapters(actor, storyId, {
        chapters: [{ title: body.title, contentText: body.contentText, lockMode: body.lockMode, headerImageUrl: body.headerImageUrl }],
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
              contentHash: c.hash,
              wordCount: c.wordCount,
              lockMode: c.lockMode ?? 'AUTO',
              headerImageUrl: c.headerImageUrl ?? null,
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
            contentHash: rendered.hash,
            wordCount: rendered.wordCount,
            lockMode: body.lockMode,
            publishState: body.publishState,
            // undefined = giữ nguyên ảnh cũ; null = gỡ ảnh
            ...(body.headerImageUrl !== undefined && { headerImageUrl: body.headerImageUrl }),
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
