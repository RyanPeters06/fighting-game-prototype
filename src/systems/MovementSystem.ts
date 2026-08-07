import type { GameContext, System } from '@/core/GameContext';
import { ServiceKey } from '@/core/GameContext';
import type { CombatActor, Facing } from '@/types';
import { COMBAT_FRAME_MS } from '@/types';
import { approach } from '@/utils/math';

import { BATTLE_REGISTRY, type BattleRegistry } from './BattleRegistry';
import {
  AIR_ACCELERATION,
  AIR_DRAG,
  AIR_JUMP_VELOCITY,
  APEX_GRAVITY_MULTIPLIER,
  APEX_THRESHOLD,
  COYOTE_FRAMES,
  DODGE_RISE_SPEED,
  DODGE_SPEED,
  DODGE_TOTAL_FRAMES,
  FAST_FALL_IMPULSE,
  FAST_FALL_SPEED,
  GRAVITY,
  GROUND_ACCELERATION,
  GROUND_FRICTION,
  HITSTUN_AIR_CONTROL,
  JUMP_BUFFER_FRAMES,
  JUMP_VELOCITY,
  LOW_JUMP_GRAVITY_MULTIPLIER,
  MAX_FALL_SPEED,
  RUN_SPEED,
} from './physics';

export const MOVEMENT_SERVICE = new ServiceKey<MovementSystem>('MovementSystem');

/** Seconds per fixed step, precomputed. */
const FRAME_SECONDS = COMBAT_FRAME_MS / 1000;
/** Frames of platform pass-through granted by a drop-through input. */
const DROP_THROUGH_FRAMES = 14;

/**
 * Locomotion: acceleration, gravity, jumps, fast-falls and dodges.
 *
 * ## Why gravity is applied here rather than by Arcade Physics
 *
 * Per-move `gravityScale`, variable jump height, and apex gravity all need to
 * change a fighter's gravity *per logical frame*. Arcade integrates at the
 * render rate, so leaving gravity to it would make jump height depend on the
 * player's monitor. Instead, Arcade's own gravity is off, this system
 * accumulates velocity on the fixed step, and Arcade is left to do what it is
 * genuinely good at: integrating position and resolving collisions.
 *
 * ## Why the buffers exist
 *
 * `COYOTE_FRAMES` and `JUMP_BUFFER_FRAMES` are the difference between a
 * platform fighter that feels responsive and one that feels like it is
 * dropping inputs. They cost a few lines and are the highest-leverage feel
 * code in the project.
 */
export class MovementSystem implements System {
  readonly id = 'MovementSystem';

  private registry!: BattleRegistry;

  init(context: GameContext): void {
    this.registry = context.require(BATTLE_REGISTRY);
  }

  /** Advance every deployed fighter by one logical frame. */
  step(): void {
    for (const actor of this.registry.getDeployed()) {
      this.stepActor(actor);
    }
  }

  private stepActor(actor: CombatActor): void {
    // Hitstop freezes the world for this fighter — no timers, no physics.
    if (actor.hitstopFrames > 0) return;
    if (actor.state === 'ko') {
      this.applyGravity(actor, 1);
      return;
    }

    this.tickTimers(actor);

    const grounded = actor.isGrounded();
    if (grounded) {
      actor.airJumpsUsed = 0;
      actor.coyoteFrames = COYOTE_FRAMES;
    } else if (actor.coyoteFrames > 0) {
      actor.coyoteFrames -= 1;
    }

    switch (actor.state) {
      case 'hitstun':
        this.stepHitstun(actor);
        break;
      case 'dodge':
        this.stepDodge(actor);
        break;
      case 'attack':
        this.stepAttack(actor, grounded);
        break;
      default:
        this.stepFree(actor, grounded);
        break;
    }

    this.updateAnimation(actor, grounded);
  }

  // -- Per-state behaviour -------------------------------------------------

  /** Launched and out of control, but with a sliver of drift for DI. */
  private stepHitstun(actor: CombatActor): void {
    const velocity = actor.getVelocity();
    const drift = actor.intent.moveX * RUN_SPEED * HITSTUN_AIR_CONTROL;
    actor.setVelocity(
      approach(velocity.x, velocity.x + drift, AIR_ACCELERATION * FRAME_SECONDS * 0.4),
      velocity.y,
    );
    this.applyGravity(actor, 1);
  }

  /**
   * A dodge is a fixed-length movement option, not a free dash: full speed for
   * the invulnerable window, then a hard decay through the endlag so it cannot
   * be used as a mobility tool without paying for it.
   */
  private stepDodge(actor: CombatActor): void {
    const progress = actor.dodgeFrame / DODGE_TOTAL_FRAMES;
    const decay = progress < 0.45 ? 1 : Math.max(0, 1 - (progress - 0.45) / 0.55);

    const horizontal = actor.intent.moveX !== 0 ? Math.sign(actor.intent.moveX) : 0;
    const vertical = actor.intent.aimY < 0 ? DODGE_RISE_SPEED : 0;

    if (horizontal !== 0) {
      actor.setVelocity(horizontal * DODGE_SPEED * decay, vertical * decay);
    } else {
      const velocity = actor.getVelocity();
      actor.setVelocity(velocity.x * 0.85, vertical !== 0 ? vertical * decay : velocity.y * 0.5);
    }

    // Reduced gravity keeps an air dodge readable rather than instantly
    // dumping the fighter to the floor.
    this.applyGravity(actor, vertical !== 0 ? 0.25 : 0.55);
  }

  /** Attacking: no run control, only the move's own momentum plus slight drift. */
  private stepAttack(actor: CombatActor, grounded: boolean): void {
    const velocity = actor.getVelocity();
    if (grounded) {
      actor.setVelocity(approach(velocity.x, 0, GROUND_FRICTION * 0.5 * FRAME_SECONDS), velocity.y);
    } else {
      const target = actor.intent.moveX * RUN_SPEED * 0.35;
      actor.setVelocity(
        approach(velocity.x, target, AIR_ACCELERATION * 0.3 * FRAME_SECONDS),
        velocity.y,
      );
    }
    this.applyGravity(actor, actor.currentMove?.gravityScale ?? 1);
  }

  /** Full control: run, turn, jump, fast-fall, drop through. */
  private stepFree(actor: CombatActor, grounded: boolean): void {
    const { intent } = actor;
    const stats = actor.definition.stats;
    const velocity = actor.getVelocity();

    // Horizontal.
    const targetSpeed = intent.moveX * RUN_SPEED * stats.speed;
    const rate = grounded
      ? intent.moveX !== 0
        ? GROUND_ACCELERATION
        : GROUND_FRICTION
      : intent.moveX !== 0
        ? AIR_ACCELERATION
        : AIR_DRAG;
    actor.setVelocity(approach(velocity.x, targetSpeed, rate * FRAME_SECONDS), velocity.y);

    if (intent.moveX !== 0) {
      actor.facing = (Math.sign(intent.moveX) as Facing) || actor.facing;
      this.applyFacing(actor);
    }

    // Jump buffering: remember the press, then spend it on the first legal frame.
    if (intent.jumpPressed) actor.jumpBufferFrames = JUMP_BUFFER_FRAMES;

    if (actor.jumpBufferFrames > 0) {
      if (intent.dropThrough && grounded) {
        // Down + jump on a one-way platform falls through instead of jumping.
        actor.dropThroughFrames = DROP_THROUGH_FRAMES;
        actor.jumpBufferFrames = 0;
      } else if (grounded || actor.coyoteFrames > 0) {
        this.performJump(actor, JUMP_VELOCITY * stats.jump);
      } else if (actor.airJumpsUsed < stats.airJumps) {
        actor.airJumpsUsed += 1;
        this.performJump(actor, AIR_JUMP_VELOCITY * stats.jump);
      }
    }

    // Fast fall: a hard commitment downward, not a gradual increase.
    const airborne = !grounded;
    if (airborne && intent.fastFall) {
      const current = actor.getVelocity();
      if (current.y > -60 && current.y < FAST_FALL_IMPULSE) {
        actor.setVelocity(current.x, FAST_FALL_IMPULSE);
      }
      actor.setMaxFallSpeed(FAST_FALL_SPEED);
    } else {
      actor.setMaxFallSpeed(MAX_FALL_SPEED);
    }

    this.applyGravity(actor, this.getJumpGravityScale(actor));
  }

  // -- Shared helpers ------------------------------------------------------

  private performJump(actor: CombatActor, velocityY: number): void {
    const current = actor.getVelocity();
    actor.setVelocity(current.x, velocityY);
    actor.jumpBufferFrames = 0;
    actor.coyoteFrames = 0;
    actor.state = 'jump';
  }

  /**
   * Variable jump height plus a slightly heavier apex.
   *
   * Releasing jump on the way up multiplies gravity, which turns one button
   * into a continuous range of hop heights. The apex bump removes the floaty
   * "hanging" sensation at the top of an arc without making the whole jump
   * feel heavy.
   */
  private getJumpGravityScale(actor: CombatActor): number {
    const velocity = actor.getVelocity();
    let scale = 1;
    if (velocity.y < 0 && !actor.intent.jumpHeld) scale *= LOW_JUMP_GRAVITY_MULTIPLIER;
    if (Math.abs(velocity.y) < APEX_THRESHOLD) scale *= APEX_GRAVITY_MULTIPLIER;
    return scale;
  }

  private applyGravity(actor: CombatActor, scale: number): void {
    const velocity = actor.getVelocity();
    actor.setVelocity(velocity.x, velocity.y + GRAVITY * scale * FRAME_SECONDS);
  }

  private applyFacing(actor: CombatActor): void {
    // `Fighter` overrides this to also flip the sprite; the interface only
    // guarantees the field, so mirror it through the concrete hook if present.
    const withSetter = actor as CombatActor & { setFacing?: (facing: Facing) => void };
    withSetter.setFacing?.(actor.facing);
  }

  private tickTimers(actor: CombatActor): void {
    if (actor.jumpBufferFrames > 0) actor.jumpBufferFrames -= 1;
    if (actor.attackBufferFrames > 0) actor.attackBufferFrames -= 1;
    if (actor.dropThroughFrames > 0) actor.dropThroughFrames -= 1;
    if (actor.dodgeCooldown > 0) actor.dodgeCooldown -= 1;
    if (actor.signatureCooldown > 0) actor.signatureCooldown -= 1;
    if (actor.invulnFrames > 0) actor.invulnFrames -= 1;
    actor.flashInvulnerable(actor.invulnFrames > 0);
  }

  /**
   * Pick the animation from state and velocity. Attack animations are driven
   * by `CombatSystem` (it knows the move's frame timing), so this only owns
   * the locomotion set.
   */
  private updateAnimation(actor: CombatActor, grounded: boolean): void {
    switch (actor.state) {
      case 'attack':
        actor.playAnimation('attack');
        return;
      case 'hitstun':
        actor.playAnimation('hurt');
        return;
      case 'ko':
        actor.playAnimation('ko');
        return;
      case 'dodge':
        actor.playAnimation('jump');
        return;
      default:
        break;
    }

    const velocity = actor.getVelocity();
    if (!grounded) {
      actor.state = velocity.y < 0 ? 'jump' : 'fall';
      actor.playAnimation(velocity.y < 0 ? 'jump' : 'fall');
      return;
    }

    if (Math.abs(velocity.x) > 24) {
      actor.state = 'run';
      actor.playAnimation('run');
    } else {
      actor.state = 'idle';
      actor.playAnimation('idle');
    }
  }
}
