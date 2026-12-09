'use client';

import { useState } from 'react';
import { ROLE_INFO, ROLES, type AdminUser, type Role } from '@doc-truyen/shared';
import { api, ClientApiError } from '@/lib/api-client';

const input = 'rounded-lg border border-stone-300 px-3 py-2 text-sm';

export function UsersManager({ initial, meId }: { initial: AdminUser[]; meId: string }) {
  const [users, setUsers] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState('');

  const msg = (err: unknown, fallback: string) => setError(err instanceof ClientApiError ? err.message : fallback);

  async function changeRole(id: string, role: Role) {
    setError(null);
    try {
      const updated = await api<AdminUser>(`/admin/users/${id}/role`, { method: 'PATCH', body: { role } });
      setUsers((list) => list.map((u) => (u.id === id ? updated : u)));
    } catch (err) {
      msg(err, 'Không đổi được vai trò');
    }
  }

  async function create(f: FormData) {
    setError(null);
    try {
      const user = await api<AdminUser>('/admin/users', {
        method: 'POST',
        body: {
          email: String(f.get('email')),
          displayName: String(f.get('displayName')),
          password: String(f.get('password')),
          role: String(f.get('role')),
        },
      });
      setUsers((list) => [user, ...list]);
    } catch (err) {
      msg(err, 'Không tạo được người dùng');
    }
  }

  const shown = users.filter((u) => `${u.email} ${u.displayName}`.toLowerCase().includes(q.toLowerCase()));

  return (
    <div className="space-y-4">
      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{error}</p>}
      <section className="overflow-hidden rounded-xl border border-stone-200 bg-white">
        <div className="flex items-center justify-between gap-3 border-b border-stone-100 px-4 py-3">
          <h2 className="font-semibold">Danh sách ({users.length})</h2>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm email, tên…" className={`${input} w-56`} />
        </div>
        <table className="w-full text-sm">
          <thead className="bg-stone-50 text-left text-xs uppercase tracking-wide text-stone-500">
            <tr>
              <th className="px-4 py-3">Người dùng</th>
              <th className="px-4 py-3 text-right">Truyện</th>
              <th className="px-4 py-3">Vai trò</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {shown.map((u) => (
              <tr key={u.id}>
                <td className="px-4 py-2.5">
                  <p className="font-medium">{u.displayName}{u.id === meId && <span className="ml-2 text-xs text-stone-400">(bạn)</span>}</p>
                  <p className="text-xs text-stone-500">{u.email}</p>
                </td>
                <td className="px-4 py-2.5 text-right tabular-nums">{u.storyCount}</td>
                <td className="px-4 py-2.5">
                  <select
                    value={u.role}
                    disabled={u.id === meId}
                    onChange={(e) => void changeRole(u.id, e.target.value as Role)}
                    className={input}
                    aria-label={`Vai trò của ${u.email}`}
                  >
                    {ROLES.map((r) => <option key={r} value={r}>{ROLE_INFO[r].label}</option>)}
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <form action={create} className="space-y-3 rounded-xl border border-stone-200 bg-white p-5">
        <h2 className="font-semibold">Thêm người dùng</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <input name="email" type="email" required placeholder="Email" className={input} />
          <input name="displayName" required minLength={2} placeholder="Tên hiển thị" className={input} />
          <input name="password" type="password" required minLength={8} placeholder="Mật khẩu (tối thiểu 8 ký tự)" className={input} />
          <select name="role" defaultValue="AUTHOR" className={input}>
            {ROLES.map((r) => <option key={r} value={r}>{ROLE_INFO[r].label}</option>)}
          </select>
        </div>
        <button className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700">Tạo</button>
      </form>
    </div>
  );
}
