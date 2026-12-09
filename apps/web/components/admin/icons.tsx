/** Icon SVG nội tuyến (stroke theo currentColor), tránh kéo thêm thư viện icon chỉ vì vài hình. */
type P = { className?: string };
const base = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', viewBox: '0 0 24 24' } as const;

export const IconSearch = ({ className = 'h-5 w-5' }: P) => (
  <svg {...base} className={className} aria-hidden><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
);
export const IconFilter = ({ className = 'h-5 w-5' }: P) => (
  <svg {...base} className={className} aria-hidden><path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0" /><circle cx="16" cy="6" r="2" /><circle cx="10" cy="12" r="2" /><circle cx="18" cy="18" r="2" /></svg>
);
export const IconColumns = ({ className = 'h-5 w-5' }: P) => (
  <svg {...base} className={className} aria-hidden><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M9 4v16M15 4v16" /></svg>
);
export const IconPlus = ({ className = 'h-5 w-5' }: P) => (
  <svg {...base} className={className} aria-hidden><path d="M12 5v14M5 12h14" /></svg>
);
export const IconList = ({ className = 'h-4 w-4' }: P) => (
  <svg {...base} className={className} aria-hidden><rect x="4" y="3" width="16" height="18" rx="2" /><path d="M8 8h8M8 12h8M8 16h5" /></svg>
);
export const IconTrash = ({ className = 'h-4 w-4' }: P) => (
  <svg {...base} className={className} aria-hidden><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" /></svg>
);
export const IconArchive = ({ className = 'h-4 w-4' }: P) => (
  <svg {...base} className={className} aria-hidden><rect x="3" y="4" width="18" height="4" rx="1" /><path d="M5 8v12h14V8M10 12h4" /></svg>
);
export const IconExternal = ({ className = 'h-5 w-5' }: P) => (
  <svg {...base} className={className} aria-hidden><path d="M14 4h6v6M20 4l-9 9" /><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" /></svg>
);
export const IconCopy = ({ className = 'h-5 w-5' }: P) => (
  <svg {...base} className={className} aria-hidden><rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3" /></svg>
);
export const IconPencil = ({ className = 'h-5 w-5' }: P) => (
  <svg {...base} className={className} aria-hidden><path d="M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4" /></svg>
);
export const IconRestore = ({ className = 'h-5 w-5' }: P) => (
  <svg {...base} className={className} aria-hidden><path d="M4 12a8 8 0 1 0 2.3-5.6L4 8.7M4 4v4.7h4.7" /></svg>
);
export const IconSort = ({ dir, className = 'h-3.5 w-3.5' }: P & { dir: 'asc' | 'desc' | null }) => (
  <svg {...base} className={className} aria-hidden>
    <path d="m8 10 4-4 4 4" opacity={dir === 'asc' ? 1 : 0.35} />
    <path d="m8 14 4 4 4-4" opacity={dir === 'desc' ? 1 : 0.35} />
  </svg>
);
export const IconImage = ({ className = 'h-5 w-5' }: P) => (
  <svg {...base} className={className} aria-hidden><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="9" cy="10" r="2" /><path d="m21 16-5-5-9 9" /></svg>
);
