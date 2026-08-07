import type { FighterState, MoveDefinition } from './combat';
import type { Facing, FighterInstanceId, Rect, Side, Vec2 } from './core';
import type { MonsterDefinition, ResolvedMoveset, WeaponDefinition } from './monsters';

/**
 * A frame of control input, normalised so the keyboard and the bot AI produce
 * the same shape. This is the seam that makes local co-op, replays and a
 * networked opponent additive rather than invasive: anything that can fill in
 * an intent can drive a fighter.
 */
export interface FighterIntent {
  /** Horizontal stick, -1..1. */
  moveX: number;
  /** Vertical aim, -1 (up) .. 1 (down). Selects down/air-down attack variants. */
  aimY: number;
  /** Rising edge of the jump button. Consumed by the jump buffer. */
  jumpPressed: boolean;
  /** Whether jump is still held — drives variable jump height. */
  jumpHeld: boolean;
  /** Rising edge of light attack. */
  attackPressed: boolean;
  /** Rising edge of signature. */
  signaturePressed: boolean;
  /** Rising edge of dodge. */
  dodgePressed: boolean;
  /** Held down while airborne — fast-fall. */
  fastFall: boolean;
  /** Down + jump on a one-way platform — drop through. */
  dropThrough: boolean;
}

/** A neutral intent. Also the reset target between frames. */
export function createEmptyIntent(): FighterIntent {
  return {
    moveX: 0,
    aimY: 0,
    jumpPressed: false,
    jumpHeld: false,
    attackPressed: false,
    signaturePressed: false,
    dodgePressed: false,
    fastFall: false,
    dropThrough: false,
  };
}

/**
 * Everything the gameplay systems need from a fighter.
 *
 * `Fighter` (a Phaser sprite) is the only implementation today, but the
 * systems are written against *this*, not against the sprite. That is what
 * keeps `CombatSystem` free of any rendering concern and what would let the
 * combat model be unit-tested with a plain object stand-in.
 */
export interface CombatActor {
  readonly instanceId: FighterInstanceId;
  readonly side: Side;
  /** Slot within the owning team, 0..TEAM_SIZE-1. */
  readonly slotIndex: number;
  readonly definition: MonsterDefinition;
  readonly weapon: WeaponDefinition;
  readonly moveset: ResolvedMoveset;

  /** Mutated in place each frame by whatever is driving this fighter. */
  readonly intent: FighterIntent;

  state: FighterState;
  facing: Facing;
  health: number;

  /** True while this fighter is the deployed member of its team. */
  isDeployed: boolean;

  // -- Combat bookkeeping, owned by CombatSystem --------------------------

  /** The move currently executing, if any. */
  currentMove: MoveDefinition | null;
  /** Frames elapsed within `currentMove`. */
  moveFrame: number;
  /** True once `currentMove` has connected — gates combo cancels. */
  moveHasConnected: boolean;
  /** Ids already hit by this move activation, so one swing hits once. */
  readonly moveHitTargets: Set<FighterInstanceId>;

  /** Remaining hitstun frames. */
  hitstunFrames: number;
  /** Remaining freeze frames. Nothing advances while this is above zero. */
  hitstopFrames: number;
  /** Remaining invulnerability frames. */
  invulnFrames: number;
  /** Frames elapsed in the current dodge. */
  dodgeFrame: number;
  /** Frames until another dodge is allowed. */
  dodgeCooldown: number;
  /** Frames until the signature is available again. */
  signatureCooldown: number;

  // -- Movement bookkeeping, owned by MovementSystem ----------------------

  airJumpsUsed: number;
  coyoteFrames: number;
  jumpBufferFrames: number;
  attackBufferFrames: number;
  /** Frames remaining during which the fighter ignores one-way platforms. */
  dropThroughFrames: number;

  // -- Spatial queries ----------------------------------------------------

  getPosition(): Vec2;
  setPosition(x: number, y: number): void;
  getVelocity(): Vec2;
  setVelocity(x: number, y: number): void;
  getHurtbox(): Rect;
  isGrounded(): boolean;
  /** Per-body gravity, so per-move `gravityScale` can float an attacker. */
  setGravityScale(scale: number): void;
  setMaxFallSpeed(speed: number): void;

  // -- Presentation hooks -------------------------------------------------
  // Implemented by the sprite; systems call these without knowing how they
  // are rendered.

  playAnimation(name: 'idle' | 'run' | 'jump' | 'fall' | 'attack' | 'hurt' | 'ko'): void;
  setVisible(visible: boolean): void;
  flashInvulnerable(active: boolean): void;
}
