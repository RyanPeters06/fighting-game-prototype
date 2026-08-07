import { useState } from 'react';

import { TRAINER_LIST } from '@/data';
import type { TrainerId } from '@/types';
import { hexToCss } from '@/utils/math';
import { getTrainerPortraitUrl } from '@/utils/spriteFactory';

import { useGame } from '../GameContextProvider';

/**
 * Trainer selection.
 *
 * The choice is cosmetic-plus-flavour by design: both trainers have identical
 * capabilities, because making one mechanically better would turn a character
 * expression moment into an optimisation problem three screens before the
 * player knows how the game plays.
 */
export function TrainerSelectScreen() {
  const context = useGame();
  const [selected, setSelected] = useState<TrainerId | null>(
    context.store.getState().selectedTrainerId,
  );

  const choose = (trainerId: TrainerId) => {
    setSelected(trainerId);
    context.bus.emit('audio:sfx', { cue: 'uiMove' });
  };

  const confirm = () => {
    if (!selected) return;
    context.bus.emit('audio:sfx', { cue: 'uiConfirm' });
    context.store.selectTrainer(selected);
    context.store.setPhase('teamSelect');
  };

  const back = () => {
    context.bus.emit('audio:sfx', { cue: 'uiBack' });
    context.store.setPhase('title');
  };

  return (
    <div className="scanlines relative flex h-full w-full flex-col items-center justify-center gap-8 px-6 py-8">
      <header className="text-center">
        <h2 className="text-lg">CHOOSE YOUR TRAINER</h2>
        <p className="mt-2 text-[8px] text-parchment/50">
          The visor is a neural link. You do not command the monster — you pilot it.
        </p>
      </header>

      <div className="flex flex-col gap-5 sm:flex-row">
        {TRAINER_LIST.map((trainer) => {
          const isSelected = selected === trainer.id;
          return (
            <button
              key={trainer.id}
              type="button"
              onClick={() => choose(trainer.id)}
              aria-pressed={isSelected}
              className={`panel ui-interactive flex w-64 flex-col items-center gap-4 p-5 transition-all duration-100 ${
                isSelected ? 'scale-[1.03]' : 'opacity-75 hover:opacity-100'
              }`}
              style={isSelected ? { borderColor: hexToCss(trainer.palette.visor) } : undefined}
            >
              <div
                className="flex h-36 w-full items-end justify-center border-2 border-ink/60"
                style={{
                  background: `radial-gradient(circle at 50% 88%, ${hexToCss(
                    trainer.palette.visor,
                  )}30, #0b0d1a 70%)`,
                }}
              >
                <img
                  src={getTrainerPortraitUrl(trainer)}
                  alt=""
                  className="h-[126px] w-[84px]"
                  style={{ imageRendering: 'pixelated' }}
                />
              </div>

              <div className="text-center">
                <h3 className="text-[13px]">{trainer.name}</h3>
                <p
                  className="mt-1 text-[8px] uppercase tracking-widest"
                  style={{ color: hexToCss(trainer.palette.visor) }}
                >
                  {trainer.title}
                </p>
              </div>

              <p className="min-h-[52px] text-[8px] leading-relaxed text-parchment/60">
                {trainer.description}
              </p>

              <p className="text-[8px] italic leading-relaxed text-parchment/40">
                &ldquo;{trainer.barks.intro}&rdquo;
              </p>
            </button>
          );
        })}
      </div>

      <div className="flex gap-4">
        <button type="button" onClick={back} className="btn text-[10px]">
          BACK
        </button>
        <button
          type="button"
          onClick={confirm}
          disabled={!selected}
          className="btn btn-primary text-[10px]"
        >
          CONFIRM
        </button>
      </div>
    </div>
  );
}
