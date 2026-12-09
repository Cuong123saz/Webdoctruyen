# Đọc Truyện — bản demo

Website đọc truyện chữ có module quảng cáo độc lập và **mở khóa chương bằng quảng cáo có thưởng**.
Đây là bản demo cho khách hàng: quảng cáo chạy bằng provider giả (`mock`), chưa nối mạng quảng cáo thật.

![Trang đọc](docs/screenshots/reader.png)

## Có gì trong bản này

| Phần | Đã làm |
| --- | --- |
| Trang chủ | Truyện nổi bật, mới cập nhật, bảng xếp hạng theo lượt đọc |
| Chi tiết truyện | Thông tin, danh sách chương có đánh dấu chương khóa, nút "Đọc tiếp" theo lịch sử, JSON-LD |
| Trang đọc | Đổi màu nền (sáng/giấy/tối), phông, cỡ chữ, giãn dòng, độ rộng cột; nhớ vị trí cuộn; tải trước chương sau ở 70%; phím ← →; thanh công cụ tự ẩn khi cuộn |
| Quảng cáo | 6 vị trí: đầu trang, giữa chương, cuối chương, bên cạnh (desktop), trang chủ, có thưởng. Giữ sẵn chiều cao để chữ không nhảy, đếm hiển thị/nhấp |
| Mở khóa chương | Chương sau `freeChapterCount` bị khóa. Xem quảng cáo có thưởng → server xác minh phiên → nội dung hiện tại chỗ, không tải lại trang. Mặc định chỉ mở cho lượt xem đó, tải lại là khóa lại |
| Quản trị (`/admin`) | Bật/tắt từng vị trí, chọn thiết bị, sửa nhà tài trợ/nút; thống kê trong ngày; tạo truyện; soạn/sửa chương có xem trước và tự lưu nháp |
| Phân quyền | 4 vai trò Quản trị viên / Biên tập viên / Tác giả / Độc giả, kiểm tra ở API cho từng route. Tác giả chỉ thấy truyện của mình (truyện người khác trả 404). Trang **Người dùng và vai trò** có bảng quyền và đổi vai trò, có hiệu lực ngay |
| Google Analytics | Trang **Cài đặt**: chỉ nhập Measurement ID `G-XXXX`, hệ thống tự sinh gtag. Không có ô dán script tùy ý (chống XSS) |
| Sửa truyện | Trang 2 cột như CMS: slug tùy chỉnh (đổi slug thì slug cũ tự thành slug phụ, link cũ chuyển hướng vĩnh viễn), slug thay thế (thêm tay hoặc sinh ngẫu nhiên), bỏ qua giới thiệu để vào thẳng Chương 1, audio YouTube (chỉ tải player khi bấm nghe), ảnh bìa upload hoặc dán URL, ngày xuất bản (hẹn giờ), tiêu đề/mô tả SEO có bộ đếm và xem trước Google |
| Chương | Kéo thả để sắp xếp, cột lượt xem từng chương. Nhập nhiều chương một lần (dán văn bản, tự tách theo dòng "Chương N"), sắp xếp lại bằng kéo thả hoặc nút ↑ ↓, xóa chương thì các chương sau tự dồn số. Mục lục và prev/next qua API |
| Lượt xem | `POST …/track-view` sau 5 giây đọc; mỗi người đọc chỉ tính 1 lần mỗi chương trong `VIEW_COOLDOWN_SECONDS` (mặc định 30 phút) |
| API token | Trang **API và token**: tạo token Bearer (`dt_…`, chỉ hiện một lần, DB chỉ lưu hash), thu hồi, bảng endpoint. Swagger UI tại `/docs` |
| Clone từ URL | Dán link trang truyện → hàng đợi BullMQ tải từng chương, lưu thành truyện **Nháp**. Chặn SSRF (IP nội bộ, metadata cloud), giới hạn redirect, kích thước, số chương. Xem phần bản quyền bên dưới |
| API | Fastify 5 + TypeBox, mọi route có schema, lỗi trả về `{ statusCode, code, message }`, rate limit, session Redis, OpenAPI tại `/docs/json` |

Ảnh chụp màn hình: [docs/screenshots](docs/screenshots).

## Chạy local

Yêu cầu: Node 22.19+ (Node 24 cũng được), pnpm 10, PostgreSQL 16, Redis 7 (hoặc Docker).

Chạy từng lệnh, dùng được cho cả Windows (cmd, PowerShell) lẫn macOS/Linux:

```
pnpm env:init
docker compose -f docker/docker-compose.dev.yml up -d
pnpm install
pnpm db:deploy
pnpm db:seed
pnpm dev
```

Các lệnh trên lần lượt: tạo `.env` từ `.env.example`, chạy Postgres và Redis bằng Docker (hoặc dùng bản có sẵn trên máy), cài package và sinh Prisma client, tạo bảng, nạp 4 truyện demo cùng 4 tài khoản, rồi chạy API ở cổng 4000 và web ở cổng 3000.

Lưu ý cho Windows: đừng chép comment `# ...` vào cuối lệnh, vì cmd không coi đó là comment mà truyền thành tham số. Trước khi chạy `db:deploy`, kiểm tra Docker Desktop đang chạy bằng `docker ps`.

Mở http://localhost:3000. Quản trị: http://localhost:3000/admin.

| Tài khoản | Mật khẩu | Vai trò |
| --- | --- | --- |
| `admin@demo.local` | `admin12345` | Quản trị viên |
| `editor@demo.local` | `editor12345` | Biên tập viên |
| `tacgia@demo.local` | `tacgia12345` | Tác giả (chủ truyện của Lam Phong) |
| `docgia@demo.local` | `docgia12345` | Độc giả (không vào được quản trị) |

Kịch bản demo cho khách:

1. Vào truyện **Ngọn Đèn Cuối Phố**, đọc chương 1 → thấy banner đầu trang, giữa chương, cuối chương, bên phải.
2. Bấm **Aa** để đổi nền tối, tăng cỡ chữ.
3. Vào chương 21 → chương bị khóa, chỉ hiện 3 đoạn đầu.
4. Bấm **Xem quảng cáo để đọc tiếp** → quảng cáo 5 giây → **Nhận thưởng** → chương mở ngay tại chỗ.
5. Vào `/admin`, tắt "Quảng cáo giữa chương" → tải lại trang đọc, quảng cáo đó biến mất. Số lượt mở khóa tăng.
6. Đăng nhập `tacgia@demo.local` → menu chỉ còn "Truyện và chương" và "API và token", chỉ thấy 2 truyện của mình.
7. Admin → **API và token** → tạo token → thử `curl -H "Authorization: Bearer dt_…" http://localhost:3000/api/admin/stories`.

## Kiểm thử

```bash
pnpm typecheck
pnpm --filter @doc-truyen/api test   # 65 test, chạy trên DB riêng doctruyen_test
```

Test dùng database `TEST_DATABASE_URL` (mặc định `postgresql://app:app@localhost:5432/doctruyen_test`) và Redis DB 15, không đụng dữ liệu dev. Tạo DB test một lần: `createdb -O app doctruyen_test`.

## Cấu trúc

```
apps/api       Fastify: modules/{stories,chapters,ads,unlock,auth,admin,users,tokens,settings,clone}, plugins, jobs
apps/web       Next.js 16 App Router + Tailwind 4; /api/* được rewrite sang Fastify
packages/db    Prisma 7 schema, migration, seed, hàm renderChapter
packages/shared TypeBox schema + type dùng chung API và web, luật khóa chương, bảng phân quyền
```

Trình duyệt chỉ gọi `/api/*` cùng domain, Next chuyển tiếp sang Fastify. Nhờ vậy cookie (`aid` ẩn danh, `sid` đăng nhập) là first-party, không cần CORS với credentials.

## Luồng mở khóa chương

1. `GET /stories/:slug/chapters/:n` — chương khóa chỉ trả `preview`: tối đa 3 đoạn và không quá 30% chương (trần 600 ký tự), nên chương ngắn hay chương một khối cũng không lộ hết.
2. `POST /unlock-sessions` — server tạo phiên trong Redis (TTL 5 phút), ghi thời điểm bắt đầu. Rate limit 30 lần/giờ mỗi người xem và `UNLOCK_MAX_PER_HOUR_PER_IP` mỗi IP.
3. Web hiển thị quảng cáo có thưởng qua `AdProvider` (`apps/web/lib/ads`).
4. `POST /unlock-sessions/:id/complete` — chỉ nhận provider trong `UNLOCK_ALLOWED_PROVIDERS`, `GETDEL` phiên (dùng một lần), kiểm tra đúng người xem và đủ thời gian tối thiểu, rồi trả luôn nội dung chương.
5. Không có quảng cáo (`no_fill`) → vẫn mở khóa, nhưng có hạn mức mỗi ngày cho mỗi người xem (IP được gấp 10). Admin chỉnh hạn mức ở CMS → Cài đặt site; đặt 0 để tắt. Chưa chỉnh thì dùng `UNLOCK_NO_FILL_PER_DAY`. Quá hạn mức trả 429 `NO_FILL_LIMIT`.

**Hai chế độ (`UNLOCK_MODE`):**

- `page` (mặc định): không lưu quyền đọc. Nội dung chỉ nằm trong phản hồi của bước 4, tải lại trang là chương khóa lại. Redis giữ một dấu 30 phút chỉ để tính lượt xem.
- `duration`: ghi `ChapterUnlock` hạn `UNLOCK_TTL_HOURS` giờ (no_fill chỉ `UNLOCK_NO_FILL_TTL_HOURS` giờ).

**Mất mạng:** nút mở khóa bị tắt và báo "Bạn đang offline". Nếu xem xong quảng cáo rồi mới mất mạng, web giữ kết quả và tự gửi khi có mạng lại (phiên còn 5 phút), người đọc không phải xem lại. Không bước nào tải lại trang.

Giới hạn đã biết: trên web, sự kiện nhận thưởng xảy ra ở trình duyệt nên người rành kỹ thuật có thể gọi giả bước 4. Google Ad Manager cho web không có xác minh phía server (SSV), SSV chỉ có với AdMob trong app. Rate limit, hạn mức no_fill và thời gian tối thiểu giới hạn thiệt hại; không chặn tuyệt đối được.

## Dữ liệu khi dự án lớn dần

- **Sự kiện không ghi thẳng vào Postgres.** Lượt xem, hiển thị và nhấp quảng cáo được tăng trong Redis. Job nền gộp xuống các bảng tổng hợp theo ngày: `ChapterViewDaily`, `AdStatDaily`, `UnlockStatDaily`. Biểu đồ lấy qua `GET /admin/stats/daily?days=30`.
- **Job nền chạy qua BullMQ** (`apps/api/src/jobs/scheduler.ts`), không dùng `setInterval`. Chạy nhiều instance API thì mỗi lượt vẫn chỉ có 1 job.
  - `flush-views` chạy mỗi phút: 3 câu SQL cho cả lô, có khôi phục khi process chết giữa chừng.
  - `rollup-ad-stats` chạy mỗi 10 phút, ghi đè nên chạy lại bao nhiêu lần cũng đúng.
  - `cleanup-unlocks` chạy 3 giờ sáng: xóa theo lô các lượt mở khóa hết hạn quá 24 giờ.
- **Mục lục phân trang theo con trỏ.** `?after=<nextCursor>&limit=` dựa trên index `(storyId, publishState, number)`, không dùng OFFSET. Trang truyện chỉ kèm 100 chương đầu. Đo với truyện 5.000 chương: trang cuối mất 0,28 ms (dùng OFFSET mất 3,4 ms và đọc 18 lần nhiều block hơn); trang truyện còn 6 KB thay vì khoảng 310 KB.
- **Mỗi chương chỉ lưu một bản nội dung** (`contentText`). Trang đọc render từ bản này rồi cache trong Redis. Postgres tự đẩy text dài ra vùng TOAST, nên các truy vấn danh sách không kéo nội dung theo.
- **Lịch sử đọc trỏ theo `chapterId`**, nên sắp xếp lại chương không làm sai tiến độ đọc. Migration tự chuyển dữ liệu cũ sang.
- **Ảnh:** `STORAGE_DRIVER=local` (dev) hoặc `s3` (S3, Cloudflare R2, MinIO). Phải dùng `s3` khi chạy nhiều instance. Driver S3 **chưa được thử với bucket thật**.

## Phân quyền

Bảng quyền nằm ở `packages/shared/src/permissions.ts`. Mỗi route admin khai báo đúng một quyền qua `app.requirePermission('…')`. Web chỉ dùng bảng này để ẩn menu, không thay cho kiểm tra ở API. Token API mang đúng quyền của người tạo, nhưng không được dùng token để tạo token khác.

## Clone truyện và rủi ro bản quyền

> **Lưu ý:** Clone truyện từ site khác mà chưa được chủ sở hữu cho phép là vi phạm bản quyền (Luật SHTT Việt Nam, DMCA nếu có người dùng quốc tế). Rủi ro thực tế: bị gửi yêu cầu gỡ, Google hạ thứ hạng hoặc gỡ khỏi kết quả tìm kiếm, và **Google AdSense / Ad Manager có thể khóa tài khoản quảng cáo**, tức mất nguồn thu chính của site. Một số site nguồn cũng cấm thu thập dữ liệu trong điều khoản sử dụng.

Hệ thống giảm rủi ro bằng cách: bắt người clone tích xác nhận đã có quyền, lưu `sourceUrl` để truy vết, truyện clone luôn ở trạng thái Nháp, chỉ Biên tập viên trở lên được clone. Quyết định đăng lại vẫn là trách nhiệm của chủ site.

Kỹ thuật: `apps/api/src/lib/safe-fetch.ts` chặn IP nội bộ ngay lúc kết nối (chống DNS rebinding), chỉ cho http/https, tối đa 3 redirect, 3 MB mỗi trang. Bộ tách nội dung (`modules/clone/extract.ts`) dùng heuristic chung, site có cấu trúc lạ có thể tách sai và cần thêm selector riêng.

## Chạy production: checklist bắt buộc

API **từ chối khởi động** khi `NODE_ENV=production` mà cấu hình nguy hiểm (provider `mock`, `CLONE_ALLOW_PRIVATE_HOSTS=true`, `COOKIE_SECRET` mẫu, `UNLOCK_MIN_AD_SECONDS` < 5). `TRUST_PROXY=true` bị từ chối ở mọi môi trường.

1. `UNLOCK_ALLOWED_PROVIDERS=gpt`, `NEXT_PUBLIC_AD_PROVIDER=gpt`, `COOKIE_SECRET` ngẫu nhiên ≥ 32 ký tự.
2. `TRUST_PROXY`: chỉ tin đúng proxy đứng trước API. Next cùng máy: `loopback`. Next/nginx ở container khác: IP/CIDR của chúng (vd `10.0.0.0/8`). Sai chỗ này thì hoặc ai cũng giả được IP (lách rate limit), hoặc mọi người dùng chung một IP (bị khóa oan).
   Web phải chạy bằng `pnpm --filter @doc-truyen/web start` (file `apps/web/server.mjs`), **không** dùng `next start` trực tiếp: Next chuyển nguyên X-Forwarded-For client gửi sang API, nên ai cũng giả được IP. `server.mjs` ghi đè header này bằng IP thật trước khi chuyển. Đặt `WEB_TRUST_PROXY_HOPS` = số proxy đứng trước web: `0` khi web nhận thẳng từ Internet, `1` sau nginx/Caddy, `2` sau Cloudflare → nginx. Đặt thừa là mở lại lỗ giả IP.
3. **Không chạy `pnpm db:seed`** (seed xóa dữ liệu và tạo tài khoản `admin12345`; script tự chặn khi `NODE_ENV=production`). Tạo admin thật: `ADMIN_EMAIL=... ADMIN_PASSWORD=... pnpm --filter @doc-truyen/db create-admin` (mật khẩu ≥ 12 ký tự).
4. `/docs` và `/openapi.json` tắt ở production. Cần thì đặt `DOCS_ENABLED=true` và chặn bằng IP ở reverse proxy.
5. Nên bật Cloudflare Turnstile: `TURNSTILE_SECRET_KEY` (API) và `NEXT_PUBLIC_TURNSTILE_SITE_KEY` (web). Thiếu thì API log cảnh báo khi khởi động.

### Giới hạn đã biết của mở khóa bằng quảng cáo

Google Publisher Tag (rewarded ads trên web) **không có server-side verification** như AdMob: sự kiện "đã xem xong" chỉ tồn tại trong trình duyệt, nên server không thể chứng minh quảng cáo đã thật sự chạy. Những gì đã làm để gian lận đắt và chậm: Turnstile xác minh phía server ở bước tạo phiên, phiên dùng một lần gắn với cookie, thời gian xem tối thiểu, hạn mức theo giờ và theo ngày cho cả người xem lẫn IP, chế độ `page` không lưu quyền đọc. Kẻ tấn công có nhiều IP và giải được captcha vẫn đọc được chương khóa; muốn chặn hẳn thì phải chuyển sang mô hình khác (đăng nhập + xu/gói trả phí, hoặc app di động có AdMob SSV).

## Đổi sang quảng cáo thật

Mỗi vị trí (CMS → Quảng cáo → "Chọn nguồn và kích thước") chọn một nguồn:

| Nguồn | Nhập gì | Click đi đâu |
| --- | --- | --- |
| Demo | Chữ nhà tài trợ + nút | Không đi đâu (`#`) |
| Trực tiếp | Một hoặc nhiều **chiến dịch**: ảnh máy tính, ảnh điện thoại (tùy chọn), link `https://`, ngày bắt đầu/kết thúc, trọng số xoay vòng | `/api/ads/click/:slotKey/:campaignId` → API đếm click (1 lần/IP/30 giây) → 302 tới link lưu trong DB |
| Google AdSense | Mã đơn vị `data-ad-slot` (chỉ số) | Google xử lý, click xem trong tài khoản AdSense |

Chiến dịch ngoài lịch chạy tự biến mất khỏi trang đọc, không cần ai nhớ tắt. Nhiều chiến dịch đang chạy cùng vị trí thì mỗi lượt tải trang chọn một theo trọng số. Mỗi chiến dịch có trang báo cáo theo ngày (hiển thị, nhấp, CTR) và nút tải CSV để gửi nhà tài trợ. Đổi nguồn của vị trí không xóa dữ liệu nguồn cũ.

AdSense cần thêm **mã nhà xuất bản** ở CMS → Cài đặt (dán `pub-…` như AdSense hiển thị, hoặc `ca-pub-…`). Site tự chèn `adsbygoogle.js` và tự sinh `/ads.txt`.

Vì sao làm vậy:
- **Không open redirect**: `/ads/click/:slotKey/:campaignId` chỉ redirect tới URL admin đã lưu, không bao giờ nhận URL từ query string. API công khai `/ads/slots` cũng không trả `targetUrl`, nên click buộc phải đi qua server.
- **Không XSS**: config quảng cáo và chiến dịch là schema đóng (trường lạ bị ajv cắt bỏ trước khi vào handler), mọi mã Google validate bằng regex ở API và kiểm tra lại ở web. Không có ô dán script.

Quảng cáo có thưởng (mở khóa chương) vẫn theo `NEXT_PUBLIC_AD_PROVIDER`: đặt `gpt` thì trang đọc tự nạp Google Publisher Tag và dùng `adUnitPath` của vị trí `reader.unlock`. AdSense không có rewarded cho web, cần Google Ad Manager. `apps/web/lib/ads/gpt-provider.ts` viết theo tài liệu nhưng **chưa kiểm thử với tài khoản thật**.

## Chưa làm (theo lộ trình)

- Ô soạn chương đang là văn bản thuần, TipTap ở giai đoạn 3; chưa nhập TXT/DOCX, chưa hẹn giờ đăng từng chương (truyện thì đã hẹn giờ được).
- API đăng ký độc giả đã có (`POST /auth/register`, luôn tạo vai trò Độc giả), chưa có trang đăng ký trên web. Chưa có tủ truyện, tìm kiếm (giai đoạn 2). Lịch sử đọc đang lưu ở trình duyệt.
- Chưa làm từ CMS mẫu: đa ngôn ngữ (EN/VI/ZH/KO), nút "Phân tích chương" bằng AI, trình soạn thảo rich text, "Chèn ảnh vào tất cả chương".
- Worker BullMQ (clone, job nền) đang chạy chung process với API; tách ra process riêng khi tải lớn.
- Danh sách chương trong trang quản trị chưa phân trang (sắp xếp kéo thả cần cả danh sách). Đủ dùng tới vài nghìn chương mỗi truyện.
- API chạy bằng `tsx` thay vì build ra JS; đủ cho demo, cần bước build trước khi lên production.
