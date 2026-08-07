import type {
  LoadoutEntry,
  MonsterDefinition,
  MonsterId,
  MoveDefinition,
  MoveId,
  MoveInput,
  ResolvedMoveset,
  TrainerDefinition,
  TrainerId,
  WeaponDefinition,
  WeaponId,
} from '@/types';

import { MONSTERS } from './monsters';
import { TRAINERS } from './trainers';
import { WEAPONS } from './weapons';

export * from './elements';
export * from './monsters';
export * from './trainers';
export * from './weapons';

/** Look up a monster definition. Throws on an unknown id — always a bug. */
export function getMonster(id: MonsterId): MonsterDefinition {
  const monster = MONSTERS[id];
  if (!monster) throw new Error(`Unknown monster id: ${id}`);
  return monster;
}

/** Look up a weapon definition. */
export function getWeapon(id: WeaponId): WeaponDefinition {
  const weapon = WEAPONS[id];
  if (!weapon) throw new Error(`Unknown weapon id: ${id}`);
  return weapon;
}

/** Look up a trainer definition. */
export function getTrainer(id: TrainerId): TrainerDefinition {
  const trainer = TRAINERS[id];
  if (!trainer) throw new Error(`Unknown trainer id: ${id}`);
  return trainer;
}

/**
 * Cache keyed by `monsterId:weaponId`. Resolution is pure and there are only
 * `monsters x weapons` possible results, so building each one once and sharing
 * it avoids allocating two Maps every time a fighter is deployed.
 */
const movesetCache = new Map<string, ResolvedMoveset>();

/**
 * Combine a monster's signature with its weapon's light attacks into the flat
 * lookup tables `CombatSystem` uses.
 *
 * `byInput` answers "the player pressed attack while crouching, what happens?"
 * `byId` answers "this move wants to cancel into `sword.neutral2`, find it" —
 * which is how chain moves stay reachable without being directly inputtable.
 */
export function resolveMoveset(entry: LoadoutEntry): ResolvedMoveset {
  const cacheKey = `${entry.monsterId}:${entry.weaponId}`;
  const cached = movesetCache.get(cacheKey);
  if (cached) return cached;

  const monster = getMonster(entry.monsterId);
  const weapon = getWeapon(entry.weaponId);

  const byInput = new Map<MoveInput, MoveDefinition>();
  const byId = new Map<MoveId, MoveDefinition>();

  for (const move of Object.values(weapon.moves)) {
    byInput.set(move.input, move);
    byId.set(move.id, move);
  }
  for (const move of weapon.chain) {
    // Chain moves are reachable only through `cancelInto`, so they are
    // registered by id but deliberately not bound to an input.
    byId.set(move.id, move);
  }

  byInput.set('signature', monster.signature);
  byId.set(monster.signature.id, monster.signature);

  const resolved: ResolvedMoveset = { byInput, byId };
  movesetCache.set(cacheKey, resolved);
  return resolved;
}

/** Every legal loadout combination, used by the bot's team generator. */
export function allLoadoutCombinations(): LoadoutEntry[] {
  const result: LoadoutEntry[] = [];
  for (const monsterId of Object.keys(MONSTERS) as MonsterId[]) {
    for (const weaponId of Object.keys(WEAPONS) as WeaponId[]) {
      result.push({ monsterId, weaponId });
    }
  }
  return result;
}
