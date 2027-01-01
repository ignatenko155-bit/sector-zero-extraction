import { useState } from 'react';
import { CATEGORY_ORDER, ITEMS, ITEMS_BY_ID, ITEM_CATEGORY_LABELS, RARITY_LABELS } from '../data/items';
import { gridSellValue, gridUsedCells } from '../game/grid';
import type { GameController, TradeTarget } from '../hooks/useGameState';
import type { GridState, ItemCategory } from '../types/game';
import { ItemIcon } from './ItemIcon';
import { ItemTooltip } from './ItemTooltip';
import { RARITY_STYLES, UiIcon } from './ui';

/* ==========================================================================
   SECTOR ZERO: EXTRACTION — вкладка «Торговец»: закупка и скупка добычи
   ========================================================================== */

const CATEGORY_FILTERS: readonly { id: ItemCategory | 'all'; label: string }[] = [
  { id: 'all', label: 'Все' },
  ...CATEGORY_ORDER.map((category) => ({ id: category, label: ITEM_CATEGORY_LABELS[category] })),
];

const TARGET_LABELS: Record<TradeTarget, string> = {
  stash: 'Склад',
  backpack: 'Рюкзак',
  secure: 'Подсумок',
};

interface TraderTabProps {
  game: GameController;
}

interface TraderTooltip {
  itemId: string;
  x: number;
  y: number;
}

export function TraderTab({ game }: TraderTabProps) {
  const [category, setCategory] = useState<ItemCategory | 'all'>('all');
  const [target, setTarget] = useState<TradeTarget>('stash');
  const [tooltip, setTooltip] = useState<TraderTooltip | null>(null);

  const player = game.state.player;
  const credits = player.credits;
  const stash = player.hideout.stash;
  const backpack = player.hideout.backpack;
  const secure = player.hideout.secure;

  const SELL_GRIDS: readonly [TradeTarget, GridState][] = [
    ['stash', stash],
    ['backpack', backpack],
    ['secure', secure],
  ];

  const visibleItems = category === 'all' ? ITEMS : ITEMS.filter((item) => item.category === category);
  const tooltipDef = tooltip ? ITEMS_BY_ID[tooltip.itemId] : undefined;

  const showTooltip = (itemId: string, clientX: number, clientY: number) => {
    setTooltip((prev) =>
      prev && prev.itemId === itemId && prev.x === clientX && prev.y === clientY
        ? prev
        : { itemId, x: clientX, y: clientY },
    );
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start xl:grid-cols-[minmax(0,1fr)_360px]">
      {/* --------------------------- Витрина товаров -------------------------- */}
      <section className="min-w-0 rounded-2xl border border-edge bg-panel/80 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-white">Торговец</h2>
            <p className="text-[11px] leading-snug text-fog">
              Закупка снаряжения и скупка добычи со склада. Наведи на предмет, чтобы увидеть описание и синергии.
            </p>
          </div>
          <span
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-edge bg-panel-2 px-2.5 py-1.5 font-mono text-xs font-semibold text-acid"
            data-testid="trader-credits"
          >
            <UiIcon name="credits" className="h-4 w-4" />
            {credits.toLocaleString('ru-RU')} кр.
          </span>
        </div>

        {/* Куда складывать покупку */}
        <div className="mt-4 flex flex-wrap items-center gap-2 rounded-xl border border-edge bg-panel-2/50 px-3 py-2">
          <span className="text-[11px] uppercase tracking-wider text-fog">Покупку класть в:</span>
          <div className="inline-flex rounded-lg border border-edge bg-panel p-0.5">
            {(['stash', 'backpack', 'secure'] as const).map((option) => {
              const grid = option === 'stash' ? stash : option === 'backpack' ? backpack : secure;
              const active = target === option;
              return (
                <button
                  key={option}
                  type="button"
                  onClick={() => setTarget(option)}
                  aria-pressed={active}
                  data-buy-target={option}
                  className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                    active ? 'bg-acid text-void' : 'text-fog hover:text-white'
                  }`}
                >
                  {TARGET_LABELS[option]}{' '}
                  <span className="font-mono text-[10px] opacity-80">
                    {gridUsedCells(grid)}/{grid.width * grid.height}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Категории */}
        <div className="mt-3 flex flex-wrap gap-1.5">
          {CATEGORY_FILTERS.map((filter) => {
            const active = category === filter.id;
            const count =
              filter.id === 'all' ? ITEMS.length : ITEMS.filter((item) => item.category === filter.id).length;
            return (
              <button
                key={filter.id}
                type="button"
                onClick={() => setCategory(filter.id)}
                aria-pressed={active}
                data-category={filter.id}
                className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
                  active
                    ? 'border-acid/60 bg-acid/15 text-acid'
                    : 'border-edge bg-panel-2 text-fog hover:border-edge-2 hover:text-white'
                }`}
              >
                {filter.label} <span className="font-mono text-[10px] opacity-70">{count}</span>
              </button>
            );
          })}
        </div>

        {/* Карточки товаров */}
        <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {visibleItems.map((item) => {
            const rarity = RARITY_STYLES[item.rarity];
            const canAfford = credits >= item.buyPrice;
            const missing = item.buyPrice - credits;
            return (
              <article
                key={item.id}
                data-trader-item={item.id}
                onMouseEnter={(event) => showTooltip(item.id, event.clientX, event.clientY)}
                onMouseMove={(event) => showTooltip(item.id, event.clientX, event.clientY)}
                onMouseLeave={() => setTooltip(null)}
                className="flex flex-col rounded-xl border border-edge bg-panel-2/40 p-3 transition-colors hover:border-edge-2"
              >
                <div className="flex items-start gap-2.5">
                  <span
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border ${rarity.border} ${rarity.bg} ${rarity.text}`}
                  >
                    <ItemIcon item={item} className="h-6 w-6" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className={`truncate text-sm font-semibold leading-snug ${rarity.text}`} title={item.name}>
                      {item.name}
                    </p>
                    <p className="mt-0.5 font-mono text-[10px] uppercase tracking-wider text-fog">
                      {item.size[0]}×{item.size[1]} · {RARITY_LABELS[item.rarity]}
                    </p>
                  </div>
                </div>

                <p className="mt-2 line-clamp-2 min-h-[2.4em] text-[11px] leading-snug text-fog">{item.description}</p>

                <div className="mt-auto flex items-center justify-between gap-2 pt-3">
                  <span className="font-mono text-sm font-semibold text-acid">
                    {item.buyPrice.toLocaleString('ru-RU')} <span className="text-[10px] font-normal text-fog">кр.</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => game.buyItem(item.id, target)}
                    disabled={!canAfford}
                    data-buy-item={item.id}
                    title={canAfford ? `Купить в: ${TARGET_LABELS[target].toLowerCase()}` : `Не хватает ${missing.toLocaleString('ru-RU')} кр.`}
                    className={`shrink-0 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                      canAfford
                        ? 'border-acid/60 bg-acid/15 text-acid hover:bg-acid/25'
                        : 'cursor-not-allowed border-edge bg-panel-2 text-fog opacity-60'
                    }`}
                  >
                    Купить
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* --------------------------- Продажа из всех сеток ---------------------- */}
      <aside className="flex min-w-0 flex-col rounded-2xl border border-edge bg-panel/80 p-4 lg:sticky lg:top-20">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-white">Продажа добычи</h3>
            <p className="mt-0.5 text-[11px] leading-snug text-fog">
              Продавай ненужное со склада, из рюкзака и подсумка в один клик.
            </p>
          </div>
          <span className="shrink-0 rounded-full border border-edge bg-panel-2 px-2 py-0.5 font-mono text-[10px] text-fog">
            {stash.items.length + backpack.items.length + secure.items.length} предм.
          </span>
        </div>

        <div className="mt-3 space-y-4">
          {SELL_GRIDS.map(([kind, grid]) => {
              const label = TARGET_LABELS[kind];
              const totalValue = gridSellValue(grid);
              if (grid.items.length === 0) {
                return (
                  <div
                    key={kind}
                    className="mt-4 rounded-xl border border-dashed border-edge bg-panel-2/40 px-3 py-4 text-center text-xs leading-relaxed text-fog"
                  >
                    {label} пуст — продавать нечего.
                  </div>
                );
              }
              return (
                <div key={kind} className="space-y-2">
                  <div className="flex items-center justify-between gap-2 border-b border-edge pb-1">
                    <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-fog">
                      {label}
                    </span>
                    <span className="font-mono text-acid">{totalValue.toLocaleString('ru-RU')} кр.</span>
                  </div>
                  <ul className="mt-1 space-y-1 overflow-y-auto pr-1 max-h-[300px]">
                    {grid.items.map((instance) => {
                      const def = ITEMS_BY_ID[instance.itemId];
                      if (!def) return null;
                      const rarity = RARITY_STYLES[def.rarity];
                      return (
                        <li
                          key={instance.instanceId}
                          data-sell-row={def.id}
                          onMouseEnter={(event) => showTooltip(def.id, event.clientX, event.clientY)}
                          onMouseMove={(event) => showTooltip(def.id, event.clientX, event.clientY)}
                          onMouseLeave={() => setTooltip(null)}
                          className="flex items-center gap-2 rounded-lg border border-edge bg-panel-2/50 px-2 py-1.5"
                        >
                          <span
                            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-md border ${rarity.border} ${rarity.bg} ${rarity.text}`}
                          >
                            <ItemIcon item={def} className="h-5 w-5" />
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className={`truncate text-xs font-medium ${rarity.text}`} title={def.name}>
                              {def.name}
                            </p>
                            <p className="font-mono text-[10px] uppercase tracking-wider text-fog">
                              {def.size[0]}×{def.size[1]} · {RARITY_LABELS[def.rarity]}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setTooltip(null);
                              game.sellItem(instance.instanceId);
                            }}
                            data-sell-item={instance.instanceId}
                            title={`Продать за ${def.sellPrice.toLocaleString('ru-RU')} кр.`}
                            className="shrink-0 rounded-md border border-acid/50 bg-acid/10 px-2 py-1 font-mono text-[11px] font-semibold text-acid transition-colors hover:bg-acid/25"
                          >
                            +{def.sellPrice.toLocaleString('ru-RU')}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            },
          )}
        </div>
      </aside>

      {tooltip && tooltipDef && (
        <ItemTooltip
          def={tooltipDef}
          x={tooltip.x}
          y={tooltip.y}
          note="ЛКМ по кнопке «Купить» — покупка в выбранную сетку"
        />
      )}
    </div>
  );
}
