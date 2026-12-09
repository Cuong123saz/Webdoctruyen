export interface ParsedChapter {
  title: string;
  contentText: string;
}

const HEADING = /^\s*(?:chương|chuong|chapter|hồi)\s+(\d+)\s*[:.\-–—]?\s*(.*)$/i;

/**
 * Tách một khối văn bản dài thành nhiều chương theo dòng tiêu đề "Chương N: Tên".
 * Phần trước tiêu đề đầu tiên (lời tựa, ghi chú) bị bỏ qua.
 */
export function splitChapters(raw: string): ParsedChapter[] {
  const out: ParsedChapter[] = [];
  let current: { title: string; lines: string[] } | null = null;
  const push = () => {
    if (!current) return;
    const contentText = current.lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
    if (contentText) out.push({ title: current.title, contentText });
  };
  for (const line of raw.replace(/\r\n?/g, '\n').split('\n')) {
    const m = HEADING.exec(line);
    if (m) {
      push();
      current = { title: (m[2] ?? '').trim() || `Chương ${m[1]}`, lines: [] };
    } else if (current) {
      current.lines.push(line);
    }
  }
  push();
  return out;
}
