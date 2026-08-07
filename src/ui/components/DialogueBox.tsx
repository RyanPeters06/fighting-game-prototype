import { memo } from 'react';

import { hexToCss } from '@/utils/math';

interface DialogueBoxProps {
  readonly speaker: string;
  readonly text: string;
  readonly accent: number;
}

/**
 * The trainer bark / objective toast.
 *
 * Sits low on the screen and never takes input — during a fight the player's
 * hands are busy, so anything that required dismissing would be a bug rather
 * than a feature. `DialogueSystem` owns how long it stays up.
 */
export const DialogueBox = memo(function DialogueBox({ speaker, text, accent }: DialogueBoxProps) {
  return (
    <div className="pointer-events-none absolute bottom-24 left-1/2 w-full max-w-2xl -translate-x-1/2 px-4">
      <div
        className="panel animate-slide-up flex items-start gap-3 p-4"
        style={{ borderColor: hexToCss(accent) }}
      >
        <div
          className="mt-1 h-3 w-3 shrink-0"
          style={{ backgroundColor: hexToCss(accent) }}
          aria-hidden
        />
        <div className="flex flex-col gap-2">
          <span className="text-[9px] uppercase tracking-wider" style={{ color: hexToCss(accent) }}>
            {speaker}
          </span>
          <p className="text-[10px] leading-relaxed text-parchment/90">{text}</p>
        </div>
      </div>
    </div>
  );
});
