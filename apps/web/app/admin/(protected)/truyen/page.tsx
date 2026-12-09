import { can, type AdminStoryPage, type GenreOption } from '@doc-truyen/shared';
import { StoriesTable } from '@/components/admin/stories-table';
import { getMe } from '@/lib/admin-session';
import { apiGet } from '@/lib/api-server';
import { parseStoryQuery, storyQueryString, type Search } from '@/lib/story-query';

export default async function AdminStoriesPage({ searchParams }: { searchParams: Promise<Search> }) {
  const query = parseStoryQuery(await searchParams);
  const [me, data, genres] = await Promise.all([
    getMe(),
    apiGet<AdminStoryPage>(`/admin/stories?${storyQueryString(query)}`),
    apiGet<GenreOption[]>('/admin/genres'),
  ]);
  return (
    <StoriesTable
      query={query}
      data={data}
      genres={genres}
      perms={{ create: can(me?.role, 'stories:create'), delete: can(me?.role, 'stories:delete') }}
    />
  );
}
