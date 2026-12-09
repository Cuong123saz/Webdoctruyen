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
  UNLOCK_TTL_HOURS: Type.Integer({ minimum: 1, default: 24 }),
  UNLOCK_MIN_AD_SECONDS: Type.Integer({ minimum: 0, default: 5 }),
  UNLOCK_MAX_PER_HOUR: Type.Integer({ minimum: 1, default: 30 }),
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

/** Đọc và kiểm tra biến môi trường. Sai hoặc thiếu thì dừng ngay, không chạy tiếp. */
export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const raw = Value.Convert(EnvSchema, Value.Default(EnvSchema, { ...source }));
  const cleaned = Value.Clean(EnvSchema, raw);
  if (!Value.Check(EnvSchema, cleaned)) {
    const errors = [...Value.Errors(EnvSchema, cleaned)].map((e) => `${e.path}: ${e.message}`);
    throw new Error(`Biến môi trường không hợp lệ:\n${errors.join('\n')}`);
  }
  return cleaned;
}
