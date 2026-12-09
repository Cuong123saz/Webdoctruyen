import { randomBytes } from 'node:crypto';
import { resolve } from 'node:path';
import multipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';
import { Type } from '@sinclair/typebox';
import type { FastifyPluginAsyncTypebox } from '@fastify/type-provider-typebox';
import { can, ErrorResponse } from '@doc-truyen/shared';
import { AppError } from '../../lib/errors.ts';
import { createStorage } from '../../lib/storage.ts';

export type ImageKind = 'jpg' | 'png' | 'webp';

const CONTENT_TYPE: Record<ImageKind, string> = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };

/**
 * Nhận diện ảnh bằng magic bytes, KHÔNG tin đuôi file hay Content-Type client gửi.
 * Cố ý không nhận SVG/GIF/HTML: SVG chạy được script (XSS khi mở trực tiếp).
 */
export function detectImage(buf: Buffer): ImageKind | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.length >= 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  return null;
}

/** Loại ảnh upload → thư mục lưu. Danh sách đóng, không ghép chuỗi từ client vào đường dẫn. */
const UPLOAD_FOLDERS = { cover: 'covers', chapter: 'chapters', ad: 'ads' } as const;

/**
 * Upload ảnh bìa truyện và ảnh đầu chương. Lưu qua Storage (local khi dev, S3/R2 khi production).
 * Driver local: API tự phục vụ /uploads/* với nosniff để trình duyệt không đoán kiểu file.
 */
export const uploadsRoutes: FastifyPluginAsyncTypebox = async (app) => {
  const storage = createStorage(app.config);
  const maxBytes = Math.floor(app.config.UPLOAD_MAX_MB * 1024 * 1024);

  await app.register(multipart, { limits: { fileSize: maxBytes, files: 1, fields: 0, parts: 1 } });

  if (storage.driver === 'local') {
    await app.register(fastifyStatic, {
      root: resolve(app.config.UPLOAD_DIR),
      prefix: '/uploads/',
      decorateReply: false,
      index: false,
      dotfiles: 'deny',
      immutable: true,
      maxAge: '365d',
      setHeaders: (reply) => {
        reply.header('X-Content-Type-Options', 'nosniff');
        reply.header('Content-Security-Policy', "default-src 'none'; sandbox");
      },
    });
  }

  app.post(
    '/admin/uploads/:kind',
    {
      preHandler: app.requirePermission('stories:edit-own'),
      config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
      schema: {
        tags: ['admin-stories'],
        consumes: ['multipart/form-data'],
        description: 'Upload ảnh JPG/PNG/WebP. kind=cover cho ảnh bìa (coverUrl), kind=chapter cho ảnh đầu chương (headerImageUrl), kind=ad cho banner quảng cáo (cần quyền ads:manage).',
        params: Type.Object({ kind: Type.Union([Type.Literal('cover'), Type.Literal('chapter'), Type.Literal('ad')]) }),
        response: { 201: Type.Object({ url: Type.String() }), 400: ErrorResponse, 401: ErrorResponse, 403: ErrorResponse, 413: ErrorResponse },
      },
    },
    async (request, reply) => {
      // Ảnh quảng cáo là việc của người quản lý quảng cáo, không phải của tác giả.
      if (request.params.kind === 'ad' && !can(request.viewer.user?.role, 'ads:manage')) {
        throw new AppError(403, 'FORBIDDEN', 'Bạn không có quyền thực hiện thao tác này');
      }
      const file = await request.file();
      if (!file) throw new AppError(400, 'NO_FILE', 'Chưa chọn file');
      let body: Buffer;
      try {
        body = await file.toBuffer();
      } catch (err) {
        if (err instanceof app.multipartErrors.RequestFileTooLargeError) {
          throw new AppError(413, 'FILE_TOO_LARGE', `Ảnh tối đa ${app.config.UPLOAD_MAX_MB} MB`);
        }
        throw err;
      }
      const kind = detectImage(body);
      if (!kind) throw new AppError(400, 'UNSUPPORTED_IMAGE', 'Chỉ nhận ảnh JPG, PNG hoặc WebP');
      const key = `${UPLOAD_FOLDERS[request.params.kind]}/${randomBytes(12).toString('hex')}.${kind}`;
      const url = await storage.put(key, body, CONTENT_TYPE[kind]);
      return reply.status(201).send({ url });
    },
  );
};
