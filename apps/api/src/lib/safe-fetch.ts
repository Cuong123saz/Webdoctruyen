import { lookup } from 'node:dns';
import { isIP } from 'node:net';
import { Agent, fetch } from 'undici';
import { AppError } from './errors.ts';

const MAX_REDIRECTS = 3;

/** Dải địa chỉ không được phép gọi tới: loopback, mạng nội bộ, link-local, metadata cloud... */
export function isPrivateAddress(ip: string): boolean {
  if (isIP(ip) === 4) {
    const [a = 0, b = 0] = ip.split('.').map(Number);
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 198 && (b === 18 || b === 19)) ||
      a >= 224
    );
  }
  const v6 = ip.toLowerCase();
  if (v6.startsWith('::ffff:')) return isPrivateAddress(v6.slice(7));
  return v6 === '::' || v6 === '::1' || v6.startsWith('fc') || v6.startsWith('fd') || v6.startsWith('fe80') || v6.startsWith('ff');
}

export interface SafeFetchOptions {
  allowPrivateHosts: boolean;
  timeoutMs?: number;
  maxBytes?: number;
}

/**
 * Agent kiểm tra IP ngay lúc kết nối (trong lookup), nên tên miền đổi IP giữa chừng
 * (DNS rebinding) cũng không vượt qua được.
 */
function createAgent(allowPrivate: boolean): Agent {
  return new Agent({
    connect: {
      lookup(hostname, options, callback) {
        lookup(hostname, { ...options, all: true }, (err, addresses) => {
          if (err) return callback(err, '', 4);
          const list = addresses as unknown as { address: string; family: number }[];
          const bad = list.find((a) => isPrivateAddress(a.address));
          if (bad && !allowPrivate) return callback(new Error(`Blocked private address ${bad.address}`), '', 4);
          const first = list[0];
          if (!first) return callback(new Error('No address'), '', 4);
          if ((options as { all?: boolean }).all) return (callback as unknown as (e: null, a: typeof list) => void)(null, list);
          return callback(null, first.address, first.family);
        });
      },
    },
  });
}

const agents = new Map<boolean, Agent>();

/** Tải một trang HTML từ URL do người dùng nhập, có chặn SSRF, giới hạn thời gian và dung lượng. */
export async function safeFetchHtml(rawUrl: string, opts: SafeFetchOptions): Promise<{ url: string; html: string }> {
  let url = new URL(rawUrl);
  const agent = agents.get(opts.allowPrivateHosts) ?? createAgent(opts.allowPrivateHosts);
  agents.set(opts.allowPrivateHosts, agent);

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new AppError(400, 'INVALID_URL', 'Chỉ hỗ trợ http và https');
    if (url.username || url.password) throw new AppError(400, 'INVALID_URL', 'URL không được chứa thông tin đăng nhập');
    if (isIP(url.hostname.replace(/^\[|\]$/g, '')) && isPrivateAddress(url.hostname.replace(/^\[|\]$/g, '')) && !opts.allowPrivateHosts) {
      throw new AppError(400, 'BLOCKED_URL', 'Không được clone từ địa chỉ nội bộ');
    }

    const res = await fetch(url, {
      dispatcher: agent,
      redirect: 'manual',
      signal: AbortSignal.timeout(opts.timeoutMs ?? 15_000),
      headers: { 'user-agent': 'DocTruyenCloner/0.1 (+contact: admin)', accept: 'text/html,application/xhtml+xml' },
    }).catch((err: unknown) => {
      const msg = err instanceof Error && err.cause instanceof Error ? err.cause.message : String(err);
      if (msg.includes('Blocked private address')) throw new AppError(400, 'BLOCKED_URL', 'Không được clone từ địa chỉ nội bộ');
      throw new AppError(502, 'FETCH_FAILED', `Không tải được ${url.href}`);
    });

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location');
      if (!location) throw new AppError(502, 'FETCH_FAILED', 'Chuyển hướng không có địa chỉ');
      url = new URL(location, url);
      continue;
    }
    if (!res.ok) throw new AppError(502, 'FETCH_FAILED', `Trang trả về mã ${res.status}: ${url.href}`);
    const type = res.headers.get('content-type') ?? '';
    if (!type.includes('html')) throw new AppError(422, 'NOT_HTML', 'URL không phải trang HTML');

    const max = opts.maxBytes ?? 3 * 1024 * 1024;
    const chunks: Uint8Array[] = [];
    let size = 0;
    for await (const chunk of res.body ?? []) {
      size += (chunk as Uint8Array).byteLength;
      if (size > max) throw new AppError(422, 'PAGE_TOO_LARGE', 'Trang quá lớn');
      chunks.push(chunk as Uint8Array);
    }
    return { url: url.href, html: Buffer.concat(chunks).toString('utf8') };
  }
  throw new AppError(502, 'TOO_MANY_REDIRECTS', 'Chuyển hướng quá nhiều lần');
}
