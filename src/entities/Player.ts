import type Phaser from 'phaser';

import type { InputSnapshot } from '@/systems/InputSystem';

import { Fighter, type FighterConfig } from './Fighter';

/**
 * A monster piloted by the human player.
 *
 * The only thing that distinguishes it from an {@link Fighter} is where its
 * intent comes from — which is exactly the point of the intent abstraction.
 * Adding a second local player later means constructing another of these with
 * a different {@link InputSnapshot}; nothing in the combat model changes.
 */
export class Player extends Fighter {
  constructor(scene: Phaser.Scene, config: FighterConfig) {
    super(scene, config);
    this.setName(`player:${config.slotIndex}`);
  }

  /**
   * Translate raw controls into this frame's intent.
   *
   * Note that no *decisions* happen here — this does not check whether the
   * fighter is allowed to attack, only whether the button was pressed.
   * Legality is `CombatSystem`'s job, which keeps the rules in one place
   * whether the input came from a keyboard or from the bot.
   */
  sampleIntent(input: InputSnapshot): void {
    const { intent } = this;

    const left = input.isDown('left');
    const right = input.isDown('right');
    intent.moveX = (right ? 1 : 0) - (left ? 1 : 0);

    const up = input.isDown('up');
    const down = input.isDown('down');
    intent.aimY = (down ? 1 : 0) - (up ? 1 : 0);

    intent.jumpPressed = input.wasPressed('jump');
    intent.jumpHeld = input.isDown('jump');
    intent.attackPressed = input.wasPressed('attack');
    intent.signaturePressed = input.wasPressed('signature');
    intent.dodgePressed = input.wasPressed('dodge');
    intent.fastFall = down && !this.isGrounded();
    // Down + jump drops through a one-way platform instead of jumping.
    intent.dropThrough = down && intent.jumpPressed;
  }
}
