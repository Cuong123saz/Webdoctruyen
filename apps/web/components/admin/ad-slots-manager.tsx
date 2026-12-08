'use client';

import { useState } from 'react';
import type { AdminAdSlot, AdStats } from '@doc-truyen/shared';
import { api, ClientApiError } from '@/lib/api-client';

const DEVICE_LABEL = { ALL: 'Mọi thiết bị', MOBILE: 'Chỉ mobile', DESKTOP: 'Chỉ desktop' } as const;
const FORMAT_LABEL = { BANNER: 'Banner', NATIVE: 'Nội dung tài trợ', REWARDED: 'Có thưởng (mở khóa)' } as const;

export function AdSlotsManager({ initial, stats }: { initial: AdminAdSlot[]; stats: AdStats }) {
  const [slots, setSlots] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);

  async function patch(id: string, body: Partial<Pick<AdminAdSlot, 'enabled' | 'device' | 'config'>>) {
    setError(null);
    try {
      const updated = await api<AdminAdSlot>(`/admin/ad-slots/${id}`, { method: 'PATCH', body });
      setSlots((prev) => prev.map((s) => (s.id === id ? updated : s)));
      return true;
    } catch (err) {
      setError(err instanceof ClientApiError ? err.message : 'Không lưu được');
      return false;
    }
  }

  const statOf = (key: string) => stats.slots.find((s) => s.slotKey === key);

  return (
    <section className="overflow-hidden rounded-xl border border-stone-200 bg-white">
      {error && <p className="border-b border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">{error}</p>}
      <table className="w-full text-sm">
        <thead className="bg-stone-50 text-left text-xs uppercase tracking-wide text-stone-500">
          <tr>
            <th className="px-4 py-3">Vị trí</th>
            <th className="px-4 py-3">Thiết bị</th>
            <th className="px-4 py-3 text-right">Hiển thị / Nhấp</th>
            <th className="px-4 py-3 text-right">Bật</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-stone-100">
          {slots.map((s) => {
            const st = statOf(s.key);
            const sponsor = typeof s.config.sponsor === 'string' ? s.config.sponsor : '';
            const cta = typeof s.config.cta === 'string' ? s.config.cta : '';
            return (
              <tr key={s.id} className="align-top">
                <td className="px-4 py-3">
                  <p className="font-medium">{s.name}</p>
                  <p className="text-xs text-stone-500">
                    <code>{s.key}</code> · {FORMAT_LABEL[s.format]}
                  </p>
                  {editing === s.id ? (
                    <form
                      className="mt-2 flex flex-wrap gap-2"
                      action={async (f) => {
                        const ok = await patch(s.id, { config: { ...s.config, sponsor: String(f.get('sponsor')), cta: String(f.get('cta')) } });
                        if (ok) setEditing(null);
                      }}
                    >
                      <input name="sponsor" defaultValue={sponsor} placeholder="Nhà tài trợ" className="rounded border border-stone-300 px-2 py-1 text-xs" />
                      <input name="cta" defaultValue={cta} placeholder="Nút kêu gọi" className="rounded border border-stone-300 px-2 py-1 text-xs" />
                      <button className="rounded bg-stone-900 px-2 py-1 text-xs text-white">Lưu</button>
                      <button type="button" onClick={() => setEditing(null)} className="text-xs text-stone-500">Hủy</button>
                    </form>
                  ) : (
                    <p className="mt-1 text-xs text-stone-600">
                      {sponsor || '—'} · {cta || '—'}{' '}
                      <button type="button" onClick={() => setEditing(s.id)} className="text-brand-600 hover:underline">Sửa nội dung</button>
                    </p>
                  )}
                </td>
                <td className="px-4 py-3">
                  <select
                    value={s.device}
                    onChange={(e) => void patch(s.id, { device: e.target.value as AdminAdSlot['device'] })}
                    className="rounded-md border border-stone-300 bg-white px-2 py-1 text-xs"
                    aria-label={`Thiết bị cho ${s.name}`}
                  >
                    {Object.entries(DEVICE_LABEL).map(([v, l]) => (
                      <option key={v} value={v}>{l}</option>
                    ))}
                  </select>
                </td>
                <td className="px-4 py-3 text-right tabular-nums text-stone-600">
                  {s.format === 'REWARDED' ? `${stats.unlocks.granted} lượt mở khóa` : `${st?.impressions ?? 0} / ${st?.clicks ?? 0}`}
                </td>
                <td className="px-4 py-3 text-right">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={s.enabled}
                    aria-label={`Bật ${s.name}`}
                    onClick={() => void patch(s.id, { enabled: !s.enabled })}
                    className={`relative inline-flex h-6 w-11 items-center rounded-full transition ${s.enabled ? 'bg-emerald-500' : 'bg-stone-300'}`}
                  >
                    <span className={`inline-block h-5 w-5 rounded-full bg-white shadow transition ${s.enabled ? 'translate-x-5' : 'translate-x-0.5'}`} />
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}
