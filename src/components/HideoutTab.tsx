import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { ITEMS_BY_ID, SYNERGIES } from '../data/items';
import { canPlace, findFreeSpot, getItemSize, gridUsedCells } from '../game/grid';
import { computeLoadout, itemStatLines, synergyBadge } from '../game/loadout';
import type { GameController } from '../hooks/useGameState';
import type { GridKind, GridState } from '../types/game';
import { sound } from '../utils/sound';
import { GridBoard, type GridPreview } from './GridBoard';
import { ItemIcon } from './ItemIcon';
import { ItemTooltip } from './ItemTooltip';
import { Kv, RARITY_STYLES, UiIcon } from './ui';

/* ==========================================================================
   SECTOR ZERO: EXTRACTION — вкладка «Убежище»: склад, рюкзак, подсумок
   ========================================================================== */

const GRID_LABELS: Record<GridKind, string> = {
  stash: 'Склад',
  backpack: 'Рюкзак',
  secure: 'Подсумок',
};

const ALL_KINDS: readonly GridKind[] = ['stash', 'backpack', 'secure'];

const BTN_SECONDARY =
  'inline-flex items-center justify-center gap-1.5 rounded-lg border border-edge bg-panel-2 px-2.5 py-1.5 text-[11px] font-medium text-fog-2 transition-colors hover:border-acid/50 hover:text-white disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-edge disabled:hover:text-fog-2';

interface HideoutTabProps {
  game: GameController;
}

interface SelectedItem {
  grid: GridKind;
  instanceId: string;
}

interface HoverCell {
  grid: GridKind;
  x: number;
  y: number;
}

interface DragState {
  from: GridKind;
  instanceId: string;
  itemId: string;
  grabX: number;
  grabY: number;
  rotated: boolean;
  w: number;
  h: number;
}

interface TooltipState {
  itemId: string;
  x: number;
  y: number;
  rotated: boolean;
  note?: string;
}

interface Anchor {
  x: number;
  y: number;
}

/**
 * Ищет допустимую позицию для клика по ячейке: предмет можно «подцепить»
 * за любую его часть, поэтому перебираем якоря рядом с кликом по возрастанию смещения.
 */
function findClickAnchor(
  grid: GridState,
  itemId: string,
  rotated: boolean,
  cellX: number,
  cellY: number,
  ignoreInstanceId?: string,
): Anchor | null {
  const def = ITEMS_BY_ID[itemId];
  if (!def) return null;
  const [w, h] = getItemSize(def, rotated);
  const candidates: { x: number; y: number; dist: number }[] = [];
  for (let dx = 0; dx < w; dx += 1) {
    for (let dy = 0; dy < h; dy += 1) {
      candidates.push({ x: cellX - dx, y: cellY - dy, dist: dx + dy });
    }
  }
  candidates.sort((a, b) => a.dist - b.dist);
  for (const candidate of candidates) {
    if (canPlace(grid, itemId, candidate.x, candidate.y, rotated, ignoreInstanceId)) {
      return { x: candidate.x, y: candidate.y };
    }
  }
  return null;
}

function Panel({
  title,
  subtitle,
  subtitleClassName = '',
  right,
  children,
  className = '',
}: {
  title: string;
  subtitle?: string;
  subtitleClassName?: string;
  right?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`rounded-2xl border border-edge bg-panel/80 p-3.5 ${className}`}>
      <div className="mb-3 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-100">{title}</h3>
          {subtitle && (
            <p className={`mt-0.5 text-[11px] leading-snug text-fog ${subtitleClassName}`}>{subtitle}</p>
          )}
        </div>
        {right}
      </div>
      {children}
    </section>
  );
}

export function HideoutTab({ game }: HideoutTabProps) {
  const hideout = game.state.player.hideout;
  const grids = useMemo<Record<GridKind, GridState>>(
    () => ({ stash: hideout.stash, backpack: hideout.backpack, secure: hideout.secure }),
    [hideout],
  );
  const loadout = useMemo(() => computeLoadout(hideout.backpack), [hideout.backpack]);

  const [selected, setSelected] = useState<SelectedItem | null>(null);
  const [hover, setHover] = useState<HoverCell | null>(null);
  const [drag, setDrag] = useState<DragState | null>(null);
  const [tooltip, setTooltip] = useState<TooltipState | null>(null);

  /* Если выбранный предмет исчез из сетки (продажа, перенос и т.п.) — снимаем выбор. */
  useEffect(() => {
    if (!selected) return;
    const grid = grids[selected.grid];
    if (!grid.items.some((item) => item.instanceId === selected.instanceId)) setSelected(null);
  }, [grids, selected]);

  const selectedInstance = selected
    ? grids[selected.grid].items.find((item) => item.instanceId === selected.instanceId) ?? null
    : null;
  const selectedDef = selectedInstance ? ITEMS_BY_ID[selectedInstance.itemId] ?? null : null;
  const selectedRarity = selectedDef ? RARITY_STYLES[selectedDef.rarity] : null;
  const [selW, selH] =
    selectedInstance && selectedDef ? getItemSize(selectedDef, selectedInstance.rotated) : [0, 0];
  const selectedStatLines = selectedDef ? itemStatLines(selectedDef) : [];

  /* ---------------------------- Поворот предмета --------------------------- */

  const tryRotate = (kind: GridKind, instanceId: string) => {
    const grid = grids[kind];
    const instance = grid.items.find((item) => item.instanceId === instanceId);
    const def = instance ? ITEMS_BY_ID[instance.itemId] : undefined;
    if (!instance || !def) return;
    if (def.size[0] === def.size[1]) return;
    const desired = !instance.rotated;

    if (canPlace(grid, def.id, instance.x, instance.y, desired, instanceId)) {
      game.rotateHideoutItem(kind, instanceId);
      return;
    }

    // Поворот не влез на прежнее место — ищем ближайшую свободную позицию.
    let best: Anchor | null = null;
    let bestDist = Number.POSITIVE_INFINITY;
    for (let y = 0; y < grid.height; y += 1) {
      for (let x = 0; x < grid.width; x += 1) {
        if (!canPlace(grid, def.id, x, y, desired, instanceId)) continue;
        const dist = Math.abs(x - instance.x) + Math.abs(y - instance.y);
        if (dist < bestDist) {
          bestDist = dist;
          best = { x, y };
        }
      }
    }
    if (best) {
      const ok = game.moveHideoutItem(kind, instanceId, kind, best.x, best.y, desired);
      if (ok) setSelected({ grid: kind, instanceId });
      return;
    }
    sound.play('error');
    game.notify(`Повёрнутый предмет «${def.name}» не помещается в сетке — освободи место.`, 'error');
  };

  /* ------------------------------ Клавиша R ------------------------------- */

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const key = event.key.toLowerCase();
      if (key !== 'r' && key !== 'к') return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (drag) {
        const def = ITEMS_BY_ID[drag.itemId];
        if (!def || def.size[0] === def.size[1]) return;
        event.preventDefault();
        const rotated = !drag.rotated;
        const [w, h] = getItemSize(def, rotated);
        setDrag({ ...drag, rotated, w, h });
        sound.play('rotate');
        return;
      }
      if (selected) {
        const instance = grids[selected.grid].items.find((item) => item.instanceId === selected.instanceId);
        const def = instance ? ITEMS_BY_ID[instance.itemId] : undefined;
        if (!instance || !def || def.size[0] === def.size[1]) return;
        event.preventDefault();
        tryRotate(selected.grid, selected.instanceId);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  /* --------------------------- Клик и перетаскивание ------------------------ */

  const handleCellHover = (kind: GridKind, x: number, y: number) => {
    setHover((prev) => (prev && prev.grid === kind && prev.x === x && prev.y === y ? prev : { grid: kind, x, y }));
  };

  const handleGridLeave = () => {
    setHover((prev) => (prev === null ? prev : null));
  };

  const handleItemClick = (kind: GridKind, instanceId: string) => {
    if (drag) return;
    setHover(null);
    setSelected((current) =>
      current && current.grid === kind && current.instanceId === instanceId ? null : { grid: kind, instanceId },
    );
  };

  const handleCellClick = (kind: GridKind, cellX: number, cellY: number) => {
    if (drag || !selected) return;
    const sourceGrid = grids[selected.grid];
    const instance = sourceGrid.items.find((item) => item.instanceId === selected.instanceId);
    const def = instance ? ITEMS_BY_ID[instance.itemId] : undefined;
    if (!instance || !def) {
      setSelected(null);
      return;
    }
    const targetGrid = grids[kind];
    const ignoreId = selected.grid === kind ? selected.instanceId : undefined;
    const anchor = findClickAnchor(targetGrid, def.id, instance.rotated, cellX, cellY, ignoreId);
    if (!anchor) {
      sound.play('error');
      game.notify(`«${def.name}» сюда не помещается — выбери другое место или поверни (R).`, 'error');
      return;
    }
    const ok = game.moveHideoutItem(selected.grid, selected.instanceId, kind, anchor.x, anchor.y, instance.rotated);
    if (ok) setSelected({ grid: kind, instanceId: selected.instanceId });
  };

  const handleItemHover = (kind: GridKind, instanceId: string, clientX: number, clientY: number) => {
    if (drag) return;
    const instance = grids[kind].items.find((item) => item.instanceId === instanceId);
    const def = instance ? ITEMS_BY_ID[instance.itemId] : undefined;
    if (!instance || !def) return;
    setHover((prev) => (prev === null ? prev : null));
    setTooltip({
      itemId: def.id,
      x: clientX,
      y: clientY,
      rotated: instance.rotated,
      note:
        def.size[0] !== def.size[1]
          ? 'Клик — выбрать · Перетащи мышью · R — повернуть'
          : 'Клик — выбрать · Перетащи мышью',
    });
  };

  const handleDragStart = (kind: GridKind, instanceId: string, grabX: number, grabY: number) => {
    const instance = grids[kind].items.find((item) => item.instanceId === instanceId);
    const def = instance ? ITEMS_BY_ID[instance.itemId] : undefined;
    if (!instance || !def) return;
    const [w, h] = getItemSize(def, instance.rotated);
    setDrag({ from: kind, instanceId, itemId: def.id, grabX, grabY, rotated: instance.rotated, w, h });
    setSelected({ grid: kind, instanceId });
    setTooltip(null);
    setHover(null);
  };

  const handleDragOver = (kind: GridKind, x: number, y: number) => {
    if (!drag) return;
    setHover((prev) => (prev && prev.grid === kind && prev.x === x && prev.y === y ? prev : { grid: kind, x, y }));
  };

  const handleDragEnd = () => {
    setDrag(null);
    setHover(null);
  };

  const handleDrop = (kind: GridKind, cellX: number, cellY: number) => {
    if (!drag) return;
    const x = cellX - drag.grabX;
    const y = cellY - drag.grabY;
    const ok = game.moveHideoutItem(drag.from, drag.instanceId, kind, x, y, drag.rotated);
    if (ok) setSelected({ grid: kind, instanceId: drag.instanceId });
    setDrag(null);
    setHover(null);
  };

  const quickMove = (target: GridKind) => {
    if (!selected || !selectedInstance || !selectedDef) return;
    if (target === selected.grid) return;
    const targetGrid = grids[target];
    const orientations: readonly boolean[] =
      selectedDef.size[0] === selectedDef.size[1] ? [selectedInstance.rotated] : [selectedInstance.rotated, !selectedInstance.rotated];
    for (const rotated of orientations) {
      const spot = findFreeSpot(targetGrid, selectedDef.id, rotated);
      if (!spot) continue;
      const ok = game.moveHideoutItem(selected.grid, selected.instanceId, target, spot.x, spot.y, rotated);
      if (ok) {
        setSelected({ grid: target, instanceId: selected.instanceId });
        setHover(null);
        setTooltip(null);
      }
      return;
    }
    sound.play('error');
    game.notify(`${GRID_LABELS[target]}: нет свободного места для «${selectedDef.name}».`, 'error');
  };

  const previewFor = (kind: GridKind): GridPreview | null => {
    if (!hover || hover.grid !== kind) return null;
    const grid = grids[kind];
    if (drag) {
      const x = hover.x - drag.grabX;
      const y = hover.y - drag.grabY;
      return {
        x,
        y,
        w: drag.w,
        h: drag.h,
        valid: canPlace(grid, drag.itemId, x, y, drag.rotated, drag.from === kind ? drag.instanceId : undefined),
      };
    }
    if (selected && selectedInstance && selectedDef) {
      const [w, h] = getItemSize(selectedDef, selectedInstance.rotated);
      const ignoreId = selected.grid === kind ? selected.instanceId : undefined;
      const anchor = findClickAnchor(grid, selectedDef.id, selectedInstance.rotated, hover.x, hover.y, ignoreId);
      if (anchor) return { x: anchor.x, y: anchor.y, w, h, valid: true };
      return { x: hover.x, y: hover.y, w, h, valid: false };
    }
    return null;
  };

  const boardProps = (kind: GridKind) => ({
    grid: grids[kind],
    gridKind: kind,
    selectedId: selected?.grid === kind ? selected.instanceId : null,
    draggingId: drag?.from === kind ? drag.instanceId : null,
    preview: previewFor(kind),
    interactive: true,
    ariaLabel: `${GRID_LABELS[kind]} ${grids[kind].width}×${grids[kind].height}`,
    onCellClick: (x: number, y: number) => handleCellClick(kind, x, y),
    onCellHover: (x: number, y: number) => handleCellHover(kind, x, y),
    onGridLeave: handleGridLeave,
    onCellDragOver: (x: number, y: number) => handleDragOver(kind, x, y),
    onCellDrop: (x: number, y: number) => handleDrop(kind, x, y),
    onItemClick: (instanceId: string) => handleItemClick(kind, instanceId),
    onItemHover: (instanceId: string, clientX: number, clientY: number) =>
      handleItemHover(kind, instanceId, clientX, clientY),
    onItemLeave: () => setTooltip((prev) => (prev === null ? prev : null)),
    onItemDragStart: (instanceId: string, grabX: number, grabY: number) =>
      handleDragStart(kind, instanceId, grabX, grabY),
    onItemDragEnd: handleDragEnd,
  });

  const stashCells = grids.stash.width * grids.stash.height;
  const backpackCells = grids.backpack.width * grids.backpack.height;
  const secureCells = grids.secure.width * grids.secure.height;
  const tooltipDef = tooltip ? ITEMS_BY_ID[tooltip.itemId] : undefined;

  return (
    <div className="flex flex-wrap items-start justify-center gap-4">
      {/* ------------------------------- Склад ------------------------------- */}
      <Panel
        title={`Склад ${grids.stash.width}×${grids.stash.height}`}
        subtitle="Отсюда снаряжение уходит в рюкзак и продаётся торговцу"
        subtitleClassName="max-w-[228px]"
        right={
          <span className="shrink-0 rounded-full border border-edge bg-panel-2 px-2 py-0.5 font-mono text-[10px] text-fog">
            {gridUsedCells(grids.stash)}/{stashCells}
          </span>
        }
      >
        <GridBoard {...boardProps('stash')} showSynergies={false} />
      </Panel>

      {/* -------------------------- Рюкзак и подсумок ------------------------ */}
      <div className="flex flex-col gap-4">
        <Panel
          title={`Рюкзак ${grids.backpack.width}×${grids.backpack.height}`}
          subtitle="Берётся в рейд; синергии считаются по этой сетке"
          subtitleClassName="max-w-[190px]"
          right={
            <span className="shrink-0 rounded-full border border-edge bg-panel-2 px-2 py-0.5 font-mono text-[10px] text-fog">
              {gridUsedCells(grids.backpack)}/{backpackCells}
            </span>
          }
        >
          <GridBoard {...boardProps('backpack')} showSynergies />
        </Panel>

        <Panel
          title={`Подсумок ${grids.secure.width}×${grids.secure.height}`}
          subtitle="Защищённый контейнер: не теряется при гибели в рейде"
          subtitleClassName="max-w-[190px]"
          right={
            <span className="shrink-0 rounded-full border border-edge bg-panel-2 px-2 py-0.5 font-mono text-[10px] text-fog">
              {gridUsedCells(grids.secure)}/{secureCells}
            </span>
          }
        >
          <div className="flex justify-center">
            <GridBoard {...boardProps('secure')} showSynergies={false} />
          </div>
        </Panel>
      </div>

      {/* ---------------------------- Правая колонка ------------------------- */}
      <div className="flex min-w-[280px] max-w-[460px] flex-1 basis-[300px] flex-col gap-4">
        {/* Боевая готовность */}
        <Panel
          title="Боевая готовность"
          subtitle="Считается по рюкзаку перед выходом в рейд"
          right={
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={game.autoEquip}
                data-testid="auto-equip"
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-acid/50 bg-acid/10 px-2.5 py-1.5 text-[11px] font-semibold text-acid transition-colors hover:bg-acid/20"
              >
                <UiIcon name="spark" className="h-3.5 w-3.5" />
                Собрать рюкзак
              </button>
              <button
                type="button"
                onClick={game.unloadBackpackToStash}
                data-testid="unload-backpack"
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-edge bg-panel-2 px-2.5 py-1.5 text-[11px] font-medium text-fog-2 transition-colors hover:border-acid/50 hover:text-white"
              >
                <UiIcon name="box" className="h-3.5 w-3.5" />
                Разгрузить на склад
              </button>
            </div>
          }
        >
          <div className="space-y-2">
            <Kv
              label="Боевая мощь"
              value={loadout.hasWeapon ? loadout.weaponPower : '—'}
              accent={loadout.hasWeapon ? 'text-acid' : 'text-danger'}
            />
            <p className="-mt-1 text-right font-mono text-[10px] text-fog">
              Учитываются до 2 основных стволов и 1 пистолет/шокер (остальное — трофеи)
            </p>
            {(loadout.modBonus > 0 || loadout.combatPowerPercent > 0) && (
              <p className="-mt-1 text-right font-mono text-[10px] text-fog">
                база {loadout.baseWeaponPower}
                {loadout.modBonus > 0 ? ` + моды ${loadout.modBonus}` : ''}
                {loadout.combatPowerPercent > 0 ? ` · синергия +${loadout.combatPowerPercent}%` : ''}
              </p>
            )}
            <Kv label="Щит" value={loadout.maxShield} accent="text-sky" />
            {loadout.synergyShield > 0 && (
              <p className="-mt-1 text-right font-mono text-[10px] text-fog">
                броня {loadout.baseShield} + синергия {loadout.synergyShield}
              </p>
            )}
            <Kv
              label="Эффективность лечения"
              value={loadout.healingPercent > 0 ? `+${loadout.healingPercent}%` : '0%'}
              accent={loadout.healingPercent > 0 ? 'text-signal' : 'text-fog'}
            />
            <Kv
              label="Шанс редкой добычи"
              value={`+${loadout.rareLootPercent}%`}
              accent={loadout.rareLootPercent > 0 ? 'text-amber' : 'text-fog'}
            />
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-edge pt-2">
              <span className="text-[11px] uppercase tracking-wider text-fog">Заполнено</span>
              <span className="font-mono text-[11px] text-fog-2">
                рюкзак {gridUsedCells(grids.backpack)}/{backpackCells} · подсумок {gridUsedCells(grids.secure)}/
                {secureCells}
              </span>
            </div>
          </div>

          {!loadout.hasWeapon && (
            <p className="mt-3 flex items-start gap-2 rounded-lg border border-amber/40 bg-amber/10 px-2.5 py-2 text-[11px] leading-snug text-amber">
              <UiIcon name="warn" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              В рюкзаке нет оружия — в бою придётся несладко. Купи оружие у торговца или нажми «Собрать рюкзак».
            </p>
          )}
        </Panel>

        {/* Синергии */}
        <Panel
          title="Синергии рюкзака"
          subtitle="Пары работают, только если предметы стоят в соседних клетках"
          right={
            <span
              className={`shrink-0 rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold ${
                loadout.activeSynergies.length > 0 ? 'bg-signal/15 text-signal' : 'bg-edge text-fog'
              }`}
            >
              {loadout.activeSynergies.length}/4
            </span>
          }
        >
          <div className="space-y-2">
            {SYNERGIES.map((synergy) => {
              const active = loadout.activeSynergies.includes(synergy.id);
              return (
                <div
                  key={synergy.id}
                  className={`rounded-lg border px-2.5 py-2 transition-colors ${
                    active ? 'border-signal/50 bg-signal/10' : 'border-edge bg-panel-2/50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className={`flex items-center gap-1.5 text-xs font-semibold ${active ? 'text-signal' : 'text-fog-2'}`}>
                      {active ? <UiIcon name="check" className="h-3.5 w-3.5" /> : null}
                      {synergy.name}
                    </p>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 font-mono text-[10px] ${
                        active ? 'bg-signal/15 text-signal' : 'bg-edge text-fog'
                      }`}
                    >
                      {synergyBadge(synergy)}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] leading-snug text-fog">{synergy.description}</p>
                </div>
              );
            })}
          </div>
        </Panel>

        {/* Выбранный предмет */}
        <Panel
          title="Выбранный предмет"
          subtitle={selectedInstance ? 'Клик по ячейке перенесёт предмет' : 'Клик по предмету — выбрать'}
        >
          {selected && selectedInstance && selectedDef && selectedRarity ? (
            <div className="space-y-3">
              <div className="flex items-start gap-2.5">
                <span
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border ${selectedRarity.border} ${selectedRarity.bg} ${selectedRarity.text}`}
                >
                  <ItemIcon item={selectedDef} className="h-6 w-6" />
                </span>
                <div className="min-w-0">
                  <p className={`text-sm font-semibold leading-snug ${selectedRarity.text}`}>{selectedDef.name}</p>
                  <p className="mt-0.5 font-mono text-[10px] uppercase tracking-wider text-fog">
                    {GRID_LABELS[selected.grid]} · {selW}×{selH}
                    {selectedInstance.rotated && selectedDef.size[0] !== selectedDef.size[1] ? ' · повёрнут' : ''} ·{' '}
                    {selectedDef.sellPrice.toLocaleString('ru-RU')} кр.
                  </p>
                </div>
              </div>

              {selectedStatLines.length > 0 && (
                <ul className="space-y-1">
                  {selectedStatLines.map((line) => (
                    <li key={line} className="flex items-center gap-2 text-xs text-slate-100">
                      <span className="h-1 w-1 shrink-0 rounded-full bg-acid" aria-hidden="true" />
                      {line}
                    </li>
                  ))}
                </ul>
              )}

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => tryRotate(selected.grid, selected.instanceId)}
                  disabled={selectedDef.size[0] === selectedDef.size[1]}
                  data-testid="rotate-selected"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-acid/50 bg-acid/10 px-2.5 py-1.5 text-[11px] font-semibold text-acid transition-colors hover:bg-acid/20 disabled:cursor-not-allowed disabled:border-edge disabled:bg-panel-2 disabled:text-fog"
                >
                  <UiIcon name="rotate" className="h-3.5 w-3.5" />
                  Повернуть (R)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelected(null);
                    setHover(null);
                  }}
                  className={BTN_SECONDARY}
                >
                  Снять выбор
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2">
                {ALL_KINDS.filter((kind) => kind !== selected.grid).map((kind) => (
                  <button
                    key={kind}
                    type="button"
                    onClick={() => quickMove(kind)}
                    data-quick-move={kind}
                    className="rounded-lg border border-edge bg-panel-2 px-2.5 py-2 text-[11px] font-medium text-fog-2 transition-colors hover:border-sky/50 hover:text-white"
                  >
                    Перенести: {GRID_LABELS[kind]}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <p className="text-xs leading-relaxed text-fog">
              Кликни по предмету, чтобы выбрать его, а затем кликни по свободной ячейке любой сетки — предмет переедет
              туда. Предметы можно перетаскивать мышью, а клавиша{' '}
              <kbd className="rounded border border-edge bg-panel-2 px-1.5 py-0.5 font-mono text-[10px] text-acid">R</kbd>{' '}
              поворачивает выбранный предмет или предмет в руке. Зелёные линии в рюкзаке показывают активные синергии.
            </p>
          )}
        </Panel>
      </div>

      {/* ------------------------------- Тултип ------------------------------ */}
      {tooltip && tooltipDef && (
        <ItemTooltip def={tooltipDef} x={tooltip.x} y={tooltip.y} rotated={tooltip.rotated} note={tooltip.note} />
      )}
    </div>
  );
}
