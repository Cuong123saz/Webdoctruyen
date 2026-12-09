import { CloneForm } from '@/components/admin/clone-form';
import { requirePagePermission } from '@/lib/admin-session';

export default async function ClonePage() {
  await requirePagePermission('stories:clone');
  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold">Clone truyện từ URL</h1>
        <p className="text-sm text-stone-500">
          Dán link trang giới thiệu truyện (trang có danh sách chương). Hệ thống chạy nền, tải từng chương cách nhau một nhịp để không làm quá tải site nguồn.
        </p>
      </header>
      <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
        <p className="font-semibold">Lưu ý bản quyền</p>
        <p className="mt-1">
          Đăng lại truyện của người khác khi chưa được phép là vi phạm bản quyền, và có thể khiến Google AdSense / Ad Manager khóa tài khoản quảng cáo. Chỉ
          clone nội dung bạn sở hữu hoặc đã có văn bản cho phép. Truyện clone luôn ở trạng thái <b>Nháp</b>, cần người kiểm tra trước khi đăng.
        </p>
      </div>
      <CloneForm />
    </div>
  );
}
