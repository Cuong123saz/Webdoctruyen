// @ts-check
/**
 * Xác định IP thật của người đọc ở cửa ngõ web (Next.js).
 *
 * Vì sao cần: Next chỉ đặt X-Forwarded-For khi request CHƯA có header này (`??=`),
 * nên header giả do client gửi được chuyển nguyên xi sang API. API tin Next (loopback)
 * nên đọc phải IP giả: lách được rate limit, giới hạn mở khóa và dedupe click quảng cáo.
 *
 * Cách sửa: ở đây ta GHI ĐÈ X-Forwarded-For bằng đúng 1 IP đã xác định:
 * - hops = 0 (mặc định, Next nhận kết nối trực tiếp từ Internet): bỏ header, lấy IP socket.
 * - hops = N (sau N proxy tin cậy, vd nginx = 1, Cloudflare → nginx = 2): lấy phần tử thứ N
 *   tính từ cuối chuỗi. Các phần tử phía trước do client tự viết, không bao giờ tin.
 *
 * @param {string | undefined} peer IP socket nối tới Next
 * @param {string | string[] | undefined} xff header X-Forwarded-For nhận được
 * @param {number} hops số proxy tin cậy đứng trước Next
 * @returns {string | undefined}
 */
export function clientIp(peer, xff, hops) {
  if (hops <= 0) return peer;
  const chain = (Array.isArray(xff) ? xff.join(',') : (xff ?? ''))
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  // Chuỗi ngắn hơn số hop: proxy cấu hình sai, lấy phần tử xa nhất có được thay vì tin client.
  if (chain.length === 0) return peer;
  return chain[Math.max(0, chain.length - hops)];
}

/**
 * Đọc WEB_TRUST_PROXY_HOPS; giá trị lạ thì dừng khởi động thay vì đoán.
 * @param {string | undefined} raw
 */
export function parseHops(raw) {
  const v = (raw ?? '0').trim();
  if (!/^\d+$/.test(v)) throw new Error(`WEB_TRUST_PROXY_HOPS phải là số nguyên ≥ 0, nhận được "${raw}"`);
  return Number(v);
}
