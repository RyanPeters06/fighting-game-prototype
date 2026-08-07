import { memo } from 'react';

/** One key and what it does. */
const CONTROLS: readonly { keys: string; action: string }[] = [
  { keys: 'A / D', action: 'Move' },
  { keys: 'Space', action: 'Jump (again to air-jump)' },
  { keys: 'S', action: 'Fast-fall / aim down' },
  { keys: 'S + Space', action: 'Drop through platform' },
  { keys: 'J', action: 'Light attack (chains)' },
  { keys: 'K', action: 'Signature' },
  { keys: 'L', action: 'Dodge (i-frames)' },
  { keys: '1 / 2 / 3', action: 'Tag in monster' },
  { keys: 'Q', action: 'Tag to next' },
  { keys: 'Esc', action: 'Pause' },
];

/**
 * The control reference.
 *
 * Shown in full before the fight and as a compact strip during it. A
 * platform-fighter has more verbs than a player can be expected to guess, and
 * hiding them behind a menu is the fastest way to make a prototype look
 * shallower than it is.
 */
export const ControlsHint = memo(function ControlsHint({ compact = false }: { compact?: boolean }) {
  if (compact) {
    return (
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-[7px] text-parchment/45">
        {CONTROLS.slice(0, 7).map((control) => (
          <span key={control.keys}>
            <span className="text-volt/70">{control.keys}</span> {control.action}
          </span>
        ))}
      </div>
    );
  }

  return (
    <div className="panel p-4">
      <h3 className="mb-3 text-[10px] uppercase tracking-wider text-volt">Controls</h3>
      <dl className="grid grid-cols-1 gap-y-2 sm:grid-cols-2 sm:gap-x-6">
        {CONTROLS.map((control) => (
          <div key={control.keys} className="flex items-baseline justify-between gap-3">
            <dt className="shrink-0 border border-edge bg-ink/70 px-1.5 py-1 text-[8px] text-volt">
              {control.keys}
            </dt>
            <dd className="text-right text-[8px] text-parchment/60">{control.action}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
});
