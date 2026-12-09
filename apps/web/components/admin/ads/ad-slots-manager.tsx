'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import {
  ADSENSE_SLOT_PATTERN,
  GAM_AD_UNIT_PATTERN,
  type AdCampaignStatus,
  type AdminAdCampaign,
  type AdminAdSlot,
  type AdSlotConfig,
  type AdSlotHistory,
  type AdSource,
  type AdStats,
} from '@doc-truyen/shared';
import { api, ClientApiError } from '@/lib/api-client';
import { AD_PROVIDER_NAME } from '@/lib/ads';
import { CampaignForm } from './campaign-form';
import { ctr, endIsoToVnDay, fmtDay, isoToVnDay } from './util';

const DEVICE_LABEL = { ALL: 'Mọi thiết bị', MOBILE: 'Chỉ mobile', DESKTOP: 'Chỉ desktop' } as const;
const FORMAT_LABEL = { BANNER: 'Banner', NATIVE: 'Nội dung tài trợ', REWARDED: 'Có thưởng (mở khóa)' } as const;
const SOURCE_LABEL: Record<AdSource, string> = { demo: 'Demo (khung mẫu)', direct: 'Trực tiếp (nhà tài trợ)', adsense: 'Google AdSense' };
const STATUS: Record<AdCampaignStatus, { label: string; cls: string }> = {
  running: { label: 'Đang chạy', cls: 'bg-emerald-100 text-emerald-800' },
  scheduled: { label: 'Chờ tới ngày', cls: 'bg-sky-100 text-sky-800' },
  ended: { label: 'Đã hết hạn', cls: 'bg-stone-200 text-stone-600' },
  paused: { label: 'Tạm dừng', cls: 'bg-amber-100 text-amber-800' },
};

const ADSENSE_SLOT_RE = new RegExp(ADSENSE_SLOT_PATTERN);
const GAM_RE = new RegExp(GAM_AD_UNIT_PATTERN);

const NUMBER_KEYS = ['width', 'height', 'mobileHeight', 'afterParagraph', 'durationSeconds'] as const;
const TEXT_KEYS = ['label', 'sponsor', 'cta', 'adSlotId', 'adUnitPath'] as const;

function sourceOf(slot: AdminAdSlot): AdSource {
  const s = slot.config.source;
  return s === 'direct' || s === 'adsense' ? s : 'demo';
}

/** Vị trí này đang thật sự hiện gì cho người đọc? Trả lời bằng một câu, kèm mức độ. */
function slotState(slot: AdminAdSlot, adsenseClientId: string | null): { text: string; warn: boolean } {
  if (!slot.enabled) return { text: 'Đang tắt', warn: false };
  if (slot.format === 'REWARDED') return { text: `Đang chạy: ${AD_PROVIDER_NAME === 'gpt' ? 'Google Ad Manager' : 'demo (chưa có quảng cáo thật)'}`, warn: AD_PROVIDER_NAME !== 'gpt' };
  const source = sourceOf(slot);
  if (source === 'adsense') {
    if (!adsenseClientId) return { text: 'Chưa chạy: thiếu mã nhà xuất bản AdSense (nhập ở Cài đặt)', warn: true };
    return { text: 'Đang chạy Google AdSense', warn: false };
  }
  if (source === 'direct') {
    const n = slot.campaigns.filter((c) => c.status === 'running').length;
    return n > 0 ? { text: `Đang chạy ${n} chiến dịch${n > 1 ? ' (xoay vòng)' : ''}`, warn: false } : { text: 'Chưa chạy: không có chiến dịch nào trong lịch', warn: true };
  }
  return { text: 'Đang hiện khung demo', warn: false };
}

export function AdSlotsManager({
  initial,
  stats,
  history,
  adsenseClientId,
}: {
  initial: AdminAdSlot[];
  stats: AdStats;
  history: AdSlotHistory;
  adsenseClientId: string | null;
}) {
  const [slots, setSlots] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 3000);
    return () => clearTimeout(t);
  }, [notice]);

  async function patch(id: string, body: { enabled?: boolean; device?: AdminAdSlot['device']; config?: AdSlotConfig }, okText: string) {
    setError(null);
    try {
      const updated = await api<AdminAdSlot>(`/admin/ad-slots/${id}`, { method: 'PATCH', body });
      setSlots((prev) => prev.map((s) => (s.id === id ? updated : s)));
      setNotice(okText);
      return true;
    } catch (err) {
      setError(err instanceof ClientApiError ? err.message : 'Không lưu được');
      return false;
    }
  }

  const replaceCampaigns = (slotId: string, fn: (list: AdminAdCampaign[]) => AdminAdCampaign[]) =>
    setSlots((prev) => prev.map((s) => (s.id === slotId ? { ...s, campaigns: fn(s.campaigns) } : s)));

  const statOf = (key: string) => stats.slots.find((s) => s.slotKey === key);
  const weekOf = (key: string) => {
    const days = history.slots.find((s) => s.slotKey === key)?.days ?? [];
    const last7 = days.slice(-7);
    return { impressions: last7.reduce((a, d) => a + d.impressions, 0), clicks: last7.reduce((a, d) => a + d.clicks, 0) };
  };

  return (
    <section className="overflow-x-auto rounded-xl border border-stone-200 bg-white">
      {error && <p className="border-b border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700" role="alert">{error}</p>}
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
            const week = weekOf(s.key);
            const source = sourceOf(s);
            const state = slotState(s, adsenseClientId);
            return (
              <tr key={s.id} className="align-top">
                <td className="px-4 py-3">
                  <p className="font-medium">{s.name}</p>
                  <p className="text-xs text-stone-500">
                    <code>{s.key}</code> · {FORMAT_LABEL[s.format]} · <span className="font-medium text-stone-700">{s.format === 'REWARDED' ? 'Có thưởng' : SOURCE_LABEL[source]}</span>
                  </p>
                  <p className={`mt-1 inline-block rounded px-1.5 py-0.5 text-xs ${state.warn ? 'bg-amber-50 text-amber-800' : 'text-stone-600'}`}>
                    {state.text}
                    {state.warn && source === 'adsense' && (
                      <>
                        {' '}
                        <Link href="/admin/cai-dat" className="underline">Mở Cài đặt</Link>
                      </>
                    )}
                  </p>
                  <div>
                    {editing === s.id ? (
                      <SlotEditor
                        slot={s}
                        adsenseClientId={adsenseClientId}
                        onCancel={() => setEditing(null)}
                        onSave={async (config) => {
                          if (await patch(s.id, { config }, `Đã lưu "${s.name}". Trang đọc cập nhật trong vài giây.`)) setEditing(null);
                        }}
                      />
                    ) : (
                      <button type="button" onClick={() => setEditing(s.id)} className="mt-1 text-xs text-brand-600 hover:underline">
                        Chọn nguồn và kích thước
                      </button>
                    )}
                  </div>
                  {source === 'direct' && s.format !== 'REWARDED' && (
                    <Campaigns
                      slot={s}
                      onChange={(fn, text) => {
                        replaceCampaigns(s.id, fn);
                        setNotice(text);
                      }}
                      onError={setError}
                    />
                  )}
                </td>
                <td className="px-4 py-3">
                  <select
                    value={s.device}
                    onChange={(e) => void patch(s.id, { device: e.target.value as AdminAdSlot['device'] }, `Đã đổi thiết bị cho "${s.name}"`)}
                    className="rounded-md border border-stone-300 bg-white px-2 py-1 text-xs"
                    aria-label={`Thiết bị cho ${s.name}`}
                  >
                    {Object.entries(DEVICE_LABEL).map(([v, l]) => (
                      <option key={v} value={v}>{l}</option>
                    ))}
                  </select>
                </td>
                <td className="whitespace-nowrap px-4 py-3 text-right text-xs tabular-nums text-stone-600">
                  {s.format === 'REWARDED' ? (
                    `${stats.unlocks.granted} lượt mở khóa`
                  ) : source === 'adsense' ? (
                    <span title="Web tự đếm khi khung quảng cáo lọt vào màn hình, kể cả khi Google không trả quảng cáo. Số chính xác xem trong tài khoản AdSense.">
                      Hôm nay {st?.impressions ?? 0} khung
                      <br />
                      <span className="text-[11px] text-stone-400">Số thật xem trong AdSense ⓘ</span>
                    </span>
                  ) : (
                    <>
                      Hôm nay {st?.impressions ?? 0} / {st?.clicks ?? 0}
                      <br />7 ngày {week.impressions} / {week.clicks}
                      <br />
                      <span className="text-[11px] text-stone-400">CTR {ctr(week.impressions, week.clicks)}</span>
                    </>
                  )}
                </td>
                <td className="px-4 py-3 text-right">
                  <Switch
                    on={s.enabled}
                    label={`Bật ${s.name}`}
                    onToggle={() => void patch(s.id, { enabled: !s.enabled }, s.enabled ? `Đã tắt "${s.name}"` : `Đã bật "${s.name}"`)}
                  />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {notice && (
        <div role="status" className="fixed bottom-6 right-6 z-50 rounded-lg bg-stone-900 px-4 py-2 text-sm text-white shadow-lg">
          ✓ {notice}
        </div>
      )}
    </section>
  );
}

function Switch({ on, label, onToggle, small }: { on: boolean; label: string; onToggle: () => void; small?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={onToggle}
      className={`relative inline-flex shrink-0 items-center rounded-full transition ${small ? 'h-5 w-9' : 'h-6 w-11'} ${on ? 'bg-emerald-500' : 'bg-stone-300'}`}
    >
      <span className={`inline-block rounded-full bg-white shadow transition ${small ? 'h-4 w-4' : 'h-5 w-5'} ${on ? (small ? 'translate-x-4' : 'translate-x-5') : 'translate-x-0.5'}`} />
    </button>
  );
}

/** Danh sách chiến dịch của một vị trí nguồn "trực tiếp". */
function Campaigns({
  slot,
  onChange,
  onError,
}: {
  slot: AdminAdSlot;
  onChange: (fn: (list: AdminAdCampaign[]) => AdminAdCampaign[], notice: string) => void;
  onError: (msg: string | null) => void;
}) {
  const [form, setForm] = useState<string | 'new' | null>(slot.campaigns.length === 0 ? 'new' : null);

  async function toggle(c: AdminAdCampaign) {
    onError(null);
    try {
      const u = await api<AdminAdCampaign>(`/admin/ad-campaigns/${c.id}`, { method: 'PATCH', body: { enabled: !c.enabled } });
      onChange((l) => l.map((x) => (x.id === u.id ? u : x)), c.enabled ? `Đã tạm dừng "${c.name}"` : `Đã chạy lại "${c.name}"`);
    } catch (err) {
      onError(err instanceof ClientApiError ? err.message : 'Không lưu được');
    }
  }

  async function remove(c: AdminAdCampaign) {
    if (!window.confirm(`Xóa chiến dịch "${c.name}"? Số liệu đã đếm vẫn giữ trong báo cáo tổng của vị trí.`)) return;
    onError(null);
    try {
      await api(`/admin/ad-campaigns/${c.id}`, { method: 'DELETE' });
      onChange((l) => l.filter((x) => x.id !== c.id), `Đã xóa "${c.name}"`);
    } catch (err) {
      onError(err instanceof ClientApiError ? err.message : 'Không xóa được');
    }
  }

  return (
    <div className="mt-3 max-w-xl space-y-2">
      <p className="text-xs font-semibold text-stone-700">Chiến dịch nhà tài trợ</p>
      {slot.campaigns.length === 0 && form !== 'new' && <p className="text-xs text-stone-500">Chưa có chiến dịch nào.</p>}
      <ul className="space-y-2">
        {slot.campaigns.map((c) =>
          form === c.id ? (
            <li key={c.id}>
              <CampaignForm
                slot={slot}
                campaign={c}
                onCancel={() => setForm(null)}
                onSaved={(u) => {
                  onChange((l) => l.map((x) => (x.id === u.id ? u : x)), `Đã lưu "${u.name}"`);
                  setForm(null);
                }}
              />
            </li>
          ) : (
            <li key={c.id} className="flex items-center gap-3 rounded-lg border border-stone-200 p-2">
              {c.imageUrl || c.mobileImageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={(c.imageUrl ?? c.mobileImageUrl)!} alt="" className="h-10 w-24 shrink-0 rounded border border-stone-100 bg-stone-50 object-contain" />
              ) : (
                <span className="grid h-10 w-24 shrink-0 place-items-center rounded border border-dashed border-stone-300 text-[10px] text-stone-400">Chỉ chữ</span>
              )}
              <div className="min-w-0 flex-1 text-xs">
                <p className="truncate font-medium text-stone-800">
                  {c.name} <span className={`ml-1 rounded px-1.5 py-0.5 text-[10px] font-semibold ${STATUS[c.status].cls}`}>{STATUS[c.status].label}</span>
                </p>
                <p className="truncate text-stone-500">
                  {c.startsAt ? fmtDay(isoToVnDay(c.startsAt)) : 'Ngay'} → {c.endsAt ? fmtDay(endIsoToVnDay(c.endsAt)) : 'không hết hạn'} · trọng số {c.weight} ·{' '}
                  <span className="text-stone-400">{c.targetUrl}</span>
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2 text-xs">
                <Link href={`/admin/quang-cao/chien-dich/${c.id}`} className="text-brand-600 hover:underline">Báo cáo</Link>
                <button type="button" onClick={() => setForm(c.id)} className="text-brand-600 hover:underline">Sửa</button>
                <button type="button" onClick={() => void remove(c)} className="text-stone-500 hover:text-red-600">Xóa</button>
                <Switch small on={c.enabled} label={`Chạy ${c.name}`} onToggle={() => void toggle(c)} />
              </div>
            </li>
          ),
        )}
      </ul>
      {form === 'new' ? (
        <CampaignForm
          slot={slot}
          onCancel={() => setForm(null)}
          onSaved={(c) => {
            onChange((l) => [...l, c], `Đã tạo chiến dịch "${c.name}"`);
            setForm(null);
          }}
        />
      ) : (
        <button type="button" onClick={() => setForm('new')} className="rounded border border-dashed border-stone-300 px-2 py-1 text-xs text-stone-700 hover:bg-stone-50">
          + Thêm chiến dịch
        </button>
      )}
    </div>
  );
}

type Form = Record<(typeof NUMBER_KEYS)[number] | (typeof TEXT_KEYS)[number], string>;

/** Chọn nguồn và kích thước của vị trí. Dữ liệu các nguồn khác được GIỮ NGUYÊN khi đổi nguồn. */
function SlotEditor({
  slot,
  adsenseClientId,
  onSave,
  onCancel,
}: {
  slot: AdminAdSlot;
  adsenseClientId: string | null;
  onSave: (config: AdSlotConfig) => Promise<void>;
  onCancel: () => void;
}) {
  const rewarded = slot.format === 'REWARDED';
  const [source, setSource] = useState<AdSource>(rewarded ? 'demo' : sourceOf(slot));
  const [form, setForm] = useState<Form>(() => {
    const f = {} as Form;
    for (const k of [...NUMBER_KEYS, ...TEXT_KEYS]) {
      const v = slot.config[k];
      f[k] = typeof v === 'string' || typeof v === 'number' ? String(v) : '';
    }
    return f;
  });
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);

  const set = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const v = (k: keyof Form) => form[k].trim();

  // Validate tại chỗ cho người nhập thấy lỗi. API vẫn validate lại: không bao giờ tin client.
  const problems: string[] = [];
  if (source === 'adsense') {
    if (!v('adSlotId')) problems.push('Chưa nhập mã đơn vị quảng cáo');
    else if (!ADSENSE_SLOT_RE.test(v('adSlotId'))) problems.push('Mã đơn vị quảng cáo chỉ gồm chữ số, vd 1234567890 (không dán cả đoạn script)');
  }
  if (rewarded && v('adUnitPath') && !GAM_RE.test(v('adUnitPath'))) problems.push('Ad unit path có dạng /123456789/ten-don-vi');
  for (const k of NUMBER_KEYS) if (v(k) && !/^\d+$/.test(v(k))) problems.push('Kích thước và số đoạn phải là số nguyên');

  function buildConfig(): AdSlotConfig {
    const out: Record<string, unknown> = {};
    if (!rewarded) out.source = source;
    for (const k of NUMBER_KEYS) if (v(k)) out[k] = Number(v(k));
    // Giữ mọi trường đã nhập (cả của nguồn khác): đổi qua lại giữa các nguồn không phải nhập lại.
    for (const k of TEXT_KEYS) if (v(k)) out[k] = v(k);
    return out as AdSlotConfig;
  }

  const input = 'w-full rounded border border-stone-300 px-2 py-1 text-xs';
  const field = (k: keyof Form, label: string, placeholder = '', hint?: string) => (
    <label className="block text-xs">
      <span className="mb-0.5 block font-medium text-stone-700">{label}</span>
      <input value={form[k]} onChange={set(k)} placeholder={placeholder} className={input} />
      {hint && <span className="mt-0.5 block text-[11px] text-stone-500">{hint}</span>}
    </label>
  );

  return (
    <form
      className="mt-3 max-w-xl space-y-3 rounded-lg border border-stone-200 bg-stone-50 p-3"
      onSubmit={async (e) => {
        e.preventDefault();
        setSubmitted(true);
        if (problems.length) return;
        setSaving(true);
        await onSave(buildConfig());
        setSaving(false);
      }}
    >
      {!rewarded && (
        <fieldset className="flex flex-wrap gap-3 text-xs">
          <legend className="mb-1 font-medium text-stone-700">Nguồn quảng cáo</legend>
          {(Object.keys(SOURCE_LABEL) as AdSource[]).map((s) => (
            <label key={s} className="flex items-center gap-1">
              <input type="radio" name={`source-${slot.id}`} checked={source === s} onChange={() => setSource(s)} />
              {SOURCE_LABEL[s]}
            </label>
          ))}
        </fieldset>
      )}

      {source === 'demo' && !rewarded && (
        <div className="grid gap-2 sm:grid-cols-2">
          {field('sponsor', 'Chữ trên khung demo')}
          {field('cta', 'Nút kêu gọi')}
          {field('label', 'Nhãn nhỏ (chỉ hiện ở khung demo)', 'vd: Banner 728×90')}
        </div>
      )}

      {source === 'direct' && (
        <p className="text-xs text-stone-600">Ảnh, link và lịch chạy nằm ở từng chiến dịch bên dưới. Lưu nguồn này xong rồi thêm chiến dịch.</p>
      )}

      {source === 'adsense' && (
        <div className="space-y-2">
          {!adsenseClientId && (
            <p className="rounded bg-amber-50 px-2 py-1 text-xs text-amber-800">
              Chưa nhập mã nhà xuất bản AdSense. Vào <Link href="/admin/cai-dat" className="underline">Cài đặt</Link> trước, nếu không vị trí này sẽ không hiện gì.
            </p>
          )}
          {field('adSlotId', 'Mã đơn vị quảng cáo (data-ad-slot)', '', 'AdSense → Quảng cáo → Theo đơn vị quảng cáo → tạo "Quảng cáo hiển thị" → lấy dãy số trong data-ad-slot="…".')}
        </div>
      )}

      {rewarded && (
        <div className="space-y-2">
          <p className="text-xs text-stone-600">
            Đang chạy: <b>{AD_PROVIDER_NAME === 'gpt' ? 'Google Ad Manager' : 'demo'}</b>. Đổi bằng biến môi trường NEXT_PUBLIC_AD_PROVIDER trên máy chủ. AdSense không có quảng cáo có thưởng cho web.
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            {field('sponsor', 'Nhà tài trợ (bản demo)')}
            {field('cta', 'Nút kêu gọi (bản demo)')}
          </div>
          {field('durationSeconds', 'Thời lượng demo (giây)', '5')}
          {field('adUnitPath', 'Ad unit path Google Ad Manager', '/123456789/doc-truyen-rewarded')}
        </div>
      )}

      {!rewarded && (
        <details className="text-xs">
          <summary className="cursor-pointer text-stone-600">Kích thước khung</summary>
          <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {field('width', 'Rộng tối đa (px)')}
            {field('height', 'Cao trên máy tính (px)')}
            {field('mobileHeight', 'Cao trên điện thoại (px)', '', '100 cho ảnh 320×100, 250 cho 300×250')}
            {slot.key === 'reader.mid' && field('afterParagraph', 'Chèn sau đoạn số')}
          </div>
        </details>
      )}

      {submitted && problems.length > 0 && (
        <ul className="list-disc pl-4 text-xs text-red-600">
          {[...new Set(problems)].map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}
      <div className="flex gap-2">
        <button disabled={saving} className="rounded bg-stone-900 px-3 py-1 text-xs text-white disabled:opacity-50">
          {saving ? 'Đang lưu…' : 'Lưu'}
        </button>
        <button type="button" onClick={onCancel} className="text-xs text-stone-500">Hủy</button>
      </div>
    </form>
  );
}
