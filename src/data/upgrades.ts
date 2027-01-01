import type { HideoutState, UpgradeDef, UpgradeId } from '../types/game';

/* ==========================================================================
   SECTOR ZERO: EXTRACTION — апгрейды убежища
   ========================================================================== */

export const UPGRADES: readonly UpgradeDef[] = [
  {
    id: 'backpack_5x4',
    name: 'Рюкзак 5×4',
    description: 'Расширение рюкзака на один столбец: +4 ячейки под снаряжение и добычу.',
    price: 3500,
  },
  {
    id: 'secure_1x2',
    name: 'Подсумок 1×2',
    description: 'Защищённый подсумок на две ячейки. Его содержимое не теряется при гибели в рейде.',
    price: 4000,
  },
  {
    id: 'medstation',
    name: 'Медблок',
    description:
      'Полевой медблок в убежище: полностью восстанавливает HP после каждого рейда и сразу после постройки.',
    price: 5000,
  },
  {
    id: 'stash_10x8',
    name: 'Склад 10×8',
    description: 'Расширение склада с 8×8 до 10×8 (+16 ячеек). Больше места для динамического лута.',
    price: 6500,
  },
  {
    id: 'backpack_5x5',
    name: 'Рюкзак 5×5',
    description: 'Увеличение рюкзака по высоте: +5 ячеек. Больше места под синергии и лут.',
    price: 8000,
    requires: 'backpack_5x4',
  },
  {
    id: 'stash_10x10',
    name: 'Склад 10×10',
    description: 'Расширение склада до 10×10. Очень вместительно для долгосрочного хранения.',
    price: 12000,
    requires: 'stash_10x8',
  },
  {
    id: 'secure_2x2',
    name: 'Подсумок 2×2',
    description: 'Защищённый подсумок 2×2: четыре ячейки, которые переживут любую эвакуацию.',
    price: 14000,
    requires: 'secure_1x2',
  },
  {
    id: 'backpack_6x5',
    name: 'Рюкзак 6×5',
    description: 'Максимальный рюкзак на 30 ячеек. Позволяет унести максимум добычи из рейда.',
    price: 16000,
    requires: 'backpack_5x5',
  },
  {
    id: 'medstation_2',
    name: 'Медблок 2',
    description: 'Укреплённый медблок: +10 к максимальному HP.',
    price: 18000,
    requires: 'medstation',
  },
  {
    id: 'shelter_1',
    name: 'Укрепление убежища',
    description: 'Укрепление стен и дверей убежища: +15 к максимальному HP.',
    price: 25000,
  },
  {
    id: 'medstation_3',
    name: 'Медблок 3',
    description: 'Элитный медблок: ещё +10 к максимальному HP (итого +35 к базовым 100).',
    price: 30000,
    requires: 'medstation_2',
  },
  {
    id: 'stash_12x10',
    name: 'Склад 12×10',
    description: 'Максимальный склад 12×10. Пространства хватит на любую коллекцию трофеев.',
    price: 38000,
    requires: 'stash_10x10',
  },
];

export const UPGRADES_BY_ID: Readonly<Record<UpgradeId, UpgradeDef>> = Object.fromEntries(
  UPGRADES.map((upgrade) => [upgrade.id, upgrade]),
) as Record<UpgradeId, UpgradeDef>;

/** Куплен ли апгрейд (определяем по размерам сеток и уровню медблока/убежища). */
export function isUpgradeOwned(upgradeId: UpgradeId, hideout: HideoutState): boolean {
  switch (upgradeId) {
    case 'backpack_5x4':
      return hideout.backpack.width >= 5;
    case 'backpack_5x5':
      return hideout.backpack.width >= 5 && hideout.backpack.height >= 5;
    case 'backpack_6x5':
      return hideout.backpack.width >= 6;
    case 'secure_1x2':
      return hideout.secure.height >= 2;
    case 'secure_2x2':
      return hideout.secure.width >= 2;
    case 'stash_10x8':
      return hideout.stash.width >= 10;
    case 'stash_10x10':
      return hideout.stash.width >= 10 && hideout.stash.height >= 10;
    case 'stash_12x10':
      return hideout.stash.width >= 12;
    case 'medstation':
      return hideout.medstationLevel >= 1;
    case 'medstation_2':
      return hideout.medstationLevel >= 2;
    case 'medstation_3':
      return hideout.medstationLevel >= 3;
    case 'shelter_1':
      return hideout.shelterLevel >= 1;
  }
}

export function isUpgradeAvailable(upgrade: UpgradeDef, hideout: HideoutState): boolean {
  if (isUpgradeOwned(upgrade.id, hideout)) return false;
  if (upgrade.requires && !isUpgradeOwned(upgrade.requires, hideout)) return false;
  return true;
}
