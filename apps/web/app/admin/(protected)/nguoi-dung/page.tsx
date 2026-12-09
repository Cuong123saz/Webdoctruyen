import { PERMISSIONS, ROLE_INFO, ROLE_PERMISSIONS, ROLES, type AdminUser, type Permission } from '@doc-truyen/shared';
import { UsersManager } from '@/components/admin/users-manager';
import { requirePagePermission } from '@/lib/admin-session';
import { apiGet } from '@/lib/api-server';

export default async function UsersPage() {
  const me = await requirePagePermission('users:manage');
  const users = await apiGet<AdminUser[]>('/admin/users');
  const perms = Object.keys(PERMISSIONS) as Permission[];

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold">Người dùng và vai trò</h1>
        <p className="text-sm text-stone-500">Quyền được kiểm tra ở API cho mọi request, kể cả khi gọi bằng token. Đổi vai trò có hiệu lực ngay.</p>
      </header>

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {ROLES.map((r) => (
          <div key={r} className="rounded-xl border border-stone-200 bg-white p-4">
            <p className="font-semibold">{ROLE_INFO[r].label}</p>
            <p className="font-mono text-[11px] text-stone-400">{r}</p>
            <p className="mt-2 text-xs text-stone-600">{ROLE_INFO[r].description}</p>
            <p className="mt-2 text-xs text-stone-500">{users.filter((u) => u.role === r).length} người</p>
          </div>
        ))}
      </section>

      <section className="overflow-x-auto rounded-xl border border-stone-200 bg-white">
        <table className="w-full text-sm">
          <thead className="bg-stone-50 text-left text-xs uppercase tracking-wide text-stone-500">
            <tr>
              <th className="px-4 py-3">Quyền</th>
              {ROLES.map((r) => (
                <th key={r} className="px-3 py-3 text-center">{ROLE_INFO[r].label}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {perms.map((p) => (
              <tr key={p}>
                <td className="px-4 py-2">
                  {PERMISSIONS[p]} <span className="ml-1 font-mono text-[11px] text-stone-400">{p}</span>
                </td>
                {ROLES.map((r) => (
                  <td key={r} className="px-3 py-2 text-center">
                    {ROLE_PERMISSIONS[r].includes(p) ? <span className="text-emerald-600">✓</span> : <span className="text-stone-300">–</span>}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <UsersManager initial={users} meId={me.id} />
    </div>
  );
}
