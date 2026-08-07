import { useState } from 'react';

import { DialogueBox } from './components/DialogueBox';
import { useGame } from './GameContextProvider';
import { useGameStore } from './hooks/useGameStore';
import { BattleHud } from './screens/BattleHud';
import { PauseMenu } from './screens/PauseMenu';
import { ResultScreen } from './screens/ResultScreen';
import { SettingsPanel } from './screens/SettingsPanel';
import { TeamSelectScreen } from './screens/TeamSelectScreen';
import { TitleScreen } from './screens/TitleScreen';
import { TrainerSelectScreen } from './screens/TrainerSelectScreen';

/**
 * The UI root.
 *
 * Routes purely on `state.phase`. Note what this component does *not* do: it
 * never touches Phaser, never reads a frame time, and re-renders only when the
 * phase, the dialogue line, or the pause flag changes — three values that move
 * a handful of times per match. Everything that updates at gameplay speed
 * lives further down the tree behind its own narrow selector.
 */
export function App() {
  const context = useGame();
  const phase = useGameStore((state) => state.phase);
  const dialogue = useGameStore((state) => state.dialogue);
  const isPaused = useGameStore((state) => state.battle?.isPaused ?? false);
  const [showSettings, setShowSettings] = useState(false);

  const resume = () => {
    context.store.setBattleField('isPaused', false);
    context.bus.emit('battle:paused', { isPaused: false });
  };

  const isMenuPhase = phase === 'title' || phase === 'trainerSelect' || phase === 'teamSelect';

  return (
    <div className="relative h-full w-full">
      {phase === 'boot' && (
        <div className="flex h-full w-full items-center justify-center">
          <p className="animate-pulse-soft text-[10px] text-parchment/50">GENERATING WORLD…</p>
        </div>
      )}

      {phase === 'title' && <TitleScreen />}
      {phase === 'trainerSelect' && <TrainerSelectScreen />}
      {phase === 'teamSelect' && <TeamSelectScreen />}
      {(phase === 'battleIntro' || phase === 'battle') && <BattleHud />}
      {phase === 'result' && <ResultScreen />}

      {dialogue && (
        <DialogueBox speaker={dialogue.speaker} text={dialogue.text} accent={dialogue.accent} />
      )}

      {isPaused && phase === 'battle' && <PauseMenu onResume={resume} />}

      {/* A settings entry point that is always reachable from the menus. */}
      {isMenuPhase && !showSettings && (
        <button
          type="button"
          onClick={() => setShowSettings(true)}
          className="btn absolute right-4 top-4 px-3 py-2 text-[8px]"
          aria-label="Open settings"
        >
          OPTIONS
        </button>
      )}

      {isMenuPhase && showSettings && (
        <div className="absolute inset-0 flex items-center justify-center bg-ink/80">
          <SettingsPanel onClose={() => setShowSettings(false)} />
        </div>
      )}
    </div>
  );
}
