import { createHash } from 'node:crypto';

const HTML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export function escapeHtml(input: string): string {
  return input.replace(/[&<>"']/g, (ch) => HTML_ESCAPES[ch] ?? ch);
}

/** Tách văn bản thuần thành các đoạn: một hoặc nhiều dòng trống là ranh giới đoạn. */
export function splitParagraphs(text: string): string[] {
  return text
    .replace(/\r\n?/g, '\n')
    .split(/\n\s*\n/)
    .map((p) => p.replace(/\s*\n\s*/g, ' ').trim())
    .filter((p) => p.length > 0);
}

/**
 * Sinh HTML an toàn từ văn bản thuần. Mọi ký tự đặc biệt bị escape,
 * nên không cần sanitize sau đó: người nhập không thể chèn thẻ HTML.
 */
export function renderChapter(text: string): {
  html: string;
  hash: string;
  wordCount: number;
  paragraphs: string[];
} {
  const paragraphs = splitParagraphs(text);
  const html = paragraphs.map((p) => `<p>${escapeHtml(p)}</p>`).join('\n');
  const normalized = paragraphs.join('\n\n');
  const hash = createHash('sha256').update(normalized).digest('hex');
  const wordCount = normalized.split(/\s+/).filter(Boolean).length;
  return { html, hash, wordCount, paragraphs };
}
