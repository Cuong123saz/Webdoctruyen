import type { Prisma, PrismaClient } from '@doc-truyen/db';

/**
 * Điều kiện để truyện hiện ra ngoài: đã đăng và đã tới ngày xuất bản.
 * Truyện trong thùng rác (deletedAt khác null) không bao giờ hiện.
 * PUBLISHED + publishedAt trong tương lai = hẹn giờ. SCHEDULED chỉ hiện khi đã có ngày và ngày đã tới.
 */
export function publicStoryWhere(now = new Date()): Prisma.StoryWhereInput {
  return {
    deletedAt: null,
    OR: [
      { publishState: 'PUBLISHED', OR: [{ publishedAt: null }, { publishedAt: { lte: now } }] },
      { publishState: 'SCHEDULED', publishedAt: { lte: now } },
    ],
  };
}

/** Đổi slug phụ (alias) về slug chính. Trả về chính slug đó nếu không phải alias. */
export async function canonicalStorySlug(prisma: PrismaClient, slug: string): Promise<string> {
  const alias = await prisma.storySlugAlias.findUnique({ where: { slug }, select: { story: { select: { slug: true } } } });
  return alias?.story.slug ?? slug;
}
