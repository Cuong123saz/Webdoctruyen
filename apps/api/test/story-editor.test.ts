import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { youtubeVideoId } from '@doc-truyen/shared';
import { detectImage } from '../src/modules/uploads/routes.ts';
import { CookieJar, createTestApp } from './helpers.ts';

const PNG_1PX = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

function multipartBody(filename: string, content: Buffer, type: string) {
  const boundary = '----test' + Date.now();
  const head = `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: ${type}\r\n\r\n`;
  return {
    payload: Buffer.concat([Buffer.from(head), content, Buffer.from(`\r\n--${boundary}--\r\n`)]),
    contentType: `multipart/form-data; boundary=${boundary}`,
  };
}

describe('youtubeVideoId / detectImage', () => {
  it('chỉ nhận link video YouTube', () => {
    expect(youtubeVideoId('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10')).toBe('dQw4w9WgXcQ');
    expect(youtubeVideoId('https://youtu.be/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(youtubeVideoId('https://www.youtube.com/shorts/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(youtubeVideoId('https://evil.com/watch?v=dQw4w9WgXcQ')).toBeNull();
    expect(youtubeVideoId('javascript:alert(1)//youtu.be/dQw4w9WgXcQ')).toBeNull();
  });

  it('nhận diện ảnh bằng magic bytes, không nhận SVG', () => {
    expect(detectImage(PNG_1PX)).toBe('png');
    expect(detectImage(Buffer.from('<svg onload="alert(1)"/>'))).toBeNull();
  });
});

describe('sửa truyện kiểu CMS', () => {
  let app: FastifyInstance;
  const jar = new CookieJar();
  let id = '';
  const run = Date.now().toString(36);
  const slug = `truyen-cms-${run}`;

  const call = async (method: 'GET' | 'POST' | 'PATCH' | 'DELETE', url: string, payload?: object) => {
    const res = await app.inject({ method, url, payload, headers: { cookie: jar.header() } });
    jar.store(res);
    return res;
  };
  const pub = (s: string) => app.inject({ method: 'GET', url: `/stories/${s}` });

  beforeAll(async () => {
    app = await createTestApp({ UPLOAD_DIR: mkdtempSync(join(tmpdir(), 'dt-up-')) });
    await call('POST', '/auth/login', { email: 'editor@demo.local', password: 'editor12345' });
    const created = await call('POST', '/admin/stories', {
      title: `Truyện CMS ${run}`,
      authorName: 'Tác Giả',
      description: 'Mô tả',
      genres: ['Thử'],
      freeChapterCount: 5,
      status: 'ONGOING',
      publishState: 'PUBLISHED',
    });
    id = created.json().id;
    await call('POST', `/admin/stories/${id}/chapters`, { title: 'Một', contentText: 'Nội dung.', lockMode: 'AUTO', publishState: 'PUBLISHED' });
  });
  afterAll(async () => {
    await app.close();
  });

  it('lưu đầy đủ: SEO, audio, bỏ giới thiệu, thể loại, tác giả', async () => {
    const res = await call('PATCH', `/admin/stories/${id}`, {
      seoTitle: '  Tiêu đề SEO  ',
      seoDescription: '',
      youtubeAudioUrl: 'https://youtu.be/dQw4w9WgXcQ',
      skipIntro: true,
      genres: ['Ngôn tình', 'Hiện đại'],
      authorName: 'Bút Danh Mới',
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      seoTitle: 'Tiêu đề SEO',
      seoDescription: null,
      skipIntro: true,
      genres: ['Ngôn tình', 'Hiện đại'],
      authorName: 'Bút Danh Mới',
    });
    const detail = (await pub(slug)).json();
    expect(detail).toMatchObject({ skipIntro: true, youtubeAudioUrl: 'https://youtu.be/dQw4w9WgXcQ', seoTitle: 'Tiêu đề SEO' });
  });

  it('từ chối link audio không phải YouTube', async () => {
    const res = await call('PATCH', `/admin/stories/${id}`, { youtubeAudioUrl: 'https://evil.com/x.mp3' });
    expect(res.statusCode).toBe(400);
  });

  it('đổi slug: slug cũ thành slug phụ, link cũ vẫn mở và trả slug mới', async () => {
    const res = await call('PATCH', `/admin/stories/${id}`, { slug: `${slug}-moi` });
    expect(res.statusCode).toBe(200);
    expect(res.json().aliases).toContain(slug);
    const viaOld = await pub(slug);
    expect(viaOld.statusCode).toBe(200);
    expect(viaOld.json().slug).toBe(`${slug}-moi`);
    const chapterViaOld = await app.inject({ method: 'GET', url: `/stories/${slug}/chapters/1` });
    expect(chapterViaOld.json().storySlug).toBe(`${slug}-moi`);
  });

  it('slug sai định dạng hoặc trùng truyện khác bị từ chối', async () => {
    expect((await call('PATCH', `/admin/stories/${id}`, { slug: 'Có Dấu' })).statusCode).toBe(400);
    expect((await call('PATCH', `/admin/stories/${id}`, { slug: 'ngon-den-cuoi-pho' })).statusCode).toBe(409);
    expect((await call('POST', `/admin/stories/${id}/aliases`, { slug: 'kiem-khach-song-hong' })).statusCode).toBe(409);
  });

  it('thêm, sinh ngẫu nhiên và xóa slug phụ', async () => {
    const added = await call('POST', `/admin/stories/${id}/aliases`, { slug: `quang-ba-${run}` });
    expect(added.json().aliases).toContain(`quang-ba-${run}`);
    const random = await call('POST', `/admin/stories/${id}/aliases/random`, { count: 3 });
    expect(random.json().aliases).toHaveLength(5);
    expect((await pub(`quang-ba-${run}`)).json().slug).toBe(`${slug}-moi`);
    const removed = await call('DELETE', `/admin/stories/${id}/aliases/quang-ba-${run}`);
    expect(removed.json().aliases).not.toContain(`quang-ba-${run}`);
    expect((await pub(`quang-ba-${run}`)).statusCode).toBe(404);
  });

  it('hẹn giờ: ngày xuất bản trong tương lai thì chưa hiện ra ngoài', async () => {
    const future = new Date(Date.now() + 86_400_000).toISOString();
    await call('PATCH', `/admin/stories/${id}`, { publishedAt: future });
    expect((await pub(`${slug}-moi`)).statusCode).toBe(404);
    const list = (await app.inject({ method: 'GET', url: '/stories?limit=50' })).json() as { id: string }[];
    expect(list.some((s) => s.id === id)).toBe(false);
    await call('PATCH', `/admin/stories/${id}`, { publishedAt: new Date(Date.now() - 1000).toISOString() });
    expect((await pub(`${slug}-moi`)).statusCode).toBe(200);
  });

  it('danh sách chương admin có lượt xem', async () => {
    const list = (await call('GET', `/admin/stories/${id}/chapters`)).json() as { viewCount: number }[];
    expect(list[0]?.viewCount).toBe(0);
  });

  it('upload ảnh bìa PNG, phục vụ lại với nosniff; từ chối file không phải ảnh', async () => {
    const ok = multipartBody('bia.png', PNG_1PX, 'image/png');
    const res = await app.inject({ method: 'POST', url: '/admin/uploads/cover', payload: ok.payload, headers: { cookie: jar.header(), 'content-type': ok.contentType } });
    expect(res.statusCode).toBe(201);
    const url = res.json().url as string;
    expect(url).toMatch(/^\/api\/uploads\/covers\/[a-f0-9]{24}\.png$/);
    const served = await app.inject({ method: 'GET', url: url.replace('/api', '') });
    expect(served.statusCode).toBe(200);
    expect(served.headers['x-content-type-options']).toBe('nosniff');
    expect((await call('PATCH', `/admin/stories/${id}`, { coverUrl: url })).json().coverUrl).toBe(url);

    // Đổi đuôi .png không qua mặt được kiểm tra magic bytes
    const bad = multipartBody('xss.png', Buffer.from('<svg onload="alert(1)"/>'), 'image/png');
    const rej = await app.inject({ method: 'POST', url: '/admin/uploads/cover', payload: bad.payload, headers: { cookie: jar.header(), 'content-type': bad.contentType } });
    expect(rej.statusCode).toBe(400);
    expect(rej.json().code).toBe('UNSUPPORTED_IMAGE');
  });

  it('chưa đăng nhập không upload được', async () => {
    const ok = multipartBody('bia.png', PNG_1PX, 'image/png');
    const res = await app.inject({ method: 'POST', url: '/admin/uploads/cover', payload: ok.payload, headers: { 'content-type': ok.contentType } });
    expect(res.statusCode).toBe(401);
  });
});
