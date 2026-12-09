/** Kiểm chứng phía server rằng request do người thật trên trình duyệt gửi, không phải script gọi thẳng API. */
export type CaptchaVerifier = (token: string, ip: string) => Promise<boolean>;

const SITEVERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

/**
 * Cloudflare Turnstile siteverify. Mỗi token chỉ dùng được 1 lần và hết hạn sau 300 giây
 * (Cloudflare tự đảm bảo), nên không replay được.
 * Lỗi mạng tới Cloudflare => trả false (fail closed): thà người đọc bấm lại còn hơn mở cửa cho bot.
 */
export function createTurnstileVerifier(secret: string, fetchImpl: typeof fetch = fetch): CaptchaVerifier {
  return async (token, ip) => {
    try {
      const res = await fetchImpl(SITEVERIFY_URL, {
        method: 'POST',
        body: new URLSearchParams({ secret, response: token, remoteip: ip }),
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) return false;
      const data = (await res.json()) as { success?: boolean };
      return data.success === true;
    } catch {
      return false;
    }
  };
}
