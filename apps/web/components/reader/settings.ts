'use client';

import { useCallback, useEffect, useState } from 'react';

export type ReaderTheme = 'light' | 'sepia' | 'dark';
export type ReaderFont = 'serif' | 'sans';
export type ReaderWidth = 'narrow' | 'normal' | 'wide';

export interface ReaderSettings {
  fontSize: number;
  lineHeight: number;
  font: ReaderFont;
  theme: ReaderTheme;
  width: ReaderWidth;
}

export const DEFAULT_SETTINGS: ReaderSettings = { fontSize: 19, lineHeight: 1.8, font: 'serif', theme: 'light', width: 'normal' };
export const WIDTH_PX: Record<ReaderWidth, number> = { narrow: 600, normal: 720, wide: 860 };
export const FONT_SIZE = { min: 15, max: 28 } as const;
export const LINE_HEIGHT = { min: 1.4, max: 2.4 } as const;

const STORAGE_KEY = 'reader-settings:v1';

function sanitize(raw: unknown): ReaderSettings {
  const s = { ...DEFAULT_SETTINGS };
  if (typeof raw !== 'object' || raw === null) return s;
  const r = raw as Record<string, unknown>;
  if (typeof r.fontSize === 'number') s.fontSize = Math.min(FONT_SIZE.max, Math.max(FONT_SIZE.min, r.fontSize));
  if (typeof r.lineHeight === 'number') s.lineHeight = Math.min(LINE_HEIGHT.max, Math.max(LINE_HEIGHT.min, r.lineHeight));
  if (r.font === 'serif' || r.font === 'sans') s.font = r.font;
  if (r.theme === 'light' || r.theme === 'sepia' || r.theme === 'dark') s.theme = r.theme;
  if (r.width === 'narrow' || r.width === 'normal' || r.width === 'wide') s.width = r.width;
  return s;
}

/** Cài đặt đọc lưu ở localStorage, áp dụng tức thì, không cần API. */
export function useReaderSettings(): [ReaderSettings, (patch: Partial<ReaderSettings>) => void, boolean] {
  const [settings, setSettings] = useState<ReaderSettings>(DEFAULT_SETTINGS);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    try {
      setSettings(sanitize(JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? 'null')));
    } catch {
      // dữ liệu hỏng: dùng mặc định
    }
    setLoaded(true);
  }, []);

  const update = useCallback((patch: Partial<ReaderSettings>) => {
    setSettings((prev) => {
      const next = sanitize({ ...prev, ...patch });
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      return next;
    });
  }, []);

  return [settings, update, loaded];
}
