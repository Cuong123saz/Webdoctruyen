import { ChapterEditor } from '@/components/admin/chapter-editor';

export default async function NewChapterPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ChapterEditor storyId={id} backHref={`/admin/truyen/${id}`} />;
}
