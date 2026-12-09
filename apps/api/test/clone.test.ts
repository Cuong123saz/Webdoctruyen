import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { isPrivateAddress } from '../src/lib/safe-fetch.ts';
import { extractChapter, extractStory } from '../src/modules/clone/extract.ts';
import { CookieJar, createTestApp } from './helpers.ts';

/** Site giả lập: 1 trang truyện + 3 chương, chạy trên localhost. */
function fixtureSite(): Promise<Server> {
  const page = (body: string) => `<!doctype html><html><head><meta charset="utf-8">${body}</html>`;
  const routes: Record<string, string> = {
    '/truyen/hoa-tuyet': page(`
      <meta property="og:title" content="Hoa Tuyết Tháng Ba">
      <meta property="og:description" content="Truyện thử nghiệm clone.">
      </head><body><h1>Hoa Tuyết Tháng Ba</h1>
      <div class="author">Tác giả: <a href="/tac-gia/x">Người Viết</a></div>
      <ul class="list-chapter">
        <li><a href="/truyen/hoa-tuyet/chuong-2">Chương 2: Gió</a></li>
        <li><a href="/truyen/hoa-tuyet/chuong-1">Chương 1: Tuyết</a></li>
        <li><a href="/truyen/hoa-tuyet/chuong-3">Chương 3: Mưa</a></li>
        <li><a href="https://site-khac.example/chuong-9">Chương 9: Link ngoài</a></li>
      </ul></body>`),
  };
  for (const [n, t] of [[1, 'Tuyết'], [2, 'Gió'], [3, 'Mưa']] as const) {
    routes[`/truyen/hoa-tuyet/chuong-${n}`] = page(`</head><body>
      <nav>Menu trang chủ</nav><h2 class="chapter-title">Chương ${n}: ${t}</h2>
      <div id="chapter-c">Đoạn đầu của chương ${n}.<br><br>Đoạn hai của chương ${n}.<script>alert(1)</script></div>
      <footer>Bản quyền site</footer></body>`);
  }
  const server = createServer((req, res) => {
    const html = routes[req.url ?? ''];
    if (!html) return res.writeHead(404).end();
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(html);
  });
  return new Promise((r) => server.listen(0, '127.0.0.1', () => r(server)));
}

describe('clone: tách nội dung', () => {
  it('nhận diện IP nội bộ', () => {
    for (const ip of ['127.0.0.1', '10.1.2.3', '192.168.1.1', '172.16.0.1', '169.254.169.254', '::1', '::ffff:127.0.0.1', 'fc00::1'])
      expect(isPrivateAddress(ip), ip).toBe(true);
    for (const ip of ['8.8.8.8', '1.1.1.1', '2001:4860:4860::8888']) expect(isPrivateAddress(ip), ip).toBe(false);
  });

  it('tìm tác giả dạng nhãn + thẻ con hoặc hai thẻ cạnh nhau', () => {
    expect(extractStory('<body><h1>T</h1><p>Tác giả: <a>Mộc Miên</a></p></body>', 'http://x/').author).toBe('Mộc Miên');
    expect(extractStory('<body><h1>T</h1><div><span>Tác giả</span><a>Hạ Vy</a></div></body>', 'http://x/').author).toBe('Hạ Vy');
  });

  it('tách chương sạch, bỏ script', () => {
    const c = extractChapter('<body><div id="chapter-c">A<br><br>B<script>x()</script></div></body>', 'fallback');
    expect(c.contentText).toBe('A\n\nB');
  });
});

describe('clone: end-to-end qua hàng đợi', () => {
  let app: FastifyInstance;
  let site: Server;
  let base = '';
  const jar = new CookieJar();
  const call = async (method: 'GET' | 'POST', url: string, payload?: object) => {
    const res = await app.inject({ method, url, payload, headers: { cookie: jar.header() } });
    jar.store(res);
    return res;
  };

  beforeAll(async () => {
    site = await fixtureSite();
    base = `http://127.0.0.1:${(site.address() as AddressInfo).port}`;
    app = await createTestApp({ CLONE_ALLOW_PRIVATE_HOSTS: 'true', CLONE_REQUEST_DELAY_MS: '0' }, { startWorkers: true });
    await call('POST', '/auth/login', { email: 'editor@demo.local', password: 'editor12345' });
  });
  afterAll(async () => {
    await app.close();
    site.close();
  });

  it('trang truyện: lấy tiêu đề, tác giả, chương cùng domain theo thứ tự', async () => {
    const html = await (await fetch(`${base}/truyen/hoa-tuyet`)).text();
    const s = extractStory(html, `${base}/truyen/hoa-tuyet`);
    expect(s.title).toBe('Hoa Tuyết Tháng Ba');
    expect(s.author).toBe('Người Viết');
    expect(s.chapterLinks.map((l) => l.number)).toEqual([1, 2, 3]);
  });

  it('bắt buộc xác nhận quyền đăng lại', async () => {
    const res = await call('POST', '/admin/stories/clone', { url: `${base}/truyen/hoa-tuyet` });
    expect(res.statusCode).toBe(400);
  });

  it('clone xong: truyện nháp, đủ 3 chương; clone lại trả already_cloned', async () => {
    const res = await call('POST', '/admin/stories/clone', { url: `${base}/truyen/hoa-tuyet#top`, confirmRights: true });
    expect(res.statusCode).toBe(202);
    const { jobId } = res.json() as { jobId: string };

    let job: { state: string; storyId: string | null; progress: { done: number; total: number }; error: string | null } | undefined;
    for (let i = 0; i < 50; i++) {
      job = (await call('GET', `/admin/clone-jobs/${jobId}`)).json();
      if (job?.state === 'completed' || job?.state === 'failed') break;
      await new Promise((r) => setTimeout(r, 100));
    }
    expect(job?.error).toBeNull();
    expect(job).toMatchObject({ state: 'completed', progress: { done: 3, total: 3 } });

    const story = (await call('GET', `/admin/stories/${job?.storyId}`)).json();
    expect(story).toMatchObject({ title: 'Hoa Tuyết Tháng Ba', publishState: 'DRAFT' });
    // chapterCount chỉ đếm chương đã xuất bản; chương clone còn là nháp nên vẫn là 0.
    expect(story.chapterCount).toBe(0);
    const chapters = (await call('GET', `/admin/stories/${job?.storyId}/chapters`)).json() as { title: string }[];
    expect(chapters.map((c) => c.title)).toEqual(['Tuyết', 'Gió', 'Mưa']) // tiền tố "Chương N:" bị bỏ vì web đã tự hiển thị số chương;

    const again = await call('POST', '/admin/stories/clone', { url: `${base}/truyen/hoa-tuyet`, confirmRights: true });
    expect(again.statusCode).toBe(200);
    expect(again.json()).toMatchObject({ status: 'already_cloned', storyId: job?.storyId });
  });

  it('chặn SSRF khi không bật CLONE_ALLOW_PRIVATE_HOSTS', async () => {
    const strict = await createTestApp({ CLONE_REQUEST_DELAY_MS: '0' });
    const { safeFetchHtml } = await import('../src/lib/safe-fetch.ts');
    await expect(safeFetchHtml(`${base}/truyen/hoa-tuyet`, { allowPrivateHosts: false })).rejects.toMatchObject({ code: 'BLOCKED_URL' });
    await expect(safeFetchHtml('http://169.254.169.254/latest/meta-data', { allowPrivateHosts: false })).rejects.toMatchObject({
      code: 'BLOCKED_URL',
    });
    await strict.close();
  });
});
