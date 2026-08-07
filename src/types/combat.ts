import type { ElementId, Rect, Vec2 } from './core';

/**
 * The combat model is *frame-based*, not time-based. Every move is authored as
 * a startup / active / recovery triple measured in frames at
 * {@link COMBAT_FRAME_RATE}, exactly the way a fighting game character is
 * designed on paper. `CombatSystem` advances a fixed-step frame counter so the
 * numbers here mean the same thing on a 60Hz and a 144Hz display.
 */

/** The logical frame rate all frame data is authored against. */
export const COMBAT_FRAME_RATE = 60;

/** Milliseconds per logical combat frame. */
export const COMBAT_FRAME_MS = 1000 / COMBAT_FRAME_RATE;

/** Which button/direction combination produces a move. */
export type MoveInput =
  | 'neutralLight'
  | 'sideLight'
  | 'downLight'
  | 'airLight'
  | 'airDownLight'
  | 'signature';

/** Broad category, used for UI grouping and AI weighting. */
export type MoveKind = 'light' | 'signature';

/** Identifier for a move definition. */
export type MoveId = string;

/**
 * A hitbox that is live for a window of frames, positioned relative to the
 * attacker's origin. `offsetX` is mirrored by the attacker's facing at runtime.
 */
export interface HitboxFrame {
  /** First frame (inclusive, 0-based from move start) this box is live. */
  readonly startFrame: number;
  /** Last frame (inclusive) this box is live. */
  readonly endFrame: number;
  readonly offsetX: number;
  readonly offsetY: number;
  readonly width: number;
  readonly height: number;
}

/**
 * A complete move. This is pure data — `CombatSystem` is the only thing that
 * interprets it, which is why adding a weapon never touches gameplay logic.
 */
export interface MoveDefinition {
  readonly id: MoveId;
  readonly name: string;
  readonly kind: MoveKind;
  readonly input: MoveInput;

  /** Frames before the first hitbox can be live. Lower = faster, stronger. */
  readonly startup: number;
  /** Frames during which hitboxes may be live. */
  readonly active: number;
  /** Frames of endlag after the active window. Punish window. */
  readonly recovery: number;

  readonly hitboxes: readonly HitboxFrame[];

  readonly damage: number;
  /** Base knockback applied to the victim, mirrored by attacker facing. */
  readonly knockback: Vec2;
  /** Frames the victim is locked in hitstun. Drives combo routing. */
  readonly hitstun: number;
  /** Frames both actors freeze on connect. The "crunch" of a hit landing. */
  readonly hitstop: number;

  /**
   * Moves this one may be cancelled into once it has connected, and the
   * earliest frame the cancel opens. This is the combo system.
   */
  readonly cancelInto?: readonly MoveId[];
  readonly cancelFromFrame?: number;

  /** Velocity applied to the *attacker* on startup — lunges and leaps. */
  readonly selfVelocity?: Vec2;
  /** Gravity multiplier while the move runs. `0` floats the attacker. */
  readonly gravityScale?: number;
  /** Cooldown in frames before this move may be used again. Signatures only. */
  readonly cooldown?: number;
  /** Overrides the monster's element for damage colouring / effects. */
  readonly element?: ElementId;
  /** Screen shake magnitude on connect. */
  readonly shake?: number;
}

/** A hitbox resolved into world space for the current frame. */
export interface ActiveHitbox {
  readonly rect: Rect;
  readonly move: MoveDefinition;
  readonly ownerId: string;
}

/** The finite states a fighter can occupy. Mutually exclusive by construction. */
export type FighterState =
  | 'spawning'
  | 'idle'
  | 'run'
  | 'jump'
  | 'fall'
  | 'attack'
  | 'hitstun'
  | 'dodge'
  | 'ko';

/** Result of a single hit resolution, broadcast for UI/audio/FX to react to. */
export interface HitResult {
  readonly attackerId: string;
  readonly victimId: string;
  readonly move: MoveDefinition;
  readonly damage: number;
  readonly victimHealthRemaining: number;
  readonly comboCount: number;
  readonly contactPoint: Vec2;
  readonly isKO: boolean;
}
