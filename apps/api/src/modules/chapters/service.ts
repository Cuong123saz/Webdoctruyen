import { isChapterLockedByRule, type ChapterView, type StoryToc, type TrackViewResult } from '@doc-truyen/shared';
import { splitParagraphs, type PrismaClient } from '@doc-truyen/db';
import type { Redis } from 'ioredis';
import { canonicalStorySlug, publicStoryWhere } from '../../lib/public-story.ts';
import { AppError, notFound } from '../../lib/errors.ts';
import type { Viewer } from '../../plugins/viewer.ts';

const PREVIEW_PARAGRAPHS = 3;
const PREVIEW_MAX_CHARS = 600;
const PREVIEW_MAX_RATIO = 0.3;

/**
 * Phần xem trước của chương khóa: tối đa 3 đoạn, 600 ký tự VÀ 30% độ dài chương.
 * Chỉ giới hạn theo số đoạn là lộ trọn chương ngắn (≤ 3 đoạn) hoặc chương một khối không xuống dòng.
 * Cắt ở ranh giới từ và thêm "…" để không lộ nửa chữ.
 */
export function buildPreview(paragraphs: string[]): string[] {
  const total = paragraphs.reduce((n, p) => n + p.length, 0);
  let budget = Math.min(PREVIEW_MAX_CHARS, Math.floor(total * PREVIEW_MAX_RATIO));
  const out: string[] = [];
  for (const p of paragraphs.slice(0, PREVIEW_PARAGRAPHS)) {
    if (budget <= 0) break;
    if (p.length <= budget) {
      out.push(p);
      budget -= p.length;
      continue;
    }
    const cut = p.slice(0, budget);
    const space = cut.lastIndexOf(' ');
    const head = (space > 0 ? cut.slice(0, space) : cut).trimEnd();
    if (head) out.push(`${head} …`);
    break;
  }
  return out;
}
const CACHE_TTL_SECONDS = 300;

/** Dữ liệu chương đã chuẩn bị sẵn, cache ở Redis để trang đọc không chạm DB mỗi lượt. */
interface CachedChapter {
  storyId: string;
  storySlug: string;
  storyTitle: string;
  storyAudioUrl: string | null;
  freeChapterCount: number;
  totalChapters: number;
  chapterId: string;
  number: number;
  title: string;
  wordCount: number;
  headerImageUrl: string | null;
  lockMode: 'AUTO' | 'FREE' | 'LOCKED';
  paragraphs: string[];
  prevNumber: number | null;
  nextNumber: number | null;
}

export const VIEW_HASH_CHAPTER = 'views:chapter';

const versionKey = (storySlug: string): string => `chap:ver:${storySlug}`;

/** Một trang mục lục. Lấy limit + 1 dòng để biết còn trang sau hay không mà không cần COUNT. */
export async function tocPage(
  prisma: PrismaClient,
  story: { id: string; freeChapterCount: number },
  after: number,
  limit: number,
): Promise<{ chapters: { number: number; title: string; locked: boolean }[]; nextCursor: number | null }> {
  const rows = await prisma.chapter.findMany({
    where: { storyId: story.id, publishState: 'PUBLISHED', number: { gt: after } },
    orderBy: { number: 'asc' },
    take: limit + 1,
    select: { number: true, title: true, lockMode: true },
  });
  const hasMore = rows.length > limit;
  const pageRows = hasMore ? rows.slice(0, limit) : rows;
  return {
    chapters: pageRows.map((c) => ({ number: c.number, title: c.title, locked: isChapterLockedByRule(c.lockMode, c.number, story.freeChapterCount) })),
    nextCursor: hasMore ? (pageRows.at(-1)?.number ?? null) : null,
  };
}

/**
 * page: mở khóa chỉ có hiệu lực cho lượt xem hiện tại. Nội dung trả thẳng trong response hoàn tất,
 *       server không lưu quyền đọc, nên tải lại trang là khóa lại.
 * duration: mở khóa được lưu (ChapterUnlock) trong UNLOCK_TTL_HOURS.
 */
export type UnlockMode = 'page' | 'duration';

/** Đánh dấu ngắn hạn "vừa mở khóa trong lượt xem này", chỉ để track-view được tính lượt xem. */
export const pageUnlockKey = (chapterId: string, who: string): string => `unlock:page:${chapterId}:${who}`;

export function createChaptersService(prisma: PrismaClient, redis: Redis, opts: { unlockMode?: UnlockMode } = {}) {
  const unlockMode: UnlockMode = opts.unlockMode ?? 'page';
  async function loadChapter(storySlug: string, number: number): Promise<CachedChapter> {
    const version = (await redis.get(versionKey(storySlug))) ?? '0';
    const cacheKey = `chap:${storySlug}:${version}:${number}`;
    const cached = await redis.get(cacheKey);
    if (cached) return JSON.parse(cached) as CachedChapter;

    const story = await prisma.story.findFirst({
      where: { slug: storySlug, ...publicStoryWhere() },
      select: { id: true, slug: true, title: true, freeChapterCount: true, youtubeAudioUrl: true },
    });
    if (!story) {
      // Slug phụ: đọc theo slug chính (cache cũng theo slug chính). Web đã redirect nên nhánh này hiếm.
      const canonical = await canonicalStorySlug(prisma, storySlug);
      if (canonical !== storySlug) return loadChapter(canonical, number);
      throw notFound('Truyện');
    }

    const published = { storyId: story.id, publishState: 'PUBLISHED' as const };
    const [chapter, prev, next, total] = await Promise.all([
      prisma.chapter.findFirst({
        where: { ...published, number },
        select: { id: true, number: true, title: true, wordCount: true, lockMode: true, contentText: true, headerImageUrl: true },
      }),
      prisma.chapter.findFirst({ where: { ...published, number: { lt: number } }, orderBy: { number: 'desc' }, select: { number: true } }),
      prisma.chapter.findFirst({ where: { ...published, number: { gt: number } }, orderBy: { number: 'asc' }, select: { number: true } }),
      prisma.chapter.count({ where: published }),
    ]);
    if (!chapter) throw notFound('Chương');

    const data: CachedChapter = {
      storyId: story.id,
      storySlug: story.slug,
      storyTitle: story.title,
      storyAudioUrl: story.youtubeAudioUrl,
      freeChapterCount: story.freeChapterCount,
      totalChapters: total,
      chapterId: chapter.id,
      number: chapter.number,
      title: chapter.title,
      wordCount: chapter.wordCount,
      headerImageUrl: chapter.headerImageUrl,
      lockMode: chapter.lockMode,
      paragraphs: splitParagraphs(chapter.contentText),
      prevNumber: prev?.number ?? null,
      nextNumber: next?.number ?? null,
    };
    await redis.set(cacheKey, JSON.stringify(data), 'EX', CACHE_TTL_SECONDS);
    return data;
  }

  async function findActiveUnlock(chapterId: string, viewer: Viewer): Promise<Date | null> {
    // Chế độ page: không có quyền đọc lâu dài nào, kể cả dòng ChapterUnlock cũ từ chế độ duration.
    if (unlockMode === 'page') return null;
    const owners = [{ anonId: viewer.anonId }, ...(viewer.user ? [{ userId: viewer.user.id }] : [])];
    const unlock = await prisma.chapterUnlock.findFirst({
      where: { chapterId, expiresAt: { gt: new Date() }, OR: owners },
      orderBy: { expiresAt: 'desc' },
      select: { expiresAt: true },
    });
    return unlock?.expiresAt ?? null;
  }

  async function countView(c: CachedChapter): Promise<void> {
    // Chỉ đếm theo chương; lượt xem truyện được cộng từ đây lúc flush.
    await redis.hincrby(VIEW_HASH_CHAPTER, c.chapterId, 1);
  }

  function base(c: CachedChapter) {
    return {
      storySlug: c.storySlug,
      storyTitle: c.storyTitle,
      storyAudioUrl: c.storyAudioUrl ?? null,
      number: c.number,
      title: c.title,
      wordCount: c.wordCount,
      prevNumber: c.prevNumber,
      nextNumber: c.nextNumber,
      totalChapters: c.totalChapters,
      // ?? null: bản cache tạo trước khi có cột này vẫn đúng schema response
      headerImageUrl: c.headerImageUrl ?? null,
    };
  }

  return {
    loadChapter,

    isLocked(c: Pick<CachedChapter, 'lockMode' | 'number' | 'freeChapterCount'>): boolean {
      return isChapterLockedByRule(c.lockMode, c.number, c.freeChapterCount);
    },

    /** Server quyết định khóa. Chương khóa chỉ trả phần xem trước, không bao giờ trả toàn bộ. */
    async view(storySlug: string, number: number, viewer: Viewer): Promise<ChapterView> {
      const c = await loadChapter(storySlug, number);
      let unlockedUntil: Date | null = null;
      if (isChapterLockedByRule(c.lockMode, c.number, c.freeChapterCount)) {
        unlockedUntil = await findActiveUnlock(c.chapterId, viewer);
        if (!unlockedUntil) {
          return { ...base(c), locked: true, preview: buildPreview(c.paragraphs) };
        }
      }
      return { ...base(c), locked: false, paragraphs: c.paragraphs, unlockedUntil: unlockedUntil?.toISOString() ?? null };
    },

    /**
     * Mục lục, phân trang theo con trỏ (keyset): WHERE number > after LIMIT n.
     * Dùng index (storyId, publishState, number) nên trang 1 hay trang 50 đều nhanh như nhau,
     * khác OFFSET phải đọc bỏ qua mọi dòng phía trước.
     */
    async toc(storySlug: string, after = 0, limit = 200): Promise<StoryToc> {
      const story = await prisma.story.findFirst({
        where: { slug: await canonicalStorySlug(prisma, storySlug), ...publicStoryWhere() },
        select: { id: true, slug: true, title: true, freeChapterCount: true },
      });
      if (!story) throw notFound('Truyện');
      const page = await tocPage(prisma, story, after, limit);
      return { storySlug: story.slug, storyTitle: story.title, ...page };
    },

    /** Nội dung đầy đủ ngay sau khi hoàn tất mở khóa. Chỉ gọi từ unlock service sau khi đã xác minh phiên. */
    async unlockedView(storySlug: string, number: number, expectedChapterId: string, unlockedUntil: Date | null): Promise<ChapterView> {
      const c = await loadChapter(storySlug, number);
      // Chương bị đánh số lại giữa lúc xem quảng cáo: không trả nội dung chương khác.
      if (c.chapterId !== expectedChapterId) throw new AppError(409, 'CHAPTER_CHANGED', 'Chương vừa được cập nhật, vui lòng tải lại trang');
      return { ...base(c), locked: false, paragraphs: c.paragraphs, unlockedUntil: unlockedUntil?.toISOString() ?? null };
    },

    unlockMode,

    /**
     * Ghi nhận lượt xem, mỗi người xem (user, token hoặc cookie ẩn danh) chỉ được tính
     * một lần mỗi chương trong khoảng cooldown. SET NX bảo đảm nguyên tử.
     * Chương khóa mà người xem chưa mở thì không tính.
     */
    async trackView(storySlug: string, number: number, viewer: Viewer, cooldownSeconds: number): Promise<TrackViewResult> {
      const c = await loadChapter(storySlug, number);
      const who = viewer.user?.id ?? viewer.anonId;
      if (isChapterLockedByRule(c.lockMode, c.number, c.freeChapterCount)) {
        const unlocked =
          unlockMode === 'page'
            ? (await redis.exists(pageUnlockKey(c.chapterId, who))) === 1
            : Boolean(await findActiveUnlock(c.chapterId, viewer));
        if (!unlocked) return { counted: false, cooldownSeconds };
      }
      const ok = await redis.set(`view:cd:${c.chapterId}:${who}`, '1', 'EX', cooldownSeconds, 'NX');
      if (ok !== 'OK') return { counted: false, cooldownSeconds };
      await countView(c);
      return { counted: true, cooldownSeconds };
    },

    /** Gọi sau mọi thay đổi chương/truyện để bỏ cache cũ của truyện đó. */
    async invalidateStory(storySlug: string): Promise<void> {
      await redis.incr(versionKey(storySlug));
    },
  };
}

export type ChaptersService = ReturnType<typeof createChaptersService>;
