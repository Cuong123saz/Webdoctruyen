import type { PublicSiteSettings, UnlockSettings } from '@doc-truyen/shared';
import { SettingsForm } from '@/components/admin/settings-form';
import { UnlockSettingsForm } from '@/components/admin/unlock-settings-form';
import { requirePagePermission } from '@/lib/admin-session';
import { apiGet } from '@/lib/api-server';

export default async function SettingsPage() {
  await requirePagePermission('settings:manage');
  const [settings, unlock] = await Promise.all([
    apiGet<PublicSiteSettings>('/site-settings'),
    apiGet<UnlockSettings>('/admin/unlock-settings'),
  ]);
  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold">Cài đặt site</h1>
        <p className="text-sm text-stone-500">Google Analytics 4 và mã nhà xuất bản Google AdSense: chỉ cần dán mã, hệ thống tự chèn script vào mọi trang công khai. Thay đổi ở trang này có hiệu lực trong vòng 1 phút.</p>
      </header>
      <SettingsForm initial={settings} />
      <UnlockSettingsForm initial={unlock} />
    </div>
  );
}
