import { useState } from 'react';
import { ContractsTab } from './components/ContractsTab';
import { HideoutTab } from './components/HideoutTab';
import { RaidTab } from './components/RaidTab';
import { TraderTab } from './components/TraderTab';
import { UpgradesTab } from './components/UpgradesTab';
import { LogoMark, Modal, ProgressBar, SpeakerIcon, UiIcon, type UiIconName } from './components/ui';
import { computeLoadout } from './game/loadout';
import { countReadyContracts } from './game/player';
import { useGameState, type ToastMessage } from './hooks/useGameState';
import { sound } from './utils/sound';

/* ==========================================================================
   SECTOR ZERO: EXTRACTION — игровой шелл: шапка, навигация, тосты, футер
   ========================================================================== */

type TabId = 'hideout' | 'trader' | 'contracts' | 'upgrades' | 'raid';

interface TabDef {
  id: TabId;
  label: string;
  icon: UiIconName;
}

const TABS: readonly TabDef[] = [
  { id: 'hideout', label: 'Убежище', icon: 'hideout' },
  { id: 'trader', label: 'Торговец', icon: 'trader' },
  { id: 'contracts', label: 'Контракты', icon: 'contracts' },
  { id: 'upgrades', label: 'Апгрейды', icon: 'upgrades' },
  { id: 'raid', label: 'Рейд', icon: 'raid' },
];

const TOAST_STYLES: Record<ToastMessage['kind'], { box: string; icon: UiIconName; iconColor: string }> = {
  info: { box: 'border-sky/40 bg-panel', icon: 'info', iconColor: 'text-sky' },
  success: { box: 'border-signal/40 bg-panel', icon: 'check', iconColor: 'text-signal' },
  error: { box: 'border-danger/50 bg-panel', icon: 'warn', iconColor: 'text-danger' },
  warn: { box: 'border-amber/50 bg-panel', icon: 'warn', iconColor: 'text-amber' },
};

export default function App() {
  const game = useGameState();
  const { state } = game;
  const [tab, setTab] = useState<TabId>('hideout');
  const [resetOpen, setResetOpen] = useState<boolean>(false);
  const [devOpen, setDevOpen] = useState<boolean>(false);

  const player = state.player;
  const raid = state.raid;
  const effectiveTab: TabId = raid ? 'raid' : tab;

  /* Шапка: здоровье и щит берутся из рейда, если он идёт, иначе из убежища. */
  const hp = raid ? raid.hp : player.hp;
  const maxHp = raid ? raid.maxHp : player.maxHp;
  const hpLow = hp / Math.max(1, maxHp) <= 0.3;
  const hideoutLoadout = computeLoadout(player.hideout.backpack);
  const shieldLabel = raid ? `${raid.shield}/${raid.maxShield}` : String(hideoutLoadout.maxShield);

  const readyContracts = countReadyContracts(player.contracts);

  const selectTab = (next: TabId) => {
    if (raid && next !== 'raid') return;
    if (next !== 'raid' && state.lastResult) game.clearResult();
    setTab(next);
    sound.play('click');
  };

  const goHideout = () => {
    game.clearResult();
    setTab('hideout');
  };

  const confirmReset = () => {
    game.resetGame();
    setResetOpen(false);
    setTab('hideout');
  };

  return (
    <div className="relative min-h-screen overflow-x-hidden bg-void text-slate-100">
      <div className="pointer-events-none fixed inset-0 bg-grid" aria-hidden="true" />
      <div className="pointer-events-none fixed inset-0 app-glow" aria-hidden="true" />

      <div className="relative z-10 flex min-h-screen flex-col">
        {/* ------------------------------ Шапка ------------------------------ */}
        <header className="sticky top-0 z-30 border-b border-edge/80 bg-void/85 backdrop-blur-md">
          <div className="mx-auto flex min-h-16 w-full max-w-[1320px] flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 py-2 sm:px-6 lg:flex-nowrap">
            <div className="flex min-w-0 items-center gap-2.5">
              <LogoMark className="h-8 w-8 shrink-0 sm:h-9 sm:w-9" />
              <div className="min-w-0">
                <p className="font-mono text-[10px] uppercase tracking-[0.3em] text-acid">Sector Zero</p>
                <p className="truncate text-sm font-semibold tracking-wide text-white sm:text-base">Эвакуация</p>
              </div>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-1.5 sm:gap-2">
              {/* Кредиты */}
              <div
                className="flex items-center gap-1.5 rounded-lg border border-edge bg-panel px-2.5 py-1.5"
                title="Кредиты"
              >
                <UiIcon name="credits" className="h-4 w-4 shrink-0 text-acid" />
                <span className="font-mono text-sm font-semibold text-acid" data-testid="credits">
                  {player.credits.toLocaleString('ru-RU')}
                </span>
                <span className="text-[10px] uppercase tracking-wider text-fog">кр.</span>
              </div>

              {/* Здоровье */}
              <div
                className="min-w-[116px] rounded-lg border border-edge bg-panel px-2.5 py-1.5 sm:min-w-[150px]"
                title="Здоровье"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 text-[10px] uppercase tracking-wider text-fog">
                    <UiIcon name="heart" className="h-3 w-3 text-danger" />
                    HP
                  </span>
                  <span
                    className={`font-mono text-[11px] font-semibold ${hpLow ? 'text-danger' : 'text-white'}`}
                    data-testid="player-hp"
                  >
                    {hp}/{maxHp}
                  </span>
                </div>
                <ProgressBar value={hp} max={maxHp} className="mt-1" barClass={hpLow ? 'bg-danger' : 'bg-signal'} />
              </div>

              {/* Щит */}
              <div
                className="flex items-center gap-1.5 rounded-lg border border-edge bg-panel px-2.5 py-1.5"
                title={raid ? 'Щит в рейде' : 'Максимальный щит от снаряжения в рюкзаке'}
              >
                <UiIcon name="shield" className="h-4 w-4 shrink-0 text-sky" />
                <span className="font-mono text-sm font-semibold text-sky" data-testid="player-shield">
                  {shieldLabel}
                </span>
              </div>

              {/* Звук */}
              <button
                type="button"
                onClick={game.toggleMute}
                aria-pressed={game.muted}
                aria-label={game.muted ? 'Включить звук' : 'Выключить звук'}
                className="inline-flex items-center gap-1.5 rounded-lg border border-edge bg-panel px-2.5 py-2 text-xs font-medium text-fog-2 transition-colors hover:border-acid/50 hover:text-white"
              >
                <SpeakerIcon muted={game.muted} />
                <span className="hidden md:inline">{game.muted ? 'Звук выкл' : 'Звук вкл'}</span>
              </button>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1320px] flex-1 px-4 pb-10 pt-4 sm:px-6">
          {/* ---------------------------- Навигация --------------------------- */}
          <nav
            role="tablist"
            aria-label="Разделы игры"
            className="flex flex-wrap gap-1.5 rounded-2xl border border-edge bg-panel/80 p-1.5"
          >
            {TABS.map((entry) => {
              const active = effectiveTab === entry.id;
              const locked = Boolean(raid) && entry.id !== 'raid';

              let badge: { text: string; cls: string } | null = null;
              if (entry.id === 'contracts' && readyContracts > 0) {
                badge = { text: String(readyContracts), cls: 'border-signal/40 bg-signal/15 text-signal' };
              } else if (entry.id === 'raid') {
                if (raid) badge = { text: 'В рейде', cls: 'border-amber/40 bg-amber/15 text-amber' };
                else if (state.lastResult) badge = { text: 'Итоги', cls: 'border-sky/40 bg-sky/15 text-sky' };
              }

              return (
                <button
                  key={entry.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  data-tab={entry.id}
                  disabled={locked}
                  title={locked ? 'Во время рейда доступен только раздел «Рейд».' : undefined}
                  onClick={() => selectTab(entry.id)}
                  className={`flex min-w-[120px] flex-1 items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-medium transition-colors sm:text-sm ${
                    active
                      ? 'border-acid/50 bg-acid/10 text-acid'
                      : locked
                        ? 'cursor-not-allowed border-transparent text-fog/50'
                        : 'border-transparent bg-panel-2/40 text-fog-2 hover:border-edge-2 hover:bg-panel-2 hover:text-white'
                  }`}
                >
                  <UiIcon name={locked ? 'lock' : entry.icon} className="h-4 w-4 shrink-0" />
                  <span className="truncate">{entry.label}</span>
                  {badge && (
                    <span
                      className={`shrink-0 rounded-full border px-1.5 py-0.5 font-mono text-[10px] leading-none ${badge.cls}`}
                    >
                      {badge.text}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* ----------------------------- Контент ---------------------------- */}
          <div className="mt-4">
            {effectiveTab === 'hideout' && <HideoutTab game={game} />}
            {effectiveTab === 'trader' && <TraderTab game={game} />}
            {effectiveTab === 'contracts' && <ContractsTab game={game} />}
            {effectiveTab === 'upgrades' && <UpgradesTab game={game} />}
            {effectiveTab === 'raid' && <RaidTab game={game} onGoHideout={goHideout} />}
          </div>
        </main>

        {/* ------------------------------ Подвал ----------------------------- */}
        <footer className="relative z-10 border-t border-edge/80 bg-void/70">
          <div className="mx-auto w-full max-w-[1320px] px-4 py-4 sm:px-6">
            <div className="flex flex-col gap-3 text-[11px] text-fog sm:flex-row sm:items-center sm:justify-between">
              <p className="leading-relaxed">
                <span className="text-fog-2">Сектор-0: Эвакуация</span> · прогресс сохраняется автоматически в
                браузере
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-testid="reset-save"
                  onClick={() => setResetOpen(true)}
                  className="rounded-lg border border-edge bg-panel px-2.5 py-1.5 text-[11px] font-medium text-fog-2 transition-colors hover:border-danger/50 hover:text-danger"
                >
                  Новая игра / Сброс прогресса
                </button>
                <button
                  type="button"
                  data-testid="dev-toggle"
                  aria-expanded={devOpen}
                  onClick={() => setDevOpen((open) => !open)}
                  className={`rounded-lg border px-2.5 py-1.5 font-mono text-[11px] font-semibold transition-colors ${
                    devOpen
                      ? 'border-amber/50 bg-amber/10 text-amber'
                      : 'border-edge bg-panel text-fog transition-colors hover:border-amber/40 hover:text-amber'
                  }`}
                >
                  [DEV]
                </button>
                <a
                  href="./onepager.html"
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid="onepager"
                >
                  <button
                    type="button"
                    className="rounded-lg border border-acid/50 bg-acid/10 px-2.5 py-1.5 text-[11px] font-medium text-acid transition-colors hover:bg-acid/20 hover:border-acid/50"
                  >
                    Питч-документ (One-Pager)
                  </button>
                </a>
              </div>
            </div>

            {devOpen && (
              <div className="mt-3 flex flex-col gap-3 rounded-xl border border-dashed border-edge-2 bg-panel/70 p-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-[11px] leading-relaxed text-fog">
                  <span className="font-mono font-semibold text-amber">[DEV]</span> Быстрый тест для ревьюеров: +15 000
                  кр., все 4 зоны открыты, на склад выдаётся набор снаряжения мид-гейма.
                </p>
                <button
                  type="button"
                  data-testid="demo-boost"
                  disabled={Boolean(raid)}
                  onClick={game.demoBoost}
                  title={raid ? 'Буст недоступен во время рейда' : undefined}
                  className="shrink-0 rounded-lg border border-amber/50 bg-amber/10 px-3 py-2 text-xs font-medium text-amber transition-colors hover:bg-amber/20 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Быстрый тест (мид-гейм)
                </button>
              </div>
            )}
          </div>
        </footer>
      </div>

      {/* ------------------------------ Тост ------------------------------- */}
      {game.toast && (
        <div
          className="pointer-events-none fixed inset-x-0 bottom-5 z-40 flex justify-center px-4 sm:justify-start sm:px-6"
          role="status"
          aria-live="polite"
        >
          <div
            data-testid="toast"
            data-toast-kind={game.toast.kind}
            className={`pointer-events-auto flex max-w-md items-start gap-2.5 rounded-xl border px-3.5 py-3 text-xs leading-relaxed shadow-xl shadow-black/50 ${TOAST_STYLES[game.toast.kind].box}`}
          >
            <UiIcon
              name={TOAST_STYLES[game.toast.kind].icon}
              className={`mt-0.5 h-4 w-4 shrink-0 ${TOAST_STYLES[game.toast.kind].iconColor}`}
            />
            <p className="min-w-0 flex-1 text-fog-2">{game.toast.text}</p>
            <button
              type="button"
              onClick={game.dismissToast}
              aria-label="Скрыть уведомление"
              className="shrink-0 rounded p-0.5 text-fog transition-colors hover:text-white"
            >
              <UiIcon name="close" className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* --------------------------- Сброс прогресса ----------------------- */}
      {resetOpen && (
        <Modal
          title="Начать новую игру?"
          tone="danger"
          onClose={() => setResetOpen(false)}
          actions={
            <>
              <button
                type="button"
                onClick={() => setResetOpen(false)}
                className="rounded-lg border border-edge bg-panel-2 px-3.5 py-2 text-xs font-medium text-fog-2 transition-colors hover:border-acid/50 hover:text-white"
              >
                Отмена
              </button>
              <button
                type="button"
                data-testid="confirm-reset"
                onClick={confirmReset}
                className="rounded-lg border border-danger/50 bg-danger/15 px-3.5 py-2 text-xs font-semibold text-danger transition-colors hover:bg-danger/25"
              >
                Сбросить прогресс
              </button>
            </>
          }
        >
          <p>
            Весь прогресс будет удалён без возможности восстановления: кредиты, снаряжение на складе, выполненные
            контракты, открытые зоны, апгрейды и статистика рейдов.
          </p>
          <p className="mt-2 text-fog">
            Игра начнётся заново: 1 500 кр., 100 HP, стартовый набор (ПМ, патроны 9 мм, бинт и две аптечки) и открытая
            «Застава Периметра».
          </p>
        </Modal>
      )}
    </div>
  );
}
