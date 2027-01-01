import { useCallback, useEffect, useRef, useState } from 'react';
import { ITEMS_BY_ID } from '../data/items';
import { UPGRADES_BY_ID, isUpgradeAvailable } from '../data/upgrades';
import { ZONES_BY_ID } from '../data/zones';
import { claimContract } from '../game/contracts';
import { autoPlace, createEmptyGrid, moveInstance, removeInstance } from '../game/grid';
import { computeLoadout } from '../game/loadout';
import {
  DEMO_BOOST_CREDITS,
  applyDemoBoost,
  autoEquipHideout,
  createInitialGameState,
  loadGameState,
  purchaseUpgrade,
  saveGameState,
  settleRaid,
} from '../game/player';
import {
  createRaidState,
  resolveRaidChoice,
  useRaidConsumable,
} from '../game/raid';
import type { GameState, GridKind, GridState, HideoutState, ItemInstance, UpgradeId } from '../types/game';
import { sound } from '../utils/sound';

/* ==========================================================================
   SECTOR ZERO: EXTRACTION — глобальное состояние игры + автосохранение
   ========================================================================== */

export interface ToastMessage {
  id: number;
  kind: 'info' | 'success' | 'error' | 'warn';
  text: string;
}

export type TradeTarget = 'stash' | 'backpack' | 'secure';

export interface GameController {
  state: GameState;
  toast: ToastMessage | null;
  muted: boolean;
  toggleMute: () => void;
  notify: (text: string, kind?: ToastMessage['kind']) => void;
  dismissToast: () => void;
  /* Убежище */
  moveHideoutItem: (
    from: GridKind,
    instanceId: string,
    to: GridKind,
    x: number,
    y: number,
    rotated?: boolean,
  ) => boolean;
  rotateHideoutItem: (gridKind: GridKind, instanceId: string) => boolean;
  autoEquip: () => void;
  unloadBackpackToStash: () => void;
  /* Торговец */
  buyItem: (itemId: string, target: TradeTarget) => boolean;
  sellItem: (instanceId: string) => boolean;
  /* Контракты и апгрейды */
  claimContract: (contractId: string) => void;
  buyUpgrade: (upgradeId: UpgradeId) => void;
  /* Рейд */
  startRaid: (zoneId: string) => boolean;
  chooseRaidAction: (choiceId: string) => void;
  useConsumable: (instanceId: string) => boolean;
  clearResult: () => void;
  /* Служебное */
  resetGame: () => void;
  demoBoost: () => void;
}

function gridsFromHideout(hideout: HideoutState): Record<GridKind, HideoutState[GridKind]> {
  return { stash: hideout.stash, backpack: hideout.backpack, secure: hideout.secure };
}

export function useGameState(): GameController {
  const [state, setState] = useState<GameState>(() => loadGameState());
  const stateRef = useRef(state);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const toastTimer = useRef<number | null>(null);
  const toastCounter = useRef(0);
  const [muted, setMuted] = useState<boolean>(() => sound.isMuted());

  const commit = useCallback((next: GameState) => {
    stateRef.current = next;
    setState(next);
  }, []);

  /* Автосохранение при любом изменении состояния. */
  useEffect(() => {
    saveGameState(state);
  }, [state]);

  useEffect(() => {
    return () => {
      if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
    };
  }, []);

  const dismissToast = useCallback(() => {
    if (toastTimer.current !== null) {
      window.clearTimeout(toastTimer.current);
      toastTimer.current = null;
    }
    setToast(null);
  }, []);

  const notify = useCallback(
    (text: string, kind: ToastMessage['kind'] = 'info') => {
      if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
      toastCounter.current += 1;
      const message: ToastMessage = { id: toastCounter.current, kind, text };
      setToast(message);
      toastTimer.current = window.setTimeout(() => {
        setToast((current) => (current && current.id === message.id ? null : current));
        toastTimer.current = null;
      }, 3600);
    },
    [],
  );

  const fail = useCallback(
    (text: string) => {
      sound.play('error');
      notify(text, 'error');
    },
    [notify],
  );

  /* ------------------------------ Звук ---------------------------------- */

  const toggleMute = useCallback(() => {
    const nextMuted = sound.toggleMuted();
    setMuted(nextMuted);
    const current = stateRef.current;
    if (current.player.muted !== nextMuted) {
      commit({ ...current, player: { ...current.player, muted: nextMuted } });
    }
    if (!nextMuted) sound.click();
  }, [commit]);

  /* ------------------------------ Убежище -------------------------------- */

  const moveHideoutItem = useCallback(
    (
      from: GridKind,
      instanceId: string,
      to: GridKind,
      x: number,
      y: number,
      rotated?: boolean,
    ): boolean => {
      const s = stateRef.current;
      if (s.raid) {
        fail('Рейд ещё идёт — вернись в убежище после эвакуации.');
        return false;
      }
      const hideout = s.player.hideout;
      const grids = gridsFromHideout(hideout);
      const same = from === to;
      const result = moveInstance(grids[from], grids[to], instanceId, x, y, rotated);
      if (!result) {
        sound.play('error');
        return false;
      }
      const nextGrids: Record<GridKind, HideoutState[GridKind]> = { ...grids };
      if (same) {
        nextGrids[from] = result.to;
      } else {
        nextGrids[from] = result.from;
        nextGrids[to] = result.to;
      }
      const nextHideout: HideoutState = {
        ...hideout,
        stash: nextGrids.stash,
        backpack: nextGrids.backpack,
        secure: nextGrids.secure,
      };
      commit({ ...s, player: { ...s.player, hideout: nextHideout } });
      sound.play('place');
      return true;
    },
    [commit, fail],
  );

  const rotateHideoutItem = useCallback(
    (gridKind: GridKind, instanceId: string): boolean => {
      const s = stateRef.current;
      if (s.raid) return false;
      const hideout = s.player.hideout;
      const grids = gridsFromHideout(hideout);
      const grid = grids[gridKind];
      const instance = grid.items.find((item) => item.instanceId === instanceId);
      if (!instance) return false;
      const result = moveInstance(grid, grid, instanceId, instance.x, instance.y, !instance.rotated);
      if (!result) {
        sound.play('error');
        return false;
      }
      const nextHideout: HideoutState = { ...hideout, [gridKind]: result.to };
      commit({ ...s, player: { ...s.player, hideout: nextHideout } });
      sound.play('rotate');
      return true;
    },
    [commit],
  );

  const autoEquip = useCallback(() => {
    const s = stateRef.current;
    if (s.raid) return;
    const nextHideout = autoEquipHideout(s.player.hideout);
    if (!nextHideout) {
      fail('На складе не хватает места, чтобы вернуть туда текущий рюкзак.');
      return;
    }
    commit({ ...s, player: { ...s.player, hideout: nextHideout } });
    const loadout = computeLoadout(nextHideout.backpack);
    sound.play('place');
    if (loadout.hasWeapon) {
      notify(
        `Рюкзак собран: мощь ${loadout.weaponPower}, щит ${loadout.maxShield}, синергий ${loadout.activeSynergies.length}/4.`,
        'success',
      );
    } else {
      notify('На складе не нашлось оружия — рюкзак заполнен тем, что есть.', 'info');
    }
  }, [commit, fail, notify]);

  const unloadBackpackToStash = useCallback(() => {
    const s = stateRef.current;
    if (s.raid) {
      fail('Нельзя разгружать рюкзак во время рейда.');
      return;
    }
    const player = s.player;
    let stash = player.hideout.stash;
    const backpackItems = [...player.hideout.backpack.items];
    let moved = 0;
    let couldNotMove = 0;
    for (const instance of backpackItems) {
      const placed = autoPlace(stash, instance.itemId);
      if (placed.instance) {
        stash = placed.grid;
        moved += 1;
      } else {
        couldNotMove += 1;
      }
    }
    const nextHideout: HideoutState = {
      ...player.hideout,
      stash,
      backpack: { ...player.hideout.backpack, items: [] },
    };
    commit({
      ...s,
      player: { ...player, hideout: nextHideout },
    });
    sound.play('place');
    if (couldNotMove > 0) {
      notify(`Разгружено ${moved} предм. на склад, ${couldNotMove} не влезло — рюкзак не полностью очищен.`, 'warn');
    } else {
      notify(`Рюкзак разгружен: ${moved} предм. перемещено на склад.`, 'success');
    }
  }, [commit, fail, notify]);

  /* ------------------------------ Торговец ------------------------------- */

  const buyItem = useCallback(
    (itemId: string, target: TradeTarget): boolean => {
      const s = stateRef.current;
      if (s.raid) {
        fail('Торговец не отвечает, пока ты в рейде.');
        return false;
      }
      const player = s.player;
      const def = ITEMS_BY_ID[itemId];
      if (!def) return false;
      if (player.credits < def.buyPrice) {
        fail(`Не хватает ${def.buyPrice - player.credits} кр. на «${def.name}».`);
        return false;
      }
      const hideout = player.hideout;
      const placed = autoPlace(hideout[target], itemId);
      if (!placed.instance) {
        fail(target === 'stash' ? 'На складе нет свободного места.' : 'В рюкзаке нет свободного места.');
        return false;
      }
      commit({
        ...s,
        player: {
          ...player,
          credits: player.credits - def.buyPrice,
          hideout: { ...hideout, [target]: placed.grid },
        },
      });
      sound.play('buy');
      notify(`Куплено: ${def.name} за ${def.buyPrice} кр.`, 'success');
      return true;
    },
    [commit, fail, notify],
  );

  const sellItem = useCallback(
    (instanceId: string): boolean => {
      const s = stateRef.current;
      if (s.raid) {
        fail('Нельзя торговать во время рейда.');
        return false;
      }
      const player = s.player;
      const hideout = player.hideout;

      // Ищем предмет во всех трёх сетках: склад → рюкзак → подсумок.
      let removed: { instance: ItemInstance | null; grid: GridState } | null = null;
      let targetGrid: GridKind = 'stash';
      for (const kind of ['stash', 'backpack', 'secure'] as const) {
        const r = removeInstance(hideout[kind], instanceId);
        if (r.instance) {
          removed = { instance: r.instance, grid: r.grid };
          targetGrid = kind;
          break;
        }
      }
      if (!removed?.instance) return false;

      const def = ITEMS_BY_ID[removed.instance.itemId];
      if (!def) return false;

      const nextHideout: HideoutState = { ...hideout, [targetGrid]: removed.grid };
      commit({
        ...s,
        player: {
          ...player,
          credits: player.credits + def.sellPrice,
          hideout: nextHideout,
        },
      });
      sound.play('sell');
      notify(`Продано: ${def.name} → +${def.sellPrice} кр.`, 'success');
      return true;
    },
    [commit, fail, notify],
  );

  /* --------------------------- Контракты / апгрейды ---------------------- */

  const claimContractAction = useCallback(
    (contractId: string) => {
      const s = stateRef.current;
      if (s.raid) {
        fail('Контракты сдаются в убежище, а не в рейде.');
        return;
      }
      const result = claimContract(s.player, contractId);
      if ('error' in result) {
        fail(result.error);
        return;
      }
      commit({ ...s, player: result.player });
      sound.play('contract');
      const parts: string[] = [`+${result.contract.rewards.credits.toLocaleString('ru-RU')} кр.`];
      if (result.rewardItems.length > 0) parts.push(`предметы: ${result.rewardItems.join(', ')}`);
      if (result.overflowCredits > 0) parts.push(`+${result.overflowCredits} кр. за переполнение склада`);
      let text = `Контракт «${result.contract.title}» сдан: ${parts.join('; ')}.`;
      if (result.unlockedZoneId) {
        const zone = ZONES_BY_ID[result.unlockedZoneId];
        if (zone) text += ` Открыта зона «${zone.name}»!`;
      }
      notify(text, 'success');
    },
    [commit, fail, notify],
  );

  const buyUpgradeAction = useCallback(
    (upgradeId: UpgradeId) => {
      const s = stateRef.current;
      if (s.raid) {
        fail('Апгрейды недоступны во время рейда.');
        return;
      }
      const upgrade = UPGRADES_BY_ID[upgradeId];
      if (!upgrade) return;
      if (!isUpgradeAvailable(upgrade, s.player.hideout)) {
        fail('Этот апгрейд сейчас недоступен.');
        return;
      }
      const result = purchaseUpgrade(s.player, upgradeId);
      if ('error' in result) {
        fail(result.error);
        return;
      }
      commit({ ...s, player: result });
      sound.play('upgrade');
      notify(`Убежище улучшено: ${upgrade.name}.`, 'success');
    },
    [commit, fail, notify],
  );

  /* -------------------------------- Рейд --------------------------------- */

  const startRaid = useCallback(
    (zoneId: string): boolean => {
      const s = stateRef.current;
      if (s.raid) return false;
      const zone = ZONES_BY_ID[zoneId];
      if (!zone) return false;
      if (!s.player.unlockedZones.includes(zoneId)) {
        fail('Зона ещё не разблокирована — выполни контракт.');
        return false;
      }
      const raid = createRaidState(zone, s.player);
      const hideout = s.player.hideout;
      commit({
        ...s,
        raid,
        lastResult: null,
        player: {
          ...s.player,
          hideout: {
            ...hideout,
            backpack: createEmptyGrid(hideout.backpack.width, hideout.backpack.height),
            secure: createEmptyGrid(hideout.secure.width, hideout.secure.height),
          },
        },
      });
      sound.play('click');
      return true;
    },
    [commit, fail],
  );

  const chooseRaidAction = useCallback(
    (choiceId: string) => {
      const s = stateRef.current;
      if (!s.raid || s.raid.status !== 'in_progress') return;
      const zone = ZONES_BY_ID[s.raid.zoneId];
      if (!zone) return;
      const before = s.raid;
      const nextRaid = resolveRaidChoice(before, zone, choiceId);
      if (nextRaid === before) return;

      const newLogs = nextRaid.log.slice(before.log.length);

      if (nextRaid.status === 'in_progress') {
        if (newLogs.some((entry) => entry.kind === 'combat')) sound.play('combatHit');
        else if (newLogs.some((entry) => entry.kind === 'damage')) sound.play('hurt');
        else if (newLogs.some((entry) => entry.kind === 'loot')) sound.play('loot');
        else sound.play('click');
        commit({ ...s, raid: nextRaid });
        return;
      }

      // Рейд завершён — рассчитываем итоги и переносим добычу.
      if (nextRaid.status === 'dead') sound.play('death');
      else sound.play('extract');

      const { player, result } = settleRaid(s.player, nextRaid);
      commit({ ...s, player, raid: null, lastResult: result });
      if (result.status === 'extracted') {
        notify(
          `Эвакуация успешна: вынесено предметов — ${result.extractedItems.length}, убито врагов — ${result.kills}.`,
          'success',
        );
      } else {
        notify('Ты погиб в рейде. Рюкзак потерян, подсумок уцелел.', 'error');
      }
    },
    [commit, notify],
  );

  const useConsumable = useCallback(
    (instanceId: string): boolean => {
      const s = stateRef.current;
      if (!s.raid) return false;
      const nextRaid = useRaidConsumable(s.raid, instanceId);
      if (!nextRaid) {
        sound.play('error');
        notify('Сейчас этот медикамент использовать нельзя (например, HP уже полное).', 'error');
        return false;
      }
      sound.play('loot');
      commit({ ...s, raid: nextRaid });
      return true;
    },
    [commit, notify],
  );

  const clearResult = useCallback(() => {
    const s = stateRef.current;
    if (s.lastResult) commit({ ...s, lastResult: null });
  }, [commit]);

  /* ------------------------------ Служебное ------------------------------ */

  const resetGame = useCallback(() => {
    const fresh = createInitialGameState();
    fresh.player.muted = sound.isMuted();
    commit(fresh);
    sound.play('click');
    notify('Новая игра: прогресс сброшен, стартовый набор выдан.', 'info');
  }, [commit, notify]);

  const demoBoost = useCallback(() => {
    const s = stateRef.current;
    if (s.raid) {
      fail('[DEV] Буст доступен только в убежище (не во время рейда).');
      return;
    }
    const boosted = applyDemoBoost(s);
    commit(boosted.state);
    sound.play('upgrade');
    const overflowNote = boosted.soldOverflow > 0 ? `, ${boosted.soldOverflow} предм. продано из-за нехватки места` : '';
    notify(
      `[DEV] Быстрый тест: +${DEMO_BOOST_CREDITS.toLocaleString('ru-RU')} кр., все 4 зоны открыты, выдано ${boosted.granted} предметов${overflowNote}.`,
      'success',
    );
  }, [commit, fail, notify]);

  return {
    state,
    toast,
    muted,
    toggleMute,
    notify,
    dismissToast,
    moveHideoutItem,
    rotateHideoutItem,
    autoEquip,
    unloadBackpackToStash,
    buyItem,
    sellItem,
    claimContract: claimContractAction,
    buyUpgrade: buyUpgradeAction,
    startRaid,
    chooseRaidAction,
    useConsumable,
    clearResult,
    resetGame,
    demoBoost,
  };
}
