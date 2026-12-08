import Link from 'next/link';
import { redirect } from 'next/navigation';
import type { Me } from '@doc-truyen/shared';
import { LogoutButton } from '@/components/admin/logout-button';
import { apiGet, ApiError } from '@/lib/api-server';

export const dynamic = 'force-dynamic';

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  let me: Me;
  try {
    me = await apiGet<Me>('/auth/me', { notFoundOn404: false });
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) redirect('/admin/login');
    throw err;
  }
  if (me.role !== 'ADMIN') redirect('/admin/login');

  return (
    <div className="mx-auto grid max-w-6xl gap-6 px-4 py-6 md:grid-cols-[200px_1fr]">
      <aside className="space-y-1 text-sm">
        <p className="mb-3 px-3 text-xs font-semibold uppercase tracking-wider text-stone-500">Quản trị</p>
        <Link href="/admin" className="block rounded-lg px-3 py-2 hover:bg-stone-200/60">Quảng cáo</Link>
        <Link href="/admin/truyen" className="block rounded-lg px-3 py-2 hover:bg-stone-200/60">Truyện và chương</Link>
        <div className="mt-6 border-t border-stone-200 px-3 pt-4 text-xs text-stone-500">
          <p className="truncate">{me.displayName}</p>
          <p className="truncate">{me.email}</p>
          <LogoutButton />
        </div>
      </aside>
      <main className="min-w-0">{children}</main>
    </div>
  );
}
