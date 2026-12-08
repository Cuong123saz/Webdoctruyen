import { isChapterLockedByRule, type ChapterView } from '@doc-truyen/shared';
import { splitParagraphs, type PrismaClient } from '@doc-truyen/db';
import type { Redis } from 'ioredis';
import { notFound } from '../../lib/errors.ts';
import type { Viewer } from '../../plugins/viewer.ts';

const PREVIEW_PARAGRAPHS = 3;
const CACHE_TTL_SECONDS = 300;

/** Dữ liệu chương đã chuẩn bị sẵn, cache ở Redis để trang đọc không chạm DB mỗi lượt. */
interface CachedChapter {
  storyId: string;
  storySlug: string;
  storyTitle: string;
  freeChapterCount: number;
  totalChapters: number;
  chapterId: string;
  number: number;
  title: string;
  wordCount: number;
  lockMode: 'AUTO' | 'FREE' | 'LOCKED';
  paragraphs: string[];
  prevNumber: number | null;
  nextNumber: number | null;
}

export const VIEW_HASH_CHAPTER = 'views:chapter';
export const VIEW_HASH_STORY = 'views:story';

const versionKey = (storySlug: string): string => `chap:ver:${storySlug}`;

export function createChaptersService(prisma: PrismaClient, redis: Redis) {
  async function loadChapter(storySlug: string, number: number): Promise<CachedChapter> {
    const version = (await redis.get(versionKey(storySlug))) ?? '0';
    const cacheKey = `chap:${storySlug}:${version}:${number}`;
    const cached = await redis.get(cacheKey);
    if (cached) return JSON.parse(cached) as CachedChapter;

    const story = await prisma.story.findFirst({
      where: { slug: storySlug, publishState: 'PUBLISHED' },
      select: { id: true, slug: true, title: true, freeChapterCount: true },
    });
    if (!story) throw notFound('Truyện');

    const published = { storyId: story.id, publishState: 'PUBLISHED' as const };
    const [chapter, prev, next, total] = await Promise.all([
      prisma.chapter.findFirst({
        where: { ...published, number },
        select: { id: true, number: true, title: true, wordCount: true, lockMode: true, contentText: true },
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
      freeChapterCount: story.freeChapterCount,
      totalChapters: total,
      chapterId: chapter.id,
      number: chapter.number,
      title: chapter.title,
      wordCount: chapter.wordCount,
      lockMode: chapter.lockMode,
      paragraphs: splitParagraphs(chapter.contentText),
      prevNumber: prev?.number ?? null,
      nextNumber: next?.number ?? null,
    };
    await redis.set(cacheKey, JSON.stringify(data), 'EX', CACHE_TTL_SECONDS);
    return data;
  }

  async function findActiveUnlock(chapterId: string, viewer: Viewer): Promise<Date | null> {
    const owners = [{ anonId: viewer.anonId }, ...(viewer.user ? [{ userId: viewer.user.id }] : [])];
    const unlock = await prisma.chapterUnlock.findFirst({
      where: { chapterId, expiresAt: { gt: new Date() }, OR: owners },
      orderBy: { expiresAt: 'desc' },
      select: { expiresAt: true },
    });
    return unlock?.expiresAt ?? null;
  }

  async function countView(c: CachedChapter): Promise<void> {
    await redis.multi().hincrby(VIEW_HASH_CHAPTER, c.chapterId, 1).hincrby(VIEW_HASH_STORY, c.storyId, 1).exec();
  }

  function base(c: CachedChapter) {
    return {
      storySlug: c.storySlug,
      storyTitle: c.storyTitle,
      number: c.number,
      title: c.title,
      wordCount: c.wordCount,
      prevNumber: c.prevNumber,
      nextNumber: c.nextNumber,
      totalChapters: c.totalChapters,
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
          return { ...base(c), locked: true, preview: c.paragraphs.slice(0, PREVIEW_PARAGRAPHS) };
        }
      }
      await countView(c);
      return { ...base(c), locked: false, paragraphs: c.paragraphs, unlockedUntil: unlockedUntil?.toISOString() ?? null };
    },

    /** Gọi sau mọi thay đổi chương/truyện để bỏ cache cũ của truyện đó. */
    async invalidateStory(storySlug: string): Promise<void> {
      await redis.incr(versionKey(storySlug));
    },
  };
}

export type ChaptersService = ReturnType<typeof createChaptersService>;
