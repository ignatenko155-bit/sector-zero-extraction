import type { ContractDef } from '../types/game';

/* ==========================================================================
   SECTOR ZERO: EXTRACTION — 12 последовательных контрактов
   Цепочка ведёт игрока от первого выхода на Заставу Периметра
   до зачистки Лаборатории «Сектор-0» и эвакуации Чёрного ящика.
   ========================================================================== */

export const CONTRACTS: readonly ContractDef[] = [
  {
    id: 'ctr_01_first_exit',
    order: 1,
    title: 'Первый выход',
    giver: 'Куратор',
    description:
      'Докажи, что умеешь не только заходить в карантинную зону, но и возвращаться из неё живым. Начни с Заставы Периметра.',
    objectives: [
      {
        id: 'obj_01_extract',
        description: 'Успешно эвакуироваться из «Заставы Периметра»',
        type: 'extractFromZone',
        target: 1,
        zoneId: 'zone_perimeter',
      },
    ],
    rewards: {
      credits: 1500,
      items: [{ itemId: 'med_bandage', quantity: 2 }],
    },
  },
  {
    id: 'ctr_02_clean_hands',
    order: 2,
    title: 'Чистые руки',
    giver: 'Куратор',
    description:
      'Периметр — это разминка. Соверши два выхода подряд и получи допуск на Промышленный склад.',
    objectives: [
      {
        id: 'obj_02_extract',
        description: 'Эвакуироваться из «Заставы Периметра» 2 раза',
        type: 'extractFromZone',
        target: 2,
        zoneId: 'zone_perimeter',
      },
    ],
    rewards: {
      credits: 2200,
      items: [
        { itemId: 'ammo_9mm', quantity: 2 },
        { itemId: 'med_medkit', quantity: 1 },
      ],
    },
    unlocksZoneId: 'zone_depot',
    requires: 'ctr_01_first_exit',
  },
  {
    id: 'ctr_03_warehouse_shift',
    order: 3,
    title: 'Ночная смена',
    giver: 'Инженер Штырь',
    description:
      'Склад живёт по ночам: днём там только пыль и крысы. Загляни в ангары и вернись с добычей.',
    objectives: [
      {
        id: 'obj_03_extract',
        description: 'Эвакуироваться из «Промышленного склада»',
        type: 'extractFromZone',
        target: 1,
        zoneId: 'zone_depot',
      },
      {
        id: 'obj_03_server',
        description: 'Добыть и эвакуировать «Серверный накопитель»',
        type: 'extractItem',
        target: 1,
        itemId: 'val_server',
      },
    ],
    rewards: {
      credits: 2800,
      items: [
        { itemId: 'tech_flashlight', quantity: 1 },
        { itemId: 'med_splint', quantity: 1 },
      ],
    },
    requires: 'ctr_02_clean_hands',
  },
  {
    id: 'ctr_04_steel_and_lead',
    order: 4,
    title: 'Свинец и сталь',
    giver: 'Инженер Штырь',
    description:
      'Хватит красться по углам. Зачисти шесть единиц противника в рейдах — и я открою тебе дорогу в метро.',
    objectives: [
      {
        id: 'obj_04_kills',
        description: 'Уничтожить 6 противников в рейдах',
        type: 'killEnemies',
        target: 6,
      },
    ],
    rewards: {
      credits: 3200,
      items: [
        { itemId: 'ammo_12g', quantity: 2 },
        { itemId: 'med_medkit', quantity: 1 },
      ],
    },
    unlocksZoneId: 'zone_metro',
    requires: 'ctr_03_warehouse_shift',
  },
  {
    id: 'ctr_05_flooded_road',
    order: 5,
    title: 'Затопленная ветка',
    giver: 'Куратор',
    description:
      'Метро ушло под воду вместе с грузами. Дойди до эвакуационного выхода и не утони в темноте.',
    objectives: [
      {
        id: 'obj_05_extract',
        description: 'Эвакуироваться из «Затопленного метро»',
        type: 'extractFromZone',
        target: 1,
        zoneId: 'zone_metro',
      },
      {
        id: 'obj_05_scanner',
        description: 'Добыть и эвакуировать «Полевой сканер»',
        type: 'extractItem',
        target: 1,
        itemId: 'tech_scanner',
      },
    ],
    rewards: {
      credits: 3600,
      items: [
        { itemId: 'med_stim', quantity: 1 },
        { itemId: 'tech_battery', quantity: 1 },
      ],
    },
    requires: 'ctr_04_steel_and_lead',
  },
  {
    id: 'ctr_06_cold_trophy',
    order: 6,
    title: 'Ледяной трофей',
    giver: 'Бармен Ржавый',
    description:
      'В тоннелях метро попадаются кристаллы, от которых не отказался бы даже столичный музей. Принеси один — останешься в плюсе.',
    objectives: [
      {
        id: 'obj_06_crystal',
        description: 'Добыть и эвакуировать «Аномальный кристалл»',
        type: 'extractItem',
        target: 1,
        itemId: 'val_crystal',
      },
    ],
    rewards: {
      credits: 4200,
      items: [
        { itemId: 'mod_scope', quantity: 1 },
        { itemId: 'ammo_545', quantity: 2 },
      ],
    },
    requires: 'ctr_05_flooded_road',
  },
  {
    id: 'ctr_07_black_rain',
    order: 7,
    title: 'Чёрный дождь',
    giver: 'Куратор',
    description:
      'Нам нужны средства на экспедицию в Сектор-0. Вынеси из рейдов лута на 15 000 кредитов — и дверь в лабораторию откроется.',
    objectives: [
      {
        id: 'obj_07_value',
        description: 'Эвакуировать из рейдов лута на сумму 15 000 кредитов',
        type: 'extractValue',
        target: 15000,
      },
    ],
    rewards: {
      credits: 5200,
      items: [
        { itemId: 'mod_suppressor', quantity: 1 },
        { itemId: 'med_medkit', quantity: 2 },
      ],
    },
    unlocksZoneId: 'zone_lab',
    requires: 'ctr_06_cold_trophy',
  },
  {
    id: 'ctr_08_into_the_zero',
    order: 8,
    title: 'Вход в Сектор-0',
    giver: 'Куратор',
    description:
      'Лаборатория «Сектор-0» — сердце карантинной зоны. Войди, осмотрись и вернись. Пока просто вернись.',
    objectives: [
      {
        id: 'obj_08_extract',
        description: 'Эвакуироваться из лаборатории «Сектор-0»',
        type: 'extractFromZone',
        target: 1,
        zoneId: 'zone_lab',
      },
      {
        id: 'obj_08_vest',
        description: 'Добыть и эвакуировать «Разгрузочный жилет»',
        type: 'extractItem',
        target: 1,
        itemId: 'arm_vest',
      },
    ],
    rewards: {
      credits: 6000,
      items: [
        { itemId: 'ammo_762', quantity: 2 },
        { itemId: 'med_stim', quantity: 1 },
      ],
    },
    requires: 'ctr_07_black_rain',
  },
  {
    id: 'ctr_09_lost_signal',
    order: 9,
    title: 'Потерянный сигнал',
    giver: 'Инженер Штырь',
    description:
      'Автоматические турели лаборатории всё ещё на боевом взводе. Сними двадцать единиц охраны, чтобы у экспедиции был коридор.',
    objectives: [
      {
        id: 'obj_09_kills',
        description: 'Уничтожить 20 противников в рейдах',
        type: 'killEnemies',
        target: 20,
      },
    ],
    rewards: {
      credits: 6800,
      items: [{ itemId: 'tech_scanner', quantity: 1 }],
    },
    requires: 'ctr_08_into_the_zero',
  },
  {
    id: 'ctr_10_red_folder',
    order: 10,
    title: 'Красная папка',
    giver: 'Бармен Ржавый',
    description:
      'В лаборатории остались бумаги, за которые неизвестные заказчики готовы платить не торгуясь. Найди и вынеси документы.',
    objectives: [
      {
        id: 'obj_10_docs',
        description: 'Добыть и эвакуировать «Секретные документы лаборатории»',
        type: 'extractItem',
        target: 1,
        itemId: 'val_docs',
      },
    ],
    rewards: {
      credits: 7500,
      items: [
        { itemId: 'arm_plate', quantity: 1 },
        { itemId: 'med_medkit', quantity: 2 },
      ],
    },
    requires: 'ctr_09_lost_signal',
  },
  {
    id: 'ctr_11_heavy_armor',
    order: 11,
    title: 'Тяжёлая броня',
    giver: 'Куратор',
    description:
      'Чем глубже мы забираемся, тем плотнее огонь. Соверши три успешных выхода из лаборатории, прежде чем идти к терминалу.',
    objectives: [
      {
        id: 'obj_11_extract',
        description: 'Эвакуироваться из лаборатории «Сектор-0» 3 раза',
        type: 'extractFromZone',
        target: 3,
        zoneId: 'zone_lab',
      },
    ],
    rewards: {
      credits: 9000,
      items: [{ itemId: 'arm_vest', quantity: 1 }],
    },
    requires: 'ctr_10_red_folder',
  },
  {
    id: 'ctr_12_sector_zero',
    order: 12,
    title: 'Сектор-0: точка невозврата',
    giver: 'Куратор',
    description:
      'Терминал с Чёрным ящиком охраняет «Цербер». Уничтожь его, забери ящик и вынеси его из лаборатории — это конец операции.',
    objectives: [
      {
        id: 'obj_12_boss',
        description: 'Уничтожить босса лаборатории — Протокол «Цербер»',
        type: 'defeatBoss',
        target: 1,
        zoneId: 'zone_lab',
      },
      {
        id: 'obj_12_blackbox',
        description: 'Добыть и эвакуировать Чёрный ящик «Сектор-0»',
        type: 'extractItem',
        target: 1,
        itemId: 'val_blackbox',
      },
    ],
    rewards: {
      credits: 20000,
      items: [{ itemId: 'wpn_svd', quantity: 1 }],
    },
    requires: 'ctr_11_heavy_armor',
  },
];

export const CONTRACTS_BY_ID: Readonly<Record<string, ContractDef>> = Object.fromEntries(
  CONTRACTS.map((contract) => [contract.id, contract]),
);
