import type { AdminAdSlot, AdSlotHistory, AdStats, PublicSiteSettings } from '@doc-truyen/shared';
import { AdSlotsManager } from '@/components/admin/ads/ad-slots-manager';
import { requirePagePermission } from '@/lib/admin-session';
import { apiGet } from '@/lib/api-server';

export default async function AdminAdsPage() {
  await requirePagePermission('ads:manage');
  const [slots, stats, settings, history] = await Promise.all([
    apiGet<AdminAdSlot[]>('/admin/ad-slots'),
    apiGet<AdStats>('/admin/stats/ads'),
    apiGet<PublicSiteSettings>('/site-settings'),
    apiGet<AdSlotHistory>('/admin/stats/ads/history?days=7'),
  ]);
  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold">Quảng cáo</h1>
        <p className="text-sm text-stone-500">Mỗi vị trí chọn một nguồn: demo, nhà tài trợ trực tiếp (các chiến dịch có lịch chạy, xoay vòng) hoặc Google AdSense. Thay đổi lên trang đọc ngay.</p>
      </header>
      <section className="grid gap-4 sm:grid-cols-3">
        <Stat label="Lượt mở khóa hôm nay" value={stats.unlocks.granted} />
        <Stat label="Mở khóa do hết quảng cáo" value={stats.unlocks.noFill} />
        <Stat label="Lượt hiển thị hôm nay" value={stats.slots.reduce((a, s) => a + s.impressions, 0)} />
      </section>
      <AdSlotsManager initial={slots} stats={stats} history={history} adsenseClientId={settings.adsenseClientId} />
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border border-stone-200 bg-white p-4">
      <p className="text-xs text-stone-500">{label}</p>
      <p className="mt-1 text-2xl font-bold tabular-nums">{value.toLocaleString('vi-VN')}</p>
    </div>
  );
}
