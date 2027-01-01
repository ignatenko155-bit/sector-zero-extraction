import { ITEMS_BY_ID } from '../data/items';
import type { GridState, ItemDef, ItemInstance } from '../types/game';

/* ==========================================================================
   SECTOR ZERO: EXTRACTION — операции с сетками (склад, рюкзак, подсумок)
   Все функции чистые: возвращают новые объекты и не мутируют исходные сетки.
   ========================================================================== */

let instanceCounter = 0;

export function newInstanceId(): string {
  instanceCounter += 1;
  return `i_${Date.now().toString(36)}_${instanceCounter.toString(36)}`;
}

export interface CellPos {
  x: number;
  y: number;
}

export function getItemDef(itemId: string): ItemDef | undefined {
  return ITEMS_BY_ID[itemId];
}

/** Размер предмета с учётом поворота: [ширина, высота]. */
export function getItemSize(def: ItemDef, rotated: boolean): [number, number] {
  const [w, h] = def.size;
  return rotated ? [h, w] : [w, h];
}

/** Занятые предметом ячейки. */
export function getInstanceCells(instance: ItemInstance): CellPos[] {
  const def = ITEMS_BY_ID[instance.itemId];
  if (!def) return [];
  const [w, h] = getItemSize(def, instance.rotated);
  const cells: CellPos[] = [];
  for (let dy = 0; dy < h; dy += 1) {
    for (let dx = 0; dx < w; dx += 1) {
      cells.push({ x: instance.x + dx, y: instance.y + dy });
    }
  }
  return cells;
}

export function createEmptyGrid(width: number, height: number): GridState {
  return { width, height, items: [] };
}

export function cloneGrid(grid: GridState): GridState {
  return {
    width: grid.width,
    height: grid.height,
    items: grid.items.map((item) => ({ ...item })),
  };
}

/** Карта занятости сетки: ключ "x,y" → instanceId. */
export function buildOccupancy(grid: GridState, ignoreInstanceId?: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const instance of grid.items) {
    if (instance.instanceId === ignoreInstanceId) continue;
    for (const cell of getInstanceCells(instance)) {
      map.set(`${cell.x},${cell.y}`, instance.instanceId);
    }
  }
  return map;
}

/** Можно ли положить предмет itemId в точку (x, y) с поворотом rotated. */
export function canPlace(
  grid: GridState,
  itemId: string,
  x: number,
  y: number,
  rotated: boolean,
  ignoreInstanceId?: string,
): boolean {
  const def = ITEMS_BY_ID[itemId];
  if (!def) return false;
  if (!Number.isInteger(x) || !Number.isInteger(y)) return false;
  const [w, h] = getItemSize(def, rotated);
  if (x < 0 || y < 0 || x + w > grid.width || y + h > grid.height) return false;
  const occupancy = buildOccupancy(grid, ignoreInstanceId);
  for (let dy = 0; dy < h; dy += 1) {
    for (let dx = 0; dx < w; dx += 1) {
      if (occupancy.has(`${x + dx},${y + dy}`)) return false;
    }
  }
  return true;
}

export function createInstance(
  itemId: string,
  x: number,
  y: number,
  rotated = false,
  instanceId: string = newInstanceId(),
): ItemInstance {
  return { instanceId, itemId, x, y, rotated };
}

/** Добавить новый экземпляр в сетку (без проверки — вызывать после canPlace). */
export function addInstance(grid: GridState, instance: ItemInstance): GridState {
  return { ...grid, items: [...grid.items, { ...instance }] };
}

export function removeInstance(grid: GridState, instanceId: string): { grid: GridState; instance: ItemInstance | null } {
  const instance = grid.items.find((item) => item.instanceId === instanceId) ?? null;
  if (!instance) return { grid, instance: null };
  return {
    grid: { ...grid, items: grid.items.filter((item) => item.instanceId !== instanceId) },
    instance,
  };
}

export interface MoveResult {
  from: GridState;
  to: GridState;
  instance: ItemInstance;
}

/**
 * Переместить экземпляр из fromGrid в toGrid в точку (x, y).
 * fromGrid и toGrid могут быть одной и той же сеткой.
 * Возвращает null, если размещение невозможно.
 */
export function moveInstance(
  fromGrid: GridState,
  toGrid: GridState,
  instanceId: string,
  x: number,
  y: number,
  rotated?: boolean,
): MoveResult | null {
  const instance = fromGrid.items.find((item) => item.instanceId === instanceId);
  if (!instance) return null;
  const sameGrid = fromGrid === toGrid;
  const nextRotated = rotated === undefined ? instance.rotated : rotated;
  if (!canPlace(toGrid, instance.itemId, x, y, nextRotated, sameGrid ? instanceId : undefined)) return null;

  const moved: ItemInstance = { ...instance, x, y, rotated: nextRotated };
  if (sameGrid) {
    const updated: GridState = {
      ...fromGrid,
      items: fromGrid.items.map((item) => (item.instanceId === instanceId ? moved : item)),
    };
    return { from: updated, to: updated, instance: moved };
  }

  const from: GridState = {
    ...fromGrid,
    items: fromGrid.items.filter((item) => item.instanceId !== instanceId),
  };
  const to: GridState = {
    ...toGrid,
    items: [...toGrid.items.map((item) => ({ ...item })), moved],
  };
  return { from, to, instance: moved };
}

/** Первая свободная позиция для предмета (перебор по строкам). */
export function findFreeSpot(
  grid: GridState,
  itemId: string,
  rotated: boolean,
): CellPos | null {
  const def = ITEMS_BY_ID[itemId];
  if (!def) return null;
  const [w, h] = getItemSize(def, rotated);
  if (w > grid.width || h > grid.height) return null;
  const occupancy = buildOccupancy(grid);
  for (let y = 0; y <= grid.height - h; y += 1) {
    for (let x = 0; x <= grid.width - w; x += 1) {
      let fits = true;
      for (let dy = 0; dy < h && fits; dy += 1) {
        for (let dx = 0; dx < w; dx += 1) {
          if (occupancy.has(`${x + dx},${y + dy}`)) {
            fits = false;
            break;
          }
        }
      }
      if (fits) return { x, y };
    }
  }
  return null;
}

/** Автоукладка нового предмета: сначала базовая ориентация, затем повёрнутая. */
export function autoPlace(
  grid: GridState,
  itemId: string,
  instanceId: string = newInstanceId(),
): { grid: GridState; instance: ItemInstance | null } {
  const def = ITEMS_BY_ID[itemId];
  if (!def) return { grid, instance: null };
  const orientations = def.size[0] === def.size[1] ? [false] : [false, true];
  for (const rotated of orientations) {
    const spot = findFreeSpot(grid, itemId, rotated);
    if (spot) {
      const instance = createInstance(itemId, spot.x, spot.y, rotated, instanceId);
      return { grid: addInstance(grid, instance), instance };
    }
  }
  return { grid, instance: null };
}

/** Экземпляр, занимающий ячейку (x, y), если он есть. */
export function getInstanceAt(grid: GridState, x: number, y: number): ItemInstance | undefined {
  return grid.items.find((instance) => {
    const def = ITEMS_BY_ID[instance.itemId];
    if (!def) return false;
    const [w, h] = getItemSize(def, instance.rotated);
    return x >= instance.x && x < instance.x + w && y >= instance.y && y < instance.y + h;
  });
}

/** Суммарная стоимость предметов сетки по цене продажи. */
export function gridSellValue(grid: GridState): number {
  return grid.items.reduce((sum, instance) => sum + (ITEMS_BY_ID[instance.itemId]?.sellPrice ?? 0), 0);
}

/** Количество занятых ячеек. */
export function gridUsedCells(grid: GridState): number {
  return grid.items.reduce((sum, instance) => {
    const def = ITEMS_BY_ID[instance.itemId];
    if (!def) return sum;
    const [w, h] = getItemSize(def, instance.rotated);
    return sum + w * h;
  }, 0);
}
