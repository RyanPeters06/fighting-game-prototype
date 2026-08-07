import { ELEMENT_ADVANTAGE_MULTIPLIER, ELEMENT_DISADVANTAGE_MULTIPLIER } from '@/systems/physics';
import type { ElementId } from '@/types';

/** Display metadata for each element. Colours are shared by FX, HUD and sprites. */
export interface ElementDefinition {
  readonly id: ElementId;
  readonly name: string;
  readonly color: number;
  /** Lighter variant, for hit sparks and bar highlights. */
  readonly glow: number;
  /** Elements this one deals extra damage to. */
  readonly strongAgainst: readonly ElementId[];
}

export const ELEMENTS: Readonly<Record<ElementId, ElementDefinition>> = {
  ember: {
    id: 'ember',
    name: 'Ember',
    color: 0xff5c3a,
    glow: 0xffb08a,
    strongAgainst: ['leaf'],
  },
  aqua: {
    id: 'aqua',
    name: 'Aqua',
    color: 0x3ad1ff,
    glow: 0xa9ecff,
    strongAgainst: ['ember'],
  },
  leaf: {
    id: 'leaf',
    name: 'Leaf',
    color: 0x5fd66a,
    glow: 0xb6f0bb,
    strongAgainst: ['aqua'],
  },
  volt: {
    id: 'volt',
    name: 'Volt',
    color: 0xffd23f,
    glow: 0xfff0a8,
    strongAgainst: ['aqua', 'void'],
  },
  void: {
    id: 'void',
    name: 'Void',
    color: 0xa35cff,
    glow: 0xd9b6ff,
    strongAgainst: ['volt', 'leaf'],
  },
};

/**
 * Damage multiplier for `attacker` hitting `defender`.
 *
 * Returns 1.0 for neutral matchups. The triangle is intentionally shallow
 * (1.3x / 0.75x) so type matching is a meaningful edge in team building
 * without invalidating a player's favourite monster.
 */
export function getElementMultiplier(attacker: ElementId, defender: ElementId): number {
  if (ELEMENTS[attacker].strongAgainst.includes(defender)) {
    return ELEMENT_ADVANTAGE_MULTIPLIER;
  }
  if (ELEMENTS[defender].strongAgainst.includes(attacker)) {
    return ELEMENT_DISADVANTAGE_MULTIPLIER;
  }
  return 1;
}
