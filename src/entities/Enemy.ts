import type Phaser from 'phaser';

import { Fighter, type FighterConfig } from './Fighter';

/** How sharp the bot plays. Exposed so a difficulty setting can drive it. */
export interface AiProfile {
  /**
   * Frames between re-evaluations. Higher feels more human because the bot
   * commits to a plan instead of reacting instantly to every pixel of drift.
   */
  readonly decisionIntervalFrames: number;
  /** Chance per decision that the bot attacks when in range, 0..1. */
  readonly aggression: number;
  /** Chance per decision the bot dodges when an enemy attack is starting up. */
  readonly reactionSkill: number;
  /** Distance the bot tries to keep when not committing to an attack. */
  readonly preferredSpacing: number;
  /** Chance per decision to jump toward a platform when the target is above. */
  readonly platformAwareness: number;
  /** Chance to tag out when this fighter drops below a third of its health. */
  readonly retreatInstinct: number;
}

/** A deliberately beatable but not passive default. */
export const DEFAULT_AI_PROFILE: AiProfile = {
  decisionIntervalFrames: 9,
  aggression: 0.55,
  reactionSkill: 0.4,
  preferredSpacing: 96,
  platformAwareness: 0.5,
  retreatInstinct: 0.35,
};

/**
 * A monster piloted by the bot trainer.
 *
 * Holds only the AI's *memory* — the plan it committed to and when it will
 * next reconsider. The decision-making itself lives in `AISystem`, so the
 * behaviour can be reasoned about (and retuned) in one file rather than being
 * smeared across the entity.
 */
export class Enemy extends Fighter {
  readonly profile: AiProfile;

  /** Frames until the bot picks a new plan. */
  decisionCooldown = 0;
  /** Horizontal direction the bot has committed to this decision window. */
  plannedMoveX = 0;
  /** True while the bot intends to close distance and swing. */
  isCommittingToAttack = false;
  /** Frames the bot will keep holding jump, for variable-height hops. */
  jumpHoldFrames = 0;

  constructor(scene: Phaser.Scene, config: FighterConfig, profile: AiProfile = DEFAULT_AI_PROFILE) {
    super(scene, config);
    this.profile = profile;
    this.setName(`enemy:${config.slotIndex}`);
  }

  /** Clear the committed plan, e.g. after being hit or on deploy. */
  resetPlan(): void {
    this.decisionCooldown = 0;
    this.plannedMoveX = 0;
    this.isCommittingToAttack = false;
    this.jumpHoldFrames = 0;
  }
}
