import type { WeaponDefinition, WeaponId } from '@/types';

/**
 * Weapon movesets — the Brawlhalla half of the design.
 *
 * A monster contributes stats and one signature; the *weapon* contributes the
 * entire light-attack table, so the same monster plays completely differently
 * with a Sword than with a Scythe. Adding a third weapon means appending one
 * object here and widening `WeaponId`; no gameplay code changes.
 *
 * ## Reading the frame data
 *
 * `startup` / `active` / `recovery` are frames at 60fps. A move is punishable
 * for `recovery` frames after its hitboxes end, so the balance lever is
 * simple: more damage and knockback must be paid for with more total frames.
 *
 * Hitbox offsets are relative to the fighter's centre, with `offsetX` mirrored
 * by facing at runtime. The fighter hurtbox is ~44x64, so an `offsetX` of 34
 * puts the box just beyond the front of the body.
 *
 * `cancelInto` + `cancelFromFrame` define the combo routing: the follow-up
 * only becomes available once the current move has *connected*, which is what
 * stops players from mashing the full string into thin air.
 */
export const WEAPONS: Readonly<Record<WeaponId, WeaponDefinition>> = {
  // ==========================================================================
  // SWORD — fast, low commitment, rewards tight links and staying on top of
  // the opponent. Low knockback per hit; kills by stacking damage.
  // ==========================================================================
  sword: {
    id: 'sword',
    name: 'Sword',
    archetype: 'fast',
    tint: 0xd8e4f0,
    description:
      'Quick three-hit chains and a low-commitment lunge. Rewards pressure and precise links.',
    moves: {
      neutralLight: {
        id: 'sword.neutral1',
        name: 'Slash',
        kind: 'light',
        input: 'neutralLight',
        startup: 5,
        active: 3,
        recovery: 11,
        hitboxes: [{ startFrame: 5, endFrame: 7, offsetX: 34, offsetY: -6, width: 46, height: 36 }],
        damage: 6,
        knockback: { x: 150, y: -110 },
        hitstun: 17,
        hitstop: 4,
        cancelInto: ['sword.neutral2'],
        cancelFromFrame: 7,
        shake: 2,
      },
      sideLight: {
        id: 'sword.side',
        name: 'Lunging Thrust',
        kind: 'light',
        input: 'sideLight',
        startup: 8,
        active: 4,
        recovery: 16,
        hitboxes: [
          { startFrame: 8, endFrame: 11, offsetX: 46, offsetY: -4, width: 58, height: 28 },
        ],
        damage: 9,
        knockback: { x: 300, y: -140 },
        hitstun: 20,
        hitstop: 5,
        selfVelocity: { x: 320, y: 0 },
        shake: 3,
      },
      downLight: {
        id: 'sword.down',
        name: 'Rising Sweep',
        kind: 'light',
        input: 'downLight',
        startup: 6,
        active: 3,
        recovery: 15,
        hitboxes: [{ startFrame: 6, endFrame: 8, offsetX: 26, offsetY: 12, width: 52, height: 30 }],
        damage: 7,
        // The launcher. Low horizontal, high vertical: pops the target up so
        // the attacker can jump-cancel into air attacks for a juggle.
        knockback: { x: 70, y: -420 },
        hitstun: 26,
        hitstop: 5,
        shake: 3,
      },
      airLight: {
        id: 'sword.air',
        name: 'Air Slash',
        kind: 'light',
        input: 'airLight',
        startup: 5,
        active: 5,
        recovery: 13,
        hitboxes: [{ startFrame: 5, endFrame: 9, offsetX: 30, offsetY: -2, width: 52, height: 44 }],
        damage: 8,
        knockback: { x: 210, y: -190 },
        hitstun: 18,
        hitstop: 4,
        gravityScale: 0.7,
        shake: 2,
      },
      airDownLight: {
        id: 'sword.airDown',
        name: 'Falling Point',
        kind: 'light',
        input: 'airDownLight',
        startup: 8,
        active: 12,
        recovery: 20,
        hitboxes: [
          { startFrame: 8, endFrame: 19, offsetX: 14, offsetY: 26, width: 34, height: 52 },
        ],
        damage: 11,
        // A spike. Drives the target into the floor for a bounce follow-up.
        knockback: { x: 90, y: 380 },
        hitstun: 22,
        hitstop: 7,
        selfVelocity: { x: 0, y: 760 },
        shake: 5,
      },
    },
    chain: [
      {
        id: 'sword.neutral2',
        name: 'Backslash',
        kind: 'light',
        input: 'neutralLight',
        startup: 4,
        active: 3,
        recovery: 13,
        hitboxes: [{ startFrame: 4, endFrame: 6, offsetX: 36, offsetY: -8, width: 50, height: 38 }],
        damage: 7,
        knockback: { x: 175, y: -125 },
        hitstun: 18,
        hitstop: 4,
        cancelInto: ['sword.neutral3'],
        cancelFromFrame: 6,
        shake: 2,
      },
      {
        id: 'sword.neutral3',
        name: 'Crescent Finish',
        kind: 'light',
        input: 'neutralLight',
        startup: 7,
        active: 4,
        recovery: 21,
        hitboxes: [
          { startFrame: 7, endFrame: 10, offsetX: 40, offsetY: -6, width: 60, height: 48 },
        ],
        damage: 12,
        knockback: { x: 430, y: -280 },
        hitstun: 26,
        hitstop: 8,
        shake: 6,
      },
    ],
  },

  // ==========================================================================
  // SCYTHE — slow, wide, high commitment. Every swing is a read; landing one
  // is worth roughly two sword hits and resets neutral in your favour.
  // ==========================================================================
  scythe: {
    id: 'scythe',
    name: 'Scythe',
    archetype: 'heavy',
    tint: 0xb07de0,
    description: 'Wide, slow arcs with heavy knockback. Every swing is a commitment — and a read.',
    moves: {
      neutralLight: {
        id: 'scythe.neutral1',
        name: 'Wide Reap',
        kind: 'light',
        input: 'neutralLight',
        startup: 9,
        active: 4,
        recovery: 18,
        hitboxes: [
          { startFrame: 9, endFrame: 12, offsetX: 38, offsetY: -6, width: 66, height: 52 },
        ],
        damage: 10,
        knockback: { x: 250, y: -170 },
        hitstun: 22,
        hitstop: 6,
        cancelInto: ['scythe.neutral2'],
        cancelFromFrame: 12,
        shake: 4,
      },
      sideLight: {
        id: 'scythe.side',
        name: 'Reaping Charge',
        kind: 'light',
        input: 'sideLight',
        startup: 12,
        active: 5,
        recovery: 23,
        hitboxes: [
          { startFrame: 12, endFrame: 16, offsetX: 50, offsetY: -4, width: 72, height: 46 },
        ],
        damage: 13,
        knockback: { x: 460, y: -200 },
        hitstun: 25,
        hitstop: 7,
        selfVelocity: { x: 400, y: 0 },
        shake: 6,
      },
      downLight: {
        id: 'scythe.down',
        name: 'Grave Slam',
        kind: 'light',
        input: 'downLight',
        startup: 14,
        active: 4,
        recovery: 26,
        hitboxes: [
          { startFrame: 14, endFrame: 17, offsetX: 30, offsetY: 14, width: 66, height: 34 },
        ],
        damage: 15,
        // The scythe's launcher hits far harder than the sword's but is nine
        // frames slower — you have to earn it off a hard read.
        knockback: { x: 90, y: -540 },
        hitstun: 30,
        hitstop: 8,
        shake: 8,
      },
      airLight: {
        id: 'scythe.air',
        name: 'Spinning Arc',
        kind: 'light',
        input: 'airLight',
        startup: 8,
        active: 7,
        recovery: 18,
        hitboxes: [{ startFrame: 8, endFrame: 14, offsetX: 22, offsetY: 0, width: 76, height: 60 }],
        damage: 11,
        knockback: { x: 280, y: -230 },
        hitstun: 21,
        hitstop: 5,
        gravityScale: 0.55,
        shake: 4,
      },
      airDownLight: {
        id: 'scythe.airDown',
        name: 'Crescent Crash',
        kind: 'light',
        input: 'airDownLight',
        startup: 11,
        active: 10,
        recovery: 24,
        hitboxes: [
          { startFrame: 11, endFrame: 20, offsetX: 16, offsetY: 28, width: 48, height: 58 },
        ],
        damage: 14,
        knockback: { x: 110, y: 460 },
        hitstun: 24,
        hitstop: 9,
        selfVelocity: { x: 0, y: 820 },
        shake: 7,
      },
    },
    chain: [
      {
        id: 'scythe.neutral2',
        name: 'Harvest',
        kind: 'light',
        input: 'neutralLight',
        startup: 8,
        active: 5,
        recovery: 25,
        hitboxes: [
          { startFrame: 8, endFrame: 12, offsetX: 42, offsetY: -8, width: 78, height: 60 },
        ],
        damage: 16,
        knockback: { x: 520, y: -330 },
        hitstun: 28,
        hitstop: 10,
        shake: 9,
      },
    ],
  },
};

/** Every weapon, in selection order. */
export const WEAPON_LIST: readonly WeaponDefinition[] = [WEAPONS.sword, WEAPONS.scythe];
