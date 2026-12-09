// @ts-check
/**
 * Server production cho web. Giống `next start`, thêm đúng một việc:
 * chuẩn hóa X-Forwarded-For trước khi Next chuyển request /api/* sang Fastify.
 * Xem forwarded-ip.mjs để biết vì sao.
 */
import { createServer } from 'node:http';
import next from 'next';
import { clientIp, parseHops } from './forwarded-ip.mjs';

const port = Number(process.env.PORT ?? 3000);
const hostname = process.env.HOSTNAME ?? '0.0.0.0';
const hops = parseHops(process.env.WEB_TRUST_PROXY_HOPS);

const app = next({ dev: false, dir: import.meta.dirname, hostname, port });
await app.prepare();
const handle = app.getRequestHandler();

createServer((req, res) => {
  const ip = clientIp(req.socket.remoteAddress, req.headers['x-forwarded-for'], hops);
  if (ip) req.headers['x-forwarded-for'] = ip;
  else delete req.headers['x-forwarded-for'];
  void handle(req, res);
}).listen(port, hostname, () => {
  console.log(`Web chạy tại http://${hostname}:${port} (tin ${hops} proxy đứng trước)`);
});
