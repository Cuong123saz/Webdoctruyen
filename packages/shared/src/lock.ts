export type LockModeValue = 'AUTO' | 'FREE' | 'LOCKED';

/**
 * Luật khóa chương. Hàm thuần, dùng chung cho API (quyết định thật)
 * và web (chỉ để hiển thị biểu tượng khóa trong danh sách chương).
 */
export function isChapterLockedByRule(
  lockMode: LockModeValue,
  chapterNumber: number,
  freeChapterCount: number,
): boolean {
  if (lockMode === 'FREE') return false;
  if (lockMode === 'LOCKED') return true;
  return chapterNumber > freeChapterCount;
}
