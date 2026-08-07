import type { TrainerDefinition, TrainerId } from '@/types';

/**
 * The two playable trainers.
 *
 * Lore, kept to the single canonical explanation the design settled on: the
 * visor is a neural link. A trainer does not *command* a monster — a monster
 * is an animal and would not understand the order. The trainer pilots it
 * directly, which is why the fight is a martial artist's fight, and why the
 * trainer is standing at the back of the arena visibly concentrating rather
 * than throwing anything.
 */
export const TRAINERS: Readonly<Record<TrainerId, TrainerDefinition>> = {
  kai: {
    id: 'kai',
    name: 'Kai',
    title: 'The Drifter',
    description:
      'A martial artist who woke up on the wrong side of the rift. Fights like someone who learned it the hard way.',
    palette: {
      skin: 0xe0a878,
      hair: 0x2b2118,
      outfit: 0x2f4d8c,
      trim: 0xf0e4c8,
      visor: 0x3ad1ff,
    },
    barks: {
      intro: "Link's stable. Let's see what you've got.",
      swap: ['Swap out — breathe.', 'My turn to lead.', "You're up."],
      victory: 'Clean link the whole way through. Good work, all of you.',
      defeat: 'Signal dropped... I pushed them too hard.',
    },
  },

  nova: {
    id: 'nova',
    name: 'Nova',
    title: 'The Rift-Runner',
    description:
      'Grew up on this side of the rift and built her own visor. Reads a fight two exchanges ahead.',
    palette: {
      skin: 0xc98a5e,
      hair: 0xb8442f,
      outfit: 0x7a3b8c,
      trim: 0xffd27a,
      visor: 0xffd23f,
    },
    barks: {
      intro: 'I already know how this ends. Sync up.',
      swap: ['Rotate!', 'Different angle.', 'Trust me — switch.'],
      victory: 'Told you. Two exchanges ahead, every time.',
      defeat: 'Read it wrong. That one is on me, not on them.',
    },
  },
};

/** Both trainers, in selection order. */
export const TRAINER_LIST: readonly TrainerDefinition[] = [TRAINERS.kai, TRAINERS.nova];

/** The trainer the bot uses when the player picks the other one. */
export function getOpponentTrainerId(playerChoice: TrainerId): TrainerId {
  return playerChoice === 'kai' ? 'nova' : 'kai';
}
