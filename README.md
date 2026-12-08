# Đọc Truyện — bản demo giai đoạn 1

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
| Mở khóa chương | Chương sau `freeChapterCount` bị khóa. Xem quảng cáo có thưởng → server xác minh phiên → mở 24 giờ, nội dung hiện tại chỗ |
| Quản trị (`/admin`) | Bật/tắt từng vị trí, chọn thiết bị, sửa nhà tài trợ/nút; thống kê trong ngày; tạo truyện; soạn/sửa chương có xem trước và tự lưu nháp |
| API | Fastify 5 + TypeBox, mọi route có schema, lỗi trả về `{ statusCode, code, message }`, rate limit, session Redis, OpenAPI tại `/openapi.json` |

Ảnh chụp màn hình: [docs/screenshots](docs/screenshots).

## Chạy local

Yêu cầu: Node 22+, pnpm 10, PostgreSQL 16, Redis 7 (hoặc Docker).

```bash
cp .env.example .env
docker compose -f docker/docker-compose.dev.yml up -d   # hoặc dùng Postgres/Redis có sẵn
pnpm install
pnpm db:migrate        # tạo bảng
pnpm db:seed           # 4 truyện demo, 6 slot quảng cáo, tài khoản admin
pnpm dev               # API :4000, web :3000
```

Mở http://localhost:3000. Quản trị: http://localhost:3000/admin, đăng nhập `admin@demo.local` / `admin12345`.

Kịch bản demo cho khách:

1. Vào truyện **Ngọn Đèn Cuối Phố**, đọc chương 1 → thấy banner đầu trang, giữa chương, cuối chương, bên phải.
2. Bấm **Aa** để đổi nền tối, tăng cỡ chữ.
3. Vào chương 21 → chương bị khóa, chỉ hiện 3 đoạn đầu.
4. Bấm **Xem quảng cáo để đọc tiếp** → quảng cáo 5 giây → **Nhận thưởng** → chương mở ngay tại chỗ.
5. Vào `/admin`, tắt "Quảng cáo giữa chương" → tải lại trang đọc, quảng cáo đó biến mất. Số lượt mở khóa tăng.

## Kiểm thử

```bash
pnpm typecheck
pnpm --filter @doc-truyen/api test   # 19 test, chạy trên DB riêng doctruyen_test
```

Test dùng database `TEST_DATABASE_URL` (mặc định `postgresql://app:app@localhost:5432/doctruyen_test`) và Redis DB 15, không đụng dữ liệu dev. Tạo DB test một lần: `createdb -O app doctruyen_test`.

## Cấu trúc

```
apps/api       Fastify: modules/{stories,chapters,ads,unlock,auth,admin}, plugins, jobs
apps/web       Next.js 16 App Router + Tailwind 4; /api/* được rewrite sang Fastify
packages/db    Prisma 7 schema, migration, seed, hàm renderChapter
packages/shared TypeBox schema + type dùng chung API và web, luật khóa chương
```

Trình duyệt chỉ gọi `/api/*` cùng domain, Next chuyển tiếp sang Fastify. Nhờ vậy cookie (`aid` ẩn danh, `sid` đăng nhập) là first-party, không cần CORS với credentials.

## Luồng mở khóa chương

1. `GET /stories/:slug/chapters/:n` — chương khóa chỉ trả `preview` (3 đoạn), không bao giờ trả toàn bộ.
2. `POST /unlock-sessions` — server tạo phiên trong Redis (TTL 5 phút), ghi thời điểm bắt đầu, rate limit 30 lần/giờ mỗi người xem.
3. Web hiển thị quảng cáo có thưởng qua `AdProvider` (`apps/web/lib/ads`).
4. `POST /unlock-sessions/:id/complete` — `GETDEL` phiên (dùng một lần), kiểm tra đúng người xem và đủ thời gian tối thiểu, ghi `ChapterUnlock` hạn 24 giờ.
5. Không có quảng cáo (`no_fill`) → vẫn mở khóa, để người đọc không bị kẹt.

Giới hạn đã biết: trên web, sự kiện nhận thưởng xảy ra ở trình duyệt nên người rành kỹ thuật có thể gọi giả bước 4. Rate limit và thời gian tối thiểu giới hạn thiệt hại; không chặn tuyệt đối được.

## Đổi sang quảng cáo thật

Đặt `NEXT_PUBLIC_AD_PROVIDER=gpt`, nạp script Google Publisher Tag ở layout và điền `adUnitPath` vào `config` của slot trong admin. `apps/web/lib/ads/gpt-provider.ts` đã viết theo tài liệu GPT rewarded ads nhưng **chưa kiểm thử với tài khoản thật**. Cần tài khoản Google Ad Manager đủ điều kiện.

## Chưa làm (theo lộ trình)

- Ô soạn chương đang là văn bản thuần, TipTap ở giai đoạn 3; chưa nhập TXT/DOCX, chưa hẹn giờ đăng.
- Chưa có đăng ký tài khoản độc giả, tủ truyện, tìm kiếm (giai đoạn 2). Lịch sử đọc đang lưu ở trình duyệt.
- Chưa upload ảnh bìa lên S3; bìa đang sinh từ tên truyện.
- Gom lượt đọc dùng `setInterval` trong API; chuyển sang BullMQ khi chạy nhiều instance.
- API chạy bằng `tsx` thay vì build ra JS; đủ cho demo, cần bước build trước khi lên production.
