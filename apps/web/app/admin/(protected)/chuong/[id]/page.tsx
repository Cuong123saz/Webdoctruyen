import type { AdminChapterDetail } from '@doc-truyen/shared';
import { ChapterEditor } from '@/components/admin/chapter-editor';
import { apiGet } from '@/lib/api-server';

export default async function EditChapterPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const chapter = await apiGet<AdminChapterDetail>(`/admin/chapters/${id}`);
  return <ChapterEditor storyId={chapter.storyId} chapter={chapter} backHref={`/admin/truyen/${chapter.storyId}`} />;
}
