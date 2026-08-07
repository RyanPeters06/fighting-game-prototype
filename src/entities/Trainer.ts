import Phaser from 'phaser';

import type { Facing, TrainerDefinition } from '@/types';
import { trainerTextureKey, TRAINER_FRAMES } from '@/utils/spriteFactory';

/**
 * The trainer standing at the back of the arena.
 *
 * Purely presentational — a trainer has no body, no hurtbox, and never
 * participates in collision. Its job is to sell the premise: you are a person
 * at the edge of the fight, and the monster moving is *you* moving. Every
 * reaction it plays is driven by a bus event rather than by the scene poking
 * it, so the same trainer object would react correctly to a replay or a
 * networked opponent.
 */
export class Trainer extends Phaser.GameObjects.Sprite {
  readonly definition: TrainerDefinition;

  /** Frames remaining in a one-shot reaction before returning to idle. */
  private reactionFrames = 0;
  private readonly visorGlow: Phaser.GameObjects.Ellipse;

  constructor(
    scene: Phaser.Scene,
    definition: TrainerDefinition,
    x: number,
    y: number,
    facing: Facing,
  ) {
    super(scene, x, y, trainerTextureKey(definition.id), TRAINER_FRAMES.idle[0]);
    this.definition = definition;

    scene.add.existing(this);
    this.setOrigin(0.5, 1);
    this.setDepth(8);
    this.setFlipX(facing === -1);
    // Pushed back into the scene: slightly smaller, slightly darkened, so the
    // eye never mistakes a trainer for a fighter.
    this.setScale(0.92);
    this.setTint(0xc9c4dd);

    this.visorGlow = scene.add
      .ellipse(x + facing * 6, y - 56, 10, 4, definition.palette.visor, 0.5)
      .setDepth(9)
      .setBlendMode(Phaser.BlendModes.ADD);

    this.playIdle();
  }

  /** Loop the breathing idle. */
  playIdle(): void {
    const key = `${this.texture.key}:idle`;
    if (this.anims.exists(key)) this.play(key, true);
  }

  /**
   * Lean in and grip the visor. Played while the trainer's monster is
   * mid-signature — the visual claim that the trainer is doing the work.
   */
  playFocus(durationFrames = 42): void {
    this.anims.stop();
    this.setFrame(TRAINER_FRAMES.focus[0]);
    this.reactionFrames = durationFrames;
  }

  /** Arms up. Played on a KO or a match win. */
  playCheer(durationFrames = 90): void {
    this.anims.stop();
    this.setFrame(TRAINER_FRAMES.cheer[0]);
    this.reactionFrames = durationFrames;
  }

  /** Advance the one-shot reaction timer. Called from the fixed step. */
  step(): void {
    if (this.reactionFrames > 0) {
      this.reactionFrames -= 1;
      if (this.reactionFrames === 0) this.playIdle();
    }

    // The visor pulses continuously — a quiet reminder the link is live.
    const pulse = 0.35 + Math.sin(this.scene.time.now / 260) * 0.18;
    this.visorGlow.setAlpha(this.reactionFrames > 0 ? pulse + 0.3 : pulse);
  }

  override destroy(fromScene?: boolean): void {
    this.visorGlow.destroy();
    super.destroy(fromScene);
  }
}
