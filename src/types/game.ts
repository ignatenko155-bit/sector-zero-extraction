/* ==========================================================================
   SECTOR ZERO: EXTRACTION — типы игровых данных и состояния
   ========================================================================== */

/* ----------------------------- Предметы --------------------------------- */

export type ItemCategory = 'weapon' | 'ammo' | 'medical' | 'tech' | 'valuable';

export type ItemRarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary';

/** Размер предмета в клетках: [ширина, высота] в базовой ориентации. */
export type GridSize = readonly [number, number];

/** Допустимые базовые размеры предметов из ТЗ. */
export type AllowedItemSize = '1x1' | '1x2' | '2x1' | '2x2' | '1x3';

export interface ItemStats {
  /** Боевая мощь оружия. */
  weaponPower?: number;
  /** Пассивный бонус к боевой мощи от модуля, лежащего в рюкзаке. */
  modBonus?: number;
  /** Здоровье, восстанавливаемое расходником. */
  heal?: number;
  /** Добавочный щит от снаряжения. */
  shield?: number;
  /** Бонус к шансу редкой добычи в процентах. */
  rareLootChance?: number;
}

export interface ItemDef {
  id: string;
  name: string;
  category: ItemCategory;
  rarity: ItemRarity;
  /** Базовый размер [ширина, высота]; при повороте меняется местами. */
  size: GridSize;
  /** Цена покупки у торговца, целые кредиты. */
  buyPrice: number;
  /** Цена продажи торговцу, целые кредиты. */
  sellPrice: number;
  description: string;
  /** Внутренняя разметка inline-SVG (viewBox 0 0 24 24). */
  icon: string;
  stats: ItemStats;
  /** Можно ли использовать как расходник прямо во время рейда. */
  consumable?: boolean;
  /** Подтип оружия для лимита активного выклада: 'sidearm' (пистолет/шокер, макс 1) или 'main' (основное, макс 2). */
  weaponSubtype?: 'sidearm' | 'main';
}

/** Конкретный экземпляр предмета, лежащий в сетке. */
export interface ItemInstance {
  /** Уникальный идентификатор экземпляра — различает одинаковые предметы. */
  instanceId: string;
  itemId: string;
  /** Координаты верхнего левого угла занятой области. */
  x: number;
  y: number;
  /** Повёрнут ли предмет на 90° (ширина и высота меняются местами). */
  rotated: boolean;
}

/* ------------------------------- Сетки ---------------------------------- */

export type GridKind = 'stash' | 'backpack' | 'secure';

export interface GridState {
  width: number;
  height: number;
  items: ItemInstance[];
}

/* ---------------------------- Синергии ---------------------------------- */

export type SynergyEffectType = 'combatPower' | 'healing' | 'rareLoot' | 'maxShield';

export interface SynergyMatcher {
  itemIds?: readonly string[];
  categories?: readonly ItemCategory[];
}

export interface SynergyEffect {
  type: SynergyEffectType;
  /** Процент для combatPower / healing / rareLoot, плоское значение для maxShield. */
  value: number;
}

export interface SynergyDef {
  id: string;
  name: string;
  description: string;
  sideA: SynergyMatcher;
  sideB: SynergyMatcher;
  effect: SynergyEffect;
  /**
   * Точные разрешённые пары [itemIdA, itemIdB] в любую сторону.
   * Если заданы, синергия срабатывает только для этих пар, а sideA/sideB
   * используются для подсказок в UI.
   */
  links?: readonly (readonly [string, string])[];
}

/* ------------------------------- Зоны ----------------------------------- */

export type ZoneThreat = 1 | 2 | 3 | 4;

export interface ZoneBoss {
  name: string;
  threat: number;
  description: string;
  /** Предмет, который выпадает за победу над боссом. */
  rewardItemId: string;
}

export interface ZoneDef {
  id: string;
  order: 1 | 2 | 3 | 4;
  name: string;
  subtitle: string;
  threat: ZoneThreat;
  lootTier: ZoneThreat;
  description: string;
  /** Акцентный цвет зоны для UI. */
  accent: string;
  nodesPerRaid: number;
  /** Пул предметов, которые можно найти в рейде (itemId). */
  lootPool: readonly string[];
  boss?: ZoneBoss;
  /** Контракт, открывающий зону; отсутствует у стартовой зоны. */
  unlockedByContractId?: string;
}

/* ----------------------------- Контракты -------------------------------- */

export type ObjectiveType =
  | 'extractFromZone'
  | 'killEnemies'
  | 'extractItem'
  | 'extractValue'
  | 'defeatBoss';

export interface ContractObjective {
  id: string;
  description: string;
  type: ObjectiveType;
  /** Целевое значение счётчика (целое > 0). */
  target: number;
  zoneId?: string;
  itemId?: string;
}

export interface ContractRewardItem {
  itemId: string;
  quantity: number;
}

export interface ContractReward {
  /** Награда кредитами, целое число > 0. */
  credits: number;
  items: readonly ContractRewardItem[];
}

export interface ContractDef {
  id: string;
  order: number;
  title: string;
  giver: string;
  description: string;
  objectives: readonly ContractObjective[];
  rewards: ContractReward;
  /** Зона, которая открывается после сдачи контракта. */
  unlocksZoneId?: string;
  /** ID предыдущего контракта в цепочке (у первого отсутствует). */
  requires?: string;
}

export type ContractStatus = 'locked' | 'active' | 'completed';

export interface ContractProgress {
  contractId: string;
  status: ContractStatus;
  /** Текущий прогресс по каждому objective.id. */
  progress: Record<string, number>;
  /** Награда получена. */
  claimed: boolean;
}

/* --------------------------- Состояние игрока --------------------------- */

export interface PlayerStats {
  raidsCompleted: number;
  raidsFailed: number;
  enemiesKilled: number;
  /** Количество успешных эвакуаций по каждой зоне. */
  extractionsByZone: Record<string, number>;
  /** Суммарная стоимость вынесенного лута (по sellPrice). */
  extractedValue: number;
}

export interface HideoutState {
  /** Склад 8×8 → 10×8 → 10×10 → 12×10. */
  stash: GridState;
  /** Рюкзак: 4×4 → 5×4 → 5×5 → 6×5. */
  backpack: GridState;
  /** Сейф-контейнер: 1×1 → 1×2 → 2×2. */
  secure: GridState;
  /** Уровень медблока: 0 — не построен, 1..3. */
  medstationLevel: number;
  /** Уровень укрепления убежища: 0..1. */
  shelterLevel: number;
}

export interface PlayerState {
  version: number;
  credits: number;
  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;
  hideout: HideoutState;
  contracts: ContractProgress[];
  unlockedZones: string[];
  muted: boolean;
  stats: PlayerStats;
}

/* ------------------------------- Рейд ----------------------------------- */

export type RaidStatus = 'in_progress' | 'extracted' | 'dead';

export interface RaidModifiers {
  /** Суммарный процент к боевой мощи от синергий. */
  combatPowerPercent: number;
  /** Суммарный процент к лечению от синергий. */
  healingPercent: number;
  /** Суммарный бонус к шансу редкой добычи. */
  rareLootPercent: number;
  /** Суммарная прибавка к максимальному щиту. */
  maxShieldFlat: number;
}

export type RaidLogKind = 'info' | 'loot' | 'combat' | 'heal' | 'damage' | 'system';

export interface RaidLogEntry {
  id: string;
  kind: RaidLogKind;
  text: string;
}

export interface RaidState {
  zoneId: string;
  /** Текущий узел рейда, 0..nodesPerRaid-1. */
  nodeIndex: number;
  status: RaidStatus;
  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;
  backpack: GridState;
  secure: GridState;
  /** instanceId предметов, которые были в рюкзаке на момент старта рейда (остаются на месте после эвакуации). */
  startingBackpackInstanceIds: string[];
  /** instanceId предметов, которые были в подсумке на момент старта рейда (остаются на месте после эвакуации). */
  startingSecureInstanceIds: string[];
  /** ID активных синергий, собранных в рюкзаке. */
  activeSynergies: string[];
  modifiers: RaidModifiers;
  log: RaidLogEntry[];
  /** Убито противников в этом рейде. */
  kills: number;
  /** Побеждён ли босс зоны в этом рейде. */
  bossDefeated: boolean;
  /** ID предметов, реально найденных в рейде (для целей контрактов). */
  foundItems: string[];
}

/* --------------------------- Итоги рейда -------------------------------- */

export interface RaidResult {
  id: string;
  zoneId: string;
  status: 'extracted' | 'dead';
  kills: number;
  bossDefeated: boolean;
  /** Все предметы, вынесенные из рейда (на склад + оставшиеся в рюкзаке/подсумке). */
  extractedItems: string[];
  /** Предметы, перенесённые на склад. */
  stashedItems: string[];
  /** Предметы, оставшиеся в рюкзаке после эвакуации (не поместились на склад). */
  keptInBackpack: string[];
  /** Предметы, оставшиеся/возвращённые в подсумок (не поместились на склад). */
  keptInSecure: string[];
  /** Предметы из рюкзака, потерянные при гибели. */
  lostItems: string[];
  /** Предметы из подсумка, сохранённые при гибели. */
  secureSavedItems: string[];
  /** Устаревшее поле для совместимости: авто-продажи больше нет, всегда пусто. */
  autoSold: { itemId: string; credits: number }[];
  /** Суммарная стоимость вынесенного лута (sellPrice). */
  extractedValue: number;
  /** Устаревшее поле для совместимости: всегда 0. */
  creditsFromOverflow: number;
  /** Пометки о прогрессе контрактов. */
  contractNotes: string[];
  log: RaidLogEntry[];
}

export interface GameState {
  version: number;
  player: PlayerState;
  raid: RaidState | null;
  lastResult: RaidResult | null;
}

/* ---------------------------- Апгрейды ---------------------------------- */

export type UpgradeId =
  | 'backpack_5x4'
  | 'backpack_5x5'
  | 'backpack_6x5'
  | 'secure_1x2'
  | 'secure_2x2'
  | 'stash_10x8'
  | 'stash_10x10'
  | 'stash_12x10'
  | 'medstation'
  | 'medstation_2'
  | 'medstation_3'
  | 'shelter_1';

export interface UpgradeDef {
  id: UpgradeId;
  name: string;
  description: string;
  /** Цена в целых кредитах. */
  price: number;
  /** Предыдущий апгрейд в цепочке, если есть. */
  requires?: UpgradeId;
}
