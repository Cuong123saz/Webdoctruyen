import type { PublicSiteSettings } from '@doc-truyen/shared';
import { SettingsForm } from '@/components/admin/settings-form';
import { requirePagePermission } from '@/lib/admin-session';
import { apiGet } from '@/lib/api-server';

export default async function SettingsPage() {
  await requirePagePermission('settings:manage');
  const settings = await apiGet<PublicSiteSettings>('/site-settings');
  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold">Cài đặt site</h1>
        <p className="text-sm text-stone-500">Google Analytics 4: chỉ cần dán Measurement ID, hệ thống tự chèn đoạn gtag vào mọi trang công khai.</p>
      </header>
      <SettingsForm initial={settings} />
    </div>
  );
}
