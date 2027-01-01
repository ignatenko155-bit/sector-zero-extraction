import { CONTRACTS, CONTRACTS_BY_ID } from '../data/contracts';
import { ITEMS_BY_ID } from '../data/items';
import { ZONES_BY_ID } from '../data/zones';
import type { ContractDef, ContractObjective, ContractProgress, PlayerState, RaidState, ZoneDef } from '../types/game';
import { autoPlace } from './grid';

/* ==========================================================================
   SECTOR ZERO: EXTRACTION — логика контрактов
   ========================================================================== */

export function createInitialContracts(): ContractProgress[] {
  return CONTRACTS.map((contract, index) => ({
    contractId: contract.id,
    status: index === 0 ? 'active' : 'locked',
    progress: Object.fromEntries(contract.objectives.map((objective) => [objective.id, 0])),
    claimed: false,
  }));
}

export function isObjectiveComplete(objective: ContractObjective, progress: Record<string, number>): boolean {
  return (progress[objective.id] ?? 0) >= objective.target;
}

export function isContractReady(contract: ContractDef, progress: ContractProgress): boolean {
  if (progress.status !== 'active' || progress.claimed) return false;
  return contract.objectives.every((objective) => isObjectiveComplete(objective, progress.progress));
}

export function getActiveContract(contracts: readonly ContractProgress[]): ContractDef | null {
  const active = contracts.find((entry) => entry.status === 'active');
  return active ? CONTRACTS_BY_ID[active.contractId] ?? null : null;
}

/**
 * Пересчитать прогресс активных контрактов после успешной эвакуации.
 * lootCounts — количество реально найденных в рейде и вынесенных предметов по itemId.
 * lootValue — стоимость (по sellPrice) этой найденной и вынесенной добычи.
 */
export function applyExtractionProgress(
  contracts: readonly ContractProgress[],
  raid: RaidState,
  zone: ZoneDef,
  lootCounts: Record<string, number>,
  lootValue: number,
): { contracts: ContractProgress[]; notes: string[] } {
  const notes: string[] = [];

  const next = contracts.map((progress) => {
    if (progress.status !== 'active' || progress.claimed) return progress;
    const contract = CONTRACTS_BY_ID[progress.contractId];
    if (!contract) return progress;

    const nextProgress: Record<string, number> = { ...progress.progress };
    let changed = false;

    for (const objective of contract.objectives) {
      let delta = 0;
      switch (objective.type) {
        case 'extractFromZone':
          if (objective.zoneId === zone.id) delta = 1;
          break;
        case 'killEnemies':
          delta = raid.kills;
          break;
        case 'defeatBoss':
          if (objective.zoneId === zone.id && raid.bossDefeated) delta = 1;
          break;
        case 'extractItem':
          if (objective.itemId) delta = lootCounts[objective.itemId] ?? 0;
          break;
        case 'extractValue':
          delta = lootValue;
          break;
      }
      if (delta <= 0) continue;
      const current = nextProgress[objective.id] ?? 0;
      const clamped = Math.min(objective.target, current + delta);
      if (clamped !== current) {
        nextProgress[objective.id] = clamped;
        changed = true;
      }
    }

    if (!changed) return progress;

    const ready = contract.objectives.every((objective) => isObjectiveComplete(objective, nextProgress));
    notes.push(
      ready
        ? `Контракт «${contract.title}» выполнен — можно сдавать награду.`
        : `Прогресс контракта «${contract.title}» обновлён.`,
    );
    return { ...progress, progress: nextProgress };
  });

  return { contracts: next, notes };
}

export interface ClaimContractResult {
  player: PlayerState;
  contract: ContractDef;
  rewardItems: string[];
  overflowCredits: number;
  unlockedZoneId?: string;
}

/** Сдать готовый контракт: награда, разблокировка зоны и следующего контракта. */
export function claimContract(player: PlayerState, contractId: string): ClaimContractResult | { error: string } {
  const contract = CONTRACTS_BY_ID[contractId];
  if (!contract) return { error: 'Контракт не найден.' };
  const progress = player.contracts.find((entry) => entry.contractId === contractId);
  if (!progress) return { error: 'Нет записи о контракте.' };
  if (progress.status === 'locked') return { error: 'Контракт ещё заблокирован.' };
  if (progress.claimed) return { error: 'Награда уже получена.' };
  if (!contract.objectives.every((objective) => isObjectiveComplete(objective, progress.progress))) {
    return { error: 'Цели контракта ещё не выполнены.' };
  }

  let stash = player.hideout.stash;
  let backpack = player.hideout.backpack;
  let overflowCredits = 0;
  const rewardItems: string[] = [];

  for (const reward of contract.rewards.items) {
    for (let i = 0; i < reward.quantity; i += 1) {
      const def = ITEMS_BY_ID[reward.itemId];
      if (!def) continue;
      const toStash = autoPlace(stash, reward.itemId);
      if (toStash.instance) {
        stash = toStash.grid;
        rewardItems.push(def.name);
        continue;
      }
      const toBackpack = autoPlace(backpack, reward.itemId);
      if (toBackpack.instance) {
        backpack = toBackpack.grid;
        rewardItems.push(def.name);
        continue;
      }
      overflowCredits += def.sellPrice;
    }
  }

  const unlockZone = contract.unlocksZoneId ? ZONES_BY_ID[contract.unlocksZoneId] : undefined;
  const newlyUnlockedZoneId =
    unlockZone && !player.unlockedZones.includes(unlockZone.id) ? unlockZone.id : undefined;
  const nextContract = CONTRACTS.find((entry) => entry.requires === contract.id);

  const contracts = player.contracts.map((entry) => {
    if (entry.contractId === contractId) {
      return { ...entry, status: 'completed' as const, claimed: true };
    }
    if (nextContract && entry.contractId === nextContract.id && entry.status === 'locked') {
      return { ...entry, status: 'active' as const };
    }
    return entry;
  });

  const unlockedZones =
    contract.unlocksZoneId && !player.unlockedZones.includes(contract.unlocksZoneId)
      ? [...player.unlockedZones, contract.unlocksZoneId]
      : player.unlockedZones;

  return {
    player: {
      ...player,
      credits: player.credits + contract.rewards.credits + overflowCredits,
      contracts,
      unlockedZones,
      hideout: { ...player.hideout, stash, backpack },
    },
    contract,
    rewardItems,
    overflowCredits,
    unlockedZoneId: newlyUnlockedZoneId,
  };
}
