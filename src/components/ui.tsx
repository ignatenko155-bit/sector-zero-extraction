import { useEffect, type ReactNode } from 'react';
import type { ItemRarity } from '../types/game';

/* ==========================================================================
   SECTOR ZERO: EXTRACTION — общие UI-элементы (иконки, модалки, стили)
   ========================================================================== */

export const RARITY_STYLES: Record<
  ItemRarity,
  { text: string; border: string; softBorder: string; bg: string }
> = {
  common: { text: 'text-slate-200', border: 'border-slate-500/60', softBorder: 'border-edge-2', bg: 'bg-panel-2' },
  uncommon: { text: 'text-signal', border: 'border-signal/60', softBorder: 'border-signal/35', bg: 'bg-signal/10' },
  rare: { text: 'text-sky', border: 'border-sky/60', softBorder: 'border-sky/35', bg: 'bg-sky/10' },
  epic: { text: 'text-amber', border: 'border-amber/60', softBorder: 'border-amber/35', bg: 'bg-amber/10' },
  legendary: { text: 'text-acid', border: 'border-acid/70', softBorder: 'border-acid/40', bg: 'bg-acid/10' },
};

export type UiIconName =
  | 'hideout'
  | 'trader'
  | 'contracts'
  | 'upgrades'
  | 'raid'
  | 'lock'
  | 'rotate'
  | 'check'
  | 'close'
  | 'heart'
  | 'shield'
  | 'power'
  | 'credits'
  | 'skull'
  | 'extract'
  | 'info'
  | 'warn'
  | 'backpack'
  | 'box'
  | 'safe'
  | 'spark'
  | 'arrowRight';

const ICON_PATHS: Record<UiIconName, ReactNode> = {
  hideout: (
    <>
      <path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z" />
    </>
  ),
  trader: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v10M9.5 9.5h4a2 2 0 0 1 0 4h-3a2 2 0 0 0 0 4h4" />
    </>
  ),
  contracts: (
    <>
      <rect x="5" y="4" width="14" height="17" rx="2" />
      <path d="M9 4V2.5h6V4M9 10h6M9 14h6M9 18h4" />
    </>
  ),
  upgrades: (
    <>
      <path d="M12 20V6M6 12l6-6 6 6" />
      <path d="M5 20h14" />
    </>
  ),
  raid: (
    <>
      <circle cx="12" cy="12" r="8" />
      <circle cx="12" cy="12" r="3" />
      <path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
    </>
  ),
  lock: (
    <>
      <rect x="5" y="11" width="14" height="10" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </>
  ),
  rotate: (
    <>
      <path d="M20 11a8 8 0 0 0-14.5-4.5L4 8" />
      <path d="M4 4v4h4" />
      <path d="M4 13a8 8 0 0 0 14.5 4.5L20 16" />
      <path d="M20 20v-4h-4" />
    </>
  ),
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  heart: <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10Z" />,
  shield: <path d="M12 3l7 3v5c0 4.5-3 8.2-7 10-4-1.8-7-5.5-7-10V6l7-3Z" />,
  power: <path d="M13 2 5 13h6l-1 9 8-12h-6l1-8Z" />,
  credits: (
    <>
      <path d="M12 3l8 5v8l-8 5-8-5V8l8-5Z" />
      <path d="M12 8v8M9.5 10h4a1.5 1.5 0 0 1 0 3h-3a1.5 1.5 0 0 0 0 3h4" />
    </>
  ),
  skull: (
    <>
      <path d="M12 3a8 8 0 0 0-8 8c0 2.8 1.4 4.7 3 5.8V20h10v-3.2c1.6-1.1 3-3 3-5.8a8 8 0 0 0-8-8Z" />
      <circle cx="9" cy="11.5" r="1.3" />
      <circle cx="15" cy="11.5" r="1.3" />
      <path d="M10 20v-2.5M14 20v-2.5" />
    </>
  ),
  extract: (
    <>
      <path d="M12 21V9" />
      <path d="M7 14l5-5 5 5" />
      <path d="M5 4h14" />
      <path d="M8 21h8" />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5M12 8h.01" />
    </>
  ),
  warn: (
    <>
      <path d="M12 3 2.8 19h18.4L12 3Z" />
      <path d="M12 9v4.5M12 16.5h.01" />
    </>
  ),
  backpack: (
    <>
      <path d="M7 8V6a5 5 0 0 1 10 0v2" />
      <rect x="4" y="8" width="16" height="13" rx="3" />
      <path d="M8 13h8v4H8z" />
    </>
  ),
  box: (
    <>
      <path d="M3 8l9-5 9 5v8l-9 5-9-5V8Z" />
      <path d="M3 8l9 5 9-5M12 13v8" />
    </>
  ),
  safe: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <circle cx="12" cy="12" r="4" />
      <path d="M12 10v4M10 12h4" />
    </>
  ),
  spark: <path d="M12 2l1.8 6.2L20 10l-6.2 1.8L12 18l-1.8-6.2L4 10l6.2-1.8L12 2Z" />,
  arrowRight: <path d="M5 12h14M13 6l6 6-6 6" />,
};

export function UiIcon({ name, className = 'h-4 w-4' }: { name: UiIconName; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {ICON_PATHS[name]}
    </svg>
  );
}

export function LogoMark({ className = 'h-9 w-9 shrink-0' }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
      <path d="M20 2 36 11v18L20 38 4 29V11L20 2Z" fill="#0f1a12" stroke="#c8f751" strokeWidth="1.5" />
      <circle cx="20" cy="20" r="7" fill="none" stroke="#c8f751" strokeWidth="1.5" />
      <path d="M20 8v6M20 26v6M8 20h6M26 20h6" stroke="#c8f751" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="20" cy="20" r="2" fill="#c8f751" />
    </svg>
  );
}

export function SpeakerIcon({ muted, className = 'h-4 w-4' }: { muted: boolean; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M4 9v6h4l5 4V5L8 9H4Z" />
      {muted ? <path d="M17 9l4 6M21 9l-4 6" /> : <path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12" />}
    </svg>
  );
}

/* -------------------------------- Модалка -------------------------------- */

interface ModalProps {
  title: string;
  children: ReactNode;
  onClose: () => void;
  actions?: ReactNode;
  tone?: 'default' | 'danger' | 'acid';
  wide?: boolean;
}

export function Modal({ title, children, onClose, actions, tone = 'default', wide = false }: ModalProps) {
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [onClose]);

  const toneClass =
    tone === 'danger' ? 'border-danger/50' : tone === 'acid' ? 'border-acid/50' : 'border-edge-2';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      data-modal-open="true"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className={`w-full ${wide ? 'max-w-2xl' : 'max-w-lg'} max-h-[88vh] overflow-y-auto rounded-2xl border ${toneClass} bg-panel p-5 shadow-2xl shadow-black/60`}
      >
        <div className="flex items-start justify-between gap-4">
          <h2 className="text-lg font-semibold tracking-tight text-white">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-edge bg-panel-2 p-1.5 text-fog transition-colors hover:border-acid/50 hover:text-white"
            aria-label="Закрыть"
          >
            <UiIcon name="close" />
          </button>
        </div>
        <div className="mt-3 text-sm leading-relaxed text-fog-2">{children}</div>
        {actions && <div className="mt-5 flex flex-wrap justify-end gap-2">{actions}</div>}
      </div>
    </div>
  );
}

/* ----------------------------- Мелкие детали ----------------------------- */

export function ProgressBar({
  value,
  max,
  className = '',
  barClass = 'bg-signal',
}: {
  value: number;
  max: number;
  className?: string;
  barClass?: string;
}) {
  const pct = max > 0 ? Math.max(0, Math.min(100, Math.round((value / max) * 100))) : 0;
  return (
    <div className={`h-1.5 w-full overflow-hidden rounded-full bg-edge ${className}`}>
      <div className={`h-full rounded-full transition-all duration-300 ${barClass}`} style={{ width: `${pct}%` }} />
    </div>
  );
}

export function Kv({ label, value, accent }: { label: string; value: ReactNode; accent?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <span className="text-[11px] uppercase tracking-wider text-fog">{label}</span>
      <span className={`font-mono text-sm font-semibold ${accent ?? 'text-white'}`}>{value}</span>
    </div>
  );
}
