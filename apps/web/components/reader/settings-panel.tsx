'use client';

import { FONT_SIZE, LINE_HEIGHT, type ReaderSettings } from './settings';

const THEMES = [
  { value: 'light', label: 'Sáng', swatch: '#ffffff', ink: '#1f2328' },
  { value: 'sepia', label: 'Giấy', swatch: '#f6efdf', ink: '#3f3122' },
  { value: 'dark', label: 'Tối', swatch: '#16181d', ink: '#d4d4d8' },
] as const;

function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="grid auto-cols-fr grid-flow-col gap-1 rounded-lg p-1" style={{ background: 'var(--reader-bg)' }}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          aria-pressed={value === o.value}
          className={`rounded-md px-2 py-1.5 text-sm ${value === o.value ? 'bg-brand-600 font-semibold text-white' : 'hover:opacity-80'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function SettingsPanel({ settings, onChange, onClose }: { settings: ReaderSettings; onChange: (p: Partial<ReaderSettings>) => void; onClose: () => void }) {
  return (
    <div
      role="dialog"
      aria-label="Tùy chỉnh trang đọc"
      className="absolute right-0 top-full z-40 mt-2 w-[min(92vw,340px)] space-y-4 rounded-2xl border p-4 shadow-xl"
      style={{ background: 'var(--reader-card)', borderColor: 'var(--reader-border)' }}
    >
      <div className="flex items-center justify-between">
        <p className="font-semibold">Tùy chỉnh đọc</p>
        <button type="button" onClick={onClose} aria-label="Đóng" className="opacity-60 hover:opacity-100">✕</button>
      </div>

      <div>
        <p className="mb-1.5 text-xs uppercase tracking-wide opacity-60">Màu nền</p>
        <div className="grid grid-cols-3 gap-2">
          {THEMES.map((t) => (
            <button
              key={t.value}
              type="button"
              onClick={() => onChange({ theme: t.value })}
              aria-pressed={settings.theme === t.value}
              className={`rounded-lg border-2 py-2 text-sm ${settings.theme === t.value ? 'border-brand-500' : 'border-transparent'}`}
              style={{ background: t.swatch, color: t.ink }}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <div>
        <p className="mb-1.5 text-xs uppercase tracking-wide opacity-60">Phông chữ</p>
        <Segmented value={settings.font} onChange={(font) => onChange({ font })} options={[{ value: 'serif', label: 'Có chân' }, { value: 'sans', label: 'Không chân' }]} />
      </div>

      <div>
        <div className="mb-1.5 flex justify-between text-xs uppercase tracking-wide opacity-60">
          <span>Cỡ chữ</span>
          <span className="tabular-nums">{settings.fontSize}px</span>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => onChange({ fontSize: settings.fontSize - 1 })} disabled={settings.fontSize <= FONT_SIZE.min} className="h-9 w-9 rounded-lg border text-sm disabled:opacity-30" style={{ borderColor: 'var(--reader-border)' }} aria-label="Giảm cỡ chữ">A-</button>
          <input type="range" min={FONT_SIZE.min} max={FONT_SIZE.max} value={settings.fontSize} onChange={(e) => onChange({ fontSize: Number(e.target.value) })} className="flex-1 accent-orange-600" aria-label="Cỡ chữ" />
          <button type="button" onClick={() => onChange({ fontSize: settings.fontSize + 1 })} disabled={settings.fontSize >= FONT_SIZE.max} className="h-9 w-9 rounded-lg border text-lg disabled:opacity-30" style={{ borderColor: 'var(--reader-border)' }} aria-label="Tăng cỡ chữ">A+</button>
        </div>
      </div>

      <div>
        <div className="mb-1.5 flex justify-between text-xs uppercase tracking-wide opacity-60">
          <span>Giãn dòng</span>
          <span className="tabular-nums">{settings.lineHeight.toFixed(1)}</span>
        </div>
        <input type="range" min={LINE_HEIGHT.min} max={LINE_HEIGHT.max} step={0.1} value={settings.lineHeight} onChange={(e) => onChange({ lineHeight: Number(e.target.value) })} className="w-full accent-orange-600" aria-label="Giãn dòng" />
      </div>

      <div>
        <p className="mb-1.5 text-xs uppercase tracking-wide opacity-60">Độ rộng cột chữ</p>
        <Segmented value={settings.width} onChange={(width) => onChange({ width })} options={[{ value: 'narrow', label: 'Hẹp' }, { value: 'normal', label: 'Vừa' }, { value: 'wide', label: 'Rộng' }]} />
      </div>
    </div>
  );
}
