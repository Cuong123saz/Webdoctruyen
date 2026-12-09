import * as cheerio from 'cheerio';
import type { AnyNode } from 'domhandler';

export interface ExtractedStory {
  title: string;
  author: string;
  description: string;
  genres: string[];
  chapterLinks: { url: string; title: string; number: number | null }[];
}

export interface ExtractedChapter {
  title: string;
  contentText: string;
}

const CHAPTER_TEXT = /(ch(ư|u)ơng|chapter|chap|hồi)\s*[:.\-]?\s*(\d+)/i;
const CHAPTER_HREF = /(chuong|chapter|chap)[-_/]?(\d+)/i;
const NOISE = 'script, style, noscript, iframe, ins, form, button, nav, header, footer, [class*="ads"], [id*="ads"], [class*="banner"], [class*="comment"]';
const CONTENT_SELECTORS = [
  '#chapter-c',
  '.chapter-c',
  '#chapter-content',
  '.chapter-content',
  '#chapterContent',
  '.reading-content',
  '.chapter-body',
  '#content',
  '.content',
  'article',
];

const clean = (s: string | undefined): string => (s ?? '').replace(/\s+/g, ' ').trim();

function chapterNumber(text: string, href: string): number | null {
  const m = CHAPTER_TEXT.exec(text) ?? CHAPTER_HREF.exec(href);
  const n = m ? Number(m[m.length - 1]) : NaN;
  return Number.isInteger(n) ? n : null;
}

/**
 * Trích thông tin truyện từ trang giới thiệu theo heuristic chung
 * (thẻ meta, h1, liên kết có chữ "Chương N"). Không viết riêng cho site nào.
 */
export function extractStory(html: string, pageUrl: string): ExtractedStory {
  const $ = cheerio.load(html);
  const origin = new URL(pageUrl).origin;

  const title =
    clean($('meta[property="og:title"]').attr('content')) || clean($('h1').first().text()) || clean($('title').text()) || 'Truyện không tên';
  const description =
    clean($('meta[property="og:description"]').attr('content')) || clean($('meta[name="description"]').attr('content')) || '';

  let author = clean($('meta[name="author"]').attr('content')) || clean($('[itemprop="author"]').first().text());
  if (!author) {
    // Phần tử có text node trực tiếp chứa "Tác giả", ví dụ <p>Tác giả: <a>Tên</a></p> hoặc <span>Tác giả</span><a>Tên</a>
    const label = $('body *')
      .filter((_, el) => $(el).contents().toArray().some((n) => n.type === 'text' && /Tác giả/i.test($(n).text())))
      .first();
    if (label.length) {
      author = clean(label.text().replace(/.*Tác giả\s*:?/is, '')) || clean(label.next().text());
    }
  }

  const genres = [
    ...new Set(
      $('[itemprop="genre"], a[href*="the-loai"], a[href*="genre"]')
        .map((_, el) => clean($(el).text()))
        .get()
        .filter((g) => g.length > 0 && g.length <= 40),
    ),
  ].slice(0, 8);

  const seen = new Set<string>();
  const chapterLinks: ExtractedStory['chapterLinks'] = [];
  $('a[href]').each((_, el) => {
    const href = $(el).attr('href') ?? '';
    const text = clean($(el).text());
    let abs: URL;
    try {
      abs = new URL(href, pageUrl);
    } catch {
      return;
    }
    if (abs.origin !== origin) return;
    abs.hash = '';
    if (seen.has(abs.href)) return;
    if (!CHAPTER_TEXT.test(text) && !CHAPTER_HREF.test(abs.pathname)) return;
    seen.add(abs.href);
    chapterLinks.push({ url: abs.href, title: text, number: chapterNumber(text, abs.pathname) });
  });

  // Trang thường liệt kê chương mới nhất trước: sắp theo số chương nếu đủ dữ liệu.
  if (chapterLinks.length > 1 && chapterLinks.every((c) => c.number !== null)) {
    chapterLinks.sort((a, b) => (a.number ?? 0) - (b.number ?? 0));
  }

  return { title, author: author.slice(0, 100) || 'Không rõ', description, genres, chapterLinks };
}

function blockText($: cheerio.CheerioAPI, root: cheerio.Cheerio<AnyNode>): string {
  root.find(NOISE).remove();
  root.find('br').replaceWith('\n');
  root.find('p, div, h2, h3, h4, li, blockquote').each((_, el) => {
    $(el).prepend('\n\n').append('\n\n');
  });
  return root
    .text()
    .replace(/\r/g, '')
    .split(/\n\s*\n|\n/)
    .map((line) => line.replace(/[ \t ]+/g, ' ').trim())
    .filter((line) => line.length > 0)
    .join('\n\n');
}

/** Trích nội dung một chương: ưu tiên vùng nội dung quen thuộc, không có thì lấy khối nhiều chữ nhất. */
export function extractChapter(html: string, fallbackTitle: string): ExtractedChapter {
  const $ = cheerio.load(html);
  $(NOISE).filter((_, el) => !$(el).is('body, html')).remove();

  const heading = $('h1, h2, .chapter-title')
    .map((_, el) => clean($(el).text()))
    .get()
    .find((t) => CHAPTER_TEXT.test(t));
  const title = (heading ?? fallbackTitle).replace(CHAPTER_TEXT, '').replace(/^[\s:.\-–]+/, '').trim() || fallbackTitle;

  let root: cheerio.Cheerio<AnyNode> | null = null;
  for (const sel of CONTENT_SELECTORS) {
    const el = $(sel).first();
    if (el.length && clean(el.text()).length > 200) {
      root = el;
      break;
    }
  }
  if (!root) {
    let best: cheerio.Cheerio<AnyNode> | null = null;
    let bestLen = 0;
    $('div, section, main').each((_, el) => {
      const direct = $(el).children('p').text().length + $(el).contents().filter((_, n) => n.type === 'text').text().length;
      if (direct > bestLen) {
        bestLen = direct;
        best = $(el);
      }
    });
    root = best ?? $('body');
  }

  return { title: title.slice(0, 300), contentText: blockText($, root) };
}
