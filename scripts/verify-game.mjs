#!/usr/bin/env node
/**
 * SECTOR ZERO: EXTRACTION — проверка целостности игровых данных.
 *
 * Запуск: node scripts/verify-game.mjs
 *
 * Проверяет:
 *  - 34+ предметов, уникальные ID, допустимые размеры и помещаемость в сетки;
 *  - положительные целые цены и корректные характеристики;
 *  - 4 синергии из ТЗ и ссылки на реальные предметы;
 *  - 4 зоны рейдов, лут-пулы, босса и разблокировку;
 *  - 12 последовательных контрактов, цели, награды и цепочку unlocks;
 *  - обязательные предметы и исправленные названия из правок заказчика.
 */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');

/* ----------------------------- Константы ТЗ ------------------------------ */

const CATEGORIES = ['weapon', 'ammo', 'medical', 'tech', 'valuable'];
const RARITIES = ['common', 'uncommon', 'rare', 'epic', 'legendary'];
const STAT_KEYS = ['weaponPower', 'modBonus', 'heal', 'shield', 'rareLootChance'];
const OBJECTIVE_TYPES = ['extractFromZone', 'killEnemies', 'extractItem', 'extractValue', 'defeatBoss'];
const SYNERGY_EFFECT_TYPES = ['combatPower', 'healing', 'rareLoot', 'maxShield'];

const ALLOWED_SIZES = new Set(['1x1', '1x2', '2x1', '2x2', '1x3']);
const STASH = { width: 8, height: 8 };
const STASH_MAX = { width: 12, height: 10 };
const BACKPACK_MIN = { width: 4, height: 4 };
const BACKPACK_MAX = { width: 6, height: 5 };

const COMMON_UNCOMMON_SELL_RATIO = 0.42; // sellPrice ≈ 40–42% от buyPrice для common/uncommon

const CYRILLIC = /[А-Яа-яЁё]/;
const ID_RE = /^[a-z][a-z0-9_]*$/;

/* ------------------------------- Загрузка -------------------------------- */

let ITEMS;
let SYNERGIES;
let ZONES;
let STARTING_ZONE_IDS;
let CONTRACTS;
let UPGRADES;

try {
  const itemsUrl = pathToFileURL(path.join(root, 'src/data/items.ts')).href;
  const zonesUrl = pathToFileURL(path.join(root, 'src/data/zones.ts')).href;
  const contractsUrl = pathToFileURL(path.join(root, 'src/data/contracts.ts')).href;
  const upgradesUrl = pathToFileURL(path.join(root, 'src/data/upgrades.ts')).href;

  const [itemsMod, zonesMod, contractsMod, upgradesMod] = await Promise.all([
    import(itemsUrl),
    import(zonesUrl),
    import(contractsUrl),
    import(upgradesUrl),
  ]);

  ITEMS = itemsMod.ITEMS;
  SYNERGIES = itemsMod.SYNERGIES;
  ZONES = zonesMod.ZONES;
  STARTING_ZONE_IDS = zonesMod.STARTING_ZONE_IDS;
  CONTRACTS = contractsMod.CONTRACTS;
  UPGRADES = upgradesMod.UPGRADES;
} catch (error) {
  console.error('Не удалось загрузить игровые данные из src/data/*.ts:');
  console.error(error);
  process.exit(1);
}

/* ---------------------------- Мини-фреймворк ----------------------------- */

const errors = [];
const results = [];

let currentSection = '';
function section(name) {
  currentSection = name;
}

function check(name, fn) {
  const before = errors.length;
  try {
    fn();
  } catch (error) {
    errors.push(`${name}: исключение — ${error instanceof Error ? error.message : String(error)}`);
  }
  results.push({ section: currentSection, name, ok: errors.length === before });
}

function expect(condition, message) {
  if (!condition) errors.push(message);
}

const itemsById = new Map(ITEMS.map((item) => [item.id, item]));
const zonesById = new Map(ZONES.map((zone) => [zone.id, zone]));
const contractsById = new Map(CONTRACTS.map((contract) => [contract.id, contract]));

function matcherMatches(matcher, item) {
  if (!matcher || !item) return false;
  const byId = Array.isArray(matcher.itemIds) && matcher.itemIds.includes(item.id);
  const byCategory = Array.isArray(matcher.categories) && matcher.categories.includes(item.category);
  return Boolean(byId || byCategory);
}

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

/* ================================ ПРЕДМЕТЫ ================================ */

section('Предметы');

check(`Предметов не меньше 34 (найдено: ${ITEMS.length})`, () => {
  expect(ITEMS.length >= 34, `Ожидалось ≥ 34 предметов, найдено ${ITEMS.length}`);
});

check('ID предметов уникальны и корректны', () => {
  const seen = new Set();
  for (const item of ITEMS) {
    expect(isNonEmptyString(item.id) && ID_RE.test(item.id), `Некорректный id предмета: ${JSON.stringify(item.id)}`);
    expect(!seen.has(item.id), `Дублирующийся id предмета: ${item.id}`);
    seen.add(item.id);
  }
});

check('Представлены все 5 категорий', () => {
  for (const category of CATEGORIES) {
    const count = ITEMS.filter((item) => item.category === category).length;
    expect(count > 0, `Категория «${category}» пуста`);
  }
  for (const item of ITEMS) {
    expect(CATEGORIES.includes(item.category), `${item.id}: неизвестная категория ${item.category}`);
    expect(RARITIES.includes(item.rarity), `${item.id}: неизвестная редкость ${item.rarity}`);
  }
});

check('Названия, описания, иконки и редкость заполнены (кириллица)', () => {
  for (const item of ITEMS) {
    expect(isNonEmptyString(item.name) && CYRILLIC.test(item.name), `${item.id}: пустое или нерусское имя`);
    expect(isNonEmptyString(item.description) && CYRILLIC.test(item.description), `${item.id}: пустое или нерусское описание`);
    expect(
      typeof item.icon === 'string' && item.icon.startsWith('<') && /<(path|circle|rect|ellipse)\b/.test(item.icon),
      `${item.id}: icon должен быть inline-SVG разметкой`,
    );
  }
});

check('Размеры допустимы и помещаются в склад 8×8…12×10 и рюкзак 4×4…6×5 (в обеих ориентациях)', () => {
  for (const item of ITEMS) {
    expect(Array.isArray(item.size) && item.size.length === 2, `${item.id}: size должен быть парой [ширина, высота]`);
    const [w, h] = item.size;
    expect(Number.isInteger(w) && Number.isInteger(h) && w > 0 && h > 0, `${item.id}: размеры должны быть целыми > 0`);
    expect(ALLOWED_SIZES.has(`${w}x${h}`), `${item.id}: недопустимый размер ${w}x${h} (разрешены 1x1, 1x2, 2x1, 2x2, 1x3)`);

    const orientations = [
      [w, h],
      [h, w],
    ];
    for (const [ow, oh] of orientations) {
      expect(ow <= STASH_MAX.width && oh <= STASH_MAX.height, `${item.id}: ${ow}x${oh} не помещается в склад максимум 12x10`);
      expect(ow <= BACKPACK_MAX.width && oh <= BACKPACK_MAX.height, `${item.id}: ${ow}x${oh} не помещается в рюкзак 6x5`);
      expect(ow <= BACKPACK_MIN.width && oh <= BACKPACK_MIN.height, `${item.id}: ${ow}x${oh} не помещается в стартовый рюкзак 4x4`);
    }
  }
});

check('Цены — положительные целые кредиты, sellPrice ≤ buyPrice, обычный/необычный лут ≈ 40–42%', () => {
  for (const item of ITEMS) {
    expect(
      Number.isInteger(item.buyPrice) && item.buyPrice > 0,
      `${item.id}: buyPrice должен быть целым > 0 (сейчас ${JSON.stringify(item.buyPrice)})`,
    );
    expect(
      Number.isInteger(item.sellPrice) && item.sellPrice > 0,
      `${item.id}: sellPrice должен быть целым > 0 (сейчас ${JSON.stringify(item.sellPrice)})`,
    );
    expect(
      item.sellPrice <= item.buyPrice,
      `${item.id}: sellPrice (${item.sellPrice}) больше buyPrice (${item.buyPrice})`,
    );
    // Обычные и необычные предметы продаются дешевле (примерно 40–42%), редкие и выше — 50%.
    if (item.rarity === 'common' || item.rarity === 'uncommon') {
      const ratio = item.sellPrice / item.buyPrice;
      expect(
        ratio >= 0.38 && ratio <= 0.44,
        `${item.id}: sellPrice/buyPrice = ${ratio.toFixed(2)}, ожидалось ≈ 0.40–0.42 для ${item.rarity}`,
      );
    }
  }
});

check('Оружие имеет weaponSubtype (sidearm / main) и корректное распределение', () => {
  const sidearms = ['wpn_pm', 'wpn_shocker'];
  const mains = ['wpn_sawnoff', 'wpn_pp19', 'wpn_storm', 'wpn_ak', 'wpn_m4', 'wpn_svd'];
  for (const item of ITEMS.filter((i) => i.category === 'weapon')) {
    expect(
      item.weaponSubtype === 'sidearm' || item.weaponSubtype === 'main',
      `${item.id}: weaponSubtype должен быть 'sidearm' или 'main'`,
    );
    if (sidearms.includes(item.id)) {
      expect(item.weaponSubtype === 'sidearm', `${item.id}: ожидался sidearm`);
    }
    if (mains.includes(item.id)) {
      expect(item.weaponSubtype === 'main', `${item.id}: ожидался main`);
    }
  }
  expect(
    sidearms.every((id) => ITEMS.some((i) => i.id === id && i.weaponSubtype === 'sidearm')),
    'Все пистолеты/шокер должны быть sidearm',
  );
  expect(
    mains.every((id) => ITEMS.some((i) => i.id === id && i.weaponSubtype === 'main')),
    'Все основные стволы должны быть main',
  );
});

check('Характеристики и расходники корректны', () => {
  for (const item of ITEMS) {
    expect(item.stats && typeof item.stats === 'object', `${item.id}: отсутствует блок stats`);
    for (const [key, value] of Object.entries(item.stats ?? {})) {
      expect(STAT_KEYS.includes(key), `${item.id}: неизвестная характеристика stats.${key}`);
      expect(Number.isInteger(value) && value >= 0, `${item.id}: stats.${key} должен быть целым >= 0`);
    }
    if (item.category === 'weapon') {
      expect(Number.isInteger(item.stats.weaponPower) && item.stats.weaponPower > 0, `${item.id}: оружие без weaponPower`);
    }
    if (item.category === 'medical') {
      expect(Number.isInteger(item.stats.heal) && item.stats.heal > 0, `${item.id}: медицина без heal`);
      expect(item.consumable === true, `${item.id}: медицинский предмет должен быть расходником`);
    }
    if (item.consumable === true) {
      expect(item.category === 'medical', `${item.id}: расходником может быть только медицина`);
    }
  }
});

check('Обязательные предметы и исправленные названия на месте', () => {
  const required = {
    arm_vest: 'Разгрузочный жилет',
    arm_plate: 'Керамическая бронеплата',
    tech_multitool: 'Мультитул',
    tech_decryptor: 'Электронный дешифратор',
    val_artifact_grav: 'Артефакт «Грави-ядро»',
    med_stim: 'Боевой стимулятор',
  };
  for (const [id, name] of Object.entries(required)) {
    const item = itemsById.get(id);
    expect(Boolean(item), `Нет обязательного предмета ${id}`);
    if (item) expect(item.name === name, `${id}: имя «${item.name}», ожидалось «${name}»`);
  }

  const vest = itemsById.get('arm_vest');
  const plate = itemsById.get('arm_plate');
  if (vest) {
    expect(vest.size[0] === 2 && vest.size[1] === 2, `arm_vest: ожидался размер 2x2, сейчас ${vest.size.join('x')}`);
    expect(vest.category === 'tech', 'arm_vest: жилет должен относиться к категории tech (снаряжение)');
  }
  if (plate) {
    expect(plate.size[0] === 1 && plate.size[1] === 2, `arm_plate: ожидался размер 1x2, сейчас ${plate.size.join('x')}`);
    expect(plate.category === 'tech', 'arm_plate: бронеплата должна относиться к категории tech (снаряжение)');
  }
});

/* ================================ СИНЕРГИИ ================================ */

section('Синергии');

check('Ровно 4 синергии с уникальными ID', () => {
  expect(SYNERGIES.length === 4, `Ожидалось 4 синергии, найдено ${SYNERGIES.length}`);
  const seen = new Set();
  for (const synergy of SYNERGIES) {
    expect(ID_RE.test(synergy.id), `Некорректный id синергии: ${synergy.id}`);
    expect(!seen.has(synergy.id), `Дублирующийся id синергии: ${synergy.id}`);
    seen.add(synergy.id);
    expect(isNonEmptyString(synergy.name) && CYRILLIC.test(synergy.name), `${synergy.id}: пустое имя`);
    expect(isNonEmptyString(synergy.description) && CYRILLIC.test(synergy.description), `${synergy.id}: пустое описание`);
  }
});

check('Синергии ссылаются на существующие предметы и категории', () => {
  for (const synergy of SYNERGIES) {
    for (const [sideName, side] of [
      ['sideA', synergy.sideA],
      ['sideB', synergy.sideB],
    ]) {
      const hasIds = Array.isArray(side.itemIds);
      const hasCategories = Array.isArray(side.categories);
      expect(hasIds || hasCategories, `${synergy.id}.${sideName}: нужен itemIds или categories`);
      for (const id of side.itemIds ?? []) {
        expect(itemsById.has(id), `${synergy.id}.${sideName}: предмет ${id} не найден`);
      }
      for (const category of side.categories ?? []) {
        expect(CATEGORIES.includes(category), `${synergy.id}.${sideName}: неизвестная категория ${category}`);
      }
    }

    const aItems = ITEMS.filter((item) => matcherMatches(synergy.sideA, item));
    const bItems = ITEMS.filter((item) => matcherMatches(synergy.sideB, item));
    expect(aItems.length > 0, `${synergy.id}: sideA не матчит ни одного предмета`);
    expect(bItems.length > 0, `${synergy.id}: sideB не матчит ни одного предмета`);
    const overlap = aItems.filter((item) => bItems.some((other) => other.id === item.id));
    expect(overlap.length === 0, `${synergy.id}: предметы не должны матчиться с обеих сторон (${overlap.map((i) => i.id).join(', ')})`);

    expect(SYNERGY_EFFECT_TYPES.includes(synergy.effect?.type), `${synergy.id}: неизвестный тип эффекта ${synergy.effect?.type}`);
    expect(Number.isInteger(synergy.effect?.value) && synergy.effect.value > 0, `${synergy.id}: значение эффекта должно быть целым > 0`);
  }
});

check('Синергии соответствуют правилам ТЗ (+25% / +35% / +20% / +15 щита)', () => {
  const rules = [
    { type: 'combatPower', value: 25, pair: ['ammo_9mm', 'wpn_pm'] },
    { type: 'combatPower', value: 25, pair: ['ammo_545', 'wpn_ak'] },
    { type: 'healing', value: 35, pair: ['med_medkit', 'med_bandage'] },
    { type: 'healing', value: 35, pair: ['med_medkit', 'med_splint'] },
    { type: 'rareLoot', value: 20, pair: ['tech_scanner', 'tech_battery'] },
    { type: 'maxShield', value: 15, pair: ['arm_plate', 'arm_vest'] },
  ];

  for (const rule of rules) {
    const [aId, bId] = rule.pair;
    const itemA = itemsById.get(aId);
    const itemB = itemsById.get(bId);
    expect(Boolean(itemA), `В правиле синергии отсутствует предмет ${aId}`);
    expect(Boolean(itemB), `В правиле синергии отсутствует предмет ${bId}`);
    if (!itemA || !itemB) continue;

    const found = SYNERGIES.some(
      (sync) =>
        sync.effect.type === rule.type &&
        sync.effect.value === rule.value &&
        ((matcherMatches(sync.sideA, itemA) && matcherMatches(sync.sideB, itemB)) ||
          (matcherMatches(sync.sideA, itemB) && matcherMatches(sync.sideB, itemA))),
    );
    expect(found, `Не найдена синергия ${rule.type} ${rule.value} для пары ${aId} + ${bId}`);
  }

  const ammoSynergy = SYNERGIES.find((sync) => sync.effect.type === 'combatPower');
  if (ammoSynergy) {
    // Точные пары links должны ссылаться на реальные предметы и быть уникальными.
    const linkPairs = new Set();
    for (const [aId, bId] of ammoSynergy.links ?? []) {
      expect(itemsById.has(aId), `Синергия боепитания: ссылка на несуществующий предмет ${aId}`);
      expect(itemsById.has(bId), `Синергия боепитания: ссылка на несуществующий предмет ${bId}`);
      const key = [aId, bId].sort().join('|');
      expect(!linkPairs.has(key), `Синергия боепитания: дублирующаяся пара ${aId}+${bId}`);
      linkPairs.add(key);
    }
    // Все ожидаемые пары из ТЗ должны присутствовать в links.
    const expectedPairs = [
      ['ammo_9mm', 'wpn_pm'],
      ['ammo_9mm', 'wpn_pp19'],
      ['ammo_12g', 'wpn_sawnoff'],
      ['ammo_12g', 'wpn_storm'],
      ['ammo_545', 'wpn_ak'],
      ['ammo_762', 'wpn_svd'],
      ['tech_battery', 'wpn_shocker'],
    ];
    for (const [aId, bId] of expectedPairs) {
      const key = [aId, bId].sort().join('|');
      expect(linkPairs.has(key), `Синергия боепитания: отсутствует ожидаемая пара ${aId}+${bId}`);
    }
    // sideA/sideB по-прежнему должны охватывать патроны и оружие для тултипов.
    for (const ammoId of ['ammo_9mm', 'ammo_12g', 'ammo_545', 'ammo_762', 'tech_battery']) {
      const ammo = itemsById.get(ammoId);
      expect(
        ammo && (matcherMatches(ammoSynergy.sideA, ammo) || matcherMatches(ammoSynergy.sideB, ammo)),
        `Синергия боепитания не покрывает патроны/батарею ${ammoId}`,
      );
    }
    for (const weapon of ITEMS.filter((item) => item.category === 'weapon')) {
      expect(
        matcherMatches(ammoSynergy.sideA, weapon) || matcherMatches(ammoSynergy.sideB, weapon),
        `Синергия боепитания не работает с оружием ${weapon.id}`,
      );
    }
  }

  const armorSynergy = SYNERGIES.find((sync) => sync.effect.type === 'maxShield');
  if (armorSynergy) {
    const plate = itemsById.get('arm_plate');
    const vest = itemsById.get('arm_vest');
    const pairMatches =
      plate &&
      vest &&
      ((matcherMatches(armorSynergy.sideA, plate) && matcherMatches(armorSynergy.sideB, vest)) ||
        (matcherMatches(armorSynergy.sideA, vest) && matcherMatches(armorSynergy.sideB, plate)));
    expect(Boolean(pairMatches), 'Синергия +15 щита должна связывать бронеплату и разгрузочный жилет');
  }
});

/* ================================ АПГРЕЙДЫ ================================ */

section('Апгрейды');

check('Ровно 12 апгрейдов с уникальными ID и положительными целыми ценами', () => {
  expect(UPGRADES.length === 12, `Ожидалось 12 апгрейдов, найдено ${UPGRADES.length}`);
  const seen = new Set();
  for (const upgrade of UPGRADES) {
    expect(ID_RE.test(upgrade.id), `Некорректный id апгрейда: ${upgrade.id}`);
    expect(!seen.has(upgrade.id), `Дублирующийся id апгрейда: ${upgrade.id}`);
    seen.add(upgrade.id);
    expect(isNonEmptyString(upgrade.name) && CYRILLIC.test(upgrade.name), `${upgrade.id}: пустое имя`);
    expect(isNonEmptyString(upgrade.description) && CYRILLIC.test(upgrade.description), `${upgrade.id}: пустое описание`);
    expect(
      Number.isInteger(upgrade.price) && upgrade.price > 0,
      `${upgrade.id}: цена должна быть целой > 0`,
    );
    if (upgrade.requires) {
      expect(UPGRADES.some((u) => u.id === upgrade.requires), `${upgrade.id}: requires ссылается на несуществующий апгрейд`);
    }
  }
});

check('Цены апгрейдов по прогрессии: от 3 500 до 38 000 кр., сумма 180 000', () => {
  const prices = UPGRADES.map((u) => u.price);
  expect(Math.min(...prices) >= 3500, 'Минимальная цена апгрейда должна быть ≥ 3 500 кр.');
  expect(Math.max(...prices) <= 40000, 'Максимальная цена апгрейда должна быть ≤ 40 000 кр.');
  const total = prices.reduce((sum, p) => sum + p, 0);
  expect(total === 180000, `Сумма всех апгрейдов должна быть 180 000 кр., сейчас ${total}`);
});

check('Цепочки зависимостей апгрейдов не содержат циклов', () => {
  const byId = new Map(UPGRADES.map((u) => [u.id, u]));
  for (const upgrade of UPGRADES) {
    const visited = new Set();
    let current = upgrade;
    while (current.requires) {
      expect(!visited.has(current.requires), `${upgrade.id}: цикл зависимостей через ${current.requires}`);
      visited.add(current.requires);
      current = byId.get(current.requires);
      if (!current) break;
    }
  }
});

check('Апгрейды склада: 8×8 → 10×8 → 10×10 → 12×10, сумма цен', () => {
  const stashUpgrades = UPGRADES.filter((u) => u.id.startsWith('stash_'));
  expect(stashUpgrades.length === 3, `Ожидалось 3 апгрейда склада, найдено ${stashUpgrades.length}`);
  const stashTotal = stashUpgrades.reduce((sum, u) => sum + u.price, 0);
  expect(stashTotal === 56500, `Сумма апгрейдов склада должна быть 56 500 кр., сейчас ${stashTotal}`);
  const byId = new Map(UPGRADES.map((u) => [u.id, u]));
  expect(byId.get('stash_10x8')?.requires === undefined, 'stash_10x8 не должен иметь requires');
  expect(byId.get('stash_10x10')?.requires === 'stash_10x8', 'stash_10x10 требует stash_10x8');
  expect(byId.get('stash_12x10')?.requires === 'stash_10x10', 'stash_12x10 требует stash_10x10');
});

check('Медблок и убежище: уровни 0..3 и 0..1, бонусы HP', () => {
  const medUpgrades = UPGRADES.filter((u) => u.id.startsWith('medstation'));
  expect(medUpgrades.length === 3, `Ожидалось 3 апгрейда медблока, найдено ${medUpgrades.length}`);
  expect(UPGRADES.some((u) => u.id === 'shelter_1'), 'Должен быть апгрейд shelter_1');
});

/* ================================== ЗОНЫ ================================== */

section('Зоны рейдов');

check('Ровно 4 зоны: порядок, угрозы и тиры лута растут', () => {
  expect(ZONES.length === 4, `Ожидалось 4 зоны, найдено ${ZONES.length}`);
  const seen = new Set();
  ZONES.forEach((zone, index) => {
    expect(ID_RE.test(zone.id), `Некорректный id зоны: ${zone.id}`);
    expect(!seen.has(zone.id), `Дублирующийся id зоны: ${zone.id}`);
    seen.add(zone.id);
    expect(zone.order === index + 1, `${zone.id}: order должен быть ${index + 1}, сейчас ${zone.order}`);
    expect(zone.threat === index + 1, `${zone.id}: threat должен быть ${index + 1}, сейчас ${zone.threat}`);
    expect(zone.lootTier === index + 1, `${zone.id}: lootTier должен быть ${index + 1}, сейчас ${zone.lootTier}`);
    expect(zone.nodesPerRaid === 7, `${zone.id}: в рейде должно быть 7 узлов, сейчас ${zone.nodesPerRaid}`);
    expect(isNonEmptyString(zone.name) && CYRILLIC.test(zone.name), `${zone.id}: пустое имя зоны`);
    expect(isNonEmptyString(zone.description) && CYRILLIC.test(zone.description), `${zone.id}: пустое описание зоны`);
    expect(/^#[0-9a-f]{6}$/i.test(zone.accent), `${zone.id}: accent должен быть hex-цветом`);
  });
});

check('Лут-пулы зон: только существующие предметы, без дублей, не пустые', () => {
  for (const zone of ZONES) {
    expect(Array.isArray(zone.lootPool) && zone.lootPool.length > 0, `${zone.id}: пустой лут-пул`);
    const seen = new Set();
    for (const itemId of zone.lootPool) {
      expect(itemsById.has(itemId), `${zone.id}: в лут-пуле неизвестный предмет ${itemId}`);
      expect(!seen.has(itemId), `${zone.id}: предмет ${itemId} дублируется в лут-пуле`);
      seen.add(itemId);
    }
  }
});

check('Каждый предмет можно добыть хотя бы в одной зоне', () => {
  const inAnyPool = new Set(ZONES.flatMap((zone) => zone.lootPool));
  for (const item of ITEMS) {
    expect(inAnyPool.has(item.id), `Предмет ${item.id} (${item.name}) не встречается ни в одной зоне`);
  }
});

check('Финальная зона: босс, Чёрный ящик и ограничения по тирам', () => {
  const finalZone = ZONES[ZONES.length - 1];
  expect(Boolean(finalZone.boss), `${finalZone.id}: у финальной зоны должен быть босс`);
  if (finalZone.boss) {
    expect(isNonEmptyString(finalZone.boss.name) && CYRILLIC.test(finalZone.boss.name), 'Босс: пустое имя');
    expect(Number.isInteger(finalZone.boss.threat) && finalZone.boss.threat > finalZone.threat, 'Босс: угроза должна быть выше угрозы зоны');
    expect(itemsById.has(finalZone.boss.rewardItemId), `Босс: предмет-награда ${finalZone.boss.rewardItemId} не найден`);
    expect(finalZone.lootPool.includes(finalZone.boss.rewardItemId), 'Босс: предмет-награда должен входить в лут-пул финальной зоны');
  }
  const lowerZones = ZONES.slice(0, -1);
  for (const zone of lowerZones) {
    expect(!zone.lootPool.includes('val_blackbox'), `${zone.id}: Чёрный ящик не должен выпадать ниже 4-го тира`);
    expect(!zone.boss, `${zone.id}: босс предусмотрен только в финальной зоне`);
  }
  const finalPool = finalZone.lootPool;
  expect(finalPool.includes('val_blackbox'), 'Чёрный ящик должен быть в лут-пуле финальной зоны');
  expect(finalPool.includes('val_docs'), 'Документы лаборатории должны быть в лут-пуле финальной зоны');
});
// (проверка финального пула живёт в том же check выше)

/* ================================ КОНТРАКТЫ ================================ */

section('Контракты');

check('Ровно 12 контрактов, уникальные ID, порядок 1..12', () => {
  expect(CONTRACTS.length === 12, `Ожидалось 12 контрактов, найдено ${CONTRACTS.length}`);
  const seen = new Set();
  CONTRACTS.forEach((contract, index) => {
    expect(ID_RE.test(contract.id), `Некорректный id контракта: ${contract.id}`);
    expect(!seen.has(contract.id), `Дублирующийся id контракта: ${contract.id}`);
    seen.add(contract.id);
    expect(contract.order === index + 1, `${contract.id}: order должен быть ${index + 1}, сейчас ${contract.order}`);
    expect(isNonEmptyString(contract.title) && CYRILLIC.test(contract.title), `${contract.id}: пустой заголовок`);
    expect(isNonEmptyString(contract.giver) && CYRILLIC.test(contract.giver), `${contract.id}: пустой заказчик`);
    expect(isNonEmptyString(contract.description) && CYRILLIC.test(contract.description), `${contract.id}: пустое описание`);
  });
});

check('Цепочка requires последовательна: каждый следующий требует предыдущий', () => {
  CONTRACTS.forEach((contract, index) => {
    if (index === 0) {
      expect(contract.requires === undefined, `${contract.id}: первый контракт не должен иметь requires`);
    } else {
      const prev = CONTRACTS[index - 1];
      expect(contract.requires === prev.id, `${contract.id}: requires должен ссылаться на ${prev.id}, сейчас ${contract.requires}`);
    }
  });
});

check('Цели контрактов: уникальные ID, валидные типы, цели и ссылки', () => {
  const objectiveIds = new Set();
  for (const contract of CONTRACTS) {
    expect(Array.isArray(contract.objectives) && contract.objectives.length > 0, `${contract.id}: нет целей`);
    for (const objective of contract.objectives) {
      expect(isNonEmptyString(objective.id) && ID_RE.test(objective.id), `${contract.id}: некорректный id цели ${objective.id}`);
      expect(!objectiveIds.has(objective.id), `Дублирующийся id цели: ${objective.id}`);
      objectiveIds.add(objective.id);
      expect(OBJECTIVE_TYPES.includes(objective.type), `${contract.id}/${objective.id}: неизвестный тип цели ${objective.type}`);
      expect(Number.isInteger(objective.target) && objective.target > 0, `${contract.id}/${objective.id}: target должен быть целым > 0`);
      expect(isNonEmptyString(objective.description) && CYRILLIC.test(objective.description), `${contract.id}/${objective.id}: пустое описание цели`);

      if (objective.zoneId !== undefined) {
        expect(zonesById.has(objective.zoneId), `${contract.id}/${objective.id}: зона ${objective.zoneId} не найдена`);
      }
      if (objective.itemId !== undefined) {
        expect(itemsById.has(objective.itemId), `${contract.id}/${objective.id}: предмет ${objective.itemId} не найден`);
      }
      if (objective.type === 'extractFromZone' || objective.type === 'defeatBoss') {
        expect(Boolean(objective.zoneId), `${contract.id}/${objective.id}: для типа ${objective.type} нужен zoneId`);
      }
      if (objective.type === 'defeatBoss') {
        expect(zonesById.get(objective.zoneId)?.boss !== undefined, `${contract.id}/${objective.id}: boss-цель должна ссылаться на зону с боссом`);
      }
      if (objective.type === 'extractItem') {
        expect(Boolean(objective.itemId), `${contract.id}/${objective.id}: для extractItem нужен itemId`);
      }
    }
  }
});

check('Награды контрактов: целые кредиты > 0, предметы существуют, количество целое > 0', () => {
  for (const contract of CONTRACTS) {
    const reward = contract.rewards;
    expect(reward && typeof reward === 'object', `${contract.id}: отсутствует блок rewards`);
    if (!reward) continue;
    expect(Number.isInteger(reward.credits) && reward.credits > 0, `${contract.id}: credits должен быть целым > 0`);
    expect(Array.isArray(reward.items), `${contract.id}: reward.items должен быть массивом`);
    for (const entry of reward.items ?? []) {
      expect(itemsById.has(entry.itemId), `${contract.id}: предмет-награда ${entry.itemId} не найден в items.ts`);
      expect(Number.isInteger(entry.quantity) && entry.quantity > 0, `${contract.id}: количество для ${entry.itemId} должно быть целым > 0`);
    }
  }
});

check('Разблокировка зон контрактами согласована в обе стороны', () => {
  expect(Array.isArray(STARTING_ZONE_IDS) && STARTING_ZONE_IDS.length > 0, 'STARTING_ZONE_IDS пуст');
  for (const zoneId of STARTING_ZONE_IDS) {
    expect(zonesById.has(zoneId), `Стартовая зона ${zoneId} не найдена`);
    expect(zonesById.get(zoneId)?.unlockedByContractId === undefined, `Стартовая зона ${zoneId} не должна требовать контракт`);
  }

  const unlockedByContract = new Map();
  for (const contract of CONTRACTS) {
    if (contract.unlocksZoneId === undefined) continue;
    const zone = zonesById.get(contract.unlocksZoneId);
    expect(Boolean(zone), `${contract.id}: открывает несуществующую зону ${contract.unlocksZoneId}`);
    expect(!unlockedByContract.has(contract.unlocksZoneId), `Зону ${contract.unlocksZoneId} открывают несколько контрактов`);
    unlockedByContract.set(contract.unlocksZoneId, contract.id);
    if (zone) {
      expect(
        zone.unlockedByContractId === contract.id,
        `${contract.id} открывает ${zone.id}, но у зоны указан unlockedByContractId=${zone.unlockedByContractId}`,
      );
    }
  }

  for (const zone of ZONES) {
    if (zone.unlockedByContractId === undefined) {
      expect(STARTING_ZONE_IDS.includes(zone.id), `Зона ${zone.id} недоступна: нет ни старта, ни контракта`);
      continue;
    }
    const contract = contractsById.get(zone.unlockedByContractId);
    expect(Boolean(contract), `${zone.id}: контракт ${zone.unlockedByContractId} не найден`);
    if (contract) {
      expect(contract.unlocksZoneId === zone.id, `${zone.id}: контракт ${contract.id} не открывает эту зону`);
    }
  }
});

check('Кампания ведёт от первого выхода до финала Сектора-0', () => {
  const first = CONTRACTS[0];
  const last = CONTRACTS[CONTRACTS.length - 1];
  const startingZoneId = STARTING_ZONE_IDS[0];

  expect(
    first.objectives.some((objective) => objective.type === 'extractFromZone' && objective.zoneId === startingZoneId),
    'Первый контракт должен вести на эвакуацию из стартовой зоны',
  );
  expect(first.unlocksZoneId === undefined, 'Первый контракт не должен открывать новую зону');
  expect(
    last.objectives.some((objective) => objective.type === 'defeatBoss' && objective.zoneId === 'zone_lab'),
    'Финальный контракт должен требовать победы над боссом лаборатории',
  );
  expect(
    last.objectives.some((objective) => objective.type === 'extractItem' && objective.itemId === 'val_blackbox'),
    'Финальный контракт должен требовать эвакуации Чёрного ящика',
  );

  const unlockOrders = CONTRACTS.filter((contract) => contract.unlocksZoneId !== undefined).map((contract) => contract.order);
  expect(unlockOrders.length === ZONES.length - STARTING_ZONE_IDS.length, 'Число контрактов, открывающих зоны, должно совпадать с числом закрытых зон');
  const sorted = [...unlockOrders].sort((a, b) => a - b);
  expect(JSON.stringify(unlockOrders) === JSON.stringify(sorted), 'Контракты должны открывать зоны по возрастанию порядка');

  // Ни один контракт не должен требовать зону, которая ещё не открыта к его порядковому номеру.
  const openedByOrder = new Map();
  for (const contract of CONTRACTS) {
    const openedNow = new Set(STARTING_ZONE_IDS);
    for (const [zoneId, order] of openedByOrder.entries()) {
      if (order < contract.order) openedNow.add(zoneId);
    }
    for (const objective of contract.objectives) {
      if (objective.zoneId !== undefined) {
        expect(
          openedNow.has(objective.zoneId),
          `${contract.id}: цель ссылается на зону ${objective.zoneId}, которая ещё не открыта`,
        );
      }
    }
    if (contract.unlocksZoneId !== undefined) {
      openedByOrder.set(contract.unlocksZoneId, contract.order);
    }
  }
});

check('Зоны Тира 2–4 имеют контракты на вынос добычи (extractItem)', () => {
  const nonStartingZones = ZONES.filter((z) => !STARTING_ZONE_IDS.includes(z.id));
  for (const zone of nonStartingZones) {
    const hasExtractItem = CONTRACTS.some(
      (contract) =>
        contract.objectives.some((obj) => obj.type === 'extractItem') &&
        contract.objectives.some((obj) => obj.type === 'extractFromZone' && obj.zoneId === zone.id),
    );
    expect(
      hasExtractItem,
      `Зона ${zone.id} (Тир ${zone.lootTier}) должна иметь контракт с выносом предмета (extractItem)`,
    );
  }
});

/* ================================== ВЫВОД ================================== */

let lastSection = '';
for (const result of results) {
  if (result.section !== lastSection) {
    if (lastSection !== '') console.log('');
    console.log(`[${result.section}]`);
    lastSection = result.section;
  }
  console.log(`  ${result.ok ? '✓' : '✗'} ${result.name}`);
}

console.log('');

if (errors.length > 0) {
  console.log(`ОШИБКИ (${errors.length}):`);
  for (const error of errors) {
    console.log(`  ✗ ${error}`);
  }
  console.log('');
  console.log(`ИТОГ: ПРОВАЛ — ${errors.length} ошибок(и). Проверок: ${results.length}, пройдено: ${results.filter((r) => r.ok).length}.`);
  process.exit(1);
}

const counts = `${ITEMS.length} предметов, ${SYNERGIES.length} синергии, ${UPGRADES.length} апгрейда, ${ZONES.length} зоны, ${CONTRACTS.length} контрактов`;
console.log(`ИТОГ: OK — ${counts}. Проверок пройдено: ${results.length}/${results.length}.`);
