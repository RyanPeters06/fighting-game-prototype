import type { EventBus } from './EventBus';
import type { GameStore } from './GameStore';

/**
 * A typed key used to publish and retrieve a service from {@link GameContext}.
 *
 * This is how a system depends on another system *without importing it*:
 * `AudioSystem` exports `AUDIO_SERVICE: ServiceKey<AudioService>` alongside an
 * interface, and callers `ctx.require(AUDIO_SERVICE)`. The phantom `__type`
 * field is what carries `T` through, giving compile-time safety with no
 * runtime cost and no import cycle.
 */
export class ServiceKey<T> {
  /** Never read at runtime; exists so TypeScript retains `T`. */
  declare readonly __type: T;

  constructor(readonly name: string) {}

  toString(): string {
    return `ServiceKey(${this.name})`;
  }
}

/**
 * A unit of game logic. Systems hold no reference to a Phaser Scene — they
 * receive the context and communicate through the bus and the store.
 */
export interface System {
  /** Stable identifier, used in logs and for ordering diagnostics. */
  readonly id: string;
  /** Called once after every system is registered, so cross-lookups are safe. */
  init?(context: GameContext): void;
  /** Called once per rendered frame with the elapsed milliseconds. */
  update?(deltaMs: number): void;
  /** Release listeners, timers, and audio nodes. */
  destroy?(): void;
}

/**
 * The dependency container handed to every system.
 *
 * Owning the update order explicitly (rather than letting Phaser call into
 * scattered `scene.update` bodies) is what makes combat deterministic: input
 * is sampled before movement, movement before collision, collision before the
 * camera. That ordering is declared once, in `main.ts`, and is readable.
 */
export class GameContext {
  private readonly services = new Map<ServiceKey<unknown>, unknown>();
  private readonly systems: System[] = [];
  private isInitialised = false;

  constructor(
    readonly store: GameStore,
    readonly bus: EventBus,
  ) {}

  /** Publish a service implementation under a typed key. */
  provide<T>(key: ServiceKey<T>, implementation: T): void {
    if (this.services.has(key as ServiceKey<unknown>)) {
      console.warn(`[GameContext] service "${key.name}" was replaced.`);
    }
    this.services.set(key as ServiceKey<unknown>, implementation);
  }

  /** Retrieve a service, throwing if it was never provided. */
  require<T>(key: ServiceKey<T>): T {
    const found = this.services.get(key as ServiceKey<unknown>);
    if (found === undefined) {
      throw new Error(
        `[GameContext] required service "${key.name}" is not registered. ` +
          `Check the provide() order in main.ts.`,
      );
    }
    return found as T;
  }

  /** Retrieve a service, or `undefined` if absent. */
  tryGet<T>(key: ServiceKey<T>): T | undefined {
    return this.services.get(key as ServiceKey<unknown>) as T | undefined;
  }

  /**
   * Register a system into the update loop. Systems tick in registration
   * order, so register them in dependency order.
   */
  registerSystem<T extends System>(system: T): T {
    this.systems.push(system);
    if (this.isInitialised) system.init?.(this);
    return system;
  }

  /** Initialise every registered system exactly once. */
  init(): void {
    if (this.isInitialised) return;
    this.isInitialised = true;
    for (const system of this.systems) {
      system.init?.(this);
    }
  }

  /**
   * Tick every system. Delta is clamped so an alt-tab (which can produce a
   * multi-second delta) can never teleport fighters through walls.
   */
  update(deltaMs: number): void {
    const clamped = Math.min(deltaMs, MAX_FRAME_DELTA_MS);
    for (const system of this.systems) {
      system.update?.(clamped);
    }
  }

  /** Tear everything down, in reverse registration order. */
  destroy(): void {
    for (let i = this.systems.length - 1; i >= 0; i -= 1) {
      this.systems[i]?.destroy?.();
    }
    this.systems.length = 0;
    this.services.clear();
    this.bus.clear();
    this.isInitialised = false;
  }
}

/** Roughly three frames at 60Hz. Beyond this we assume the tab was suspended. */
export const MAX_FRAME_DELTA_MS = 50;
