import { useState } from 'react';

import { ControlsHint } from '../components/ControlsHint';
import { useGame } from '../GameContextProvider';

import { SettingsPanel } from './SettingsPanel';

/**
 * The pause overlay.
 *
 * Mounted only while `battle.isPaused` is true. Unmounting rather than hiding
 * matters: a hidden overlay with `pointer-events: auto` would silently swallow
 * clicks intended for the canvas.
 */
export function PauseMenu({ onResume }: { onResume: () => void }) {
  const context = useGame();
  const [showSettings, setShowSettings] = useState(false);

  const quit = () => {
    context.bus.emit('audio:sfx', { cue: 'uiBack' });
    context.store.setBattle(null);
    context.store.setPhase('title');
  };

  return (
    <div className="absolute inset-0 flex items-center justify-center gap-8 bg-ink/80 px-6">
      {showSettings ? (
        <SettingsPanel onClose={() => setShowSettings(false)} />
      ) : (
        <div className="flex flex-col items-center gap-6">
          <h2 className="text-2xl text-volt">PAUSED</h2>

          <div className="flex flex-col gap-3">
            <button type="button" onClick={onResume} className="btn btn-primary w-56 text-[10px]">
              RESUME
            </button>
            <button
              type="button"
              onClick={() => setShowSettings(true)}
              className="btn w-56 text-[10px]"
            >
              SETTINGS
            </button>
            <button type="button" onClick={quit} className="btn w-56 text-[10px]">
              QUIT TO TITLE
            </button>
          </div>

          <div className="w-[420px]">
            <ControlsHint />
          </div>
        </div>
      )}
    </div>
  );
}
