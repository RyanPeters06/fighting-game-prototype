import type { MonsterDefinition, MonsterId, MoveDefinition } from '@/types';

/** Signatures share a cooldown so the HUD meter reads the same for everyone. */
const SIGNATURE_COOLDOWN = 360; // 6 seconds at 60fps.

/** Small helper so every signature declares the same required fields. */
function signature(move: Omit<MoveDefinition, 'kind' | 'input' | 'cooldown'>): MoveDefinition {
  return { ...move, kind: 'signature', input: 'signature', cooldown: SIGNATURE_COOLDOWN };
}

/**
 * The six starter monsters.
 *
 * Stats are multipliers over the shared constants in `systems/physics.ts`
 * (except `maxHealth`, which is absolute). The spread is deliberately wide:
 * Voltmoth has 82 HP and four air jumps, Crag has 145 HP and cannot reach the
 * top platform without help. Team building should feel like a real choice.
 *
 * Each monster owns exactly one signature move — the Pokemon half of the
 * design — while its light attacks come from whichever weapon it holds. The
 * long-term plan is four teachable moves per monster; the data shape here
 * already treats the signature as a standalone `MoveDefinition` so widening
 * `signature` into `signatures: MoveDefinition[]` is additive.
 */
export const MONSTERS: Readonly<Record<MonsterId, MonsterDefinition>> = {
  cindercub: {
    id: 'cindercub',
    name: 'Cindercub',
    element: 'ember',
    build: 'quadruped',
    palette: { primary: 0xe8552f, secondary: 0xffb347, accent: 0x7a2412, eye: 0xfff3c4 },
    stats: { maxHealth: 115, power: 1.0, speed: 1.0, weight: 1.0, jump: 1.0, airJumps: 1 },
    description: 'The all-rounder. No weaknesses, no gimmicks — a clean read on the fundamentals.',
    hurtbox: { width: 44, height: 62 },
    signature: signature({
      id: 'sig.cindercub',
      name: 'Flame Charge',
      startup: 16,
      active: 14,
      recovery: 24,
      hitboxes: [{ startFrame: 16, endFrame: 29, offsetX: 32, offsetY: 0, width: 62, height: 58 }],
      damage: 20,
      knockback: { x: 520, y: -300 },
      hitstun: 30,
      hitstop: 10,
      selfVelocity: { x: 620, y: -140 },
      element: 'ember',
      shake: 9,
    }),
  },

  tidewyrm: {
    id: 'tidewyrm',
    name: 'Tidewyrm',
    element: 'aqua',
    build: 'serpent',
    palette: { primary: 0x2f8fe8, secondary: 0x8fe4ff, accent: 0x13496f, eye: 0xfff3c4 },
    stats: { maxHealth: 102, power: 0.92, speed: 1.22, weight: 0.86, jump: 1.06, airJumps: 1 },
    description:
      'Fastest ground speed in the roster. Slippery, but folds under sustained pressure.',
    hurtbox: { width: 42, height: 58 },
    signature: signature({
      id: 'sig.tidewyrm',
      name: 'Tidal Lash',
      startup: 12,
      active: 8,
      recovery: 26,
      hitboxes: [
        { startFrame: 12, endFrame: 19, offsetX: 62, offsetY: -4, width: 108, height: 40 },
      ],
      damage: 17,
      // Long, thin, and fast: a whiff-punish tool rather than a brawl opener.
      knockback: { x: 470, y: -230 },
      hitstun: 26,
      hitstop: 8,
      element: 'aqua',
      shake: 6,
    }),
  },

  thornkin: {
    id: 'thornkin',
    name: 'Thornkin',
    element: 'leaf',
    build: 'sprite',
    palette: { primary: 0x4fbf5c, secondary: 0xcdf5a0, accent: 0x1f5f2c, eye: 0xffe9a3 },
    stats: { maxHealth: 96, power: 0.9, speed: 1.1, weight: 0.8, jump: 1.24, airJumps: 2 },
    description: 'Two air jumps and the best vertical in the roster. Owns the platforms.',
    hurtbox: { width: 38, height: 54 },
    signature: signature({
      id: 'sig.thornkin',
      name: 'Bramble Burst',
      startup: 18,
      active: 10,
      recovery: 28,
      // A 360-degree burst: no facing dependency, so it answers being surrounded.
      hitboxes: [{ startFrame: 18, endFrame: 27, offsetX: 0, offsetY: 0, width: 130, height: 110 }],
      damage: 18,
      knockback: { x: 380, y: -400 },
      hitstun: 30,
      hitstop: 9,
      selfVelocity: { x: 0, y: -220 },
      element: 'leaf',
      shake: 8,
    }),
  },

  voltmoth: {
    id: 'voltmoth',
    name: 'Voltmoth',
    element: 'volt',
    build: 'winged',
    palette: { primary: 0xf2c531, secondary: 0xfff2b0, accent: 0x6b4a05, eye: 0x2a2a3a },
    stats: { maxHealth: 82, power: 0.86, speed: 1.05, weight: 0.7, jump: 1.15, airJumps: 3 },
    description: 'Four jumps and near-permanent air control. Lowest health — one read and it dies.',
    hurtbox: { width: 40, height: 52 },
    signature: signature({
      id: 'sig.voltmoth',
      name: 'Static Dive',
      startup: 14,
      active: 16,
      recovery: 30,
      hitboxes: [{ startFrame: 14, endFrame: 29, offsetX: 18, offsetY: 22, width: 56, height: 76 }],
      damage: 19,
      // A committed downward spike, matching the character's air-dominant plan.
      knockback: { x: 160, y: 520 },
      hitstun: 28,
      hitstop: 10,
      selfVelocity: { x: 240, y: 880 },
      element: 'volt',
      shake: 9,
    }),
  },

  gloomfang: {
    id: 'gloomfang',
    name: 'Gloomfang',
    element: 'void',
    build: 'brute',
    palette: { primary: 0x7a4bc4, secondary: 0xc9a4f5, accent: 0x2e1a4d, eye: 0xff5c7a },
    stats: { maxHealth: 128, power: 1.18, speed: 0.88, weight: 1.2, jump: 0.92, airJumps: 1 },
    description: 'Hits like a truck and eats punishment. Slow enough that you will get read.',
    hurtbox: { width: 50, height: 68 },
    signature: signature({
      id: 'sig.gloomfang',
      name: 'Umbral Rend',
      startup: 22,
      active: 8,
      recovery: 34,
      hitboxes: [{ startFrame: 22, endFrame: 29, offsetX: 44, offsetY: -6, width: 92, height: 76 }],
      damage: 26,
      knockback: { x: 620, y: -360 },
      hitstun: 34,
      hitstop: 13,
      element: 'void',
      shake: 12,
    }),
  },

  crag: {
    id: 'crag',
    name: 'Crag',
    element: 'ember',
    build: 'brute',
    palette: { primary: 0x8a6a52, secondary: 0xff8340, accent: 0x3d2a1e, eye: 0xffd27a },
    stats: { maxHealth: 145, power: 1.1, speed: 0.78, weight: 1.42, jump: 0.82, airJumps: 0 },
    description: 'A wall. No air jump and poor reach, but almost impossible to launch.',
    hurtbox: { width: 54, height: 66 },
    signature: signature({
      id: 'sig.crag',
      name: 'Magma Quake',
      startup: 26,
      active: 10,
      recovery: 32,
      // Wide and flat, hugging the ground: punishes opponents who stay grounded
      // and rewards Crag for holding centre stage.
      hitboxes: [{ startFrame: 26, endFrame: 35, offsetX: 0, offsetY: 24, width: 220, height: 40 }],
      damage: 22,
      knockback: { x: 300, y: -520 },
      hitstun: 32,
      hitstop: 12,
      element: 'ember',
      shake: 14,
    }),
  },
};

/** Every monster in roster order. Drives the team-select grid. */
export const MONSTER_LIST: readonly MonsterDefinition[] = [
  MONSTERS.cindercub,
  MONSTERS.tidewyrm,
  MONSTERS.thornkin,
  MONSTERS.voltmoth,
  MONSTERS.gloomfang,
  MONSTERS.crag,
];

/** How many monsters make up a team. */
export const TEAM_SIZE = 3;
