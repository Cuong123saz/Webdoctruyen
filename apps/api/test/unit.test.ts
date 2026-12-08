import { describe, expect, it } from 'vitest';
import { isChapterLockedByRule } from '@doc-truyen/shared';
import { renderChapter, splitParagraphs } from '@doc-truyen/db';
import { slugify } from '../src/modules/admin/service.ts';

describe('isChapterLockedByRule', () => {
  it('AUTO khóa các chương sau số chương miễn phí', () => {
    expect(isChapterLockedByRule('AUTO', 20, 20)).toBe(false);
    expect(isChapterLockedByRule('AUTO', 21, 20)).toBe(true);
  });

  it('FREE và LOCKED ghi đè luật tự động', () => {
    expect(isChapterLockedByRule('FREE', 99, 20)).toBe(false);
    expect(isChapterLockedByRule('LOCKED', 1, 20)).toBe(true);
  });
});

describe('renderChapter', () => {
  it('escape HTML nên người nhập không chèn được thẻ script', () => {
    const { html } = renderChapter('Xin chào <script>alert(1)</script>\n\nĐoạn hai & "ba"');
    expect(html).not.toContain('<script>');
    expect(html).toBe('<p>Xin chào &lt;script&gt;alert(1)&lt;/script&gt;</p>\n<p>Đoạn hai &amp; &quot;ba&quot;</p>');
  });

  it('hash giống nhau khi chỉ khác khoảng trắng, để phát hiện chương trùng', () => {
    expect(renderChapter('A\n\nB').hash).toBe(renderChapter('  A \r\n\r\n\r\n B  ').hash);
  });

  it('tách đoạn theo dòng trống, gộp xuống dòng đơn', () => {
    expect(splitParagraphs('dòng 1\ndòng 2\n\n\nđoạn 2')).toEqual(['dòng 1 dòng 2', 'đoạn 2']);
  });
});

describe('slugify', () => {
  it('bỏ dấu tiếng Việt và chữ đ', () => {
    expect(slugify('Ngọn Đèn Cuối Phố!')).toBe('ngon-den-cuoi-pho');
  });
});
