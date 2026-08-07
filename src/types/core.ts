/**
 * Primitive, dependency-free types shared by every layer of the game.
 *
 * Nothing in `src/types` may import from `scenes`, `systems`, or `ui` — these
 * are the vocabulary the rest of the codebase is written in, so keeping them
 * leaf-level is what stops the dependency graph from becoming a cycle.
 */

/** A 2D vector. Deliberately plain data so it survives structured cloning. */
export interface Vec2 {
  readonly x: number;
  readonly y: number;
}

/** An axis-aligned bounding box in world space. */
export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** Horizontal facing. Multiplying an x-offset by this mirrors it. */
export type Facing = -1 | 1;

/** Which side of the arena an actor belongs to. */
export type Side = 'player' | 'opponent';

/** Elemental affinity. Drives colour, damage modifiers, and future synergies. */
export type ElementId = 'ember' | 'aqua' | 'leaf' | 'volt' | 'void';

/** Identifier for a weapon archetype. Adding one starts here. */
export type WeaponId = 'sword' | 'scythe';

/** Identifier for a monster species. */
export type MonsterId = 'cindercub' | 'tidewyrm' | 'thornkin' | 'voltmoth' | 'gloomfang' | 'crag';

/** Identifier for a playable trainer. */
export type TrainerId = 'kai' | 'nova';

/** Unique per-instance handle for a fighter in a battle (two of the same species can coexist). */
export type FighterInstanceId = string & { readonly __brand: 'FighterInstanceId' };

/** Narrow a raw string into a {@link FighterInstanceId}. */
export function toFighterInstanceId(raw: string): FighterInstanceId {
  return raw as FighterInstanceId;
}

/** Makes every property of `T` deeply readonly. Used for store snapshots. */
export type DeepReadonly<T> = T extends (infer R)[]
  ? readonly DeepReadonly<R>[]
  : T extends object
    ? { readonly [K in keyof T]: DeepReadonly<T[K]> }
    : T;
