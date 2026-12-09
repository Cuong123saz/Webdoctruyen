import Link from 'next/link';
import { redirect } from 'next/navigation';
import { can, ROLE_INFO, type Permission } from '@doc-truyen/shared';
import { LogoutButton } from '@/components/admin/logout-button';
import { getMe } from '@/lib/admin-session';

export const dynamic = 'force-dynamic';

const NAV: { href: string; label: string; permission: Permission }[] = [
  { href: '/admin', label: 'Quảng cáo', permission: 'ads:manage' },
  { href: '/admin/truyen', label: 'Truyện và chương', permission: 'stories:edit-own' },
  { href: '/admin/truyen/clone', label: 'Clone từ URL', permission: 'stories:clone' },
  { href: '/admin/nguoi-dung', label: 'Người dùng và vai trò', permission: 'users:manage' },
  { href: '/admin/cai-dat', label: 'Cài đặt (Analytics, AdSense)', permission: 'settings:manage' },
  { href: '/admin/api', label: 'API và token', permission: 'tokens:manage-own' },
];

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const me = await getMe();
  if (!me) redirect('/admin/login');
  if (!can(me.role, 'admin:access')) redirect('/admin/login?denied=1');

  return (
    <div className="mx-auto grid max-w-7xl gap-6 px-4 py-6 md:grid-cols-[210px_1fr]">
      <aside className="space-y-1 text-sm">
        <p className="mb-3 px-3 text-xs font-semibold uppercase tracking-wider text-stone-500">Quản trị</p>
        {NAV.filter((n) => can(me.role, n.permission)).map((n) => (
          <Link key={n.href} href={n.href} className="block rounded-lg px-3 py-2 hover:bg-stone-200/60">
            {n.label}
          </Link>
        ))}
        <div className="mt-6 border-t border-stone-200 px-3 pt-4 text-xs text-stone-500">
          <p className="truncate font-medium text-stone-700">{me.displayName}</p>
          <p className="truncate">{me.email}</p>
          <p className="mt-1 inline-block rounded bg-stone-200 px-1.5 py-0.5 text-[11px] text-stone-700">{ROLE_INFO[me.role].label}</p>
          <LogoutButton />
        </div>
      </aside>
      <main className="min-w-0">{children}</main>
    </div>
  );
}
