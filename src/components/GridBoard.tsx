import type { CSSProperties, DragEvent } from 'react';
import { ITEMS_BY_ID } from '../data/items';
import { getItemSize } from '../game/grid';
import { findSynergyPairs } from '../game/loadout';
import type { GridKind, GridState } from '../types/game';
import { ItemIcon } from './ItemIcon';
import { RARITY_STYLES } from './ui';

export interface GridPreview {
  x: number;
  y: number;
  w: number;
  h: number;
  valid: boolean;
}

interface GridBoardProps {
  grid: GridState;
  gridKind: GridKind;
  selectedId?: string | null;
  draggingId?: string | null;
  preview?: GridPreview | null;
  showSynergies?: boolean;
  interactive?: boolean;
  ariaLabel?: string;
  onCellClick?: (x: number, y: number) => void;
  onCellHover?: (x: number, y: number) => void;
  onGridLeave?: () => void;
  onCellDragOver?: (x: number, y: number) => void;
  onCellDrop?: (x: number, y: number) => void;
  onItemClick?: (instanceId: string) => void;
  onItemHover?: (instanceId: string, clientX: number, clientY: number) => void;
  onItemLeave?: () => void;
  onItemDragStart?: (instanceId: string, grabX: number, grabY: number, event: DragEvent<HTMLDivElement>) => void;
  onItemDragEnd?: () => void;
}

interface ConnectorLine {
  key: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

/** Сетка предметов (склад / рюкзак / подсумок) с drag-and-drop, кликом и синергиями. */
export function GridBoard({
  grid,
  gridKind,
  selectedId = null,
  draggingId = null,
  preview = null,
  showSynergies = false,
  interactive = true,
  ariaLabel,
  onCellClick,
  onCellHover,
  onGridLeave,
  onCellDragOver,
  onCellDrop,
  onItemClick,
  onItemHover,
  onItemLeave,
  onItemDragStart,
  onItemDragEnd,
}: GridBoardProps) {
  const { width: cols, height: rows } = grid;
  const styleVars = {
    '--grid-cols': cols,
    '--grid-rows': rows,
  } as CSSProperties;

  const cells: { x: number; y: number }[] = [];
  for (let y = 0; y < rows; y += 1) {
    for (let x = 0; x < cols; x += 1) cells.push({ x, y });
  }

  const connectorLines: ConnectorLine[] = [];
  if (showSynergies) {
    const pairs = findSynergyPairs(grid);
    for (const pair of pairs) {
      const a = grid.items.find((item) => item.instanceId === pair.aInstanceId);
      const b = grid.items.find((item) => item.instanceId === pair.bInstanceId);
      if (!a || !b) continue;
      const defA = ITEMS_BY_ID[a.itemId];
      const defB = ITEMS_BY_ID[b.itemId];
      if (!defA || !defB) continue;
      const [aw, ah] = getItemSize(defA, a.rotated);
      const [bw, bh] = getItemSize(defB, b.rotated);
      connectorLines.push({
        key: `${pair.synergyId}:${pair.aInstanceId}:${pair.bInstanceId}`,
        x1: a.x + aw / 2,
        y1: a.y + ah / 2,
        x2: b.x + bw / 2,
        y2: b.y + bh / 2,
      });
    }
  }

  /* Ячейку под курсором вычисляем по координатам корня: так drop работает
     и поверх занятых предметами клеток (события всплывают от них к корню). */
  const cellFromDragEvent = (event: DragEvent<HTMLDivElement>): { x: number; y: number } | null => {
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const rawX = Math.floor(((event.clientX - rect.left) / rect.width) * cols);
    const rawY = Math.floor(((event.clientY - rect.top) / rect.height) * rows);
    return {
      x: Math.max(0, Math.min(cols - 1, rawX)),
      y: Math.max(0, Math.min(rows - 1, rawY)),
    };
  };

  const handleDragStart = (event: DragEvent<HTMLDivElement>, instanceId: string) => {
    if (!interactive) {
      event.preventDefault();
      return;
    }
    const def = ITEMS_BY_ID[grid.items.find((item) => item.instanceId === instanceId)?.itemId ?? ''];
    if (!def || !onItemDragStart) {
      event.preventDefault();
      return;
    }
    const instance = grid.items.find((item) => item.instanceId === instanceId);
    const [w, h] = getItemSize(def, instance?.rotated ?? false);
    const rect = event.currentTarget.getBoundingClientRect();
    const relX = rect.width > 0 ? (event.clientX - rect.left) / rect.width : 0;
    const relY = rect.height > 0 ? (event.clientY - rect.top) / rect.height : 0;
    const grabX = Math.max(0, Math.min(w - 1, Math.floor(relX * w)));
    const grabY = Math.max(0, Math.min(h - 1, Math.floor(relY * h)));
    event.dataTransfer.effectAllowed = 'move';
    try {
      event.dataTransfer.setData('text/plain', instanceId);
    } catch {
      /* некоторые окружения запрещают setData — не критично */
    }
    onItemDragStart(instanceId, grabX, grabY, event);
  };

  return (
    <div
      className={`grid-board relative select-none overflow-hidden rounded-xl border border-edge-2 bg-[#070d12] shadow-inner shadow-black/50 ${
        interactive ? '' : 'opacity-90'
      }`}
      style={styleVars}
      data-grid-board={gridKind}
      data-cols={cols}
      data-rows={rows}
      aria-label={ariaLabel}
      onMouseLeave={onGridLeave}
      onDragOver={(event) => {
        if (!interactive) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
        const cell = cellFromDragEvent(event);
        if (cell) onCellDragOver?.(cell.x, cell.y);
      }}
      onDragLeave={(event) => {
        const rect = event.currentTarget.getBoundingClientRect();
        const { clientX, clientY } = event;
        if (clientX <= rect.left || clientX >= rect.right || clientY <= rect.top || clientY >= rect.bottom) {
          onGridLeave?.();
        }
      }}
      onDrop={(event) => {
        if (!interactive) return;
        event.preventDefault();
        const cell = cellFromDragEvent(event);
        if (cell) onCellDrop?.(cell.x, cell.y);
      }}
    >
      {/* Слой ячеек */}
      <div
        className="absolute inset-0 z-0 grid"
        style={{
          gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
          gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))`,
        }}
      >
        {cells.map((cell) => (
          <button
            key={`${cell.x},${cell.y}`}
            type="button"
            tabIndex={-1}
            data-grid-cell={`${gridKind}:${cell.x}:${cell.y}`}
            aria-label={`${ariaLabel ?? 'Сетка'}: ячейка ${cell.x + 1}, ${cell.y + 1}`}
            className="group relative border border-edge/70 bg-[#0a1118] transition-colors hover:bg-panel-2/80"
            onClick={() => onCellClick?.(cell.x, cell.y)}
            onMouseEnter={() => onCellHover?.(cell.x, cell.y)}
          />
        ))}
      </div>

      {/* Предпросмотр размещения */}
      {preview && (
        <div
          className={`pointer-events-none absolute z-10 rounded-md border-2 transition-colors duration-75 ${
            preview.valid
              ? 'border-signal bg-signal/25 shadow-[0_0_16px_rgba(61,220,151,0.35)]'
              : 'border-danger bg-danger/25 shadow-[0_0_16px_rgba(251,107,122,0.3)]'
          }`}
          data-testid="grid-preview"
          data-valid={preview.valid ? '1' : '0'}
          style={{
            left: `${(preview.x / cols) * 100}%`,
            top: `${(preview.y / rows) * 100}%`,
            width: `${(preview.w / cols) * 100}%`,
            height: `${(preview.h / rows) * 100}%`,
          }}
        />
      )}

      {/* Предметы */}
      {grid.items.map((instance) => {
        const def = ITEMS_BY_ID[instance.itemId];
        if (!def) return null;
        const [w, h] = getItemSize(def, instance.rotated);
        const rarity = RARITY_STYLES[def.rarity];
        const isSelected = selectedId === instance.instanceId;
        const isDragging = draggingId === instance.instanceId;
        const showLabel = w * h >= 2;
        const bigIcon = w * h >= 4;
        return (
          <div
            key={instance.instanceId}
            role="button"
            tabIndex={interactive ? 0 : -1}
            draggable={interactive}
            data-grid-item={`${gridKind}:${instance.instanceId}`}
            data-item-id={def.id}
            data-rotated={instance.rotated ? '1' : '0'}
            aria-label={`${def.name} (${w}×${h})${isSelected ? ', выбран' : ''}`}
            aria-pressed={isSelected}
            className={`absolute z-20 outline-none transition-opacity ${isDragging ? 'opacity-40' : 'opacity-100'} ${
              interactive ? 'cursor-grab active:cursor-grabbing' : ''
            }`}
            style={{
              left: `${(instance.x / cols) * 100}%`,
              top: `${(instance.y / rows) * 100}%`,
              width: `${(w / cols) * 100}%`,
              height: `${(h / rows) * 100}%`,
            }}
            onClick={(event) => {
              event.stopPropagation();
              if (interactive) onItemClick?.(instance.instanceId);
            }}
            onKeyDown={(event) => {
              if (!interactive) return;
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                event.stopPropagation();
                onItemClick?.(instance.instanceId);
              }
            }}
            onMouseEnter={(event) => onItemHover?.(instance.instanceId, event.clientX, event.clientY)}
            onMouseMove={(event) => onItemHover?.(instance.instanceId, event.clientX, event.clientY)}
            onMouseLeave={() => onItemLeave?.()}
            onDragStart={(event) => handleDragStart(event, instance.instanceId)}
            onDragEnd={() => onItemDragEnd?.()}
          >
            <div
              className={`absolute inset-[2px] flex flex-col items-center justify-center overflow-hidden rounded-md border ${rarity.border} ${
                rarity.bg
              } bg-panel-2/95 ${rarity.text} shadow-md shadow-black/40 transition-shadow ${
                isSelected
                  ? 'ring-2 ring-acid ring-offset-1 ring-offset-void shadow-[0_0_18px_rgba(200,247,81,0.35)]'
                  : 'hover:brightness-110'
              }`}
            >
              <ItemIcon item={def} className={bigIcon ? 'h-7 w-7 shrink-0' : 'h-5 w-5 shrink-0'} />
              {showLabel && (
                <span className="mt-0.5 line-clamp-2 max-w-full break-words px-0.5 text-center text-[8.5px] font-medium leading-[1.05] text-slate-100/90">
                  {def.name}
                </span>
              )}
            </div>
          </div>
        );
      })}

      {/* Зелёные коннекторы синергий */}
      {showSynergies && connectorLines.length > 0 && (
        <svg
          viewBox={`0 0 ${cols} ${rows}`}
          preserveAspectRatio="none"
          className="pointer-events-none absolute inset-0 z-30 h-full w-full"
          data-testid="synergy-connectors"
        >
          {connectorLines.map((line) => (
            <g key={line.key}>
              <line
                x1={line.x1}
                y1={line.y1}
                x2={line.x2}
                y2={line.y2}
                stroke="#3ddc97"
                strokeOpacity="0.35"
                strokeWidth="0.34"
                strokeLinecap="round"
              />
              <line
                x1={line.x1}
                y1={line.y1}
                x2={line.x2}
                y2={line.y2}
                stroke="#c8f751"
                strokeWidth="0.09"
                strokeLinecap="round"
                strokeDasharray="0.22 0.14"
              />
              <circle cx={line.x1} cy={line.y1} r="0.16" fill="#c8f751" stroke="#06090c" strokeWidth="0.05" />
              <circle cx={line.x2} cy={line.y2} r="0.16" fill="#c8f751" stroke="#06090c" strokeWidth="0.05" />
            </g>
          ))}
        </svg>
      )}
    </div>
  );
}
