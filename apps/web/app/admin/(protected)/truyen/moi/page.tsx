import Link from 'next/link';
import { CreateStoryForm } from '@/components/admin/create-story-form';
import { requirePagePermission } from '@/lib/admin-session';

export default async function NewStoryPage() {
  await requirePagePermission('stories:create');
  return (
    <div className="max-w-3xl space-y-4">
      <Link href="/admin/truyen" className="text-sm text-stone-500 hover:underline">← Danh sách truyện</Link>
      <CreateStoryForm />
    </div>
  );
}
