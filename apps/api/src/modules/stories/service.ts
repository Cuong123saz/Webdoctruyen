import { isChapterLockedByRule, type StoryDetail, type StorySummary } from '@doc-truyen/shared';
import type { PrismaClient, Prisma } from '@doc-truyen/db';
import { notFound } from '../../lib/errors.ts';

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
        where: { publishState: 'PUBLISHED' },
        orderBy: sort === 'popular' ? { viewCount: 'desc' } : { lastChapterAt: { sort: 'desc', nulls: 'last' } },
        take: limit,
        select: summarySelect,
      });
      return rows.map(toSummary);
    },

    async detail(slug: string): Promise<StoryDetail> {
      const row = await prisma.story.findFirst({
        where: { slug, publishState: 'PUBLISHED' },
        select: {
          ...summarySelect,
          chapters: {
            where: { publishState: 'PUBLISHED' },
            orderBy: { number: 'asc' },
            select: { number: true, title: true, lockMode: true },
          },
        },
      });
      if (!row) throw notFound('Truyện');
      return {
        ...toSummary(row),
        chapters: row.chapters.map((c) => ({
          number: c.number,
          title: c.title,
          locked: isChapterLockedByRule(c.lockMode, c.number, row.freeChapterCount),
        })),
      };
    },
  };
}

export type StoriesService = ReturnType<typeof createStoriesService>;
