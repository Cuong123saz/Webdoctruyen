'use client';

import Link from 'next/link';
import { useRef, useState } from 'react';
import {
  AD_TARGET_URL_PATTERN,
  ADSENSE_SLOT_PATTERN,
  GAM_AD_UNIT_PATTERN,
  type AdminAdSlot,
  type AdSlotConfig,
  type AdSource,
  type AdStats,
} from '@doc-truyen/shared';
import { api, ClientApiError } from '@/lib/api-client';

const DEVICE_LABEL = { ALL: 'Mọi thiết bị', MOBILE: 'Chỉ mobile', DESKTOP: 'Chỉ desktop' } as const;
const FORMAT_LABEL = { BANNER: 'Banner', NATIVE: 'Nội dung tài trợ', REWARDED: 'Có thưởng (mở khóa)' } as const;
const SOURCE_LABEL: Record<AdSource, string> = { demo: 'Demo (khung mẫu)', direct: 'Trực tiếp (nhà tài trợ)', adsense: 'Google AdSense' };

const TARGET_RE = new RegExp(AD_TARGET_URL_PATTERN);
const ADSENSE_SLOT_RE = new RegExp(ADSENSE_SLOT_PATTERN);
const GAM_RE = new RegExp(GAM_AD_UNIT_PATTERN);
const IMAGE_RE = /^(https:\/\/|\/api\/uploads\/)/;

/** Các trường config được phép gửi lên. Khớp AdSlotConfig (additionalProperties: false) ở API. */
const NUMBER_KEYS = ['width', 'height', 'mobileHeight', 'afterParagraph', 'durationSeconds'] as const;
const TEXT_KEYS = ['label', 'sponsor', 'cta', 'imageUrl', 'targetUrl', 'adSlotId', 'adUnitPath'] as const;

function sourceOf(slot: AdminAdSlot): AdSource {
  const s = slot.config.source;
  return s === 'direct' || s === 'adsense' ? s : 'demo';
}

export function AdSlotsManager({ initial, stats, adsenseClientId }: { initial: AdminAdSlot[]; stats: AdStats; adsenseClientId: string | null }) {
  const [slots, setSlots] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);

  async function patch(id: string, body: { enabled?: boolean; device?: AdminAdSlot['device']; config?: AdSlotConfig }) {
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
            const source = sourceOf(s);
            return (
              <tr key={s.id} className="align-top">
                <td className="px-4 py-3">
                  <p className="font-medium">{s.name}</p>
                  <p className="text-xs text-stone-500">
                    <code>{s.key}</code> · {FORMAT_LABEL[s.format]} · <span className="font-medium text-stone-700">{s.format === 'REWARDED' ? 'Google Ad Manager / demo' : SOURCE_LABEL[source]}</span>
                  </p>
                  {editing === s.id ? (
                    <SlotEditor
                      slot={s}
                      adsenseClientId={adsenseClientId}
                      onCancel={() => setEditing(null)}
                      onSave={async (config) => {
                        if (await patch(s.id, { config })) setEditing(null);
                      }}
                    />
                  ) : (
                    <button type="button" onClick={() => setEditing(s.id)} className="mt-1 text-xs text-brand-600 hover:underline">
                      Cài đặt nội dung
                    </button>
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
                  {s.format === 'REWARDED' ? `${stats.unlocks.granted} lượt mở khóa` : `${st?.impressions ?? 0} / ${source === 'adsense' ? '—' : (st?.clicks ?? 0)}`}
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
      <p className="border-t border-stone-100 px-4 py-3 text-xs text-stone-500">
        Click AdSense do Google đếm (xem trong tài khoản AdSense), nên cột Nhấp để trống với nguồn AdSense.
      </p>
    </section>
  );
}

type Form = Record<(typeof NUMBER_KEYS)[number] | (typeof TEXT_KEYS)[number], string>;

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
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const set = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const v = (k: keyof Form) => form[k].trim();

  // Validate tại chỗ cho người nhập thấy lỗi ngay. API vẫn validate lại: không bao giờ tin client.
  const problems: string[] = [];
  if (source === 'direct') {
    if (!TARGET_RE.test(v('targetUrl'))) problems.push('Link đích phải bắt đầu bằng https://');
    if (!v('imageUrl') && !v('sponsor')) problems.push('Cần ảnh banner hoặc tên nhà tài trợ');
    if (v('imageUrl') && !IMAGE_RE.test(v('imageUrl'))) problems.push('Ảnh phải là link https:// hoặc ảnh đã upload');
  }
  if (source === 'adsense' && !ADSENSE_SLOT_RE.test(v('adSlotId'))) problems.push('Mã đơn vị quảng cáo (data-ad-slot) chỉ gồm chữ số');
  if (rewarded && v('adUnitPath') && !GAM_RE.test(v('adUnitPath'))) problems.push('Ad unit path dạng /123456789/ten-don-vi');
  for (const k of NUMBER_KEYS) if (v(k) && !/^\d+$/.test(v(k))) problems.push(`${k} phải là số nguyên`);

  function buildConfig(): AdSlotConfig {
    const out: Record<string, unknown> = {};
    if (!rewarded) out.source = source;
    for (const k of NUMBER_KEYS) if (v(k)) out[k] = Number(v(k));
    // Chỉ gửi trường thuộc nguồn đang chọn: đổi nguồn thì dữ liệu nguồn cũ không còn lơ lửng trong DB.
    // label là ghi chú cho khung demo: đổi sang nguồn thật thì bỏ, không để lộ ra trang đọc.
    const keep: (typeof TEXT_KEYS)[number][] = [];
    if (source === 'demo') keep.push('label', 'sponsor', 'cta');
    if (source === 'direct') keep.push('sponsor', 'cta', 'imageUrl', 'targetUrl');
    if (source === 'adsense') keep.push('adSlotId');
    if (rewarded) keep.push('adUnitPath');
    for (const k of keep) if (v(k)) out[k] = v(k);
    return out as AdSlotConfig;
  }

  async function upload(file: File) {
    setUploadError(null);
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch('/api/admin/uploads/ad', { method: 'POST', body: fd, credentials: 'same-origin' });
      const data = (await res.json().catch(() => ({}))) as { url?: string; message?: string };
      if (!res.ok || !data.url) throw new Error(data.message ?? 'Upload thất bại');
      setForm((f) => ({ ...f, imageUrl: data.url ?? '' }));
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Upload thất bại');
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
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
          {field('sponsor', 'Nhà tài trợ (chữ trên khung demo)')}
          {field('cta', 'Nút kêu gọi')}
          {field('label', 'Nhãn nhỏ (chỉ hiện ở khung demo)', 'Banner 728×90')}
        </div>
      )}

      {source === 'direct' && (
        <div className="space-y-2">
          {field('targetUrl', 'Link đích khi bấm', 'https://shop.example.com/khuyen-mai?utm_source=doctruyen', 'Chỉ nhận https://. Người đọc bấm sẽ đi qua /api/ads/click để đếm rồi mới tới link này.')}
          <div>
            <span className="mb-0.5 block text-xs font-medium text-stone-700">Ảnh banner</span>
            <div className="flex gap-2">
              <input value={form.imageUrl} onChange={set('imageUrl')} placeholder="Upload hoặc dán link https://" className={input} />
              <button type="button" disabled={uploading} onClick={() => fileRef.current?.click()} className="shrink-0 rounded border border-stone-300 bg-white px-2 py-1 text-xs disabled:opacity-50">
                {uploading ? 'Đang tải…' : 'Upload'}
              </button>
              <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => e.target.files?.[0] && void upload(e.target.files[0])} />
            </div>
            {uploadError && <p className="mt-0.5 text-[11px] text-red-600">{uploadError}</p>}
            {v('imageUrl') && IMAGE_RE.test(v('imageUrl')) && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={v('imageUrl')} alt="Xem trước banner" className="mt-2 max-h-32 rounded border border-stone-200 bg-white object-contain" />
            )}
            <span className="mt-0.5 block text-[11px] text-stone-500">JPG/PNG/WebP. Nên đúng tỉ lệ khung (vd 728×90, 300×600). Không có ảnh thì hiện chữ nhà tài trợ + nút.</span>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {field('sponsor', 'Nhà tài trợ', '', 'Dùng làm alt của ảnh')}
            {field('cta', 'Nút kêu gọi')}
          </div>
        </div>
      )}

      {source === 'adsense' && (
        <div className="space-y-2">
          {!adsenseClientId && (
            <p className="rounded bg-amber-50 px-2 py-1 text-xs text-amber-800">
              Chưa nhập mã nhà xuất bản AdSense. Vào <Link href="/admin/cai-dat" className="underline">Cài đặt</Link> trước, nếu không vị trí này sẽ không hiện gì.
            </p>
          )}
          {field('adSlotId', 'Mã đơn vị quảng cáo (data-ad-slot)', '1234567890', 'AdSense → Quảng cáo → Theo đơn vị quảng cáo → Quảng cáo hiển thị → lấy số trong data-ad-slot. Chỉ nhập số, không dán cả đoạn script.')}
        </div>
      )}

      {rewarded && (
        <div className="space-y-2">
          <div className="grid gap-2 sm:grid-cols-2">
            {field('sponsor', 'Nhà tài trợ (bản demo)')}
            {field('cta', 'Nút kêu gọi (bản demo)')}
          </div>
          {field('durationSeconds', 'Thời lượng demo (giây)', '5')}
          {field('adUnitPath', 'Ad unit path Google Ad Manager', '/123456789/doc-truyen-rewarded', 'Chỉ dùng khi server đặt NEXT_PUBLIC_AD_PROVIDER=gpt. AdSense không có quảng cáo có thưởng cho web.')}
        </div>
      )}

      <details className="text-xs">
        <summary className="cursor-pointer text-stone-600">Kích thước</summary>
        <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {field('width', 'Rộng tối đa (px)')}
          {field('height', 'Cao desktop (px)')}
          {field('mobileHeight', 'Cao mobile (px)')}
          {slot.key === 'reader.mid' && field('afterParagraph', 'Sau đoạn số')}
        </div>
      </details>

      {problems.length > 0 && (
        <ul className="list-disc pl-4 text-xs text-red-600">
          {problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}
      <div className="flex gap-2">
        <button disabled={saving || uploading || problems.length > 0} className="rounded bg-stone-900 px-3 py-1 text-xs text-white disabled:opacity-50">
          {saving ? 'Đang lưu…' : 'Lưu'}
        </button>
        <button type="button" onClick={onCancel} className="text-xs text-stone-500">Hủy</button>
      </div>
    </form>
  );
}
