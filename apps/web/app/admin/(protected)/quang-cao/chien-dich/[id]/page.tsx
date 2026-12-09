import Link from 'next/link';
import type { AdCampaignReport } from '@doc-truyen/shared';
import { ctr, endIsoToVnDay, fmtDay, isoToVnDay } from '@/components/admin/ads/util';
import { requirePagePermission } from '@/lib/admin-session';
import { apiGet } from '@/lib/api-server';

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ days?: string }> };

const RANGES = [7, 30, 90];

/** Báo cáo một chiến dịch để gửi nhà tài trợ: số theo ngày, CTR, tải CSV mở bằng Excel. */
export default async function CampaignReportPage({ params, searchParams }: Props) {
  await requirePagePermission('stats:view');
  const { id } = await params;
  const raw = Number((await searchParams).days);
  const days = RANGES.includes(raw) ? raw : 30;
  const r = await apiGet<AdCampaignReport>(`/admin/ad-campaigns/${encodeURIComponent(id)}/report?days=${days}`);
  const c = r.campaign;

  return (
    <div className="space-y-6">
      <header>
        <Link href="/admin" className="text-sm text-stone-500 hover:underline">← Quảng cáo</Link>
        <h1 className="mt-1 text-2xl font-bold">{c.name}</h1>
        <p className="text-sm text-stone-500">
          {r.slotName} · {c.startsAt ? fmtDay(isoToVnDay(c.startsAt)) : 'chạy ngay'} → {c.endsAt ? fmtDay(endIsoToVnDay(c.endsAt)) : 'không hết hạn'} · {c.targetUrl}
        </p>
      </header>

      <section className="grid gap-4 sm:grid-cols-3">
        <Stat label={`Hiển thị (${days} ngày)`} value={r.totals.impressions.toLocaleString('vi-VN')} />
        <Stat label={`Nhấp (${days} ngày)`} value={r.totals.clicks.toLocaleString('vi-VN')} />
        <Stat label="Tỉ lệ nhấp (CTR)" value={ctr(r.totals.impressions, r.totals.clicks)} />
      </section>

      <div className="flex flex-wrap items-center gap-2 text-sm">
        {RANGES.map((d) => (
          <Link key={d} href={`?days=${d}`} className={`rounded-md border px-3 py-1 ${d === days ? 'border-stone-900 bg-stone-900 text-white' : 'border-stone-300 hover:bg-stone-100'}`}>
            {d} ngày
          </Link>
        ))}
        <a href={`/api/admin/ad-campaigns/${encodeURIComponent(c.id)}/report.csv?days=${days}`} className="ml-auto rounded-md bg-brand-600 px-3 py-1.5 font-semibold text-white hover:bg-brand-700">
          Tải CSV (Excel)
        </a>
      </div>

      <section className="overflow-hidden rounded-xl border border-stone-200 bg-white">
        <table className="w-full text-sm tabular-nums">
          <thead className="bg-stone-50 text-left text-xs uppercase tracking-wide text-stone-500">
            <tr>
              <th className="px-4 py-2">Ngày</th>
              <th className="px-4 py-2 text-right">Hiển thị</th>
              <th className="px-4 py-2 text-right">Nhấp</th>
              <th className="px-4 py-2 text-right">CTR</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {[...r.days].reverse().map((d) => (
              <tr key={d.date}>
                <td className="px-4 py-2">{fmtDay(d.date)}</td>
                <td className="px-4 py-2 text-right">{d.impressions.toLocaleString('vi-VN')}</td>
                <td className="px-4 py-2 text-right">{d.clicks.toLocaleString('vi-VN')}</td>
                <td className="px-4 py-2 text-right">{ctr(d.impressions, d.clicks)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <p className="text-xs text-stone-500">
        Hiển thị: khung quảng cáo lọt ít nhất một nửa vào màn hình. Nhấp: mỗi người (theo IP) bấm nhiều lần trong 30 giây chỉ tính 1. Số hôm nay cập nhật liên tục.
      </p>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-stone-200 bg-white p-4">
      <p className="text-xs text-stone-500">{label}</p>
      <p className="mt-1 text-2xl font-bold tabular-nums">{value}</p>
    </div>
  );
}
