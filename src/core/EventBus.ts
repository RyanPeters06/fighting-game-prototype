import type {
  DialogueLine,
  FighterInstanceId,
  FighterState,
  HitResult,
  MoveDefinition,
  Side,
  Vec2,
} from '@/types';

/**
 * The full catalogue of events that cross a system boundary.
 *
 * This map is the contract between systems. If you find yourself importing a
 * system into another system to call a method on it, add an event here
 * instead — that is the rule that keeps the graph acyclic and makes any single
 * system testable in isolation.
 */
export interface GameEventMap {
  // --- Combat -------------------------------------------------------------
  'combat:hit': HitResult;
  'combat:move-started': { fighterId: FighterInstanceId; move: MoveDefinition };
  'combat:move-ended': { fighterId: FighterInstanceId; move: MoveDefinition };
  'combat:dodge': { fighterId: FighterInstanceId };
  'combat:state-changed': {
    fighterId: FighterInstanceId;
    from: FighterState;
    to: FighterState;
  };
  'combat:ko': { fighterId: FighterInstanceId; side: Side };
  'combat:combo-ended': { side: Side; hits: number };
  /** Requests a camera shake. `WorldSystem`/`GameScene` answers it. */
  'fx:shake': { intensity: number; durationMs: number };
  /** Requests a floating damage number at a world point. */
  'fx:damage-number': { position: Vec2; amount: number; isCritical: boolean };
  /** Requests a hit spark burst. */
  'fx:impact': { position: Vec2; color: number; scale: number };

  // --- Teams / battle flow ------------------------------------------------
  'team:swap-requested': { side: Side; toIndex: number };
  'team:swapped': { side: Side; fromIndex: number; toIndex: number; forced: boolean };
  'team:deploy': { side: Side; instanceId: FighterInstanceId; index: number };
  'battle:started': Record<string, never>;
  'battle:ended': { winner: Side };
  'battle:paused': { isPaused: boolean };

  // --- Presentation -------------------------------------------------------
  'dialogue:show': DialogueLine;
  'dialogue:cleared': Record<string, never>;
  'audio:sfx': { cue: string; volume?: number; detune?: number };
  'audio:music': { track: string | null };

  // --- Meta ---------------------------------------------------------------
  'quest:updated': { id: string; progress: number; isComplete: boolean };
  'save:written': { slot: string };
  'save:loaded': { slot: string };
}

/** Every valid event name. */
export type GameEventName = keyof GameEventMap;

/** Handler signature for a given event. */
export type GameEventHandler<K extends GameEventName> = (payload: GameEventMap[K]) => void;

/** Calling the returned function removes the listener. */
export type Unsubscribe = () => void;

/**
 * A small, strongly-typed synchronous pub/sub bus.
 *
 * Deliberately *not* Phaser's `EventEmitter`: this has to be usable from React
 * and from plain unit tests with no Phaser game instance alive, and it has to
 * be type-safe at the call site. It is synchronous by design — a hit landing
 * should update health and play a sound in the same frame, not next tick.
 */
export class EventBus {
  private readonly handlers = new Map<GameEventName, Set<(payload: never) => void>>();

  /**
   * Emits during another emit are queued and drained after the current one
   * finishes. Without this, a handler that emits back into the bus could
   * recurse without bound (e.g. hit -> ko -> deploy -> hit).
   */
  private readonly queue: { name: GameEventName; payload: unknown }[] = [];
  private isDraining = false;

  /** Subscribe to an event. Returns an unsubscribe function. */
  on<K extends GameEventName>(name: K, handler: GameEventHandler<K>): Unsubscribe {
    let set = this.handlers.get(name);
    if (!set) {
      set = new Set();
      this.handlers.set(name, set);
    }
    set.add(handler as (payload: never) => void);
    return () => this.off(name, handler);
  }

  /** Subscribe until the first delivery, then auto-unsubscribe. */
  once<K extends GameEventName>(name: K, handler: GameEventHandler<K>): Unsubscribe {
    const unsubscribe = this.on(name, (payload) => {
      unsubscribe();
      handler(payload);
    });
    return unsubscribe;
  }

  /** Remove a specific handler. */
  off<K extends GameEventName>(name: K, handler: GameEventHandler<K>): void {
    this.handlers.get(name)?.delete(handler as (payload: never) => void);
  }

  /** Publish an event to all current subscribers. */
  emit<K extends GameEventName>(name: K, payload: GameEventMap[K]): void {
    this.queue.push({ name, payload });
    if (this.isDraining) return;

    this.isDraining = true;
    try {
      while (this.queue.length > 0) {
        const next = this.queue.shift();
        if (!next) break;
        this.dispatch(next.name, next.payload);
      }
    } finally {
      this.isDraining = false;
      this.queue.length = 0;
    }
  }

  /** Drop every listener. Called when tearing a battle down. */
  clear(): void {
    this.handlers.clear();
    this.queue.length = 0;
  }

  private dispatch(name: GameEventName, payload: unknown): void {
    const set = this.handlers.get(name);
    if (!set || set.size === 0) return;

    // Copy so a handler unsubscribing mid-dispatch can't corrupt iteration.
    for (const handler of [...set]) {
      try {
        (handler as (value: unknown) => void)(payload);
      } catch (error) {
        // One misbehaving listener must not stop the rest of the frame.
        console.error(`[EventBus] handler for "${name}" threw:`, error);
      }
    }
  }
}
