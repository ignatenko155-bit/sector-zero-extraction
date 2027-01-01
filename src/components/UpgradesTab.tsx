import { UPGRADES, UPGRADES_BY_ID, isUpgradeAvailable, isUpgradeOwned } from '../data/upgrades';
import type { GameController } from '../hooks/useGameState';
import type { UpgradeId } from '../types/game';
import { UiIcon, type UiIconName } from './ui';

/* ==========================================================================
   SECTOR ZERO: EXTRACTION — вкладка «Апгрейды убежища»
   ========================================================================== */

const UPGRADE_ICONS: Record<UpgradeId, UiIconName> = {
  backpack_5x4: 'backpack',
  backpack_5x5: 'backpack',
  backpack_6x5: 'backpack',
  secure_1x2: 'safe',
  secure_2x2: 'safe',
  stash_10x8: 'box',
  stash_10x10: 'box',
  stash_12x10: 'box',
  medstation: 'heart',
  medstation_2: 'heart',
  medstation_3: 'heart',
  shelter_1: 'shield',
};

interface UpgradesTabProps {
  game: GameController;
}

export function UpgradesTab({ game }: UpgradesTabProps) {
  const player = game.state.player;
  const hideout = player.hideout;
  const credits = player.credits;
  const stashCells = hideout.stash.width * hideout.stash.height;
  const backpackCells = hideout.backpack.width * hideout.backpack.height;
  const secureCells = hideout.secure.width * hideout.secure.height;
  const medstationLevel = hideout.medstationLevel;
  const shelterLevel = hideout.shelterLevel;
  const medstationBuilt = medstationLevel > 0;
  const maxHpBonus = (medstationLevel >= 2 ? 10 : 0) + (medstationLevel >= 3 ? 10 : 0) + (shelterLevel >= 1 ? 15 : 0);

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-white">Апгрейды убежища</h2>
          <p className="mt-0.5 max-w-3xl text-[11px] leading-relaxed text-fog">
            Расширяй склад, рюкзак и защищённый подсумок, построй медблок и укрепи убежище. Сетки только растут —
            предметы остаются на своих местах. Каждый уровень медблока и убежища даёт бонус к максимальному HP.
          </p>
        </div>
        <span className="shrink-0 rounded-lg border border-edge bg-panel px-2.5 py-1.5 font-mono text-xs text-fog-2">
          Кредиты: <span className="font-semibold text-acid">{credits.toLocaleString('ru-RU')} кр.</span>
        </span>
      </div>

      {/* Текущие параметры убежища */}
      <div className="mb-4 grid gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-edge bg-panel/80 p-3.5">
          <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-fog">Склад</p>
          <p className="mt-1 font-mono text-lg font-semibold text-white">
            {hideout.stash.width}×{hideout.stash.height}
          </p>
          <p className="mt-0.5 text-[11px] text-fog">{stashCells} ячеек под лут и снаряжение</p>
        </div>
        <div className="rounded-xl border border-edge bg-panel/80 p-3.5">
          <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-fog">Рюкзак</p>
          <p className="mt-1 font-mono text-lg font-semibold text-white">
            {hideout.backpack.width}×{hideout.backpack.height}
          </p>
          <p className="mt-0.5 text-[11px] text-fog">{backpackCells} ячеек под снаряжение и добычу</p>
        </div>
        <div className="rounded-xl border border-edge bg-panel/80 p-3.5">
          <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-fog">Подсумок</p>
          <p className="mt-1 font-mono text-lg font-semibold text-white">
            {hideout.secure.width}×{hideout.secure.height}
          </p>
          <p className="mt-0.5 text-[11px] text-fog">{secureCells} защищённых ячеек (не теряются при гибели)</p>
        </div>
        <div className="rounded-xl border border-edge bg-panel/80 p-3.5">
          <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-fog">Медблок</p>
          <p className={`mt-1 text-lg font-semibold ${medstationBuilt ? 'text-signal' : 'text-fog-2'}`}>
            {medstationBuilt ? `Уровень ${medstationLevel}` : 'Не построен'}
          </p>
          <p className="mt-0.5 text-[11px] text-fog">
            {medstationBuilt
              ? `Полностью восстанавливает HP после рейда${maxHpBonus > 0 ? `, +${maxHpBonus} к макс. HP` : ''}`
              : 'Без него HP восстанавливается только при гибели до 30% и после покупки'}
          </p>
        </div>
        <div className="rounded-xl border border-edge bg-panel/80 p-3.5">
          <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-fog">Убежище</p>
          <p className={`mt-1 text-lg font-semibold ${shelterLevel > 0 ? 'text-acid' : 'text-fog-2'}`}>
            {shelterLevel > 0 ? 'Укреплено' : 'Не укреплено'}
          </p>
          <p className="mt-0.5 text-[11px] text-fog">
            {shelterLevel > 0 ? '+15 к максимальному HP' : 'Укрепление стен и дверей даёт бонус к выживаемости'}
          </p>
        </div>
      </div>

      {/* Карточки апгрейдов */}
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {UPGRADES.map((upgrade) => {
          const owned = isUpgradeOwned(upgrade.id, hideout);
          const available = isUpgradeAvailable(upgrade, hideout);
          const requirement = upgrade.requires ? UPGRADES_BY_ID[upgrade.requires] : undefined;
          const missing = Math.max(0, upgrade.price - credits);

          const cardClass = owned
            ? 'border-signal/40 bg-panel/70'
            : available
              ? 'border-edge bg-panel/80'
              : 'border-edge bg-panel/50 opacity-80';

          return (
            <article
              key={upgrade.id}
              data-upgrade={upgrade.id}
              data-upgrade-state={owned ? 'owned' : available ? 'available' : 'locked'}
              className={`flex flex-col rounded-2xl border p-4 transition-colors ${cardClass}`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border ${
                      owned
                        ? 'border-signal/50 bg-signal/10 text-signal'
                        : 'border-edge-2 bg-panel-2 text-acid'
                    }`}
                  >
                    <UiIcon name={UPGRADE_ICONS[upgrade.id]} className="h-5 w-5" />
                  </span>
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold leading-snug text-white">{upgrade.name}</h3>
                    <p className="font-mono text-[10px] uppercase tracking-wider text-fog">
                      {owned ? 'Установлено' : available ? 'Доступно' : 'Заблокировано'}
                    </p>
                  </div>
                </div>
                {owned && (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-signal/40 bg-signal/10 px-2 py-0.5 font-mono text-[10px] font-medium text-signal">
                    <UiIcon name="check" className="h-3 w-3" />
                    Готово
                  </span>
                )}
              </div>

              <p className="mt-3 flex-1 text-xs leading-relaxed text-fog">{upgrade.description}</p>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-edge pt-3">
                <span className="font-mono text-sm font-semibold text-acid">
                  {upgrade.price.toLocaleString('ru-RU')} <span className="text-[10px] font-normal text-fog">кр.</span>
                </span>

                {owned ? (
                  <span className="inline-flex items-center gap-1.5 rounded-lg border border-signal/30 bg-signal/10 px-3 py-1.5 text-xs font-medium text-signal">
                    <UiIcon name="check" className="h-3.5 w-3.5" />
                    Установлено
                  </span>
                ) : available ? (
                  <button
                    type="button"
                    disabled={missing > 0}
                    onClick={() => game.buyUpgrade(upgrade.id)}
                    data-buy-upgrade={upgrade.id}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                      missing > 0
                        ? 'cursor-not-allowed border-edge bg-panel-2 text-fog opacity-70'
                        : 'border-acid/60 bg-acid/15 text-acid hover:bg-acid/25'
                    }`}
                  >
                    {missing > 0 ? `Не хватает ${missing.toLocaleString('ru-RU')} кр.` : 'Купить'}
                  </button>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-lg border border-edge bg-panel-2 px-3 py-1.5 text-xs text-fog">
                    <UiIcon name="lock" className="h-3.5 w-3.5" />
                    Сначала: {requirement?.name ?? 'предыдущий апгрейд'}
                  </span>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
