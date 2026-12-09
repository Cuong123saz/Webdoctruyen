import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import type { Env } from '../config/env.ts';

/** Nơi lưu file upload. Code nghiệp vụ chỉ biết put() trả về URL công khai. */
export interface Storage {
  readonly driver: 'local' | 's3';
  put(key: string, body: Buffer, contentType: string): Promise<string>;
}

/** Dev: ghi ổ đĩa, API tự phục vụ qua /uploads. Không dùng khi chạy nhiều instance. */
function localStorage(dir: string): Storage {
  const root = resolve(dir);
  return {
    driver: 'local',
    async put(key, body) {
      const path = join(root, key);
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, body, { flag: 'wx' });
      return `/api/uploads/${key}`;
    },
  };
}

/**
 * S3 hoặc dịch vụ tương thích S3 (Cloudflare R2, MinIO, DigitalOcean Spaces).
 * File được phục vụ qua S3_PUBLIC_URL (CDN hoặc domain public của bucket), không qua API.
 */
function s3Storage(env: Env): Storage {
  const client = new S3Client({
    region: env.S3_REGION,
    ...(env.S3_ENDPOINT && { endpoint: env.S3_ENDPOINT, forcePathStyle: true }),
    ...(env.S3_ACCESS_KEY_ID &&
      env.S3_SECRET_ACCESS_KEY && { credentials: { accessKeyId: env.S3_ACCESS_KEY_ID, secretAccessKey: env.S3_SECRET_ACCESS_KEY } }),
  });
  const publicBase = env.S3_PUBLIC_URL.replace(/\/+$/, '');
  return {
    driver: 's3',
    async put(key, body, contentType) {
      await client.send(
        new PutObjectCommand({
          Bucket: env.S3_BUCKET,
          Key: key,
          Body: body,
          ContentType: contentType,
          CacheControl: 'public, max-age=31536000, immutable',
        }),
      );
      return `${publicBase}/${key}`;
    },
  };
}

export function createStorage(env: Env): Storage {
  if (env.STORAGE_DRIVER === 's3') {
    if (!env.S3_BUCKET || !env.S3_PUBLIC_URL) throw new Error('STORAGE_DRIVER=s3 cần S3_BUCKET và S3_PUBLIC_URL');
    return s3Storage(env);
  }
  return localStorage(env.UPLOAD_DIR);
}
