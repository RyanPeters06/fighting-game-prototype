import type { EventBus } from '@/core/EventBus';
import type { GameContext, System } from '@/core/GameContext';
import { ServiceKey } from '@/core/GameContext';
import type { GameStore } from '@/core/GameStore';
import { Player } from '@/entities/Player';
import { COMBAT_FRAME_MS } from '@/types';

import { AI_SERVICE, type AISystem } from './AISystem';
import { BATTLE_REGISTRY, type BattleRegistry } from './BattleRegistry';
import { COMBAT_SERVICE, type CombatSystem } from './CombatSystem';
import { INPUT_SERVICE, type InputSystem } from './InputSystem';
import { MOVEMENT_SERVICE, type MovementSystem } from './MovementSystem';
import { TEAM_SERVICE, type TeamSystem } from './TeamSystem';

export const BATTLE_DIRECTOR = new ServiceKey<BattleDirector>('BattleDirector');

/**
 * Cap on fixed steps per rendered frame. If the tab was suspended we discard
 * the backlog rather than simulating it: a fight that fast-forwards through
 * three seconds of combat is far worse than one that skips them.
 */
const MAX_STEPS_PER_FRAME = 5;

/** Publish the match clock four times a second rather than every frame. */
const CLOCK_SYNC_INTERVAL_FRAMES = 15;

/**
 * Owns the fixed-timestep loop and the order gameplay systems run in.
 *
 * This is the single place in the codebase where "what happens in a frame" is
 * written down, and it reads top to bottom:
 *
 * 1. latch input edges,
 * 2. let the bot decide,
 * 3. translate intent into velocity,
 * 4. resolve attacks and damage,
 * 5. settle team changes.
 *
 * Ordering matters and is not incidental. Input before AI so both sides act on
 * the same frame; movement before combat so a hitbox is built from the
 * position the fighter actually ended the frame at; combat before teams so a
 * KO is handled the moment it happens rather than a frame late.
 *
 * Running at a fixed 60Hz regardless of display refresh is what makes the
 * frame data in `data/weapons.ts` mean something: a 5-frame startup is 83ms on
 * every machine.
 */
export class BattleDirector implements System {
  readonly id = 'BattleDirector';

  private input!: InputSystem;
  private ai!: AISystem;
  private movement!: MovementSystem;
  private combat!: CombatSystem;
  private team!: TeamSystem;
  private registry!: BattleRegistry;
  private store!: GameStore;
  private bus!: EventBus;

  private accumulator = 0;
  private isRunning = false;
  private elapsedMs = 0;
  private framesSinceClockSync = 0;

  init(context: GameContext): void {
    this.input = context.require(INPUT_SERVICE);
    this.ai = context.require(AI_SERVICE);
    this.movement = context.require(MOVEMENT_SERVICE);
    this.combat = context.require(COMBAT_SERVICE);
    this.team = context.require(TEAM_SERVICE);
    this.registry = context.require(BATTLE_REGISTRY);
    this.store = context.store;
    this.bus = context.bus;

    this.bus.on('battle:ended', () => this.stop());
  }

  /** Begin simulating. Called by `GameScene` once the arena is built. */
  start(): void {
    this.accumulator = 0;
    this.elapsedMs = 0;
    this.framesSinceClockSync = 0;
    this.isRunning = true;
    this.combat.reset();
    this.team.reset();
    this.bus.emit('battle:started', {});
  }

  /** Stop simulating. The scene stays up so the result screen has a backdrop. */
  stop(): void {
    this.isRunning = false;
    // Flush the exact final time so the result screen isn't up to a quarter of
    // a second short.
    this.publishElapsed();
  }

  get running(): boolean {
    return this.isRunning;
  }

  update(deltaMs: number): void {
    if (!this.isRunning) return;

    // The pause key is read outside the simulation so it works while paused.
    this.input.beginFrame();
    if (this.input.wasPressed('pause')) {
      this.togglePause();
      this.input.consume('pause');
    }

    const battle = this.store.getState().battle;
    if (battle?.isPaused) {
      this.accumulator = 0;
      return;
    }

    this.accumulator += deltaMs;
    let steps = 0;
    while (this.accumulator >= COMBAT_FRAME_MS && steps < MAX_STEPS_PER_FRAME) {
      this.accumulator -= COMBAT_FRAME_MS;
      steps += 1;
      this.step(steps > 1);
    }

    if (steps >= MAX_STEPS_PER_FRAME) this.accumulator = 0;
  }

  /**
   * One logical frame.
   *
   * `isCatchUpStep` is true for every step after the first within a single
   * rendered frame. Input edges were already consumed by the first step, so
   * re-latching them would duplicate a button press into two attacks.
   */
  private step(isCatchUpStep: boolean): void {
    if (!isCatchUpStep) {
      this.handleTeamHotkeys();
      this.samplePlayerIntent();
    } else {
      this.clearPlayerEdges();
    }

    this.ai.step();
    this.movement.step();
    this.combat.step();
    this.team.step();

    this.elapsedMs += COMBAT_FRAME_MS;

    // The match clock is only read by the result screen, so publishing it
    // every frame would allocate a fresh battle slice sixty times a second and
    // wake every store listener for a value nothing on screen is showing.
    // Four updates a second is well past what a seconds-resolution readout
    // needs. The exact final value is published by `stop()`.
    this.framesSinceClockSync += 1;
    if (this.framesSinceClockSync >= CLOCK_SYNC_INTERVAL_FRAMES) {
      this.framesSinceClockSync = 0;
      this.publishElapsed();
    }
  }

  private publishElapsed(): void {
    this.store.setBattleField('elapsedMs', Math.round(this.elapsedMs));
  }

  private samplePlayerIntent(): void {
    const active = this.registry.getActive('player');
    if (active instanceof Player) active.sampleIntent(this.input);
  }

  /** Edges are one-shot; a catch-up step must not re-fire them. */
  private clearPlayerEdges(): void {
    const active = this.registry.getActive('player');
    if (!active) return;
    active.intent.jumpPressed = false;
    active.intent.attackPressed = false;
    active.intent.signaturePressed = false;
    active.intent.dodgePressed = false;
    active.intent.dropThrough = false;
  }

  private handleTeamHotkeys(): void {
    if (this.input.wasPressed('swapNext')) {
      this.team.requestSwapToNext('player');
      this.input.consume('swapNext');
      return;
    }
    const slots = ['swapSlot1', 'swapSlot2', 'swapSlot3'] as const;
    for (let index = 0; index < slots.length; index += 1) {
      const action = slots[index];
      if (action && this.input.wasPressed(action)) {
        this.team.requestSwap('player', index);
        this.input.consume(action);
        return;
      }
    }
  }

  private togglePause(): void {
    const battle = this.store.getState().battle;
    if (battle?.winner !== null) return;
    const next = !battle.isPaused;
    this.store.setBattleField('isPaused', next);
    this.bus.emit('battle:paused', { isPaused: next });
  }
}
