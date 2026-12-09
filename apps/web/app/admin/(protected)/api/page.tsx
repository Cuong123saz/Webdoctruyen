import type { ApiTokenInfo } from '@doc-truyen/shared';
import { TokensManager } from '@/components/admin/tokens-manager';
import { requirePagePermission } from '@/lib/admin-session';
import { apiGet } from '@/lib/api-server';

type Row = [method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', path: string, auth: string, note: string];

const ENDPOINTS: { group: string; rows: Row[] }[] = [
  {
    group: 'Đọc truyện (công khai)',
    rows: [
      ['GET', '/stories', 'Không', 'Danh sách truyện, lọc theo thể loại, sắp xếp'],
      ['GET', '/stories/{slug}', 'Không', 'Chi tiết truyện'],
      ['GET', '/stories/{slug}/chapters', 'Không', 'Mục lục phân trang theo con trỏ: ?after=<nextCursor>&limit=200 (tối đa 500)'],
      ['GET', '/stories/{slug}/chapters/{number}', 'Không', 'Nội dung chương kèm prevNumber / nextNumber. Chương khóa chỉ trả đoạn xem trước'],
      ['POST', '/stories/{slug}/chapters/{number}/track-view', 'Không', 'Tính 1 lượt xem cho mỗi người đọc trong thời gian cooldown (mặc định 30 phút)'],
      ['GET', '/site-settings', 'Không', 'Cài đặt công khai (GA Measurement ID, mã AdSense)'],
      ['GET', '/ads/click/:slotKey', 'Không', 'Đếm click quảng cáo trực tiếp rồi 302 tới link đích lưu trong DB'],
    ],
  },
  {
    group: 'Quản lý truyện và chương',
    rows: [
      ['GET', '/admin/stories?q=&view=active&sort=viewCount&page=1', 'Token', 'Truyện bạn được quyền sửa (phân trang, lọc, tìm)'],
      ['POST', '/admin/stories/:id/duplicate', 'Token', 'Nhân bản truyện kèm chương'],
      ['DELETE', '/admin/stories/:id', 'Token', 'Đưa vào thùng rác (cần quyền xóa)'],
      ['POST', '/admin/uploads/chapter', 'Token', 'Upload ảnh đầu chương'],
      ['POST', '/admin/stories', 'Token', 'Tạo truyện'],
      ['PATCH', '/admin/stories/{id}', 'Token', 'Sửa thông tin truyện'],
      ['GET', '/admin/stories/{id}/chapters', 'Token', 'Danh sách chương (cả nháp)'],
      ['POST', '/admin/stories/{id}/chapters', 'Token', 'Thêm 1 chương'],
      ['POST', '/admin/stories/{id}/chapters/bulk', 'Token', 'Thêm tối đa 500 chương trong 1 transaction, tùy chọn bỏ qua chương trùng'],
      ['PUT', '/admin/stories/{id}/chapters/order', 'Token', 'Sắp xếp lại: gửi toàn bộ id chương theo thứ tự mới'],
      ['GET', '/admin/chapters/{id}', 'Token', 'Chi tiết 1 chương'],
      ['PUT', '/admin/chapters/{id}', 'Token', 'Sửa chương'],
      ['DELETE', '/admin/chapters/{id}', 'Token (Biên tập trở lên)', 'Xóa chương, các chương sau tự dồn số'],
      ['POST', '/admin/stories/clone', 'Token (Biên tập trở lên)', 'Clone truyện từ URL vào hàng đợi'],
      ['GET', '/admin/clone-jobs/{jobId}', 'Token', 'Tiến độ clone'],
    ],
  },
];

const METHOD_COLOR = {
  GET: 'bg-sky-100 text-sky-800',
  POST: 'bg-emerald-100 text-emerald-800',
  PUT: 'bg-amber-100 text-amber-800',
  PATCH: 'bg-violet-100 text-violet-800',
  DELETE: 'bg-red-100 text-red-800',
} as const;

export default async function ApiPage() {
  await requirePagePermission('tokens:manage-own');
  const tokens = await apiGet<ApiTokenInfo[]>('/me/tokens');
  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">API và token</h1>
          <p className="text-sm text-stone-500">Token có đúng quyền của tài khoản tạo ra nó. Gửi kèm header Authorization: Bearer &lt;token&gt;.</p>
        </div>
        <a href="/docs" target="_blank" rel="noreferrer" className="rounded-lg border border-stone-300 px-3 py-2 text-sm hover:bg-stone-100">
          Mở Swagger UI ↗
        </a>
      </header>

      <TokensManager initial={tokens} />

      <section className="rounded-xl border border-stone-200 bg-white p-5 text-sm">
        <h2 className="font-semibold">Ví dụ</h2>
        <pre className="mt-2 overflow-x-auto rounded-lg bg-stone-900 p-3 text-xs text-stone-100">{`curl -H "Authorization: Bearer dt_xxx" \\
  https://<domain>/api/admin/stories

curl -X POST -H "Authorization: Bearer dt_xxx" -H "content-type: application/json" \\
  -d '{"publishState":"DRAFT","skipDuplicates":true,"chapters":[{"title":"Mở đầu","contentText":"..."}]}' \\
  https://<domain>/api/admin/stories/<storyId>/chapters/bulk`}</pre>
      </section>

      {ENDPOINTS.map((g) => (
        <section key={g.group} className="overflow-x-auto rounded-xl border border-stone-200 bg-white">
          <h2 className="border-b border-stone-100 px-4 py-3 font-semibold">{g.group}</h2>
          <table className="w-full text-sm">
            <tbody className="divide-y divide-stone-100">
              {g.rows.map(([m, path, auth, note]) => (
                <tr key={`${m} ${path}`}>
                  <td className="w-20 px-4 py-2"><span className={`rounded px-1.5 py-0.5 font-mono text-[11px] font-semibold ${METHOD_COLOR[m]}`}>{m}</span></td>
                  <td className="px-2 py-2 font-mono text-xs">/api{path}</td>
                  <td className="whitespace-nowrap px-2 py-2 text-xs text-stone-500">{auth}</td>
                  <td className="px-4 py-2 text-xs text-stone-600">{note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}
    </div>
  );
}
