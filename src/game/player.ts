import { CONTRACTS, CONTRACTS_BY_ID } from '../data/contracts';
import { ITEMS_BY_ID } from '../data/items';
import { UPGRADES_BY_ID } from '../data/upgrades';
import { STARTING_ZONE_IDS, ZONES, ZONES_BY_ID } from '../data/zones';
import type {
  ContractProgress,
  GameState,
  GridState,
  HideoutState,
  ItemInstance,
  PlayerState,
  RaidResult,
  RaidState,
  UpgradeId,
} from '../types/game';
import { applyExtractionProgress, createInitialContracts, isContractReady } from './contracts';
import {
  addInstance,
  autoPlace,
  canPlace,
  createEmptyGrid,
  findFreeSpot,
  getInstanceCells,
  removeInstance,
} from './grid';
import { findCompatiblePartner } from './loadout';

/* ==========================================================================
   SECTOR ZERO: EXTRACTION — состояние игрока, сохранение, буст и итоги рейда
   ========================================================================== */

export const SAVE_KEY = 'sector-zero:save';
export const SAVE_VERSION = 3;

export const STARTING_CREDITS = 1500;
export const STARTING_MAX_HP = 100;
export const STARTER_STASH_ITEMS: readonly string[] = ['wpn_pm', 'ammo_9mm', 'med_bandage', 'med_medkit', 'med_medkit'];

export const DEMO_BOOST_CREDITS = 15000;
export const DEMO_BOOST_ITEMS: readonly string[] = [
  'wpn_svd',
  'ammo_762',
  'ammo_545',
  'mod_scope',
  'mod_suppressor',
  'arm_vest',
  'arm_plate',
  'med_medkit',
  'med_bandage',
  'med_stim',
  'tech_scanner',
  'tech_battery',
  'tech_decryptor',
];

/** Бонусы к максимальному HP от апгрейдов убежища. */
export function hideoutMaxHpBonus(hideout: HideoutState): number {
  let bonus = 0;
  if (hideout.medstationLevel >= 2) bonus += 10;
  if (hideout.medstationLevel >= 3) bonus += 10;
  if (hideout.shelterLevel >= 1) bonus += 15;
  return bonus;
}

/** Максимальный HP игрока с учётом апгрейдов медблока и убежища. */
export function computeMaxHp(hideout: HideoutState): number {
  return STARTING_MAX_HP + hideoutMaxHpBonus(hideout);
}

let uidCounter = 0;
function nextUid(prefix: string): string {
  uidCounter += 1;
  return `${prefix}_${Date.now().toString(36)}_${uidCounter.toString(36)}`;
}

export function createInitialPlayerState(): PlayerState {
  let stash = createEmptyGrid(8, 8);
  for (const itemId of STARTER_STASH_ITEMS) {
    stash = autoPlace(stash, itemId).grid;
  }

  return {
    version: SAVE_VERSION,
    credits: STARTING_CREDITS,
    hp: STARTING_MAX_HP,
    maxHp: STARTING_MAX_HP,
    shield: 0,
    maxShield: 0,
    hideout: {
      stash,
      backpack: createEmptyGrid(4, 4),
      secure: createEmptyGrid(1, 1),
      medstationLevel: 0,
      shelterLevel: 0,
    },
    contracts: createInitialContracts(),
    unlockedZones: [...STARTING_ZONE_IDS],
    muted: false,
    stats: {
      raidsCompleted: 0,
      raidsFailed: 0,
      enemiesKilled: 0,
      extractionsByZone: {},
      extractedValue: 0,
    },
  };
}

export function createInitialGameState(): GameState {
  return {
    version: SAVE_VERSION,
    player: createInitialPlayerState(),
    raid: null,
    lastResult: null,
  };
}

/* ------------------------------ Апгрейды -------------------------------- */

export function purchaseUpgrade(player: PlayerState, upgradeId: UpgradeId): PlayerState | { error: string } {
  const upgrade = UPGRADES_BY_ID[upgradeId];
  if (!upgrade) return { error: 'Неизвестный апгрейд.' };
  if (player.credits < upgrade.price) return { error: 'Недостаточно кредитов для апгрейда.' };

  const hideout = player.hideout;
  let nextHideout: HideoutState;
  switch (upgradeId) {
    case 'backpack_5x4':
      nextHideout = { ...hideout, backpack: { ...hideout.backpack, width: 5, height: 4 } };
      break;
    case 'backpack_5x5':
      nextHideout = { ...hideout, backpack: { ...hideout.backpack, width: 5, height: 5 } };
      break;
    case 'backpack_6x5':
      nextHideout = { ...hideout, backpack: { ...hideout.backpack, width: 6, height: 5 } };
      break;
    case 'secure_1x2':
      nextHideout = { ...hideout, secure: { ...hideout.secure, width: 1, height: 2 } };
      break;
    case 'secure_2x2':
      nextHideout = { ...hideout, secure: { ...hideout.secure, width: 2, height: 2 } };
      break;
    case 'stash_10x8':
      nextHideout = { ...hideout, stash: { ...hideout.stash, width: 10, height: 8 } };
      break;
    case 'stash_10x10':
      nextHideout = { ...hideout, stash: { ...hideout.stash, width: 10, height: 10 } };
      break;
    case 'stash_12x10':
      nextHideout = { ...hideout, stash: { ...hideout.stash, width: 12, height: 10 } };
      break;
    case 'medstation':
      nextHideout = { ...hideout, medstationLevel: Math.max(1, hideout.medstationLevel) };
      break;
    case 'medstation_2':
      nextHideout = { ...hideout, medstationLevel: Math.max(2, hideout.medstationLevel) };
      break;
    case 'medstation_3':
      nextHideout = { ...hideout, medstationLevel: Math.max(3, hideout.medstationLevel) };
      break;
    case 'shelter_1':
      nextHideout = { ...hideout, shelterLevel: Math.max(1, hideout.shelterLevel) };
      break;
    default:
      return { error: 'Неизвестный апгрейд.' };
  }

  const newMaxHp = computeMaxHp(nextHideout);
  const nextHp = Math.min(player.hp, newMaxHp);

  return {
    ...player,
    credits: player.credits - upgrade.price,
    hp: nextHp,
    maxHp: newMaxHp,
    hideout: nextHideout,
  };
}

/* --------------------------- Быстрый буст [DEV] -------------------------- */

export function applyDemoBoost(state: GameState): { state: GameState; granted: number; soldOverflow: number } {
  if (state.raid) return { state, granted: 0, soldOverflow: 0 };
  const player = state.player;
  let stash = player.hideout.stash;
  let backpack = player.hideout.backpack;
  let extraCredits = 0;
  let granted = 0;
  let soldOverflow = 0;

  for (const itemId of DEMO_BOOST_ITEMS) {
    const def = ITEMS_BY_ID[itemId];
    if (!def) continue;
    const inStash = autoPlace(stash, itemId);
    if (inStash.instance) {
      stash = inStash.grid;
      granted += 1;
      continue;
    }
    const inBackpack = autoPlace(backpack, itemId);
    if (inBackpack.instance) {
      backpack = inBackpack.grid;
      granted += 1;
      continue;
    }
    extraCredits += def.sellPrice;
    soldOverflow += 1;
  }

  return {
    state: {
      ...state,
      player: {
        ...player,
        credits: player.credits + DEMO_BOOST_CREDITS + extraCredits,
        unlockedZones: ZONES.map((zone) => zone.id),
        hideout: { ...player.hideout, stash, backpack },
      },
    },
    granted,
    soldOverflow,
  };
}

/* --------------------------- Быстрая экипировка -------------------------- */

/**
 * Автоматически вернуть содержимое рюкзака на склад и собрать из склада
 * сбалансированный комплект с синергиями. Возвращает null, если на складе
 * не хватило места для возврата старых вещей рюкзака.
 */
export function autoEquipHideout(hideout: HideoutState): HideoutState | null {
  let stash = hideout.stash;
  for (const instance of hideout.backpack.items) {
    const placed = autoPlace(stash, instance.itemId);
    if (!placed.instance) return null;
    stash = placed.grid;
  }

  let backpack = createEmptyGrid(hideout.backpack.width, hideout.backpack.height);

  const hasInStash = (itemId: string) => stash.items.some((item) => item.itemId === itemId);

  const pullFromStash = (itemId: string): ItemInstance | null => {
    const found = stash.items.find((item) => item.itemId === itemId);
    if (!found) return null;
    const removed = removeInstance(stash, found.instanceId);
    if (!removed.instance) return null;
    stash = removed.grid;
    return removed.instance;
  };

  const putAnywhere = (itemId: string): ItemInstance | null => {
    if (!hasInStash(itemId)) return null;
    const spot = findFreeSpot(backpack, itemId, false) ?? findFreeSpot(backpack, itemId, true);
    if (!spot) return null;
    const baseFits = canPlace(backpack, itemId, spot.x, spot.y, false);
    const source = pullFromStash(itemId);
    if (!source) return null;
    const placed: ItemInstance = { ...source, x: spot.x, y: spot.y, rotated: !baseFits };
    backpack = addInstance(backpack, placed);
    return placed;
  };

  const putAtCorner = (itemId: string): ItemInstance | null => {
    if (!hasInStash(itemId)) return null;
    for (const rotated of [false, true]) {
      if (canPlace(backpack, itemId, 0, 0, rotated)) {
        const source = pullFromStash(itemId);
        if (!source) return null;
        const placed: ItemInstance = { ...source, x: 0, y: 0, rotated };
        backpack = addInstance(backpack, placed);
        return placed;
      }
    }
    return putAnywhere(itemId);
  };

  const putAdjacent = (itemId: string, anchorId: string | undefined): ItemInstance | null => {
    if (!hasInStash(itemId) || !anchorId) return null;
    const anchor = backpack.items.find((item) => item.instanceId === anchorId);
    if (!anchor) return null;
    const occupied = new Set<string>();
    for (const item of backpack.items) {
      for (const cell of getInstanceCells(item)) occupied.add(`${cell.x},${cell.y}`);
    }
    const candidates: { x: number; y: number }[] = [];
    for (const cell of getInstanceCells(anchor)) {
      const neighbors = [
        { x: cell.x + 1, y: cell.y },
        { x: cell.x - 1, y: cell.y },
        { x: cell.x, y: cell.y + 1 },
        { x: cell.x, y: cell.y - 1 },
      ];
      for (const neighbor of neighbors) {
        if (neighbor.x < 0 || neighbor.y < 0) continue;
        if (neighbor.x >= backpack.width || neighbor.y >= backpack.height) continue;
        if (occupied.has(`${neighbor.x},${neighbor.y}`)) continue;
        candidates.push(neighbor);
      }
    }
    for (const anchorPos of candidates) {
      for (const rotated of [false, true]) {
        if (!canPlace(backpack, itemId, anchorPos.x, anchorPos.y, rotated)) continue;
        const source = pullFromStash(itemId);
        if (!source) return null;
        const placed: ItemInstance = { ...source, x: anchorPos.x, y: anchorPos.y, rotated };
        backpack = addInstance(backpack, placed);
        return placed;
      }
    }
    return null;
  };

  // 1. Оружие + совместимый партнёр (патроны или батарея) в соседнюю клетку (синергия «Боепитание»).
  const weaponTypes = [...new Set(stash.items.map((item) => item.itemId))]
    .filter((id) => ITEMS_BY_ID[id]?.category === 'weapon')
    .sort((a, b) => (ITEMS_BY_ID[b].stats.weaponPower ?? 0) - (ITEMS_BY_ID[a].stats.weaponPower ?? 0));
  if (weaponTypes.length > 0) {
    const weapon = putAtCorner(weaponTypes[0]);
    if (weapon) {
      const availableIds = [...new Set(stash.items.map((item) => item.itemId))];
      const partnerId = findCompatiblePartner(weaponTypes[0], availableIds);
      if (partnerId) putAdjacent(partnerId, weapon.instanceId);
    }
  }

  // 2. Броня + бронеплата рядом (синергия «Усиленная броня»).
  if (hasInStash('arm_vest')) {
    const vest = putAnywhere('arm_vest');
    if (vest) putAdjacent('arm_plate', vest.instanceId);
    else putAnywhere('arm_plate');
  } else if (hasInStash('arm_plate')) {
    putAnywhere('arm_plate');
  }

  // 3. Модули.
  for (const modId of ['mod_scope', 'mod_suppressor']) {
    putAnywhere(modId);
  }

  // 4. Медицина: аптечка + бинт/шина рядом (синергия «Полевой госпиталь»).
  if (hasInStash('med_medkit')) {
    const medkit = putAnywhere('med_medkit');
    const partner = ['med_bandage', 'med_splint'].find((id) => hasInStash(id));
    if (medkit && partner) putAdjacent(partner, medkit.instanceId);
  }
  const medTypes = [...new Set(stash.items.map((item) => item.itemId))]
    .filter((id) => ITEMS_BY_ID[id]?.category === 'medical')
    .sort((a, b) => (ITEMS_BY_ID[b].stats.heal ?? 0) - (ITEMS_BY_ID[a].stats.heal ?? 0));
  for (const medId of medTypes) {
    putAnywhere(medId);
  }

  // 5. Техника: сканер + батарея рядом (синергия «Точная разведка»).
  if (hasInStash('tech_scanner')) {
    const scanner = putAnywhere('tech_scanner');
    if (scanner) putAdjacent('tech_battery', scanner.instanceId);
    else putAnywhere('tech_battery');
  } else if (hasInStash('tech_battery')) {
    putAnywhere('tech_battery');
  }
  for (const techId of ['tech_drone', 'tech_decryptor']) {
    putAnywhere(techId);
  }

  return { ...hideout, stash, backpack };
}

/* ----------------------------- Итоги рейда ------------------------------ */

function countIds(ids: readonly string[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const id of ids) counts[id] = (counts[id] ?? 0) + 1;
  return counts;
}

export function settleRaid(
  player: PlayerState,
  raid: RaidState,
  resultId: string = nextUid('res'),
): { player: PlayerState; result: RaidResult } {
  const zone = ZONES_BY_ID[raid.zoneId];
  if (!zone) {
    return {
      player,
      result: {
        id: resultId,
        zoneId: raid.zoneId,
        status: raid.status === 'dead' ? 'dead' : 'extracted',
        kills: raid.kills,
        bossDefeated: raid.bossDefeated,
        extractedItems: [],
        stashedItems: [],
        keptInBackpack: [],
        keptInSecure: [],
        lostItems: [],
        secureSavedItems: [],
        autoSold: [],
        extractedValue: 0,
        creditsFromOverflow: 0,
        contractNotes: [],
        log: raid.log,
      },
    };
  }

  let stash = player.hideout.stash;
  const playerBackpack = createEmptyGrid(player.hideout.backpack.width, player.hideout.backpack.height);
  const playerSecure = createEmptyGrid(player.hideout.secure.width, player.hideout.secure.height);

  /** Попытка автоуложить один экземпляр в сетку. */
  const tryPlace = (grid: GridState, instance: ItemInstance): { grid: GridState; placed: boolean } => {
    const def = ITEMS_BY_ID[instance.itemId];
    if (!def) return { grid, placed: false };
    const placed = autoPlace(grid, instance.itemId);
    return { grid: placed.grid, placed: Boolean(placed.instance) };
  };

  if (raid.status === 'extracted') {
    const evacuatedInstances = [...raid.backpack.items, ...raid.secure.items];

    // ID стартового выклада (были в рюкзаке/подсумке на момент выхода в рейд).
    const starterBackpackIds = new Set(raid.startingBackpackInstanceIds);
    const starterSecureIds = new Set(raid.startingSecureInstanceIds);
    const isStarter = (instance: ItemInstance) =>
      starterBackpackIds.has(instance.instanceId) || starterSecureIds.has(instance.instanceId);

    // Новый лут (не был в выкладе на старте) отправляется на склад.
    const newLootInstances = evacuatedInstances.filter((i) => !isStarter(i));
    const starterInstances = evacuatedInstances.filter((i) => isStarter(i));

    let stash = player.hideout.stash;
    const flewToStash = new Set<string>();
    for (const instance of newLootInstances) {
      const placed = autoPlace(stash, instance.itemId);
      if (placed.instance) {
        stash = placed.grid;
        flewToStash.add(instance.instanceId);
      }
    }

    // starterItems остаются на местах в рюкзаке/подсумке; newLoot который не улетел на склад — тоже остаётся.
    const keptInBackpack: string[] = [];
    const keptInSecure: string[] = [];
    const stashedItems: string[] = [];

    for (const instance of evacuatedInstances) {
      if (flewToStash.has(instance.instanceId)) {
        stashedItems.push(instance.itemId);
        continue;
      }
      if (starterBackpackIds.has(instance.instanceId) || raid.backpack.items.some((i) => i.instanceId === instance.instanceId)) {
        keptInBackpack.push(instance.itemId);
      } else {
        keptInSecure.push(instance.itemId);
      }
    }

    // Собираем итоговые сетки hideout: стартовый выклад на местах + неразместившийся лут.
    const nextBackpackItems = starterInstances.filter((i) =>
      raid.backpack.items.some((cur) => cur.instanceId === i.instanceId),
    );
    const nextSecureItems = starterInstances.filter((i) =>
      raid.secure.items.some((cur) => cur.instanceId === i.instanceId),
    );
    // Добавляем неразместившийся newLoot (который не улетел на склад) в рюкзак/подсумок.
    const remainingNewLoot = newLootInstances.filter((i) => !flewToStash.has(i.instanceId));
    for (const instance of remainingNewLoot) {
      // Пытаемся放在 рюкзак, иначе подсумок.
      const def = ITEMS_BY_ID[instance.itemId];
      if (!def) continue;
      const placedInBackpack = autoPlace(
        { ...player.hideout.backpack, items: [...nextBackpackItems] },
        instance.itemId,
      );
      if (placedInBackpack.instance) {
        nextBackpackItems.push(placedInBackpack.instance);
      } else {
        const placedInSecure = autoPlace(
          { ...player.hideout.secure, items: [...nextSecureItems] },
          instance.itemId,
        );
        if (placedInSecure.instance) {
          nextSecureItems.push(placedInSecure.instance);
        }
        // Если не влез никуда — остаётся за бортом (не продаётся).
      }
    }

    const extractedItems = [...stashedItems, ...keptInBackpack, ...keptInSecure];
    const extractedValue = evacuatedInstances.reduce(
      (sum, instance) => sum + (ITEMS_BY_ID[instance.itemId]?.sellPrice ?? 0),
      0,
    );

    // Для контрактов считаем только реально найденный в рейде и вынесенный лут.
    const extractedCounts = countIds(extractedItems);
    const foundCounts = countIds(raid.foundItems);
    const lootedCounts: Record<string, number> = {};
    let lootValue = 0;
    for (const [itemId, foundCount] of Object.entries(foundCounts)) {
      const kept = Math.min(foundCount, extractedCounts[itemId] ?? 0);
      if (kept <= 0) continue;
      lootedCounts[itemId] = kept;
      lootValue += kept * (ITEMS_BY_ID[itemId]?.sellPrice ?? 0);
    }

    const contractUpdate = applyExtractionProgress(player.contracts, raid, zone, lootedCounts, lootValue);

    const nextBackpack: GridState = {
      ...player.hideout.backpack,
      items: nextBackpackItems,
    };
    const nextSecure: GridState = {
      ...player.hideout.secure,
      items: nextSecureItems,
    };

    const nextPlayer: PlayerState = {
      ...player,
      hp:
        player.hideout.medstationLevel > 0
          ? computeMaxHp(player.hideout)
          : Math.max(1, Math.min(raid.hp, player.maxHp)),
      contracts: contractUpdate.contracts,
      hideout: { ...player.hideout, stash, backpack: nextBackpack, secure: nextSecure },
      stats: {
        ...player.stats,
        raidsCompleted: player.stats.raidsCompleted + 1,
        enemiesKilled: player.stats.enemiesKilled + raid.kills,
        extractionsByZone: {
          ...player.stats.extractionsByZone,
          [zone.id]: (player.stats.extractionsByZone[zone.id] ?? 0) + 1,
        },
        extractedValue: player.stats.extractedValue + lootValue,
      },
    };

    return {
      player: nextPlayer,
      result: {
        id: resultId,
        zoneId: raid.zoneId,
        status: 'extracted',
        kills: raid.kills,
        bossDefeated: raid.bossDefeated,
        extractedItems,
        stashedItems,
        keptInBackpack,
        keptInSecure,
        lostItems: [],
        secureSavedItems: [],
        autoSold: [],
        extractedValue,
        creditsFromOverflow: 0,
        contractNotes: contractUpdate.notes,
        log: raid.log,
      },
    };
  }

  // Гибель в рейде: рюкзак теряется, подсумок сохраняется.
  const lostItems = raid.backpack.items.map((item) => item.itemId);
  const secureInstances = [...raid.secure.items];

  // Предметы из подсумка: на склад, если есть место, иначе обратно в подсумок.
  const secureSavedItems: string[] = [];
  const keptInSecure: string[] = [];
  for (const instance of secureInstances) {
    const result = tryPlace(stash, instance);
    if (result.placed) {
      stash = result.grid;
      secureSavedItems.push(instance.itemId);
    } else {
      const result2 = tryPlace(playerSecure, instance);
      if (result2.placed) {
        keptInSecure.push(instance.itemId);
      }
    }
  }

  const savedValue = secureInstances.reduce(
    (sum, instance) => sum + (ITEMS_BY_ID[instance.itemId]?.sellPrice ?? 0),
    0,
  );

  const nextPlayer: PlayerState = {
    ...player,
    hp: player.hideout.medstationLevel > 0 ? computeMaxHp(player.hideout) : Math.max(1, Math.round(player.maxHp * 0.3)),
    hideout: { ...player.hideout, stash, backpack: playerBackpack, secure: playerSecure },
    stats: {
      ...player.stats,
      raidsFailed: player.stats.raidsFailed + 1,
    },
  };

  return {
    player: nextPlayer,
    result: {
      id: resultId,
      zoneId: raid.zoneId,
      status: 'dead',
      kills: raid.kills,
      bossDefeated: raid.bossDefeated,
      extractedItems: secureSavedItems,
      stashedItems: secureSavedItems,
      keptInBackpack: [],
      keptInSecure,
      lostItems,
      secureSavedItems,
      autoSold: [],
      extractedValue: savedValue,
      creditsFromOverflow: 0,
      contractNotes: [],
      log: raid.log,
    },
  };
}

/* --------------------------- Сохранение / загрузка ----------------------- */

export function isValidGridShape(value: unknown): value is GridState {
  if (!value || typeof value !== 'object') return false;
  const grid = value as Partial<GridState>;
  if (!Number.isInteger(grid.width) || !Number.isInteger(grid.height)) return false;
  if ((grid.width ?? 0) < 1 || (grid.height ?? 0) < 1) return false;
  if ((grid.width ?? 0) > 12 || (grid.height ?? 0) > 12) return false;
  if (!Array.isArray(grid.items)) return false;
  for (const instance of grid.items) {
    if (!instance || typeof instance !== 'object') return false;
    const item = instance as Partial<ItemInstance>;
    if (typeof item.instanceId !== 'string' || !item.instanceId) return false;
    if (typeof item.itemId !== 'string' || !ITEMS_BY_ID[item.itemId]) return false;
    if (!Number.isInteger(item.x) || !Number.isInteger(item.y)) return false;
    if (typeof item.rotated !== 'boolean') return false;
  }
  return true;
}

function normalizeContracts(raw: unknown): ContractProgress[] {
  const fallback = createInitialContracts();
  if (!Array.isArray(raw)) return fallback;
  return fallback.map((base) => {
    const found = (raw as ContractProgress[]).find((entry) => entry && entry.contractId === base.contractId);
    if (!found) return base;
    const progress: Record<string, number> = { ...base.progress };
    for (const key of Object.keys(progress)) {
      const value = found.progress?.[key];
      progress[key] = Number.isFinite(value) ? Math.max(0, Math.floor(Number(value))) : 0;
    }
    const status =
      found.status === 'active' || found.status === 'completed' || found.status === 'locked'
        ? found.status
        : base.status;
    return { contractId: base.contractId, status, progress, claimed: Boolean(found.claimed) };
  });
}

function normalizeLoadedState(raw: GameState): GameState {
  const base = createInitialGameState();
  const p = raw.player;
  const unlockedZones = Array.isArray(p.unlockedZones)
    ? p.unlockedZones.filter((zoneId) => Boolean(ZONES_BY_ID[zoneId]))
    : base.player.unlockedZones;
  for (const zoneId of STARTING_ZONE_IDS) {
    if (!unlockedZones.includes(zoneId)) unlockedZones.push(zoneId);
  }
  const player: PlayerState = {
    ...base.player,
    ...p,
    credits: Math.max(0, Math.floor(Number(p.credits) || 0)),
    hp: Math.max(1, Math.floor(Number(p.hp) || 0)),
    maxHp: STARTING_MAX_HP,
    shield: 0,
    maxShield: 0,
    contracts: normalizeContracts(p.contracts),
    unlockedZones,
    hideout: {
      stash: p.hideout.stash,
      backpack: p.hideout.backpack,
      secure: p.hideout.secure,
      medstationLevel: Math.max(0, Math.min(3, Math.floor(Number(p.hideout.medstationLevel) || 0))),
      shelterLevel: Math.max(0, Math.min(1, Math.floor(Number(p.hideout.shelterLevel) || 0))),
    },
    stats: {
      ...base.player.stats,
      ...(p.stats ?? {}),
    },
  };
  // Пересчитать максимальный HP от апгрейдов и ограничить текущий HP им.
  const maxHp = computeMaxHp(player.hideout);
  player.maxHp = maxHp;
  player.hp = Math.max(1, Math.min(player.hp, maxHp));

  let raid = raw.raid && raw.raid.status === 'in_progress' && ZONES_BY_ID[raw.raid.zoneId] ? raw.raid : null;
  let lastResult = raw.lastResult ?? null;
  if (raw.raid && raw.raid.status !== 'in_progress' && ZONES_BY_ID[raw.raid.zoneId]) {
    const settled = settleRaid(player, raw.raid);
    return { version: SAVE_VERSION, player: settled.player, raid: null, lastResult: settled.result };
  }
  if (raid) {
    const zone = ZONES_BY_ID[raid.zoneId];
    raid = { ...raid, nodeIndex: Math.max(0, Math.min(zone.nodesPerRaid - 1, raid.nodeIndex)) };
    if (!Array.isArray(raid.foundItems)) raid = { ...raid, foundItems: [] };
  }
  return { version: SAVE_VERSION, player, raid, lastResult };
}

export function loadGameState(): GameState {
  try {
    if (typeof window === 'undefined') return createInitialGameState();
    const rawText = window.localStorage.getItem(SAVE_KEY);
    if (!rawText) return createInitialGameState();
    const parsed = JSON.parse(rawText) as Partial<GameState>;
    if (!parsed || parsed.version !== SAVE_VERSION) return createInitialGameState();
    const p = parsed.player;
    if (!p || typeof p !== 'object') return createInitialGameState();
    if (!p.hideout || !isValidGridShape(p.hideout.stash) || !isValidGridShape(p.hideout.backpack) || !isValidGridShape(p.hideout.secure)) {
      return createInitialGameState();
    }
    if (!Number.isFinite(p.credits) || !Number.isFinite(p.hp)) return createInitialGameState();
    if (parsed.raid && (!isValidGridShape(parsed.raid.backpack) || !isValidGridShape(parsed.raid.secure))) {
      return createInitialGameState();
    }
    return normalizeLoadedState(parsed as GameState);
  } catch {
    return createInitialGameState();
  }
}

export function saveGameState(state: GameState): void {
  try {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(SAVE_KEY, JSON.stringify(state));
  } catch {
    /* localStorage может быть недоступен — молча продолжаем */
  }
}

/** Есть ли готовый к сдаче контракт. */
export function countReadyContracts(contracts: readonly ContractProgress[]): number {
  let count = 0;
  for (const progress of contracts) {
    if (progress.status !== 'active' || progress.claimed) continue;
    const contract = CONTRACTS_BY_ID[progress.contractId];
    if (contract && isContractReady(contract, progress)) count += 1;
  }
  return count;
}

export { CONTRACTS };
