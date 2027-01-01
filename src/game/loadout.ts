import { ITEMS_BY_ID, SYNERGIES, SYNERGIES_BY_ID } from '../data/items';
import type {
  GridState,
  ItemDef,
  ItemInstance,
  RaidModifiers,
  SynergyDef,
  SynergyMatcher,
} from '../types/game';
import { getInstanceCells } from './grid';

/* ==========================================================================
   SECTOR ZERO: EXTRACTION — синергии смежности и боевые статы рюкзака
   ========================================================================== */

export interface SynergyPair {
  synergyId: string;
  aInstanceId: string;
  bInstanceId: string;
}

export interface LoadoutStats {
  primaryWeapon: ItemInstance | null;
  /** Лучший пистолет/шокер (модель кобуры, максимум 1 в бою). */
  sidearmWeapon: ItemInstance | null;
  /** До 2 лучших основных стволов в бою. */
  mainWeapons: ItemInstance[];
  baseWeaponPower: number;
  modBonus: number;
  combatPowerPercent: number;
  /** Итоговая боевая мощь: floor((база + моды) × (1 + %/100)). */
  weaponPower: number;
  healingPercent: number;
  rareLootItemPercent: number;
  rareLootSynergyPercent: number;
  rareLootPercent: number;
  baseShield: number;
  synergyShield: number;
  maxShield: number;
  /** Уникальные ID сработавших синергий (в порядке каталога). */
  activeSynergies: string[];
  /** Все смежные пары, образующие синергию (отфильтровано под активное оружие). */
  pairs: SynergyPair[];
  /** instanceId оружия, которое учитывается в боевой мощи. */
  activeWeaponInstanceIds: string[];
  /** instanceId оружия-трофея (сверх лимита 2 основных + 1 пистолет/шокер). */
  trophyWeaponInstanceIds: string[];
  hasWeapon: boolean;
  hasMedical: boolean;
  medicalCount: number;
}

export function matcherMatches(matcher: SynergyMatcher, def: ItemDef): boolean {
  if (matcher.itemIds && matcher.itemIds.includes(def.id)) return true;
  if (matcher.categories && matcher.categories.includes(def.category)) return true;
  return false;
}

/** Проверка ортогональной смежности двух экземпляров (общая сторона клеток). */
export function instancesAdjacent(a: ItemInstance, b: ItemInstance): boolean {
  const cellsA = getInstanceCells(a);
  const cellsB = new Set(getInstanceCells(b).map((cell) => `${cell.x},${cell.y}`));
  for (const cell of cellsA) {
    if (
      cellsB.has(`${cell.x + 1},${cell.y}`) ||
      cellsB.has(`${cell.x - 1},${cell.y}`) ||
      cellsB.has(`${cell.x},${cell.y + 1}`) ||
      cellsB.has(`${cell.x},${cell.y - 1}`)
    ) {
      return true;
    }
  }
  return false;
}

/** Проверка синергии с учётом точных разрешённых пар (links), если они заданы. */
function synergyMatches(synergy: SynergyDef, defA: ItemDef, defB: ItemDef): boolean {
  if (synergy.links && synergy.links.length > 0) {
    return synergy.links.some(
      ([linkA, linkB]) =>
        (linkA === defA.id && linkB === defB.id) || (linkA === defB.id && linkB === defA.id),
    );
  }
  const forward = matcherMatches(synergy.sideA, defA) && matcherMatches(synergy.sideB, defB);
  const backward = matcherMatches(synergy.sideA, defB) && matcherMatches(synergy.sideB, defA);
  return forward || backward;
}

/** Является ли оружие пистолетом/шокером (модель кобуры, в бою максимум 1 такой ствол). */
export function isSidearmWeapon(def: ItemDef): boolean {
  return def.category === 'weapon' && def.weaponSubtype === 'sidearm';
}

/** Является ли оружие основным стволом (в бою максимум 2 таких ствола). */
export function isMainWeapon(def: ItemDef): boolean {
  return def.category === 'weapon' && def.weaponSubtype === 'main';
}

/** Найти все пары экземпляров в сетке, дающие синергию смежности. */
export function findSynergyPairs(grid: GridState): SynergyPair[] {
  const pairs: SynergyPair[] = [];
  const items = grid.items;
  for (let i = 0; i < items.length; i += 1) {
    const a = items[i];
    const defA = ITEMS_BY_ID[a.itemId];
    if (!defA) continue;
    for (let j = i + 1; j < items.length; j += 1) {
      const b = items[j];
      const defB = ITEMS_BY_ID[b.itemId];
      if (!defB) continue;
      if (!instancesAdjacent(a, b)) continue;
      for (const synergy of SYNERGIES) {
        if (synergyMatches(synergy, defA, defB)) {
          pairs.push({ synergyId: synergy.id, aInstanceId: a.instanceId, bInstanceId: b.instanceId });
        }
      }
    }
  }
  return pairs;
}

/**
 * Найти совместимый партнёр для оружия из доступных ID предметов (для автоэкипировки).
 * Для электрошокера — батарея питания, для остального оружия — патроны по точным парам синергии.
 */
export function findCompatiblePartner(weaponItemId: string, availableItemIds: readonly string[]): string | null {
  const ammoSynergy = SYNERGIES.find((synergy) => synergy.id === 'syn_ammo_weapon');
  if (!ammoSynergy?.links) return null;
  const available = new Set(availableItemIds);
  for (const [linkA, linkB] of ammoSynergy.links) {
    if (linkA === weaponItemId && available.has(linkB)) return linkB;
    if (linkB === weaponItemId && available.has(linkA)) return linkA;
  }
  return null;
}

/** Полный расчёт боевых статов по рюкзаку (или любой сетке). */
export function computeLoadout(grid: GridState): LoadoutStats {
  let modBonus = 0;
  let rareLootItemPercent = 0;
  let baseShield = 0;
  let hasMedical = false;
  let medicalCount = 0;

  const sidearms: ItemInstance[] = [];
  const mains: ItemInstance[] = [];

  for (const instance of grid.items) {
    const def = ITEMS_BY_ID[instance.itemId];
    if (!def) continue;
    if (def.category === 'weapon') {
      if (isSidearmWeapon(def)) {
        sidearms.push(instance);
      } else if (isMainWeapon(def)) {
        mains.push(instance);
      } else {
        // Оружие без подтипа считается основным (обратная совместимость).
        mains.push(instance);
      }
    }
    modBonus += def.stats.modBonus ?? 0;
    rareLootItemPercent += def.stats.rareLootChance ?? 0;
    baseShield += def.stats.shield ?? 0;
    if (def.category === 'medical') {
      hasMedical = true;
      medicalCount += 1;
    }
  }

  // Сортировка по убыванию мощи.
  const weaponPowerOf = (instance: ItemInstance) =>
    ITEMS_BY_ID[instance.itemId]?.stats.weaponPower ?? 0;
  sidearms.sort((a, b) => weaponPowerOf(b) - weaponPowerOf(a));
  mains.sort((a, b) => weaponPowerOf(b) - weaponPowerOf(a));

  const sidearmWeapon = sidearms[0] ?? null;
  const mainWeapons = mains.slice(0, 2);

  const activeWeaponInstanceIds: string[] = [];
  if (sidearmWeapon) activeWeaponInstanceIds.push(sidearmWeapon.instanceId);
  for (const w of mainWeapons) activeWeaponInstanceIds.push(w.instanceId);

  const trophyWeaponInstanceIds: string[] = [];
  for (const w of sidearms.slice(1)) trophyWeaponInstanceIds.push(w.instanceId);
  for (const w of mains.slice(2)) trophyWeaponInstanceIds.push(w.instanceId);

  const baseWeaponPower = activeWeaponInstanceIds.reduce(
    (sum, instanceId) => {
      const instance = grid.items.find((i) => i.instanceId === instanceId);
      return sum + (instance ? (ITEMS_BY_ID[instance.itemId]?.stats.weaponPower ?? 0) : 0);
    },
    0,
  );

  const primaryWeapon = sidearmWeapon ?? mainWeapons[0] ?? null;

  const activeWeaponSet = new Set(activeWeaponInstanceIds);

  const pairs = findSynergyPairs(grid);
  // Синергия боепитания учитывается только для активного оружия.
  const ammoSynergyId = 'syn_ammo_weapon';
  const filteredPairs = pairs.filter((pair) => {
    if (pair.synergyId !== ammoSynergyId) return true;
    const a = grid.items.find((i) => i.instanceId === pair.aInstanceId);
    const b = grid.items.find((i) => i.instanceId === pair.bInstanceId);
    if (!a || !b) return false;
    const aDef = ITEMS_BY_ID[a.itemId];
    const bDef = ITEMS_BY_ID[b.itemId];
    if (!aDef || !bDef) return false;
    const aIsWeapon = aDef.category === 'weapon';
    const bIsWeapon = bDef.category === 'weapon';
    // Один из пар — оружие, другой — патрон/батарея. Оружие должно быть активным.
    if (aIsWeapon && !bIsWeapon) return activeWeaponSet.has(a.instanceId);
    if (bIsWeapon && !aIsWeapon) return activeWeaponSet.has(b.instanceId);
    return false;
  });

  const activeIds = new Set(filteredPairs.map((pair) => pair.synergyId));

  let combatPowerPercent = 0;
  let healingPercent = 0;
  let rareLootSynergyPercent = 0;
  let synergyShield = 0;

  for (const synergy of SYNERGIES) {
    if (!activeIds.has(synergy.id)) continue;
    switch (synergy.effect.type) {
      case 'combatPower':
        combatPowerPercent += synergy.effect.value;
        break;
      case 'healing':
        healingPercent += synergy.effect.value;
        break;
      case 'rareLoot':
        rareLootSynergyPercent += synergy.effect.value;
        break;
      case 'maxShield':
        synergyShield += synergy.effect.value;
        break;
    }
  }

  const weaponPower = Math.floor(((baseWeaponPower + modBonus) * (100 + combatPowerPercent)) / 100);

  return {
    primaryWeapon,
    sidearmWeapon,
    mainWeapons,
    baseWeaponPower,
    modBonus,
    combatPowerPercent,
    weaponPower,
    healingPercent,
    rareLootItemPercent,
    rareLootSynergyPercent,
    rareLootPercent: rareLootItemPercent + rareLootSynergyPercent,
    baseShield,
    synergyShield,
    maxShield: baseShield + synergyShield,
    activeSynergies: SYNERGIES.filter((synergy) => activeIds.has(synergy.id)).map((synergy) => synergy.id),
    pairs: filteredPairs,
    activeWeaponInstanceIds,
    trophyWeaponInstanceIds,
    hasWeapon: primaryWeapon !== null,
    hasMedical,
    medicalCount,
  };
}

export function modifiersFromLoadout(loadout: LoadoutStats): RaidModifiers {
  return {
    combatPowerPercent: loadout.combatPowerPercent,
    healingPercent: loadout.healingPercent,
    rareLootPercent: loadout.rareLootPercent,
    maxShieldFlat: loadout.synergyShield,
  };
}

/** Итоговое лечение предмета с учётом синергии (+35% и т.п.), целое число HP. */
export function getHealAmount(def: ItemDef, healingPercent: number): number {
  const base = def.stats.heal ?? 0;
  if (base <= 0) return 0;
  return Math.round((base * (100 + healingPercent)) / 100);
}

/** Короткая подпись эффекта синергии. */
export function synergyBadge(synergy: SynergyDef): string {
  const { type, value } = synergy.effect;
  switch (type) {
    case 'combatPower':
      return `+${value}% мощь`;
    case 'healing':
      return `+${value}% лечение`;
    case 'rareLoot':
      return `+${value}% редкий лут`;
    case 'maxShield':
      return `+${value} щит`;
  }
}

/** Синергии, в которых может участвовать предмет (для тултипа). */
export function synergiesForItem(def: ItemDef): SynergyDef[] {
  return SYNERGIES.filter((synergy) => matcherMatches(synergy.sideA, def) || matcherMatches(synergy.sideB, def));
}

/** Пары «предмет-синергия» для подсветки в UI. */
export function getSynergyDef(synergyId: string): SynergyDef | undefined {
  return SYNERGIES_BY_ID[synergyId];
}

/** Человекочитаемые статы предмета для тултипов и карточек. */
export function itemStatLines(def: ItemDef): string[] {
  const lines: string[] = [];
  if (def.stats.weaponPower) lines.push(`Боевая мощь: ${def.stats.weaponPower}`);
  if (def.stats.modBonus) lines.push(`Бонус к мощи в рюкзаке: +${def.stats.modBonus}`);
  if (def.stats.heal) lines.push(`Лечение: ${def.stats.heal} HP`);
  if (def.stats.shield) lines.push(`Щит: +${def.stats.shield}`);
  if (def.stats.rareLootChance) lines.push(`Редкая добыча: +${def.stats.rareLootChance}%`);
  return lines;
}
