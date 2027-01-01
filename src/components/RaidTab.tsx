import { useEffect, useMemo, useRef, useState } from 'react';
import { CONTRACTS_BY_ID } from '../data/contracts';
import { ITEMS_BY_ID } from '../data/items';
import { ZONES, ZONES_BY_ID } from '../data/zones';
import { gridUsedCells } from '../game/grid';
import { computeLoadout } from '../game/loadout';
import {
  buildRaidChoices,
  getRaidConsumables,
  getRaidZone,
  type RaidChoice,
  type RiskLevel,
} from '../game/raid';
import type { GameController } from '../hooks/useGameState';
import type { RaidLogKind, RaidResult, RaidState, ZoneDef } from '../types/game';
import { GridBoard } from './GridBoard';
import { ItemIcon } from './ItemIcon';
import { Modal, ProgressBar, RARITY_STYLES, UiIcon, type UiIconName } from './ui';

/* ==========================================================================
   SECTOR ZERO: EXTRACTION — вкладка «Рейд»: выбор зоны, узлы, итоги
   ========================================================================== */

const KIND_LABELS: Record<RaidChoice['kind'], string> = {
  loot: 'Обыск',
  sneak: 'Скрытность',
  hack: 'Взлом',
  combat: 'Бой',
  boss: 'Босс',
  extract: 'Эвакуация',
};

const KIND_STYLES: Record<RaidChoice['kind'], { badge: string; card: string }> = {
  loot: { badge: 'bg-sky/15 text-sky', card: 'border-edge bg-panel/80' },
  sneak: { badge: 'bg-signal/15 text-signal', card: 'border-edge bg-panel/80' },
  hack: { badge: 'bg-sky/15 text-sky', card: 'border-edge bg-panel/80' },
  combat: { badge: 'bg-amber/15 text-amber', card: 'border-edge bg-panel/80' },
  boss: { badge: 'bg-danger/15 text-danger', card: 'border-danger/40 bg-panel/80' },
  extract: { badge: 'bg-acid/15 text-acid', card: 'border-acid/40 bg-acid/[0.04]' },
};

const RISK_LABELS: Record<RiskLevel, string> = {
  low: 'низкий риск',
  medium: 'средний риск',
  high: 'высокий риск',
  extreme: 'крайний риск',
};

const RISK_STYLES: Record<RiskLevel, string> = {
  low: 'bg-signal/10 text-signal',
  medium: 'bg-amber/10 text-amber',
  high: 'bg-danger/10 text-danger',
  extreme: 'bg-danger/20 text-danger',
};

const LOG_STYLES: Record<RaidLogKind, string> = {
  info: 'text-fog-2',
  loot: 'text-acid',
  combat: 'text-amber',
  heal: 'text-signal',
  damage: 'text-danger',
  system: 'text-sky',
};

interface RaidTabProps {
  game: GameController;
  onGoHideout: () => void;
}

export function RaidTab({ game, onGoHideout }: RaidTabProps) {
  const { state } = game;
  if (state.raid) return <ActiveRaidView game={game} raid={state.raid} />;
  if (state.lastResult) return <RaidResultView game={game} result={state.lastResult} onGoHideout={onGoHideout} />;
  return <ZoneSelectView game={game} />;
}

/* --------------------------- Выбор зоны рейда ---------------------------- */

function StatChip({ icon, label, value, tone }: { icon: UiIconName; label: string; value: string; tone: string }) {
  return (
    <div className="flex items-center justify-between gap-2 rounded-xl border border-edge bg-panel-2/50 px-3 py-2">
      <span className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-fog">
        <UiIcon name={icon} className="h-3.5 w-3.5 shrink-0" />
        {label}
      </span>
      <span className={`font-mono text-sm font-semibold ${tone}`}>{value}</span>
    </div>
  );
}

function ZoneSelectView({ game }: { game: GameController }) {
  const player = game.state.player;
  const hideout = player.hideout;
  const loadout = useMemo(() => computeLoadout(hideout.backpack), [hideout.backpack]);
  const secureLoadout = useMemo(() => computeLoadout(hideout.secure), [hideout.secure]);
  const hasMedical = loadout.hasMedical || secureLoadout.hasMedical;
  const [confirmZone, setConfirmZone] = useState<ZoneDef | null>(null);

  const warnings: string[] = [];
  if (!loadout.hasWeapon) {
    warnings.push('В рюкзаке нет оружия — в бою ты будешь беспомощен, а поражение грозит тяжёлым уроном.');
  }
  if (!hasMedical) {
    warnings.push('Нет медикаментов (ни в рюкзаке, ни в подсумке) — залечить раны в рейде будет нечем.');
  }

  const handleStart = (zone: ZoneDef) => {
    if (!player.unlockedZones.includes(zone.id)) return;
    if (warnings.length > 0) {
      setConfirmZone(zone);
      return;
    }
    game.startRaid(zone.id);
  };

  const confirmStart = () => {
    if (!confirmZone) return;
    const zone = confirmZone;
    setConfirmZone(null);
    game.startRaid(zone.id);
  };

  return (
    <div className="space-y-4">
      {/* Сводка снаряжения перед выходом */}
      <section className="rounded-2xl border border-edge bg-panel/80 p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-white">Выбор зоны рейда</h2>
            <p className="mt-0.5 max-w-3xl text-[11px] leading-relaxed text-fog">
              Каждый рейд — 7 узлов с тактическим выбором. Эвакуироваться можно с 3-го узла или дойти до конца.
              Погибнешь — потеряешь всё из рюкзака, уцелеет только содержимое подсумка.
            </p>
          </div>
          <button
            type="button"
            onClick={game.autoEquip}
            data-testid="raid-auto-equip"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-acid/50 bg-acid/10 px-2.5 py-1.5 text-[11px] font-semibold text-acid transition-colors hover:bg-acid/20"
          >
            <UiIcon name="spark" className="h-3.5 w-3.5" />
            Собрать рюкзак
          </button>
        </div>

        <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <StatChip
            icon="power"
            label="Боевая мощь"
            value={loadout.hasWeapon ? String(loadout.weaponPower) : '—'}
            tone={loadout.hasWeapon ? 'text-acid' : 'text-danger'}
          />
          <StatChip
            icon="shield"
            label="Щит"
            value={String(loadout.maxShield)}
            tone={loadout.maxShield > 0 ? 'text-sky' : 'text-fog-2'}
          />
          <StatChip
            icon="spark"
            label="Синергии"
            value={`${loadout.activeSynergies.length}/4`}
            tone={loadout.activeSynergies.length > 0 ? 'text-signal' : 'text-fog-2'}
          />
          <StatChip
            icon="backpack"
            label="Рюкзак"
            value={`${gridUsedCells(hideout.backpack)}/${hideout.backpack.width * hideout.backpack.height}`}
            tone="text-fog-2"
          />
        </div>

        {warnings.length > 0 && (
          <ul className="mt-3 space-y-1.5">
            {warnings.map((warning) => (
              <li
                key={warning}
                className="flex items-start gap-2 rounded-lg border border-amber/40 bg-amber/10 px-3 py-2 text-[11px] leading-snug text-amber"
              >
                <UiIcon name="warn" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                {warning}
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Карточки зон */}
      <div className="grid gap-3 md:grid-cols-2">
        {ZONES.map((zone) => {
          const unlocked = player.unlockedZones.includes(zone.id);
          const unlockContract = zone.unlockedByContractId ? CONTRACTS_BY_ID[zone.unlockedByContractId] : undefined;
          return (
            <article
              key={zone.id}
              data-zone={zone.id}
              data-zone-locked={unlocked ? '0' : '1'}
              className={`relative flex flex-col overflow-hidden rounded-2xl border p-5 ${
                unlocked ? 'border-edge bg-panel/80' : 'border-edge bg-panel/50'
              }`}
            >
              <div className="absolute inset-x-0 top-0 h-1" style={{ backgroundColor: zone.accent }} aria-hidden="true" />

              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-mono text-[10px] uppercase tracking-[0.22em] text-fog">
                    Зона 0{zone.order} · Угроза {zone.threat} · Лут тир {zone.lootTier}
                  </p>
                  <h3 className={`mt-1 text-lg font-semibold leading-snug ${unlocked ? 'text-white' : 'text-fog-2'}`}>
                    {zone.name}
                  </h3>
                  <p className="text-xs text-fog">{zone.subtitle}</p>
                </div>
                <span
                  className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border font-mono text-sm font-bold"
                  style={{
                    borderColor: `${zone.accent}55`,
                    color: unlocked ? zone.accent : '#8198a8',
                    backgroundColor: unlocked ? `${zone.accent}14` : 'rgba(129,152,168,0.08)',
                  }}
                >
                  {unlocked ? `0${zone.order}` : <UiIcon name="lock" className="h-4 w-4" />}
                </span>
              </div>

              <p className={`mt-3 flex-1 text-xs leading-relaxed ${unlocked ? 'text-fog-2' : 'text-fog'}`}>
                {zone.description}
              </p>

              <div className="mt-3 flex flex-wrap gap-1.5">
                <span className="rounded-md border border-edge bg-panel-2 px-2 py-1 font-mono text-[10px] text-fog-2">
                  Узлов: {zone.nodesPerRaid}
                </span>
                <span className="rounded-md border border-edge bg-panel-2 px-2 py-1 font-mono text-[10px] text-fog-2">
                  Пул лута: {zone.lootPool.length}
                </span>
                {zone.boss && (
                  <span className="inline-flex items-center gap-1 rounded-md border border-danger/30 bg-danger/10 px-2 py-1 font-mono text-[10px] text-danger">
                    <UiIcon name="skull" className="h-3 w-3" />
                    Босс: {zone.boss.name}
                  </span>
                )}
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-edge pt-3">
                {unlocked ? (
                  <>
                    <span className="text-[11px] text-signal">Зона открыта</span>
                    <button
                      type="button"
                      onClick={() => handleStart(zone)}
                      data-start-raid={zone.id}
                      className="inline-flex items-center gap-2 rounded-lg border border-acid/60 bg-acid px-3.5 py-2 text-xs font-semibold text-void transition-colors hover:bg-acid/85"
                    >
                      Начать рейд
                      <UiIcon name="arrowRight" className="h-3.5 w-3.5" />
                    </button>
                  </>
                ) : (
                  <>
                    <span className="flex min-w-0 items-center gap-1.5 text-[11px] leading-snug text-fog">
                      <UiIcon name="lock" className="h-3.5 w-3.5 shrink-0" />
                      {unlockContract ? `Откроется за контракт «${unlockContract.title}»` : 'Зона закрыта'}
                    </span>
                    <button
                      type="button"
                      disabled
                      className="inline-flex cursor-not-allowed items-center gap-2 rounded-lg border border-edge bg-panel-2 px-3.5 py-2 text-xs font-semibold text-fog opacity-70"
                    >
                      <UiIcon name="lock" className="h-3.5 w-3.5" />
                      Закрыто
                    </button>
                  </>
                )}
              </div>
            </article>
          );
        })}
      </div>

      {/* Подтверждение выхода без оружия/медицины */}
      {confirmZone && (
        <Modal
          title={`Выход в зону «${confirmZone.name}»`}
          tone="danger"
          onClose={() => setConfirmZone(null)}
          actions={
            <>
              <button
                type="button"
                onClick={() => setConfirmZone(null)}
                className="rounded-lg border border-edge bg-panel-2 px-3.5 py-2 text-xs font-medium text-fog-2 transition-colors hover:text-white"
              >
                Отмена
              </button>
              <button
                type="button"
                onClick={confirmStart}
                data-testid="confirm-start-raid"
                className="rounded-lg border border-danger/60 bg-danger/20 px-3.5 py-2 text-xs font-semibold text-danger transition-colors hover:bg-danger/30"
              >
                Всё равно выйти
              </button>
            </>
          }
        >
          <p>Снаряжение рюкзака выглядит не лучшим образом. Точно готов к выходу?</p>
          <ul className="mt-3 space-y-2">
            {warnings.map((warning) => (
              <li
                key={warning}
                className="flex items-start gap-2 rounded-lg border border-amber/40 bg-amber/10 px-3 py-2 text-xs leading-snug text-amber"
              >
                <UiIcon name="warn" className="mt-0.5 h-4 w-4 shrink-0" />
                {warning}
              </li>
            ))}
          </ul>
          <p className="mt-3 text-[11px] leading-relaxed text-fog">
            Рюкзак и подсумок будут перенесены в рейд. Если погибнешь — содержимое рюкзака пропадёт безвозвратно.
          </p>
        </Modal>
      )}
    </div>
  );
}

/* ----------------------------- Активный рейд ----------------------------- */

function ActiveRaidView({ game, raid }: { game: GameController; raid: RaidState }) {
  const zone = getRaidZone(raid);
  const choices = buildRaidChoices(raid, zone);
  const loadout = useMemo(() => computeLoadout(raid.backpack), [raid.backpack]);
  const consumables = useMemo(() => getRaidConsumables(raid), [raid]);
  const logRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const element = logRef.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [raid.log.length]);

  const totalNodes = zone.nodesPerRaid;
  const current = raid.nodeIndex;
  const hpLow = raid.hp <= raid.maxHp * 0.3;
  const backpackCells = raid.backpack.width * raid.backpack.height;
  const secureCells = raid.secure.width * raid.secure.height;

  return (
    <div className="space-y-4">
      {/* Шапка рейда и шкала узлов */}
      <section className="rounded-2xl border border-edge bg-panel/80 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="font-mono text-[10px] uppercase tracking-[0.22em] text-fog">
              Рейд · Угроза {zone.threat} · {zone.subtitle}
            </p>
            <h2 className="text-lg font-semibold leading-snug text-white">{zone.name}</h2>
          </div>
          <span
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-amber/40 bg-amber/10 px-2.5 py-1 font-mono text-[11px] text-amber"
            data-testid="raid-progress"
            data-node={current + 1}
          >
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-amber" />
            В рейде · Узел {current + 1}/{totalNodes}
          </span>
        </div>
        <div className="mt-3.5 flex items-end gap-1.5" aria-hidden="true">
          {Array.from({ length: totalNodes }, (_, index) => {
            const done = index < current;
            const isCurrent = index === current;
            return (
              <div key={index} className="flex flex-1 flex-col items-center gap-1">
                <div
                  className={`h-1.5 w-full rounded-full ${
                    done
                      ? 'bg-signal'
                      : isCurrent
                        ? 'bg-acid shadow-[0_0_10px_rgba(200,247,81,0.5)]'
                        : 'bg-edge'
                  }`}
                />
                <span className={`font-mono text-[10px] ${isCurrent ? 'text-acid' : done ? 'text-signal' : 'text-fog'}`}>
                  {index + 1}
                </span>
              </div>
            );
          })}
        </div>
      </section>

      {/* Статус рейда */}
      <section className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        <div className={`rounded-xl border p-3 ${hpLow ? 'border-danger/40 bg-danger/5' : 'border-edge bg-panel/80'}`}>
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-fog">
              <UiIcon name="heart" className="h-3.5 w-3.5 text-danger" />
              Здоровье
            </span>
            <span className={`font-mono text-sm font-semibold ${hpLow ? 'text-danger' : 'text-white'}`} data-testid="raid-hp">
              {raid.hp}/{raid.maxHp}
            </span>
          </div>
          <ProgressBar value={raid.hp} max={raid.maxHp} className="mt-2.5" barClass={hpLow ? 'bg-danger' : 'bg-signal'} />
        </div>

        <div className="rounded-xl border border-edge bg-panel/80 p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-fog">
              <UiIcon name="shield" className="h-3.5 w-3.5 text-sky" />
              Щит
            </span>
            <span className="font-mono text-sm font-semibold text-sky">
              {raid.shield}/{raid.maxShield}
            </span>
          </div>
          <ProgressBar value={raid.shield} max={Math.max(1, raid.maxShield)} className="mt-2.5" barClass="bg-sky" />
        </div>

        <div className="rounded-xl border border-edge bg-panel/80 p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-fog">
              <UiIcon name="power" className="h-3.5 w-3.5 text-acid" />
              Мощь
            </span>
            <span className="font-mono text-sm font-semibold text-acid">
              {loadout.weaponPower}
              {raid.modifiers.combatPowerPercent > 0 && (
                <span className="ml-1 text-[10px] font-normal text-signal">+{raid.modifiers.combatPowerPercent}%</span>
              )}
            </span>
          </div>
          <p className="mt-2.5 font-mono text-[10px] leading-snug text-fog">
            синергий {raid.activeSynergies.length}/4 · лечение +{raid.modifiers.healingPercent}% · лут +
            {raid.modifiers.rareLootPercent}%
          </p>
          <p className="-mt-1 text-right font-mono text-[10px] text-fog">
            Учитываются до 2 основных стволов и 1 пистолет/шокер (остальное — трофеи)
          </p>
        </div>

        <div className="rounded-xl border border-edge bg-panel/80 p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-fog">
              <UiIcon name="skull" className="h-3.5 w-3.5 text-amber" />
              Убито / добыча
            </span>
            <span className="font-mono text-sm font-semibold text-white">
              {raid.kills} / {raid.foundItems.length}
            </span>
          </div>
          <p className="mt-2.5 font-mono text-[10px] leading-snug text-fog">
            рюкзак {gridUsedCells(raid.backpack)}/{backpackCells} · подсумок {gridUsedCells(raid.secure)}/{secureCells}
          </p>
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_310px] xl:grid-cols-[minmax(0,1fr)_350px]">
        {/* Левая колонка: выборы и журнал */}
        <div className="min-w-0 space-y-4">
          <section>
            <div className="mb-2 flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-100">
                Узел {current + 1} — выбери действие
              </h3>
              <span className="font-mono text-[10px] text-fog">вариантов: {choices.length}</span>
            </div>

            <div className="space-y-2.5">
              {choices.map((choice) => {
                const style = KIND_STYLES[choice.kind];
                const disabled = !choice.available;
                return (
                  <article
                    key={choice.id}
                    data-raid-choice={choice.id}
                    data-choice-kind={choice.kind}
                    className={`rounded-xl border p-3.5 transition-colors ${style.card} ${disabled ? 'opacity-60' : ''}`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider ${style.badge}`}
                          >
                            {KIND_LABELS[choice.kind]}
                          </span>
                          <span className={`rounded px-1.5 py-0.5 font-mono text-[10px] ${RISK_STYLES[choice.risk]}`}>
                            {RISK_LABELS[choice.risk]}
                          </span>
                          {choice.enemyPower !== undefined && (
                            <span className="font-mono text-[10px] text-fog">угроза {choice.enemyPower}</span>
                          )}
                        </div>
                        <h4 className="mt-1.5 text-sm font-semibold leading-snug text-white">{choice.title}</h4>
                        <p className="mt-1 text-xs leading-relaxed text-fog">{choice.description}</p>
                      </div>

                      <button
                        type="button"
                        disabled={disabled}
                        onClick={() => game.chooseRaidAction(choice.id)}
                        data-choose={choice.id}
                        className={`shrink-0 rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors ${
                          disabled
                            ? 'cursor-not-allowed border-edge bg-panel-2 text-fog'
                            : choice.kind === 'extract'
                              ? 'border-acid/60 bg-acid text-void hover:bg-acid/85'
                              : choice.kind === 'boss'
                                ? 'border-danger/60 bg-danger/20 text-danger hover:bg-danger/30'
                                : 'border-acid/60 bg-acid/15 text-acid hover:bg-acid/25'
                        }`}
                      >
                        {disabled ? 'Недоступно' : choice.kind === 'extract' ? 'Эвакуироваться' : 'Выполнить'}
                      </button>
                    </div>

                    <ul className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 border-t border-edge/70 pt-2">
                      {choice.preview.map((line) => (
                        <li key={line} className="text-[11px] text-fog-2">
                          <span className="mr-1 text-acid">▸</span>
                          {line}
                        </li>
                      ))}
                    </ul>
                    {disabled && choice.disabledReason && (
                      <p className="mt-1.5 text-[11px] text-danger">{choice.disabledReason}</p>
                    )}
                  </article>
                );
              })}
            </div>
          </section>

          <section className="rounded-2xl border border-edge bg-panel/80">
            <div className="flex items-center justify-between gap-2 border-b border-edge px-3.5 py-2.5">
              <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-100">Журнал рейда</h3>
              <span className="font-mono text-[10px] text-fog">{raid.log.length} записей</span>
            </div>
            <div
              ref={logRef}
              data-testid="raid-log"
              className="max-h-[300px] space-y-1 overflow-y-auto px-3.5 py-3 font-mono text-[11px] leading-relaxed"
            >
              {raid.log.map((entry) => (
                <p key={entry.id} className={LOG_STYLES[entry.kind]}>
                  {entry.text}
                </p>
              ))}
            </div>
          </section>
        </div>

        {/* Правая колонка: снаряжение в рейде и расходники */}
        <div className="min-w-0 space-y-4">
          <section className="rounded-2xl border border-edge bg-panel/80 p-3.5">
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-100">Рюкзак в рейде</h3>
              <span className="font-mono text-[10px] text-fog">
                {raid.backpack.width}×{raid.backpack.height}
              </span>
            </div>
            <div className="flex justify-center">
              <GridBoard
                grid={raid.backpack}
                gridKind="backpack"
                interactive={false}
                showSynergies
                ariaLabel="Рюкзак в рейде"
              />
            </div>

            <div className="mt-3.5 flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-100">Подсумок</h3>
              <span className="font-mono text-[10px] text-fog">
                {raid.secure.width}×{raid.secure.height} · уцелеет при гибели
              </span>
            </div>
            <div className="mt-2 flex justify-center">
              <GridBoard grid={raid.secure} gridKind="secure" interactive={false} ariaLabel="Подсумок в рейде" />
            </div>
          </section>

          <section className="rounded-2xl border border-edge bg-panel/80 p-3.5">
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.14em] text-slate-100">
                <UiIcon name="heart" className="h-3.5 w-3.5 text-signal" />
                Расходники
              </h3>
              <span className="font-mono text-[10px] text-fog">
                HP {raid.hp}/{raid.maxHp}
              </span>
            </div>

            {consumables.length === 0 ? (
              <p className="rounded-lg border border-dashed border-edge bg-panel-2/40 px-3 py-3 text-center text-[11px] leading-snug text-fog">
                В рюкзаке и подсумке нет аптечек и бинтов — лечиться нечем.
              </p>
            ) : (
              <div className="space-y-2">
                {consumables.map((group) => (
                  <div
                    key={`${group.grid}:${group.itemId}`}
                    className="flex items-center justify-between gap-2 rounded-lg border border-edge bg-panel-2/50 px-2.5 py-2"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-edge bg-panel text-signal">
                        <ItemIcon item={group.def} className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-xs font-medium text-white">
                          {group.def.name} <span className="font-mono text-[10px] text-fog">×{group.instanceIds.length}</span>
                        </p>
                        <p className="font-mono text-[10px] text-fog">
                          +{group.heal} HP · {group.grid === 'backpack' ? 'рюкзак' : 'подсумок'}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={raid.hp >= raid.maxHp}
                      onClick={() => game.useConsumable(group.instanceIds[0])}
                      data-use-consumable={group.itemId}
                      className="shrink-0 rounded-lg border border-signal/50 bg-signal/10 px-2.5 py-1.5 text-[11px] font-semibold text-signal transition-colors hover:bg-signal/20 disabled:cursor-not-allowed disabled:border-edge disabled:bg-panel-2 disabled:text-fog"
                    >
                      Использовать
                    </button>
                  </div>
                ))}
              </div>
            )}

            <p className="mt-2.5 text-[10px] leading-snug text-fog">
              Расходники применяются прямо в рейде и исчезают после использования. Синергия «Полевой госпиталь»
              усиливает лечение из рюкзака.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------ Итоги рейда ------------------------------ */

function groupItemIds(ids: readonly string[]): { itemId: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const id of ids) counts.set(id, (counts.get(id) ?? 0) + 1);
  return [...counts.entries()].map(([itemId, count]) => ({ itemId, count }));
}

function ResultStat({ label, value, tone = 'text-white' }: { label: string; value: string; tone?: string }) {
  return (
    <div className="rounded-xl border border-edge bg-panel-2/50 px-3 py-2">
      <p className="text-[10px] uppercase tracking-wider text-fog">{label}</p>
      <p className={`mt-0.5 font-mono text-base font-semibold leading-tight ${tone}`}>{value}</p>
    </div>
  );
}

function ItemGroupChip({
  itemId,
  count,
  tone = 'default',
}: {
  itemId: string;
  count: number;
  tone?: 'default' | 'signal' | 'danger' | 'amber';
}) {
  const def = ITEMS_BY_ID[itemId];
  if (!def) return null;
  const rarity = RARITY_STYLES[def.rarity];
  const toneClass =
    tone === 'danger'
      ? 'border-danger/40 bg-danger/10 text-danger'
      : tone === 'signal'
        ? 'border-signal/40 bg-signal/10 text-signal'
        : tone === 'amber'
          ? 'border-amber/40 bg-amber/10 text-amber'
          : `${rarity.softBorder} ${rarity.bg} ${rarity.text}`;
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] font-medium ${toneClass}`}>
      <ItemIcon item={def} className="h-3.5 w-3.5 shrink-0" />
      {def.name}
      {count > 1 ? <span className="font-mono font-semibold">×{count}</span> : null}
    </span>
  );
}

function RaidResultView({
  game,
  result,
  onGoHideout,
}: {
  game: GameController;
  result: RaidResult;
  onGoHideout: () => void;
}) {
  const zone = ZONES_BY_ID[result.zoneId];
  const extracted = result.status === 'extracted';
  const extractedGroups = groupItemIds(result.extractedItems);
  const stashedGroups = groupItemIds(result.stashedItems);
  const keptInBackpackGroups = groupItemIds(result.keptInBackpack);
  const keptInSecureGroups = groupItemIds(result.keptInSecure);
  const lostGroups = groupItemIds(result.lostItems);
  const savedGroups = groupItemIds(result.secureSavedItems);
  const logRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const element = logRef.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, []);

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      {/* Шапка итогов */}
      <section
        className={`overflow-hidden rounded-2xl border bg-panel/80 ${extracted ? 'border-signal/40' : 'border-danger/40'}`}
      >
        <div className={`h-1 w-full ${extracted ? 'bg-signal' : 'bg-danger'}`} />
        <div className="p-5">
          <div className="flex items-start gap-3.5">
            <span
              className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border ${
                extracted
                  ? 'border-signal/40 bg-signal/10 text-signal'
                  : 'border-danger/40 bg-danger/10 text-danger'
              }`}
            >
              <UiIcon name={extracted ? 'extract' : 'skull'} className="h-6 w-6" />
            </span>
            <div className="min-w-0">
              <p className="font-mono text-[10px] uppercase tracking-[0.22em] text-fog">
                Итоги рейда · {zone ? zone.name : result.zoneId}
              </p>
              <h2
                className={`mt-0.5 text-xl font-semibold leading-snug ${extracted ? 'text-signal' : 'text-danger'}`}
                data-testid="result-title"
              >
                {extracted ? 'Эвакуация успешна' : 'Ты погиб в рейде'}
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-fog">
                {extracted
                  ? 'Добыча перенесена на склад по мере свободного места; остальное осталось в рюкзаке и подсумке. Прогресс контрактов обновлён.'
                  : 'Рюкзак потерян. Содержимое защищённого подсумка сохранено: часть на склад, часть назад в подсумок.'}
              </p>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <ResultStat label="Убито врагов" value={String(result.kills)} />
            <ResultStat
              label="Босс"
              value={result.bossDefeated ? 'Повержен' : '—'}
              tone={result.bossDefeated ? 'text-acid' : 'text-fog'}
            />
            <ResultStat
              label={extracted ? 'Вынесено предметов' : 'Сохранено в подсумке'}
              value={String(result.extractedItems.length)}
            />
            <ResultStat
              label={extracted ? 'Стоимость добычи' : 'Стоимость сохранённого'}
              value={`${result.extractedValue.toLocaleString('ru-RU')} кр.`}
              tone="text-acid"
            />
          </div>
        </div>
      </section>

      {/* Добыча / потери */}
      {extracted ? (
        <section className="rounded-2xl border border-edge bg-panel/80 p-4">
          <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-100">Вынесено в убежище</h3>
          {extractedGroups.length === 0 ? (
            <p className="mt-2 text-xs text-fog">Добычи нет — в этот раз ты вернулся с пустыми руками.</p>
          ) : (
            <div className="mt-2.5 flex flex-wrap gap-2">
              {extractedGroups.map((group) => (
                <ItemGroupChip key={group.itemId} itemId={group.itemId} count={group.count} />
              ))}
            </div>
          )}

          {stashedGroups.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-2">
              <span className="text-[10px] uppercase tracking-wider text-fog">На склад:</span>
              {stashedGroups.map((group) => (
                <ItemGroupChip key={group.itemId} itemId={group.itemId} count={group.count} tone="signal" />
              ))}
            </div>
          )}
          {keptInBackpackGroups.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-2">
              <span className="text-[10px] uppercase tracking-wider text-fog">Осталось в рюкзаке:</span>
              {keptInBackpackGroups.map((group) => (
                <ItemGroupChip key={group.itemId} itemId={group.itemId} count={group.count} tone="amber" />
              ))}
            </div>
          )}
          {keptInSecureGroups.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-2">
              <span className="text-[10px] uppercase tracking-wider text-fog">Осталось в подсумке:</span>
              {keptInSecureGroups.map((group) => (
                <ItemGroupChip key={group.itemId} itemId={group.itemId} count={group.count} />
              ))}
            </div>
          )}
        </section>
      ) : (
        <>
          <section className="rounded-2xl border border-edge bg-panel/80 p-4">
            <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.14em] text-danger">
              <UiIcon name="skull" className="h-3.5 w-3.5" />
              Потеряно из рюкзака ({result.lostItems.length})
            </h3>
            {lostGroups.length === 0 ? (
              <p className="mt-2 text-xs text-fog">Рюкзак был пуст — терять нечего.</p>
            ) : (
              <div className="mt-2.5 flex flex-wrap gap-2">
                {lostGroups.map((group) => (
                  <ItemGroupChip key={group.itemId} itemId={group.itemId} count={group.count} tone="danger" />
                ))}
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-edge bg-panel/80 p-4">
            <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.14em] text-signal">
              <UiIcon name="safe" className="h-3.5 w-3.5" />
              Подсумок после гибели ({result.secureSavedItems.length + result.keptInSecure.length})
            </h3>
            {savedGroups.length === 0 && keptInSecureGroups.length === 0 ? (
              <p className="mt-2 text-xs text-fog">
                Подсумок был пуст. В следующий раз положи туда ценности или медикаменты.
              </p>
            ) : (
              <>
                {savedGroups.length > 0 && (
                  <>
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      {savedGroups.map((group) => (
                        <ItemGroupChip
                          key={group.itemId}
                          itemId={group.itemId}
                          count={group.count}
                          tone="signal"
                        />
                      ))}
                    </div>
                    <p className="mt-2 text-[11px] text-fog">Перенесено на склад.</p>
                  </>
                )}
                {keptInSecureGroups.length > 0 && (
                  <>
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      <span className="text-[10px] uppercase tracking-wider text-fog">Вернулось в подсумок:</span>
                      {keptInSecureGroups.map((group) => (
                        <ItemGroupChip key={group.itemId} itemId={group.itemId} count={group.count} />
                      ))}
                    </div>
                    <p className="mt-2 text-[11px] text-fog">
                      На складе не хватило места — эти предметы вернулись в подсумок.
                    </p>
                  </>
                )}
              </>
            )}
          </section>
        </>
      )}

      {/* Контракты */}
      {extracted && (
        <section className="rounded-2xl border border-edge bg-panel/80 p-4">
          <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-100">Контракты</h3>
          {result.contractNotes.length === 0 ? (
            <p className="mt-2 text-xs text-fog">Прогресс активных контрактов не изменился.</p>
          ) : (
            <ul className="mt-2 space-y-1.5">
              {result.contractNotes.map((note, index) => (
                <li key={index} className="flex items-start gap-2 text-xs leading-snug text-signal">
                  <UiIcon name="spark" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  {note}
                </li>
              ))}
            </ul>
          )}
          <p className="mt-2 text-[11px] text-fog">Не забудь заглянуть во вкладку «Контракты», чтобы забрать награды.</p>
        </section>
      )}

      {/* Журнал рейда */}
      <section className="rounded-2xl border border-edge bg-panel/80">
        <div className="flex items-center justify-between gap-2 border-b border-edge px-3.5 py-2.5">
          <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-100">Журнал рейда</h3>
          <span className="font-mono text-[10px] text-fog">{result.log.length} записей</span>
        </div>
        <div
          ref={logRef}
          className="max-h-[220px] space-y-1 overflow-y-auto px-3.5 py-3 font-mono text-[11px] leading-relaxed"
        >
          {result.log.map((entry) => (
            <p key={entry.id} className={LOG_STYLES[entry.kind]}>
              {entry.text}
            </p>
          ))}
        </div>
      </section>

      <div className="flex flex-wrap items-center justify-end gap-2">
        <button
          type="button"
          onClick={() => game.clearResult()}
          data-testid="result-again"
          className="rounded-lg border border-edge bg-panel px-3.5 py-2 text-xs font-medium text-fog-2 transition-colors hover:border-acid/50 hover:text-white"
        >
          К выбору зоны
        </button>
        <button
          type="button"
          onClick={() => {
            game.clearResult();
            onGoHideout();
          }}
          data-testid="result-hideout"
          className="inline-flex items-center gap-2 rounded-lg border border-acid/60 bg-acid px-3.5 py-2 text-xs font-semibold text-void transition-colors hover:bg-acid/85"
        >
          <UiIcon name="hideout" className="h-3.5 w-3.5" />
          В убежище
        </button>
      </div>
    </div>
  );
}
