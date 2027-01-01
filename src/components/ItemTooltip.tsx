import { ITEM_CATEGORY_LABELS, RARITY_LABELS } from '../data/items';
import { itemStatLines, synergiesForItem } from '../game/loadout';
import type { ItemDef } from '../types/game';
import { ItemIcon } from './ItemIcon';
import { RARITY_STYLES, UiIcon } from './ui';

interface ItemTooltipProps {
  def: ItemDef;
  x: number;
  y: number;
  rotated?: boolean;
  /** Доп. строка-подсказка (например, «Сейчас на складе»). */
  note?: string;
}

/** Плавающий тултип предмета: описание, бонусы, синергии и цены. */
export function ItemTooltip({ def, x, y, rotated = false, note }: ItemTooltipProps) {
  const rarity = RARITY_STYLES[def.rarity];
  const [bw, bh] = def.size;
  const [w, h] = rotated ? [bh, bw] : [bw, bh];
  const stats = itemStatLines(def);
  const synergies = synergiesForItem(def);

  const width = 300;
  const estimatedHeight = 250;
  const viewportW = typeof window !== 'undefined' ? window.innerWidth : 1440;
  const viewportH = typeof window !== 'undefined' ? window.innerHeight : 900;
  let left = x + 18;
  if (left + width > viewportW - 8) left = x - width - 18;
  left = Math.max(8, Math.min(left, viewportW - width - 8));
  let top = y + 18;
  if (top + estimatedHeight > viewportH - 8) top = Math.max(8, viewportH - estimatedHeight - 8);

  return (
    <div
      className={`pointer-events-none fixed z-[60] w-[300px] rounded-xl border ${rarity.border} bg-[#0a1016]/98 p-3.5 shadow-2xl shadow-black/70 backdrop-blur-sm`}
      style={{ left, top }}
      role="tooltip"
      data-testid="item-tooltip"
    >
      <div className="flex items-start gap-2.5">
        <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border ${rarity.border} ${rarity.bg} ${rarity.text}`}>
          <ItemIcon item={def} className="h-6 w-6" />
        </span>
        <div className="min-w-0">
          <p className={`text-sm font-semibold leading-snug ${rarity.text}`}>{def.name}</p>
          <p className="mt-0.5 font-mono text-[10px] uppercase tracking-wider text-fog">
            {ITEM_CATEGORY_LABELS[def.category]} · {RARITY_LABELS[def.rarity]} · {w}×{h}
            {def.size[0] !== def.size[1] && rotated ? ' (повёрнут)' : ''}
          </p>
        </div>
      </div>

      <p className="mt-2.5 text-xs leading-relaxed text-fog-2">{def.description}</p>

      {stats.length > 0 && (
        <ul className="mt-2.5 space-y-1">
          {stats.map((line) => (
            <li key={line} className="flex items-center gap-2 text-xs text-slate-100">
              <span className="h-1 w-1 shrink-0 rounded-full bg-acid" aria-hidden="true" />
              {line}
            </li>
          ))}
        </ul>
      )}

      {def.consumable && (
        <p className="mt-2 inline-flex items-center gap-1.5 rounded-md border border-signal/30 bg-signal/10 px-2 py-1 text-[11px] text-signal">
          <UiIcon name="heart" className="h-3.5 w-3.5" />
          Расходник: применяется в рейде прямо из рюкзака
        </p>
      )}

      {synergies.length > 0 && (
        <div className="mt-2.5 rounded-lg border border-edge bg-panel-2/70 px-2.5 py-2">
          <p className="font-mono text-[10px] uppercase tracking-wider text-signal">Синергии смежности</p>
          {synergies.map((synergy) => (
            <p key={synergy.id} className="mt-1 text-[11px] leading-snug text-fog-2">
              <span className="text-white">{synergy.name}:</span> {synergy.description}
            </p>
          ))}
        </div>
      )}

      <div className="mt-2.5 flex items-center justify-between gap-3 border-t border-edge pt-2 font-mono text-[11px]">
        <span className="text-fog">
          Покупка: <span className="text-slate-100">{def.buyPrice.toLocaleString('ru-RU')} кр.</span>
        </span>
        <span className="text-fog">
          Продажа: <span className="text-acid">{def.sellPrice.toLocaleString('ru-RU')} кр.</span>
        </span>
      </div>
      {note && <p className="mt-1.5 text-[11px] text-amber">{note}</p>}
    </div>
  );
}
