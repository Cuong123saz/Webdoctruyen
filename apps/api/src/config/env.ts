import { Type, type Static } from '@sinclair/typebox';
import { Value } from '@sinclair/typebox/value';

const EnvSchema = Type.Object({
  NODE_ENV: Type.Union([Type.Literal('development'), Type.Literal('test'), Type.Literal('production')], {
    default: 'development',
  }),
  DATABASE_URL: Type.String({ minLength: 1 }),
  REDIS_URL: Type.String({ minLength: 1 }),
  API_PORT: Type.Integer({ default: 4000 }),
  API_HOST: Type.String({ default: '0.0.0.0' }),
  COOKIE_SECRET: Type.String({ minLength: 32 }),
  WEB_ORIGIN: Type.String({ default: 'http://localhost:3000' }),
  /**
   * Proxy nào được tin để đọc X-Forwarded-For (request.ip dùng cho rate limit).
   * - "loopback" (mặc định): Next.js chạy cùng máy, gọi API qua 127.0.0.1.
   * - Danh sách IP/CIDR, vd "10.0.0.0/8,172.16.0.0/12" khi Next/nginx ở container khác.
   * - Số nguyên N: tin đúng N hop gần nhất.
   * - "false": không tin header nào.
   * KHÔNG BAO GIỜ dùng "true": ai cũng gửi X-Forwarded-For giả để đổi IP và lách rate limit.
   */
  TRUST_PROXY: Type.String({ default: 'loopback' }),
  /** Swagger /docs và /openapi.json. Mặc định: bật khi dev/test, tắt ở production. */
  DOCS_ENABLED: Type.Optional(Type.Boolean()),
  /** page: tải lại trang là khóa lại (mặc định). duration: giữ mở khóa UNLOCK_TTL_HOURS giờ. */
  UNLOCK_MODE: Type.Union([Type.Literal('page'), Type.Literal('duration')], { default: 'page' }),
  UNLOCK_TTL_HOURS: Type.Integer({ minimum: 1, default: 24 }),
  UNLOCK_MIN_AD_SECONDS: Type.Integer({ minimum: 0, default: 5 }),
  UNLOCK_MAX_PER_HOUR: Type.Integer({ minimum: 1, default: 30 }),
  /** Chặn đổi cookie để lấy hạn mức mới. Rộng hơn mức theo người vì nhiều người có thể chung IP (wifi, 4G NAT). */
  UNLOCK_MAX_PER_HOUR_PER_IP: Type.Integer({ minimum: 1, default: 120 }),
  /** Trần theo ngày (giờ VN) mỗi người xem: bot chạy đều tay vẫn không cào hết truyện trong một ngày. */
  UNLOCK_MAX_PER_DAY: Type.Integer({ minimum: 1, default: 150 }),
  /**
   * Secret Cloudflare Turnstile. Có giá trị thì POST /unlock/sessions bắt buộc captchaToken và
   * server xác minh với Cloudflare. Đây là phần kiểm chứng phía server duy nhất làm được cho quảng cáo web.
   */
  TURNSTILE_SECRET_KEY: Type.String({ default: '' }),
  /** Số lần mở khóa "không có quảng cáo" mỗi người mỗi ngày. Kết quả no_fill do trình duyệt tự báo nên phải có trần. */
  UNLOCK_NO_FILL_PER_DAY: Type.Integer({ minimum: 0, default: 3 }),
  UNLOCK_NO_FILL_TTL_HOURS: Type.Integer({ minimum: 1, default: 1 }),
  /** Provider được chấp nhận, cách nhau dấu phẩy. Production cấm "mock" (xem assertProductionSafe). */
  UNLOCK_ALLOWED_PROVIDERS: Type.String({ default: 'mock,gpt' }),
  LOG_LEVEL: Type.String({ default: 'info' }),
  VIEW_COOLDOWN_SECONDS: Type.Integer({ minimum: 1, default: 1800 }),
  /** Chỉ bật trong test: cho phép clone từ địa chỉ nội bộ (localhost). Production luôn false. */
  CLONE_ALLOW_PRIVATE_HOSTS: Type.Boolean({ default: false }),
  CLONE_MAX_CHAPTERS: Type.Integer({ minimum: 1, maximum: 2000, default: 300 }),
  CLONE_REQUEST_DELAY_MS: Type.Integer({ minimum: 0, default: 500 }),
  /** Thư mục lưu ảnh upload (dev). Production nên thay bằng S3/R2. */
  UPLOAD_DIR: Type.String({ default: './uploads' }),
  /** local: ổ đĩa (dev). s3: S3/R2/MinIO (production, nhiều instance). */
  STORAGE_DRIVER: Type.Union([Type.Literal('local'), Type.Literal('s3')], { default: 'local' }),
  S3_BUCKET: Type.String({ default: '' }),
  S3_REGION: Type.String({ default: 'auto' }),
  S3_ENDPOINT: Type.String({ default: '' }),
  S3_ACCESS_KEY_ID: Type.String({ default: '' }),
  S3_SECRET_ACCESS_KEY: Type.String({ default: '' }),
  /** URL công khai trỏ tới bucket, vd https://cdn.example.com */
  S3_PUBLIC_URL: Type.String({ default: '' }),
  UPLOAD_MAX_MB: Type.Number({ minimum: 0.1, maximum: 20, default: 2 }),
});

export type Env = Static<typeof EnvSchema>;

/** Giá trị cho option trustProxy của Fastify. */
export type TrustProxy = boolean | string | ((address: string, hop: number) => boolean);

export function parseTrustProxy(raw: string): TrustProxy {
  const v = raw.trim().toLowerCase();
  if (v === '' || v === 'false') return false;
  if (v === 'true') throw new Error('TRUST_PROXY=true tin mọi X-Forwarded-For, ai cũng giả được IP. Dùng "loopback", danh sách IP/CIDR hoặc số hop.');
  if (/^\d+$/.test(v)) {
    const hops = Number(v);
    // Giống cách Fastify hiểu số nguyên: tin đúng N hop gần nhất tính từ server.
    return (_address, hop) => hop < hops;
  }
  return raw.trim();
}

export const docsEnabled = (env: Pick<Env, 'NODE_ENV' | 'DOCS_ENABLED'>): boolean => env.DOCS_ENABLED ?? env.NODE_ENV !== 'production';

/**
 * Cấu hình nguy hiểm thì không cho production khởi động.
 * Fail fast lúc boot rẻ hơn nhiều so với phát hiện ra khi đã bị khai thác.
 */
export function assertProductionSafe(env: Env): void {
  parseTrustProxy(env.TRUST_PROXY);
  if (env.NODE_ENV !== 'production') return;
  const problems: string[] = [];
  const providers = env.UNLOCK_ALLOWED_PROVIDERS.split(',').map((p) => p.trim());
  if (providers.includes('mock')) problems.push('UNLOCK_ALLOWED_PROVIDERS chứa "mock": ai cũng tự báo "đã xem quảng cáo" được. Đặt UNLOCK_ALLOWED_PROVIDERS=gpt');
  if (env.CLONE_ALLOW_PRIVATE_HOSTS) problems.push('CLONE_ALLOW_PRIVATE_HOSTS=true mở đường SSRF vào mạng nội bộ');
  if (/change-me/i.test(env.COOKIE_SECRET)) problems.push('COOKIE_SECRET còn là giá trị mẫu trong .env.example');
  if (env.UNLOCK_MIN_AD_SECONDS < 5) problems.push('UNLOCK_MIN_AD_SECONDS < 5: quảng cáo có thưởng không thể xong nhanh như vậy');
  if (problems.length) throw new Error(`Cấu hình không an toàn cho production:\n- ${problems.join('\n- ')}`);
}

/** Đọc và kiểm tra biến môi trường. Sai hoặc thiếu thì dừng ngay, không chạy tiếp. */
export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const raw = Value.Convert(EnvSchema, Value.Default(EnvSchema, { ...source }));
  const cleaned = Value.Clean(EnvSchema, raw);
  if (!Value.Check(EnvSchema, cleaned)) {
    const errors = [...Value.Errors(EnvSchema, cleaned)].map((e) => `${e.path}: ${e.message}`);
    throw new Error(`Biến môi trường không hợp lệ:\n${errors.join('\n')}`);
  }
  assertProductionSafe(cleaned);
  return cleaned;
}
