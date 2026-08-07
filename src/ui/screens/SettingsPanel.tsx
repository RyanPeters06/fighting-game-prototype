import { SAVE_SERVICE } from '@/systems/SaveSystem';
import type { SettingsState } from '@/types';

import { useGame } from '../GameContextProvider';
import { useGameStore } from '../hooks/useGameStore';

/** A labelled 0-1 slider. */
function VolumeSlider({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="flex items-center justify-between gap-4">
      <span className="text-[8px] uppercase text-parchment/60">{label}</span>
      <div className="flex items-center gap-2">
        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={value}
          onChange={(event) => onChange(Number(event.target.value))}
          className="ui-interactive w-32 accent-volt"
        />
        <span className="w-8 text-right text-[8px] text-parchment/40">
          {Math.round(value * 100)}
        </span>
      </div>
    </label>
  );
}

/** A labelled toggle. */
function Toggle({
  label,
  hint,
  value,
  onChange,
}: {
  label: string;
  hint?: string;
  value: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <label className="flex items-center justify-between gap-4">
      <span className="flex flex-col">
        <span className="text-[8px] uppercase text-parchment/60">{label}</span>
        {hint && <span className="mt-1 text-[7px] text-parchment/35">{hint}</span>}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={value}
        onClick={() => onChange(!value)}
        className={`ui-interactive h-6 w-12 border-2 transition-colors ${
          value ? 'border-volt bg-volt/25' : 'border-edge bg-ink/70'
        }`}
      >
        <span
          className={`block h-4 w-4 transition-transform ${
            value ? 'translate-x-6 bg-volt' : 'translate-x-0.5 bg-parchment/40'
          }`}
        />
      </button>
    </label>
  );
}

/**
 * Options.
 *
 * Every change writes straight to the store, which the debounced `SaveSystem`
 * subscriber picks up — there is no save button because there is nothing to
 * save explicitly. `showHitboxes` is exposed to players on purpose: for a
 * combat prototype, being able to see the frame data is the most useful
 * feedback tool there is.
 */
export function SettingsPanel({ onClose }: { onClose: () => void }) {
  const context = useGame();
  const settings = useGameStore((state) => state.settings);

  const update = (patch: Partial<SettingsState>) => {
    context.store.updateSettings(patch);
  };

  const clearSave = () => {
    void context.require(SAVE_SERVICE).clear();
    context.bus.emit('audio:sfx', { cue: 'uiBack' });
  };

  return (
    <div className="panel ui-interactive flex w-[380px] flex-col gap-5 p-6">
      <h3 className="text-[12px] uppercase tracking-widest text-volt">Settings</h3>

      <div className="flex flex-col gap-3">
        <VolumeSlider
          label="Master"
          value={settings.masterVolume}
          onChange={(masterVolume) => update({ masterVolume })}
        />
        <VolumeSlider
          label="Effects"
          value={settings.sfxVolume}
          onChange={(sfxVolume) => update({ sfxVolume })}
        />
        <VolumeSlider
          label="Music"
          value={settings.musicVolume}
          onChange={(musicVolume) => update({ musicVolume })}
        />
      </div>

      <div className="flex flex-col gap-3 border-t-2 border-edge pt-4">
        <Toggle
          label="Screen shake"
          value={settings.screenShake}
          onChange={(screenShake) => update({ screenShake })}
        />
        <Toggle
          label="Damage numbers"
          value={settings.showDamageNumbers}
          onChange={(showDamageNumbers) => update({ showDamageNumbers })}
        />
        <Toggle
          label="Show hitboxes"
          hint="Draws live hitboxes and hurtboxes during a fight."
          value={settings.showHitboxes}
          onChange={(showHitboxes) => update({ showHitboxes })}
        />
      </div>

      <div className="flex items-center justify-between gap-3 border-t-2 border-edge pt-4">
        <button type="button" onClick={clearSave} className="btn px-3 py-2 text-[8px]">
          CLEAR SAVE
        </button>
        <button type="button" onClick={onClose} className="btn btn-primary px-4 py-2 text-[9px]">
          CLOSE
        </button>
      </div>
    </div>
  );
}
