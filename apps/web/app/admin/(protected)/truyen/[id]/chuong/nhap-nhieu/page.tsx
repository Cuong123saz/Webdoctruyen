import type { AdminStory } from '@doc-truyen/shared';
import { BulkImport } from '@/components/admin/bulk-import';
import { apiGet } from '@/lib/api-server';

export default async function BulkImportPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const story = await apiGet<AdminStory>(`/admin/stories/${id}`);
  return <BulkImport storyId={story.id} storyTitle={story.title} />;
}
