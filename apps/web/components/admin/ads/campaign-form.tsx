'use client';

import { useState } from 'react';
import type { AdminAdCampaign, AdminAdSlot, CreateAdCampaignBody } from '@doc-truyen/shared';
import { api, ClientApiError } from '@/lib/api-client';
import { ImageField } from './image-field';
import { checkTargetUrl, endIsoToVnDay, endOfVnDay, isoToVnDay, startOfVnDay } from './util';

const IMAGE_RE = /^(https:\/\/|\/api\/uploads\/)/;

/** Form tạo/sửa một chiến dịch quảng cáo trực tiếp. */
export function CampaignForm({
  slot,
  campaign,
  onSaved,
  onCancel,
}: {
  slot: AdminAdSlot;
  campaign?: AdminAdCampaign;
  onSaved: (c: AdminAdCampaign, created: boolean) => void;
  onCancel: () => void;
}) {
  const [f, setF] = useState({
    name: campaign?.name ?? '',
    sponsor: campaign?.sponsor ?? '',
    cta: campaign?.cta ?? '',
    imageUrl: campaign?.imageUrl ?? '',
    mobileImageUrl: campaign?.mobileImageUrl ?? '',
    targetUrl: campaign?.targetUrl ?? '',
    startDay: isoToVnDay(campaign?.startsAt ?? null),
    endDay: endIsoToVnDay(campaign?.endsAt ?? null),
    weight: String(campaign?.weight ?? 1),
  });
  // Chỉ hiện lỗi của ô đã rời khỏi hoặc sau khi bấm Lưu: form mới mở không đỏ lòm.
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = (k: keyof typeof f) => (v: string) => setF((p) => ({ ...p, [k]: v }));
  const show = (k: string) => submitted || touched[k];
  const blur = (k: string) => () => setTouched((t) => ({ ...t, [k]: true }));

  const cfgW = typeof slot.config.width === 'number' ? slot.config.width : 728;
  const cfgH = typeof slot.config.height === 'number' ? slot.config.height : 90;
  const mobileH = typeof slot.config.mobileHeight === 'number' ? slot.config.mobileHeight : cfgH;

  const url = checkTargetUrl(f.targetUrl);
  const errors: Record<string, string | null> = {
    name: f.name.trim() ? null : 'Chưa đặt tên chiến dịch',
    targetUrl: url.error,
    creative: f.imageUrl.trim() || f.sponsor.trim() ? null : 'Cần ảnh banner hoặc tên nhà tài trợ',
    images: [f.imageUrl, f.mobileImageUrl].every((v) => !v.trim() || IMAGE_RE.test(v.trim())) ? null : 'Ảnh không hợp lệ',
    dates: f.startDay && f.endDay && f.endDay < f.startDay ? 'Ngày kết thúc phải sau hoặc bằng ngày bắt đầu' : null,
    weight: /^\d+$/.test(f.weight) && Number(f.weight) >= 1 && Number(f.weight) <= 100 ? null : 'Trọng số từ 1 đến 100',
  };
  const hasError = Object.values(errors).some(Boolean);

  async function save() {
    setSubmitted(true);
    setError(null);
    if (hasError) return;
    const body: CreateAdCampaignBody = {
      name: f.name.trim(),
      targetUrl: f.targetUrl.trim(),
      sponsor: f.sponsor.trim() || null,
      cta: f.cta.trim() || null,
      imageUrl: f.imageUrl.trim() || null,
      mobileImageUrl: f.mobileImageUrl.trim() || null,
      startsAt: f.startDay ? startOfVnDay(f.startDay) : null,
      endsAt: f.endDay ? endOfVnDay(f.endDay) : null,
      weight: Number(f.weight),
    };
    setSaving(true);
    try {
      const saved = campaign
        ? await api<AdminAdCampaign>(`/admin/ad-campaigns/${campaign.id}`, { method: 'PATCH', body })
        : await api<AdminAdCampaign>(`/admin/ad-slots/${slot.id}/campaigns`, { method: 'POST', body });
      onSaved(saved, !campaign);
    } catch (err) {
      setError(err instanceof ClientApiError ? err.message : 'Không lưu được');
    } finally {
      setSaving(false);
    }
  }

  const input = 'w-full rounded border border-stone-300 px-2 py-1';
  const err = (k: string, text: string | null | undefined) => show(k) && text && <p className="mt-0.5 text-[11px] text-red-600">{text}</p>;

  return (
    <form
      className="space-y-3 rounded-lg border border-brand-100 bg-white p-3 text-xs"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <p className="font-semibold text-stone-800">{campaign ? 'Sửa chiến dịch' : 'Chiến dịch mới'}</p>
      <label className="block">
        <span className="mb-0.5 block font-medium text-stone-700">Tên chiến dịch (chỉ admin thấy)</span>
        <input value={f.name} onChange={(e) => set('name')(e.target.value)} onBlur={blur('name')} placeholder="vd: Nhà sách Ánh Dương, tháng 12" className={input} />
        {err('name', errors.name)}
      </label>

      <label className="block">
        <span className="mb-0.5 block font-medium text-stone-700">Link đích khi người đọc bấm</span>
        <input value={f.targetUrl} onChange={(e) => set('targetUrl')(e.target.value)} onBlur={blur('targetUrl')} placeholder="https://…" className={input} />
        {show('targetUrl') && url.error && (
          <p className="mt-0.5 text-[11px] text-red-600">
            {url.error}
            {url.suggestion && (
              <>
                {' '}
                <button type="button" onClick={() => set('targetUrl')(url.suggestion!)} className="font-medium text-brand-700 underline">
                  Sửa thành {url.suggestion}
                </button>
              </>
            )}
          </p>
        )}
        <span className="mt-0.5 block text-[11px] text-stone-500">Mỗi lượt bấm đi qua máy chủ của mình để đếm rồi mới chuyển tới link này.</span>
      </label>

      <ImageField
        label="Ảnh banner (máy tính)"
        value={f.imageUrl}
        onChange={set('imageUrl')}
        size={{ w: cfgW, h: cfgH }}
      />
      <ImageField
        label="Ảnh cho điện thoại (không bắt buộc)"
        value={f.mobileImageUrl}
        onChange={set('mobileImageUrl')}
        size={{ w: 320, h: mobileH }}
        hint="Không có ảnh này thì điện thoại dùng ảnh máy tính thu nhỏ lại, thường rất khó đọc."
      />

      <div className="grid gap-2 sm:grid-cols-2">
        <label className="block">
          <span className="mb-0.5 block font-medium text-stone-700">Tên nhà tài trợ</span>
          <input value={f.sponsor} onChange={(e) => set('sponsor')(e.target.value)} className={input} />
          <span className="mt-0.5 block text-[11px] text-stone-500">Hiện khi không có ảnh, và là chữ thay thế cho ảnh.</span>
        </label>
        <label className="block">
          <span className="mb-0.5 block font-medium text-stone-700">Chữ trên nút (khi không có ảnh)</span>
          <input value={f.cta} onChange={(e) => set('cta')(e.target.value)} placeholder="vd: Xem ngay" className={input} />
        </label>
      </div>
      {err('creative', errors.creative)}

      <div className="grid gap-2 sm:grid-cols-3">
        <label className="block">
          <span className="mb-0.5 block font-medium text-stone-700">Chạy từ ngày</span>
          <input type="date" value={f.startDay} onChange={(e) => set('startDay')(e.target.value)} className={input} />
          <span className="mt-0.5 block text-[11px] text-stone-500">Trống = chạy ngay</span>
        </label>
        <label className="block">
          <span className="mb-0.5 block font-medium text-stone-700">Đến hết ngày</span>
          <input type="date" value={f.endDay} onChange={(e) => set('endDay')(e.target.value)} onBlur={blur('dates')} className={input} />
          <span className="mt-0.5 block text-[11px] text-stone-500">Trống = không hết hạn. Tự ngừng sau 23:59 ngày này.</span>
        </label>
        <label className="block">
          <span className="mb-0.5 block font-medium text-stone-700">Trọng số xoay vòng</span>
          <input value={f.weight} onChange={(e) => set('weight')(e.target.value)} onBlur={blur('weight')} inputMode="numeric" className={input} />
          <span className="mt-0.5 block text-[11px] text-stone-500">2 = hiện gấp đôi chiến dịch có trọng số 1.</span>
        </label>
      </div>
      {err('dates', errors.dates)}
      {err('weight', errors.weight)}

      {error && <p className="rounded bg-red-50 px-2 py-1 text-red-700" role="alert">{error}</p>}
      <div className="flex gap-2">
        <button disabled={saving} className="rounded bg-stone-900 px-3 py-1 text-white disabled:opacity-50">{saving ? 'Đang lưu…' : 'Lưu chiến dịch'}</button>
        <button type="button" onClick={onCancel} className="text-stone-500">Hủy</button>
      </div>
    </form>
  );
}
