/**
 * Cloudflare Turnstile cho luồng mở khóa chương. Không đặt NEXT_PUBLIC_TURNSTILE_SITE_KEY thì
 * trả null và API cũng không đòi token (API bật khi có TURNSTILE_SECRET_KEY: hai biến phải đi cùng nhau).
 * Widget ở chế độ "interaction-only": đa số người thật không thấy gì, chỉ hiện khi Cloudflare nghi ngờ.
 */
interface TurnstileApi {
  render(el: HTMLElement, opts: Record<string, unknown>): string;
  remove(id: string): void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? '';
const SCRIPT_URL = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
let loading: Promise<TurnstileApi> | null = null;

function loadScript(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  loading ??= new Promise<TurnstileApi>((resolve, reject) => {
    const s = document.createElement('script');
    s.src = SCRIPT_URL;
    s.async = true;
    s.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error('turnstile missing')));
    s.onerror = () => {
      loading = null;
      reject(new Error('turnstile load failed'));
    };
    document.head.appendChild(s);
  });
  return loading;
}

/** Lấy một token dùng-một-lần. Mỗi lần mở khóa phải gọi lại (token đã dùng thì server từ chối). */
export async function getCaptchaToken(container: HTMLElement): Promise<string | null> {
  if (!SITE_KEY) return null;
  const ts = await loadScript();
  return new Promise<string>((resolve, reject) => {
    const id = ts.render(container, {
      sitekey: SITE_KEY,
      action: 'unlock',
      appearance: 'interaction-only',
      callback: (token: string) => {
        resolve(token);
        setTimeout(() => ts.remove(id), 0);
      },
      'error-callback': () => {
        ts.remove(id);
        reject(new Error('captcha failed'));
      },
      'expired-callback': () => {
        ts.remove(id);
        reject(new Error('captcha expired'));
      },
    });
  });
}
