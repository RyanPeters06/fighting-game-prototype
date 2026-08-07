import { useGame } from '../GameContextProvider';
import { useGameStore } from '../hooks/useGameStore';

/**
 * The title screen.
 *
 * Also the only place the player's lifetime record surfaces, which is the
 * smallest possible nod to the collection/progression half of the design
 * without building a profile screen the prototype doesn't need yet.
 */
export function TitleScreen() {
  const context = useGame();
  const record = useGameStore(
    (state) => ({
      won: state.matchesWon,
      played: state.matchesPlayed,
      collected: state.collection.length,
    }),
    (a, b) => a.won === b.won && a.played === b.played && a.collected === b.collected,
  );

  const start = () => {
    context.bus.emit('audio:sfx', { cue: 'uiConfirm' });
    context.store.setPhase('trainerSelect');
  };

  return (
    <div className="scanlines relative flex h-full w-full flex-col items-center justify-center gap-10 px-6">
      <div className="animate-fade-in flex flex-col items-center gap-4 text-center">
        <p className="text-[10px] uppercase tracking-[0.5em] text-volt/80">Prototype</p>
        <h1 className="text-3xl leading-tight sm:text-5xl">
          MONSTER
          <br />
          <span className="text-volt">BRAWLER</span>
        </h1>
        <p className="max-w-lg text-[9px] leading-relaxed text-parchment/60">
          Link with your monster. Pick a weapon. Win the exchange.
        </p>
      </div>

      <button
        type="button"
        onClick={start}
        className="btn btn-primary animate-slide-up text-[12px]"
      >
        PRESS START
      </button>

      <div className="animate-fade-in flex gap-6 text-[8px] text-parchment/40">
        <span>
          RECORD <span className="text-parchment/70">{record.won}</span>-
          <span className="text-parchment/70">{Math.max(0, record.played - record.won)}</span>
        </span>
        <span>
          SPECIES SEEN <span className="text-parchment/70">{record.collected}</span>/6
        </span>
      </div>
    </div>
  );
}
