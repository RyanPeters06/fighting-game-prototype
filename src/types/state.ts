import type { FighterInstanceId, MonsterId, Side, TrainerId, WeaponId } from './core';
import type { LoadoutEntry } from './monsters';

/**
 * The application's screen/phase machine. `GameStore.phase` is the single
 * source of truth for *what the player is looking at*; React routes on it and
 * `main.ts` starts the matching Phaser scene from it.
 */
export type GamePhase =
  'boot' | 'title' | 'trainerSelect' | 'teamSelect' | 'battleIntro' | 'battle' | 'result';

/** Per-fighter state that the UI needs. Rendering-only data stays in Phaser. */
export interface FighterSnapshot {
  readonly instanceId: FighterInstanceId;
  readonly monsterId: MonsterId;
  readonly weaponId: WeaponId;
  readonly health: number;
  readonly maxHealth: number;
  readonly isKO: boolean;
  /** Remaining signature cooldown, 0..1, for the HUD meter. */
  readonly signatureCharge: number;
}

/** One side's team during a battle. */
export interface TeamSnapshot {
  readonly side: Side;
  readonly trainerId: TrainerId;
  readonly members: readonly FighterSnapshot[];
  readonly activeIndex: number;
  /** Remaining tag-in cooldown in ms. Zero means a swap is available. */
  readonly swapCooldownMs: number;
  /** True while the side is mid swap-in animation. */
  readonly isSwapping: boolean;
}

/** Everything about the fight currently in progress. */
export interface BattleSnapshot {
  readonly player: TeamSnapshot;
  readonly opponent: TeamSnapshot;
  /** Set once the match is decided. */
  readonly winner: Side | null;
  /** Player's current combo count, reset when the opponent leaves hitstun. */
  readonly comboCount: number;
  /** Highest combo the player reached this match. Survives the reset. */
  readonly bestCombo: number;
  readonly isPaused: boolean;
  readonly elapsedMs: number;
}

/** User-adjustable options. Persisted by `SaveSystem`. */
export interface SettingsState {
  readonly masterVolume: number;
  readonly sfxVolume: number;
  readonly musicVolume: number;
  readonly screenShake: boolean;
  readonly showHitboxes: boolean;
  readonly showDamageNumbers: boolean;
}

/** A queued dialogue line. `DialogueSystem` owns the queue; this is the view. */
export interface DialogueLine {
  readonly speaker: string;
  readonly text: string;
  /** Portrait tint, usually the speaker's element or outfit colour. */
  readonly accent: number;
}

/** A tracked objective. Drives the battle goal today, side quests later. */
export interface QuestSnapshot {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly progress: number;
  readonly goal: number;
  readonly isComplete: boolean;
}

/** An owned item stack. */
export interface ItemStack {
  readonly itemId: string;
  readonly quantity: number;
}

/**
 * The complete application state. Every field is readonly: the store replaces
 * slices rather than mutating them, which is what makes cheap referential
 * equality checks in React correct.
 */
export interface GameState {
  readonly phase: GamePhase;
  readonly selectedTrainerId: TrainerId | null;
  /** The three monsters (with weapons) the player picked. */
  readonly playerLoadout: readonly LoadoutEntry[];
  readonly opponentLoadout: readonly LoadoutEntry[];
  readonly battle: BattleSnapshot | null;
  readonly settings: SettingsState;
  readonly dialogue: DialogueLine | null;
  readonly quests: readonly QuestSnapshot[];
  readonly inventory: readonly ItemStack[];
  /** Species the player has beaten at least once — the collection hook. */
  readonly collection: readonly MonsterId[];
  readonly matchesWon: number;
  readonly matchesPlayed: number;
}
