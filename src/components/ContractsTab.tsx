import { CONTRACTS } from '../data/contracts';
import { ITEMS_BY_ID } from '../data/items';
import { ZONES_BY_ID } from '../data/zones';
import { isContractReady, isObjectiveComplete } from '../game/contracts';
import type { GameController } from '../hooks/useGameState';
import type { ContractObjective, ContractStatus } from '../types/game';
import { ProgressBar, UiIcon } from './ui';

/* ==========================================================================
   SECTOR ZERO: EXTRACTION — вкладка «Контракты»: 12 заданий кампании
   ========================================================================== */

interface ContractsTabProps {
  game: GameController;
}

function formatObjectiveValue(objective: ContractObjective, current: number): string {
  if (objective.type === 'extractValue') {
    return `${current.toLocaleString('ru-RU')} / ${objective.target.toLocaleString('ru-RU')} кр.`;
  }
  return `${current}/${objective.target}`;
}

const STATUS_BADGES: Record<ContractStatus, { label: string; cls: string }> = {
  completed: { label: 'Выполнен', cls: 'border-signal/40 bg-signal/10 text-signal' },
  active: { label: 'Активен', cls: 'border-sky/40 bg-sky/10 text-sky' },
  locked: { label: 'Заблокирован', cls: 'border-edge bg-panel-2 text-fog' },
};

export function ContractsTab({ game }: ContractsTabProps) {
  const player = game.state.player;
  const progressById = new Map(player.contracts.map((entry) => [entry.contractId, entry]));
  const completedCount = player.contracts.filter((entry) => entry.status === 'completed').length;

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-white">Контракты кампании</h2>
          <p className="mt-0.5 max-w-3xl text-[11px] leading-relaxed text-fog">
            12 последовательных заданий ведут от первого выхода на «Заставу Периметра» до штурма «Сектора-0».
            Прогресс целей засчитывается только после успешной эвакуации из рейда.
          </p>
        </div>
        <span className="shrink-0 rounded-lg border border-edge bg-panel px-2.5 py-1.5 font-mono text-xs text-fog-2">
          Выполнено: <span className="font-semibold text-acid">{completedCount}/{CONTRACTS.length}</span>
        </span>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        {CONTRACTS.map((contract) => {
          const progress = progressById.get(contract.id);
          const status: ContractStatus = progress?.status ?? 'locked';
          const ready = progress ? isContractReady(contract, progress) : false;
          const unlockedZone = contract.unlocksZoneId ? ZONES_BY_ID[contract.unlocksZoneId] : undefined;

          const cardClass =
            status === 'completed'
              ? 'border-signal/30 bg-panel/60'
              : ready
                ? 'border-acid/50 bg-panel/80 shadow-[0_0_24px_rgba(200,247,81,0.08)]'
                : status === 'active'
                  ? 'border-sky/30 bg-panel/80'
                  : 'border-edge bg-panel/50 opacity-70';

          const badge =
            status === 'active' && ready
              ? { label: 'Готов к сдаче', cls: 'border-acid/50 bg-acid/15 text-acid' }
              : STATUS_BADGES[status];

          return (
            <article
              key={contract.id}
              data-contract={contract.id}
              data-contract-status={ready ? 'ready' : status}
              className={`flex flex-col rounded-2xl border p-4 transition-colors ${cardClass}`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-fog">
                    Контракт {String(contract.order).padStart(2, '0')} · {contract.giver}
                  </p>
                  <h3 className="mt-1 text-sm font-semibold leading-snug text-white">{contract.title}</h3>
                </div>
                <span
                  className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] font-medium ${badge.cls}`}
                >
                  {status === 'completed' ? (
                    <UiIcon name="check" className="h-3 w-3" />
                  ) : status === 'locked' ? (
                    <UiIcon name="lock" className="h-3 w-3" />
                  ) : null}
                  {badge.label}
                </span>
              </div>

              <p className="mt-2 text-xs leading-relaxed text-fog">{contract.description}</p>

              <ul className="mt-3 space-y-2.5">
                {contract.objectives.map((objective) => {
                  const done = progress ? isObjectiveComplete(objective, progress.progress) : false;
                  const raw = progress?.progress[objective.id] ?? 0;
                  const current = Math.min(objective.target, Math.max(0, raw));
                  return (
                    <li key={objective.id}>
                      <div className="flex items-start justify-between gap-2">
                        <span
                          className={`flex items-start gap-2 text-xs leading-snug ${
                            done ? 'text-signal' : 'text-fog-2'
                          }`}
                        >
                          <span
                            className={`mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded border ${
                              done
                                ? 'border-signal/50 bg-signal/15 text-signal'
                                : 'border-edge-2 bg-panel-2 text-transparent'
                            }`}
                            aria-hidden="true"
                          >
                            <UiIcon name="check" className="h-3 w-3" />
                          </span>
                          <span>{objective.description}</span>
                        </span>
                        <span
                          className={`shrink-0 font-mono text-[11px] ${done ? 'text-signal' : 'text-fog'}`}
                        >
                          {done ? 'Готово' : formatObjectiveValue(objective, current)}
                        </span>
                      </div>
                      <ProgressBar
                        value={current}
                        max={objective.target}
                        className="mt-1.5"
                        barClass={done ? 'bg-signal' : 'bg-sky'}
                      />
                    </li>
                  );
                })}
              </ul>

              <div className="mt-auto pt-3">
                <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-edge pt-3 text-[11px]">
                  <span className="rounded bg-acid/10 px-2 py-0.5 font-mono text-acid">
                    {contract.rewards.credits.toLocaleString('ru-RU')} кр.
                  </span>
                  {contract.rewards.items.map((reward) => (
                    <span
                      key={reward.itemId}
                      className="rounded border border-edge bg-panel-2 px-2 py-0.5 text-fog-2"
                    >
                      {ITEMS_BY_ID[reward.itemId]?.name ?? reward.itemId}
                      {reward.quantity > 1 ? ` ×${reward.quantity}` : ''}
                    </span>
                  ))}
                </div>

                {unlockedZone && (
                  <p className="mt-2 flex items-center gap-1.5 text-[11px] leading-snug text-amber">
                    <UiIcon name="spark" className="h-3.5 w-3.5 shrink-0" />
                    {player.unlockedZones.includes(unlockedZone.id) ? 'Открывает зону' : 'Откроет зону'}:{' '}
                    <span className="text-fog-2">{unlockedZone.name}</span>
                  </p>
                )}

                <div className="mt-3">
                  {status === 'completed' ? (
                    <div className="flex items-center justify-center gap-1.5 rounded-lg border border-signal/30 bg-signal/10 px-3 py-2 text-xs font-medium text-signal">
                      <UiIcon name="check" className="h-3.5 w-3.5" />
                      Награда получена
                    </div>
                  ) : status === 'locked' ? (
                    <div className="flex items-center justify-center gap-1.5 rounded-lg border border-edge bg-panel-2 px-3 py-2 text-xs text-fog">
                      <UiIcon name="lock" className="h-3.5 w-3.5" />
                      Откроется после предыдущего контракта
                    </div>
                  ) : ready ? (
                    <button
                      type="button"
                      onClick={() => game.claimContract(contract.id)}
                      data-claim-contract={contract.id}
                      className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-acid/60 bg-acid px-3 py-2 text-xs font-semibold text-void transition-colors hover:bg-acid/85"
                    >
                      <UiIcon name="check" className="h-4 w-4" />
                      Сдать контракт
                    </button>
                  ) : (
                    <div className="flex items-center justify-center rounded-lg border border-edge bg-panel-2 px-3 py-2 text-xs text-fog">
                      Цели ещё не выполнены — продолжай рейды
                    </div>
                  )}
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
