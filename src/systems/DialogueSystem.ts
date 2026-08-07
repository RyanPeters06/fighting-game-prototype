import type { EventBus } from '@/core/EventBus';
import type { GameContext, System } from '@/core/GameContext';
import { ServiceKey } from '@/core/GameContext';
import type { GameStore } from '@/core/GameStore';
import type { DialogueLine } from '@/types';

export const DIALOGUE_SERVICE = new ServiceKey<DialogueSystem>('DialogueSystem');

/** A line plus how long it should stay up. */
interface QueuedLine {
  readonly line: DialogueLine;
  readonly holdMs: number;
}

/** Default time a line stays on screen before the next one. */
const DEFAULT_HOLD_MS = 2600;

/**
 * A single-slot dialogue queue.
 *
 * Lines arrive from anywhere via the bus (trainer barks on deploy, an NPC in
 * the overworld later) and are shown one at a time, oldest first. The system
 * owns the *timing*; React owns the presentation and reads the current line
 * straight off the store.
 *
 * Auto-advance rather than press-to-continue is the right call mid-fight: a
 * trainer bark must never block gameplay waiting for an input the player is
 * busy using to dodge.
 */
export class DialogueSystem implements System {
  readonly id = 'DialogueSystem';

  private store!: GameStore;
  private bus!: EventBus;

  private readonly queue: QueuedLine[] = [];
  private remainingMs = 0;

  init(context: GameContext): void {
    this.store = context.store;
    this.bus = context.bus;
    this.bus.on('dialogue:show', (line) => this.enqueue(line));
  }

  /** Add a line to the back of the queue. */
  enqueue(line: DialogueLine, holdMs = DEFAULT_HOLD_MS): void {
    this.queue.push({ line, holdMs });
    if (this.remainingMs <= 0) this.advance();
  }

  /**
   * Show a line immediately, discarding anything queued.
   *
   * Used for interruptions that invalidate what was about to be said — a KO
   * bark should not appear after the fight has already been won.
   */
  interrupt(line: DialogueLine, holdMs = DEFAULT_HOLD_MS): void {
    this.queue.length = 0;
    this.queue.push({ line, holdMs });
    this.advance();
  }

  /** Clear everything and hide the box. */
  clear(): void {
    this.queue.length = 0;
    this.remainingMs = 0;
    this.store.setDialogue(null);
    this.bus.emit('dialogue:cleared', {});
  }

  update(deltaMs: number): void {
    if (this.remainingMs <= 0) return;

    this.remainingMs -= deltaMs;
    if (this.remainingMs > 0) return;

    if (this.queue.length > 0) {
      this.advance();
    } else {
      this.store.setDialogue(null);
      this.bus.emit('dialogue:cleared', {});
    }
  }

  private advance(): void {
    const next = this.queue.shift();
    if (!next) {
      this.remainingMs = 0;
      this.store.setDialogue(null);
      return;
    }
    this.remainingMs = next.holdMs;
    this.store.setDialogue(next.line);
  }
}
