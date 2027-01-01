import { ITEMS_BY_ID, RARITY_LABELS } from '../data/items';
import { ZONES_BY_ID } from '../data/zones';
import type {
  GridState,
  ItemCategory,
  ItemDef,
  ItemRarity,
  PlayerState,
  RaidLogKind,
  RaidState,
  ZoneDef,
  ZoneThreat,
} from '../types/game';
import { autoPlace, cloneGrid } from './grid';
import { computeLoadout, getHealAmount, modifiersFromLoadout } from './loadout';

/* ==========================================================================
   SECTOR ZERO: EXTRACTION — движок рейда (7 узлов, выборы, бой, эвакуация)
   ========================================================================== */

export type RaidChoiceKind = 'loot' | 'sneak' | 'hack' | 'combat' | 'boss' | 'extract';
export type RiskLevel = 'low' | 'medium' | 'high' | 'extreme';

export interface RaidChoice {
  id: string;
  title: string;
  description: string;
  kind: RaidChoiceKind;
  risk: RiskLevel;
  /** Шанс успеха проверки 0..100. */
  chance?: number;
  enemyPower?: number;
  enemyName?: string;
  lootRolls?: number;
  /** Сколько бросков лута гарантированно редкие и выше. */
  rareRolls?: number;
  poolCategory?: ItemCategory;
  failDamageMin?: number;
  failDamageMax?: number;
  toolItemId?: string;
  toolName?: string;
  rewardItemId?: string;
  preview: string[];
  available: boolean;
  disabledReason?: string;
}

export const BOSS_POWER = 160;
const DECRYPTOR_ID = 'tech_decryptor';
const RARE_PLUS: ReadonlySet<ItemRarity> = new Set(['rare', 'epic', 'legendary']);
const RARITY_WEIGHT: Record<ItemRarity, number> = {
  common: 46,
  uncommon: 30,
  rare: 15,
  epic: 6,
  legendary: 2,
};

const ENEMY_NAMES: Record<ZoneThreat, readonly [string, string, string, string]> = {
  1: ['Караульный КПП', 'Патрульный', 'Стрелок с вышки', 'Боец заставы'],
  2: ['Охранник склада', 'Боец ЧОП', 'Пулемётчик дока', 'Штурмовик ангара'],
  3: ['Патруль тоннелей', 'Боец в гидрокостюме', 'Пулемётчик платформы', 'Штурмовик метро'],
  4: ['Дрон-охранник', 'Боевой андроид', 'Турель «Оса»', 'Кибер-страж'],
};

let logCounter = 0;
function nextLogId(): string {
  logCounter += 1;
  return `log_${Date.now().toString(36)}_${logCounter.toString(36)}`;
}

export function appendLog(raid: RaidState, kind: RaidLogKind, text: string): RaidState {
  return { ...raid, log: [...raid.log, { id: nextLogId(), kind, text }] };
}

/* --------------------------- Боевые формулы ----------------------------- */

/** Базовая угроза противника на узле по таблице база/шаг: T1 10/2, T2 27/5, T3 52/8, T4 86/11. */
export function enemyPowerFor(zone: ZoneDef, nodeIndex: number): number {
  const table: Record<number, { base: number; step: number }> = {
    1: { base: 10, step: 2 },
    2: { base: 27, step: 5 },
    3: { base: 52, step: 8 },
    4: { base: 86, step: 11 },
  };
  const row = table[zone.threat];
  if (!row) return 6 + zone.threat * 5 + nodeIndex * zone.threat;
  return row.base + nodeIndex * row.step;
}

/** Урон при победе: детерминированная формула от мощи и угрозы врага. */
export function combatWinDamage(enemyPower: number, playerPower: number, zoneThreat: number): number {
  if (playerPower <= 0) return 0;
  const floorDmg = zoneThreat === 1 ? 2 : zoneThreat * 4;
  return Math.max(floorDmg, enemyPower - Math.floor(playerPower * 0.35));
}

/** Урон при поражении в бою. */
export function combatLoseDamage(enemyPower: number, playerPower: number, zoneThreat: number): number {
  return Math.max(12 + zoneThreat * 4, enemyPower - Math.floor(playerPower * 0.25));
}

function raidPower(raid: RaidState): number {
  return computeLoadout(raid.backpack).weaponPower;
}

function hasItemInRaid(raid: RaidState, itemId: string): boolean {
  return (
    raid.backpack.items.some((item) => item.itemId === itemId) ||
    raid.secure.items.some((item) => item.itemId === itemId)
  );
}

/** Пересчитать синергии/модификаторы рейда; прирост макс. щита сразу даёт щит. */
export function syncRaidLoadout(raid: RaidState): RaidState {
  const stats = computeLoadout(raid.backpack);
  const delta = stats.maxShield - raid.maxShield;
  let shield = raid.shield;
  if (delta > 0) shield += delta;
  shield = Math.max(0, Math.min(shield, stats.maxShield));
  return {
    ...raid,
    activeSynergies: stats.activeSynergies,
    modifiers: modifiersFromLoadout(stats),
    maxShield: stats.maxShield,
    shield,
  };
}

/* ------------------------------ Урон ------------------------------------ */

function dealDamage(raid: RaidState, damage: number, prefix: string): RaidState {
  const dmg = Math.max(0, Math.round(damage));
  if (dmg <= 0) return raid;
  const absorbed = Math.min(raid.shield, dmg);
  const hpLoss = Math.min(raid.hp, dmg - absorbed);
  const shield = raid.shield - absorbed;
  const hp = raid.hp - hpLoss;
  const parts: string[] = [];
  if (absorbed > 0) parts.push(`щит −${absorbed}`);
  if (hpLoss > 0) parts.push(`HP −${hpLoss}`);
  let next = appendLog(
    raid,
    'damage',
    `${prefix}: ${dmg} урона (${parts.join(', ')}). HP ${hp}/${raid.maxHp}${shield > 0 ? `, щит ${shield}` : ''}.`,
  );
  next = { ...next, shield, hp };
  if (hp <= 0) {
    next = { ...next, hp: 0, status: 'dead' };
    next = appendLog(
      next,
      'system',
      'Ты потерял сознание. Рюкзак потерян, содержимое защищённого подсумка уцелело — часть вынесете на склад, часть вернётся в подсумок.',
    );
  }
  return next;
}

/* ------------------------------ Добыча ---------------------------------- */

function weightedPick(candidates: readonly string[]): string {
  const total = candidates.reduce((sum, id) => sum + (RARITY_WEIGHT[ITEMS_BY_ID[id]?.rarity ?? 'common'] ?? 1), 0);
  let roll = Math.random() * total;
  for (const id of candidates) {
    roll -= RARITY_WEIGHT[ITEMS_BY_ID[id]?.rarity ?? 'common'] ?? 1;
    if (roll < 0) return id;
  }
  return candidates[candidates.length - 1];
}

export function pickLootItem(
  zone: ZoneDef,
  rareChancePercent: number,
  opts: { rareOnly?: boolean; category?: ItemCategory } = {},
): string | null {
  const bossReward = zone.boss?.rewardItemId;
  let pool = zone.lootPool.filter((id) => ITEMS_BY_ID[id] && id !== bossReward);
  if (opts.category) {
    const filtered = pool.filter((id) => ITEMS_BY_ID[id].category === opts.category);
    if (filtered.length > 0) pool = filtered;
  }
  if (pool.length === 0) return null;

  const rarePool = pool.filter((id) => RARE_PLUS.has(ITEMS_BY_ID[id].rarity));
  const normalPool = pool.filter((id) => !RARE_PLUS.has(ITEMS_BY_ID[id].rarity));

  let candidates: string[];
  if (opts.rareOnly) {
    candidates = rarePool.length > 0 ? rarePool : pool;
  } else {
    const rareChance = 18 + Math.max(0, rareChancePercent);
    const roll = Math.random() * 100;
    if (roll < rareChance) {
      candidates = rarePool.length > 0 ? rarePool : normalPool.length > 0 ? normalPool : pool;
    } else {
      candidates = normalPool.length > 0 ? normalPool : pool;
    }
  }
  return weightedPick(candidates);
}

/** Положить найденный предмет в рюкзак (или подсумок). Возвращает обновлённый рейд. */
function grantLoot(raid: RaidState, itemId: string, sourceLabel?: string): RaidState {
  const def = ITEMS_BY_ID[itemId];
  if (!def) return raid;
  const source = sourceLabel ? `${sourceLabel}: ` : '';
  const details = `${def.name} [${RARITY_LABELS[def.rarity]}, ${def.sellPrice} кр.]`;

  let next = raid;
  const toBackpack = autoPlace(next.backpack, itemId);
  if (toBackpack.instance) {
    next = {
      ...next,
      backpack: toBackpack.grid,
      foundItems: [...next.foundItems, itemId],
    };
    next = syncRaidLoadout(next);
    return appendLog(next, 'loot', `${source}в рюкзак: ${details}.`);
  }
  const toSecure = autoPlace(next.secure, itemId);
  if (toSecure.instance) {
    next = {
      ...next,
      secure: toSecure.grid,
      foundItems: [...next.foundItems, itemId],
    };
    return appendLog(next, 'loot', `${source}в защищённый подсумок: ${details}.`);
  }
  return appendLog(next, 'damage', `${source}${details} — нет места ни в рюкзаке, ни в подсумке. Добыча брошена.`);
}

function rollLoot(raid: RaidState, zone: ZoneDef, choice: RaidChoice): RaidState {
  const rolls = choice.lootRolls ?? 0;
  const rareRolls = choice.rareRolls ?? 0;
  let next = raid;
  for (let i = 0; i < rolls; i += 1) {
    const itemId = pickLootItem(zone, next.modifiers.rareLootPercent, {
      rareOnly: i < rareRolls,
      category: choice.poolCategory,
    });
    if (!itemId) continue;
    next = grantLoot(next, itemId);
  }
  return next;
}

/* --------------------------- Генерация выборов --------------------------- */

function damageRangeLabel(min: number, max: number): string {
  return min === max ? `${min}` : `${min}–${max}`;
}

interface CheckParams {
  id: string;
  kind: 'loot' | 'sneak' | 'hack';
  title: string;
  description: string;
  risk: RiskLevel;
  chance: number;
  lootRolls: number;
  rareRolls?: number;
  poolCategory?: ItemCategory;
  failMin?: number;
  failMax?: number;
  toolName?: string;
  skillLabel: string;
}

function makeCheckChoice(params: CheckParams): RaidChoice {
  const preview: string[] = [];
  let available = true;
  let disabledReason: string | undefined;

  if (params.kind === 'hack') {
    preview.push(params.toolName ? `${params.toolName} в рюкзаке: взлом без риска` : 'Нужен инструмент');
  } else {
    preview.push(`Шанс успеха: ${params.chance}%`);
  }
  if (params.lootRolls > 0) {
    const rare = params.rareRolls ? `, ${params.rareRolls} редк.` : '';
    preview.push(`Добыча: ${params.lootRolls} предм.${rare}`);
  } else {
    preview.push('Без добычи');
  }
  if (params.kind !== 'hack' && params.failMin !== undefined) {
    preview.push(`Провал: урон ${damageRangeLabel(params.failMin, params.failMax ?? params.failMin)}`);
  }
  return {
    id: params.id,
    title: params.title,
    description: params.description,
    kind: params.kind,
    risk: params.risk,
    chance: params.chance,
    lootRolls: params.lootRolls,
    rareRolls: params.rareRolls,
    poolCategory: params.poolCategory,
    failDamageMin: params.failMin,
    failDamageMax: params.failMax,
    preview,
    available,
    disabledReason,
  };
}

interface CombatParams {
  id: string;
  title: string;
  description: string;
  risk: RiskLevel;
  enemyName: string;
  enemyPower: number;
  lootRolls: number;
  rareRolls?: number;
  kind?: 'combat' | 'boss';
  rewardItemId?: string;
  power: number;
  zoneThreat: number;
}

function makeCombatChoice(params: CombatParams): RaidChoice {
  const preview: string[] = [];
  preview.push(`Мощь отряда: ${params.power} · нужно: ${params.enemyPower}`);
  if (params.power >= params.enemyPower && params.power > 0) {
    const dmg = combatWinDamage(params.enemyPower, params.power, params.zoneThreat);
    preview.push(dmg > 0 ? `Победа гарантирована · урон ${dmg}` : `Победа гарантирована · урон ${dmg}`);
  } else {
    const dmg = combatLoseDamage(params.enemyPower, params.power, params.zoneThreat);
    preview.push(`Мощи не хватает · провал и урон ${dmg}`);
  }
  const rare = params.rareRolls ? `, ${params.rareRolls} редк.` : '';
  const reward = params.rewardItemId ? ` + трофей босса` : '';
  preview.push(`Добыча: ${params.lootRolls} предм.${rare}${reward}`);
  preview.push('Победа засчитывает +1 убитого');
  return {
    id: params.id,
    title: params.title,
    description: params.description,
    kind: params.kind ?? 'combat',
    risk: params.risk,
    enemyPower: params.enemyPower,
    enemyName: params.enemyName,
    lootRolls: params.lootRolls,
    rareRolls: params.rareRolls,
    rewardItemId: params.rewardItemId,
    preview,
    available: true,
  };
}

function makeExtractChoice(): RaidChoice {
  return {
    id: 'extract_flare',
    title: 'Вызвать ракету эвакуации',
    description:
      'Красная ракета взмывает над зоной. Рейд завершается: всё из рюкзака и подсумка переносится на склад по мере свободного места, остальное остаётся при тебе.',
    kind: 'extract',
    risk: 'low',
    preview: ['Рейд завершится успешно', 'Добыча и прогресс контрактов сохраняются'],
    available: true,
  };
}

/** Построить доступные тактические выборы для текущего узла рейда. */
export function buildRaidChoices(raid: RaidState, zone: ZoneDef): RaidChoice[] {
  const t = zone.threat;
  const names = ENEMY_NAMES[t];
  const power = raidPower(raid);
  const hasTool = hasItemInRaid(raid, DECRYPTOR_ID);
  const toolName = ITEMS_BY_ID[DECRYPTOR_ID].name;
  const node = raid.nodeIndex;
  const choices: RaidChoice[] = [];

  const addExtractIfAvailable = () => {
    if (node >= 2) choices.push(makeExtractChoice());
  };

  switch (node) {
    case 0: {
      choices.push(
        makeCheckChoice({
          id: 'n0_cache',
          kind: 'loot',
          title: 'Вскрыть ящик у входа',
          description: 'Заброшенный армейский ящик у КПП. Замок хлипкий, но под крышкой может ждать растяжка.',
          risk: 'medium',
          chance: 80,
          lootRolls: 1,
          failMin: 6 + t * 3,
          failMax: 12 + t * 3,
          skillLabel: 'Взлом',
        }),
        makeCheckChoice({
          id: 'n0_sneak',
          kind: 'sneak',
          title: 'Разведать подступы',
          description: 'Ты обходишь посты по периметру, не привлекая внимания и не рискуя снаряжением.',
          risk: 'low',
          chance: 86 - t * 4,
          lootRolls: 0,
          failMin: 5 + t * 2,
          failMax: 10 + t * 2,
          skillLabel: 'Скрытность',
        }),
        makeCombatChoice({
          id: 'n0_patrol',
          title: 'Снять часового',
          description: 'Одинокий караульный у входа. Быстрый бой откроет дорогу вглубь зоны и даст трофей.',
          risk: 'medium',
          enemyName: names[0],
          enemyPower: enemyPowerFor(zone, 0),
          lootRolls: 1,
          power,
          zoneThreat: t,
        }),
      );
      break;
    }
    case 1: {
      choices.push(
        makeCheckChoice({
          id: 'n1_sneak',
          kind: 'sneak',
          title: 'Тихо обойти патруль',
          description: 'Патруль проходит по соседнему пролёту. Можно проскользнуть вдоль стены без боя.',
          risk: 'low',
          chance: 82 - t * 4,
          lootRolls: 0,
          failMin: 7 + t * 3,
          failMax: 13 + t * 3,
          skillLabel: 'Скрытность',
        }),
        makeCheckChoice({
          id: 'n1_cache',
          kind: 'loot',
          title: 'Обыскать подсобку',
          description: 'Захламлённое помещение с ящиками и шкафчиками. Можно найти два предмета, но есть шанс задеть сигнализацию.',
          risk: 'medium',
          chance: 75,
          lootRolls: 2,
          failMin: 7 + t * 3,
          failMax: 13 + t * 3,
          skillLabel: 'Обыск',
        }),
        makeCombatChoice({
          id: 'n1_post',
          title: 'Выбить пост охраны',
          description: 'Укреплённый пост перекрывает короткий путь. Победа даст трофей и засчитает убитого.',
          risk: 'medium',
          enemyName: names[0],
          enemyPower: enemyPowerFor(zone, 1) + 1,
          lootRolls: 1,
          power,
          zoneThreat: t,
        }),
      );
      break;
    }
    case 2: {
      if (hasTool) {
        choices.push({
          id: 'n2_safe',
          title: 'Вскрыть сейф дешифратором',
          description: 'Электронный замок сейфа не устоит против дешифратора: тихо, быстро и без риска.',
          kind: 'hack',
          risk: 'low',
          chance: 100,
          lootRolls: 2,
          rareRolls: 1,
          toolName,
          preview: [`${toolName} в рюкзаке: взлом без риска`, 'Добыча: 2 предм., 1 редк.+'],
          available: true,
        });
      } else {
        choices.push(
          makeCheckChoice({
            id: 'n2_safe',
            kind: 'loot',
            title: 'Вскрыть сейф вручную',
            description: 'Сейф с электронным замком. Без дешифратора придётся подбирать код наугад — при ошибке сработает тревога.',
            risk: 'medium',
            chance: 62 - t * 3,
            lootRolls: 2,
            rareRolls: 1,
            failMin: 9 + t * 3,
            failMax: 15 + t * 3,
            skillLabel: 'Взлом',
          }),
        );
      }
      choices.push(
        makeCombatChoice({
          id: 'n2_ambush',
          title: 'Устроить засаду на караул',
          description: 'Караул возвращается с обхода. Засада даст два трофея, если хватит мощи.',
          risk: 'high',
          enemyName: names[1],
          enemyPower: enemyPowerFor(zone, 2) + 2,
          lootRolls: 2,
          power,
          zoneThreat: t,
        }),
      );
      break;
    }
    case 3: {
      choices.push(
        makeCheckChoice({
          id: 'n3_medbay',
          kind: 'loot',
          title: 'Обыскать медблок',
          description: 'Шкафы с медикаментами и перевязочными материалами. Безопасно и полезно: два медицинских предмета.',
          risk: 'low',
          chance: 100,
          lootRolls: 2,
          poolCategory: 'medical',
          skillLabel: 'Обыск',
        }),
        makeCheckChoice({
          id: 'n3_vent',
          kind: 'sneak',
          title: 'Проскользнуть по вентиляции',
          description: 'Узкий технический лаз позволяет обойти охрану без боя. Риск — застрять или нашуметь.',
          risk: 'low',
          chance: 78 - t * 3,
          lootRolls: 0,
          failMin: 9 + t * 3,
          failMax: 15 + t * 3,
          skillLabel: 'Скрытность',
        }),
        makeCombatChoice({
          id: 'n3_heavy',
          title: 'Пробиться через тяжёлого',
          description: 'Тяжёлый боец в броне перекрывает проход. Опасный бой, но награда — два предмета и убитый.',
          risk: 'high',
          enemyName: names[1],
          enemyPower: enemyPowerFor(zone, 3) + 3,
          lootRolls: 2,
          power,
          zoneThreat: t,
        }),
      );
      break;
    }
    case 4: {
      choices.push(
        makeCombatChoice({
          id: 'n4_convoy',
          title: 'Атаковать конвой',
          description: 'Вооружённый конвой с ценным грузом. Очень опасен, но среди добычи гарантированно будет редкий предмет.',
          risk: 'extreme',
          enemyName: names[2],
          enemyPower: enemyPowerFor(zone, 4) + 4,
          lootRolls: 2,
          rareRolls: 1,
          power,
          zoneThreat: t,
        }),
        makeCheckChoice({
          id: 'n4_wall',
          kind: 'loot',
          title: 'Тайник за фальшстеной',
          description: 'Скрытая ниша за панелью. Внутри два предмета, один из них редкий, но панель может издать шум.',
          risk: 'medium',
          chance: 78,
          lootRolls: 2,
          rareRolls: 1,
          failMin: 9 + t * 3,
          failMax: 15 + t * 3,
          skillLabel: 'Поиск',
        }),
        makeCheckChoice({
          id: 'n4_terminal',
          kind: 'hack',
          title: 'Взломать терминал',
          description: 'Серверный терминал с данными и координатами складов. Дешифратор вскрывает его без шума.',
          risk: 'low',
          chance: 100,
          lootRolls: 2,
          rareRolls: 2,
          toolName,
          skillLabel: 'Взлом',
        }),
      );
      if (!hasTool) {
        const terminal = choices[choices.length - 1];
        terminal.available = false;
        terminal.disabledReason = `Нужен «${toolName}» в рюкзаке или подсумке`;
        terminal.preview = [`Нужен «${toolName}»`, 'Добыча: 2 предм., 2 редк.+'];
      }
      break;
    }
    case 5: {
      choices.push(
        makeCombatChoice({
          id: 'n5_elite',
          title: 'Сразиться с элитой',
          description: 'Элитный боец зоны. Победа засчитает убийство и принесёт два предмета, один из них редкий.',
          risk: 'high',
          enemyName: names[3],
          enemyPower: enemyPowerFor(zone, 5) + 4,
          lootRolls: 2,
          rareRolls: 1,
          power,
          zoneThreat: t,
        }),
        makeCheckChoice({
          id: 'n5_armory',
          kind: 'loot',
          title: 'Зачистить оружейный сейф',
          description: 'Сейф с замком-ловушкой. Внутри два предмета, включая редкий, но вскрытие может пойти не по плану.',
          risk: 'medium',
          chance: 76,
          lootRolls: 2,
          rareRolls: 1,
          failMin: 10 + t * 3,
          failMax: 16 + t * 3,
          skillLabel: 'Взлом',
        }),
        makeCheckChoice({
          id: 'n5_shadow',
          kind: 'sneak',
          title: 'Отсидеться в тени',
          description: 'Переждать смену караула в слепой зоне камер. Без добычи, но с минимальным риском.',
          risk: 'low',
          chance: 88 - t * 4,
          lootRolls: 0,
          failMin: 6 + t * 2,
          failMax: 12 + t * 2,
          skillLabel: 'Скрытность',
        }),
      );
      break;
    }
    default: {
      // Финальный узел (7/7). После любого выживания рейд завершается эвакуацией.
      if (zone.boss) {
        choices.push(
          makeCombatChoice({
            id: 'n6_boss',
            kind: 'boss',
            title: `Штурм терминала: ${zone.boss.name}`,
            description: zone.boss.description,
            risk: 'extreme',
            enemyName: zone.boss.name,
            enemyPower: BOSS_POWER,
            lootRolls: 2,
            rareRolls: 1,
            rewardItemId: zone.boss.rewardItemId,
            power,
            zoneThreat: t,
          }),
        );
      } else {
        choices.push(
          makeCombatChoice({
            id: 'n6_breakthrough',
            title: 'Прорыв к точке эвакуации',
            description: 'Последний заслон на выходе из зоны. Победа засчитает убитого и даст два трофея.',
            risk: 'high',
            enemyName: names[3],
            enemyPower: enemyPowerFor(zone, 6) + 3,
            lootRolls: 2,
            rareRolls: 1,
            power,
            zoneThreat: t,
          }),
        );
      }
      choices.push(
        makeCheckChoice({
          id: 'n6_cache',
          kind: 'loot',
          title: 'Вскрыть финальный тайник',
          description: 'Главный тайник маршрута: три предмета, один гарантированно редкий. Замок может быть с сюрпризом.',
          risk: 'high',
          chance: 75,
          lootRolls: 3,
          rareRolls: 1,
          failMin: 11 + t * 3,
          failMax: 17 + t * 3,
          skillLabel: 'Поиск',
        }),
        makeCheckChoice({
          id: 'n6_quiet',
          kind: 'sneak',
          title: 'Обойти кордон стороной',
          description: 'Сервисный коридор выводит прямо к точке эвакуации. Можно прихватить один предмет по пути.',
          risk: 'low',
          chance: 84 - t * 2,
          lootRolls: 1,
          failMin: 7 + t * 2,
          failMax: 13 + t * 2,
          skillLabel: 'Скрытность',
        }),
      );
      break;
    }
  }

  addExtractIfAvailable();
  return choices;
}

/* ----------------------------- Старт рейда ------------------------------ */

export function createRaidState(zone: ZoneDef, player: PlayerState): RaidState {
  const backpack = cloneGrid(player.hideout.backpack);
  const secure = cloneGrid(player.hideout.secure);
  const loadout = computeLoadout(backpack);
  const hp = Math.max(1, Math.min(player.hp, player.maxHp));

  let raid: RaidState = {
    zoneId: zone.id,
    nodeIndex: 0,
    status: 'in_progress',
    hp,
    maxHp: player.maxHp,
    shield: loadout.maxShield,
    maxShield: loadout.maxShield,
    backpack,
    secure,
    startingBackpackInstanceIds: backpack.items.map((item) => item.instanceId),
    startingSecureInstanceIds: secure.items.map((item) => item.instanceId),
    activeSynergies: loadout.activeSynergies,
    modifiers: modifiersFromLoadout(loadout),
    log: [],
    kills: 0,
    bossDefeated: false,
    foundItems: [],
  };

  raid = appendLog(raid, 'system', `Высадка в зоне «${zone.name}» (угроза ${zone.threat}). Узлов: ${zone.nodesPerRaid}.`);
  if (loadout.hasWeapon) {
    raid = appendLog(
      raid,
      'info',
      `Боевая мощь: ${loadout.weaponPower}${loadout.combatPowerPercent ? ` (+${loadout.combatPowerPercent}% от синергии)` : ''}. Щит: ${loadout.maxShield}. HP: ${hp}/${raid.maxHp}.`,
    );
  } else {
    raid = appendLog(raid, 'damage', 'В рюкзаке нет оружия — в бою придётся несладко.');
  }
  if (!loadout.hasMedical && !computeLoadout(secure).hasMedical) {
    raid = appendLog(raid, 'info', 'В рюкзаке нет медикаментов — подлечиться в рейде будет нечем.');
  }
  if (loadout.activeSynergies.length > 0) {
    raid = appendLog(raid, 'info', `Активные синергии: ${loadout.activeSynergies.length} из 4.`);
  }
  return raid;
}

/* --------------------------- Разрешение выбора --------------------------- */

function finishNode(next: RaidState, zone: ZoneDef): RaidState {
  if (next.status !== 'in_progress') return next;
  const lastIndex = zone.nodesPerRaid - 1;
  if (next.nodeIndex >= lastIndex) {
    let finished = appendLog(
      next,
      'system',
      'Маршрут из 7 узлов пройден. Ты выходишь к финальной точке эвакуации.',
    );
    finished = { ...finished, status: 'extracted' };
    return finished;
  }
  return { ...next, nodeIndex: next.nodeIndex + 1 };
}

export function resolveRaidChoice(raid: RaidState, zone: ZoneDef, choiceId: string): RaidState {
  if (raid.status !== 'in_progress') return raid;
  const choice = buildRaidChoices(raid, zone).find((entry) => entry.id === choiceId);
  if (!choice || !choice.available) return raid;

  let next = appendLog(
    raid,
    'system',
    `Узел ${raid.nodeIndex + 1}/7 — «${choice.title}».`,
  );

  switch (choice.kind) {
    case 'extract': {
      next = appendLog(
        next,
        'system',
        'Сигнальная ракета взмывает в небо. Эвакуация вызвана — ты покидаешь зону.',
      );
      return { ...next, status: 'extracted' };
    }

    case 'boss':
    case 'combat': {
      const power = raidPower(next);
      const enemyPower = choice.enemyPower ?? 0;
      const enemyName = choice.enemyName ?? 'Противник';
      if (power > 0 && power >= enemyPower) {
        const damage = combatWinDamage(enemyPower, power, zone.threat);
        next = appendLog(
          next,
          'combat',
          `Бой с «${enemyName}» (угроза ${enemyPower}): мощь ${power} — победа!`,
        );
        if (damage > 0) {
          next = dealDamage(next, damage, 'В бою ты ранен');
        } else {
          next = appendLog(next, 'combat', 'Броня и напор: урона удалось избежать.');
        }
        if (next.status === 'in_progress') {
          next = { ...next, kills: next.kills + 1 };
          if (choice.kind === 'boss') {
            next = { ...next, bossDefeated: true };
            next = appendLog(next, 'combat', `Босс «${enemyName}» уничтожен!`);
            if (choice.rewardItemId) {
              next = grantLoot(next, choice.rewardItemId, 'Трофей босса');
            }
          }
          next = rollLoot(next, zone, choice);
        }
      } else {
        const damage = combatLoseDamage(enemyPower, power, zone.threat);
        next = appendLog(
          next,
          'combat',
          power > 0
            ? `Бой с «${enemyName}» (угроза ${enemyPower}): мощь ${power} — не хватает. Ты отступаешь.`
            : `Бой с «${enemyName}» (угроза ${enemyPower}): без оружия ты обречён.`,
        );
        next = dealDamage(next, damage, 'В бою ты тяжело ранен');
      }
      break;
    }

    case 'loot':
    case 'sneak':
    case 'hack': {
      const chance = choice.kind === 'hack' ? 100 : choice.chance ?? 100;
      const success = Math.floor(Math.random() * 100) < chance;
      if (success) {
        if (choice.kind === 'sneak') {
          next = appendLog(next, 'info', `Скрытность сработала (шанс ${chance}%): ты проходишь незамеченным.`);
        } else if (choice.kind === 'hack') {
          next = appendLog(next, 'info', `Взлом выполнен${choice.toolName ? ` (${choice.toolName})` : ''}.`);
        } else {
          next = appendLog(next, 'info', `Проверка пройдена (шанс ${chance}%).`);
        }
        next = rollLoot(next, zone, choice);
      } else {
        const min = choice.failDamageMin ?? 4;
        const max = Math.max(min, choice.failDamageMax ?? min);
        const damage = min + Math.floor(Math.random() * (max - min + 1));
        next = appendLog(next, 'info', `Провал проверки (шанс ${chance}%): сработала тревога.`);
        next = dealDamage(next, damage, 'Ты получил урон');
      }
      break;
    }
  }

  next = finishNode(next, zone);
  return syncRaidLoadout(next);
}

/* --------------------------- Расходники в рейде -------------------------- */

export interface RaidConsumableGroup {
  itemId: string;
  grid: 'backpack' | 'secure';
  instanceIds: string[];
  def: ItemDef;
  /** Лечение с учётом синергии. */
  heal: number;
}

export function getRaidConsumables(raid: RaidState): RaidConsumableGroup[] {
  const healingPercent = computeLoadout(raid.backpack).healingPercent;
  const groups: RaidConsumableGroup[] = [];
  const scan = (grid: GridState, gridKind: 'backpack' | 'secure') => {
    for (const instance of grid.items) {
      const def = ITEMS_BY_ID[instance.itemId];
      if (!def || !def.consumable || !def.stats.heal) continue;
      const heal = gridKind === 'backpack' ? getHealAmount(def, healingPercent) : def.stats.heal;
      const existing = groups.find((group) => group.itemId === def.id && group.grid === gridKind);
      if (existing) {
        existing.instanceIds.push(instance.instanceId);
      } else {
        groups.push({ itemId: def.id, grid: gridKind, instanceIds: [instance.instanceId], def, heal });
      }
    }
  };
  scan(raid.backpack, 'backpack');
  scan(raid.secure, 'secure');
  return groups;
}

export function useRaidConsumable(raid: RaidState, instanceId: string): RaidState | null {
  if (raid.status !== 'in_progress') return null;
  if (raid.hp >= raid.maxHp) return null;

  const healingPercent = computeLoadout(raid.backpack).healingPercent;

  const findIn = (grid: GridState) => grid.items.find((item) => item.instanceId === instanceId);
  let gridKind: 'backpack' | 'secure' | null = null;
  let instance = findIn(raid.backpack);
  if (instance) gridKind = 'backpack';
  else {
    instance = findIn(raid.secure);
    if (instance) gridKind = 'secure';
  }
  if (!instance || !gridKind) return null;

  const def = ITEMS_BY_ID[instance.itemId];
  if (!def || !def.consumable || !def.stats.heal) return null;

  const healed = gridKind === 'backpack' ? getHealAmount(def, healingPercent) : def.stats.heal;
  const nextHp = Math.min(raid.maxHp, raid.hp + healed);
  const actualHeal = nextHp - raid.hp;

  const strip = (grid: GridState): GridState => ({
    ...grid,
    items: grid.items.filter((item) => item.instanceId !== instanceId),
  });

  let next: RaidState = {
    ...raid,
    hp: nextHp,
    backpack: gridKind === 'backpack' ? strip(raid.backpack) : raid.backpack,
    secure: gridKind === 'secure' ? strip(raid.secure) : raid.secure,
  };
  next = syncRaidLoadout(next);

  const synergyNote = gridKind === 'backpack' && healingPercent > 0 ? ` (синергия +${healingPercent}%)` : '';
  next = appendLog(
    next,
    'heal',
    `Использовано «${def.name}»${synergyNote}: +${actualHeal} HP. HP ${next.hp}/${next.maxHp}.`,
  );
  return next;
}

/** Зона по id рейда (для UI). */
export function getRaidZone(raid: RaidState): ZoneDef {
  return ZONES_BY_ID[raid.zoneId];
}
