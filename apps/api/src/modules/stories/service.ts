import { type StoryDetail, type StorySummary } from '@doc-truyen/shared';
import type { PrismaClient, Prisma } from '@doc-truyen/db';
import { notFound } from '../../lib/errors.ts';
import { canonicalStorySlug, publicStoryWhere } from '../../lib/public-story.ts';
import { tocPage } from '../chapters/service.ts';

/** Trang truyện chỉ kèm 100 chương đầu; truyện vài nghìn chương không trả cả mục lục một lần. */
const STORY_PAGE_CHAPTERS = 100;

const summarySelect = {
  id: true,
  slug: true,
  title: true,
  description: true,
  coverUrl: true,
  status: true,
  chapterCount: true,
  freeChapterCount: true,
  viewCount: true,
  lastChapterAt: true,
  author: { select: { name: true } },
  genres: { select: { genre: { select: { name: true } } } },
} satisfies Prisma.StorySelect;

type SummaryRow = Prisma.StoryGetPayload<{ select: typeof summarySelect }>;

function toSummary(row: SummaryRow): StorySummary {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    description: row.description,
    coverUrl: row.coverUrl,
    status: row.status,
    authorName: row.author.name,
    genres: row.genres.map((g) => g.genre.name),
    chapterCount: row.chapterCount,
    freeChapterCount: row.freeChapterCount,
    viewCount: Number(row.viewCount),
    lastChapterAt: row.lastChapterAt?.toISOString() ?? null,
  };
}

export type StorySort = 'latest' | 'popular';

export function createStoriesService(prisma: PrismaClient) {
  return {
    async list(sort: StorySort, limit: number): Promise<StorySummary[]> {
      const rows = await prisma.story.findMany({
        where: publicStoryWhere(),
        orderBy: sort === 'popular' ? { viewCount: 'desc' } : { lastChapterAt: { sort: 'desc', nulls: 'last' } },
        take: limit,
        select: summarySelect,
      });
      return rows.map(toSummary);
    },

    /** Nhận cả slug phụ: trả về truyện với slug chính, web tự redirect 301. */
    async detail(slug: string): Promise<StoryDetail> {
      const canonical = await canonicalStorySlug(prisma, slug);
      const row = await prisma.story.findFirst({
        where: { slug: canonical, ...publicStoryWhere() },
        select: {
          ...summarySelect,
          skipIntro: true,
          youtubeAudioUrl: true,
          seoTitle: true,
          seoDescription: true,
        },
      });
      if (!row) throw notFound('Truyện');
      const page = await tocPage(prisma, row, 0, STORY_PAGE_CHAPTERS);
      return {
        ...toSummary(row),
        skipIntro: row.skipIntro,
        youtubeAudioUrl: row.youtubeAudioUrl,
        seoTitle: row.seoTitle,
        seoDescription: row.seoDescription,
        chapters: page.chapters,
        chaptersNextCursor: page.nextCursor,
      };
    },
  };
}

export type StoriesService = ReturnType<typeof createStoriesService>;
