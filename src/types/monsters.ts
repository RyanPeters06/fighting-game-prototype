import type { MoveDefinition, MoveId, MoveInput } from './combat';
import type { ElementId, MonsterId, TrainerId, WeaponId } from './core';

/**
 * Base stats, in the spirit of both Pokemon and Brawlhalla.
 *
 * All of these are *multipliers or absolutes applied on top of shared physics
 * constants* (see `src/systems/physics.ts`) rather than raw pixel values, so
 * retuning global game feel doesn't require rebalancing every monster.
 */
export interface MonsterStats {
  /** Absolute hit points. */
  readonly maxHealth: number;
  /** Damage multiplier applied to every move. 1.0 is baseline. */
  readonly power: number;
  /** Run-speed multiplier. 1.0 is baseline. */
  readonly speed: number;
  /**
   * Knockback resistance. Higher = harder to move, like Brawlhalla's weight
   * stat. Knockback received is divided by this.
   */
  readonly weight: number;
  /** Jump-height multiplier. */
  readonly jump: number;
  /** Number of *air* jumps, on top of the grounded one. */
  readonly airJumps: number;
}

/** The palette a monster's procedural sprite is generated from. */
export interface SpritePalette {
  /** Main body colour. */
  readonly primary: number;
  /** Belly / highlight colour. */
  readonly secondary: number;
  /** Horns, claws, fins — the accent shape colour. */
  readonly accent: number;
  /** Eye colour. */
  readonly eye: number;
}

/** Which silhouette the procedural generator draws for this monster. */
export type MonsterBuild = 'quadruped' | 'serpent' | 'winged' | 'brute' | 'sprite';

/**
 * A monster species. Pure content — add a new one by appending to
 * `src/data/monsters.ts` and widening {@link MonsterId}.
 */
export interface MonsterDefinition {
  readonly id: MonsterId;
  readonly name: string;
  readonly element: ElementId;
  readonly build: MonsterBuild;
  readonly palette: SpritePalette;
  readonly stats: MonsterStats;
  /** Flavour text shown on the selection card. */
  readonly description: string;
  /** The monster's own signature move, independent of its weapon. */
  readonly signature: MoveDefinition;
  /** Body size in pixels; also the hurtbox. */
  readonly hurtbox: { readonly width: number; readonly height: number };
}

/** Broad playstyle bucket for a weapon, surfaced in the UI. */
export type WeaponArchetype = 'fast' | 'heavy';

/**
 * A weapon supplies a monster's entire light-attack moveset — the Brawlhalla
 * model. The monster brings stats and a signature; the weapon brings the
 * combo game.
 */
export interface WeaponDefinition {
  readonly id: WeaponId;
  readonly name: string;
  readonly archetype: WeaponArchetype;
  readonly description: string;
  /** Accent colour used when drawing the weapon onto the monster sprite. */
  readonly tint: number;
  /** The move each light-attack input opens with. These are the entry points. */
  readonly moves: Readonly<Record<Exclude<MoveInput, 'signature'>, MoveDefinition>>;
  /**
   * Follow-up moves that are only reachable through another move's
   * `cancelInto`. This is what turns a single button into a combo string:
   * `neutralLight` opens the chain, and holding the timing continues it.
   */
  readonly chain: readonly MoveDefinition[];
}

/** A playable trainer. Stands at the back of the arena and reacts to the fight. */
export interface TrainerDefinition {
  readonly id: TrainerId;
  readonly name: string;
  readonly title: string;
  readonly description: string;
  readonly palette: {
    readonly skin: number;
    readonly hair: number;
    readonly outfit: number;
    readonly trim: number;
    /** The scouter lens — the in-fiction reason the trainer can pilot a monster. */
    readonly visor: number;
  };
  /** Lines spoken at battle start and on victory. */
  readonly barks: {
    readonly intro: string;
    readonly swap: readonly string[];
    readonly victory: string;
    readonly defeat: string;
  };
}

/** A monster instance as configured for a battle: species + equipped weapon. */
export interface LoadoutEntry {
  readonly monsterId: MonsterId;
  readonly weaponId: WeaponId;
}

/** Convenience: the fully-resolved move table for one loadout entry. */
export interface ResolvedMoveset {
  readonly byInput: ReadonlyMap<MoveInput, MoveDefinition>;
  readonly byId: ReadonlyMap<MoveId, MoveDefinition>;
}
