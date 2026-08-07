import Phaser from 'phaser';

import type { EventBus } from '@/core/EventBus';
import type { DialogueLine } from '@/types';

/** Configuration for a world NPC. */
export interface NpcConfig {
  readonly id: string;
  readonly name: string;
  readonly textureKey: string;
  readonly x: number;
  readonly y: number;
  /** Lines delivered in order when the player interacts. */
  readonly lines: readonly DialogueLine[];
  /** Radius in pixels within which the interact prompt appears. */
  readonly interactRadius?: number;
}

/**
 * A non-combat actor that can be talked to.
 *
 * Not used by the arena prototype — it exists because the overworld is the
 * next milestone and `DialogueSystem` needed a real consumer to be designed
 * against rather than a hypothetical one. It is deliberately small: an NPC is
 * a position, a name, and a script, and it publishes to the bus rather than
 * driving the UI itself.
 */
export class NPC extends Phaser.GameObjects.Sprite {
  readonly npcId: string;
  readonly npcName: string;

  private readonly lines: readonly DialogueLine[];
  private readonly interactRadius: number;
  private lineIndex = 0;
  private isPlayerInRange = false;

  constructor(scene: Phaser.Scene, config: NpcConfig) {
    super(scene, config.x, config.y, config.textureKey, 0);
    this.npcId = config.id;
    this.npcName = config.name;
    this.lines = config.lines;
    this.interactRadius = config.interactRadius ?? 72;

    scene.add.existing(this);
    this.setOrigin(0.5, 1);
    this.setDepth(15);
  }

  /** True when the player is close enough to interact. */
  get canInteract(): boolean {
    return this.isPlayerInRange && this.lines.length > 0;
  }

  /** Update proximity. Called from the owning scene's step. */
  updateProximity(playerX: number, playerY: number): void {
    this.isPlayerInRange =
      Phaser.Math.Distance.Between(this.x, this.y, playerX, playerY) <= this.interactRadius;
  }

  /**
   * Deliver the next line, wrapping to the start once exhausted so an NPC is
   * never a dead end.
   */
  interact(bus: EventBus): void {
    if (!this.canInteract) return;
    const line = this.lines[this.lineIndex];
    if (!line) return;
    this.lineIndex = (this.lineIndex + 1) % this.lines.length;
    bus.emit('dialogue:show', line);
  }

  /** Restart the script, e.g. after a quest flag changes. */
  resetScript(): void {
    this.lineIndex = 0;
  }
}
