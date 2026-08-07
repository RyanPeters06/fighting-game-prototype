import type { EventBus } from '@/core/EventBus';
import type { GameContext, System } from '@/core/GameContext';
import { ServiceKey } from '@/core/GameContext';
import type { GameStore } from '@/core/GameStore';
import type { CombatActor, Side } from '@/types';
import { COMBAT_FRAME_MS } from '@/types';
import { clamp01 } from '@/utils/math';

import { BATTLE_REGISTRY, type BattleRegistry } from './BattleRegistry';
import {
  DEPLOY_INVULN_FRAMES,
  SWAP_ANIMATION_MS,
  SWAP_COOLDOWN_MS,
  SWAP_INVULN_FRAMES,
} from './physics';
import { WORLD_SERVICE, type WorldSystem } from './WorldSystem';

export const TEAM_SERVICE = new ServiceKey<TeamSystem>('TeamSystem');

/** Frames the KO animation holds before the next monster is sent out. */
const KO_DEPLOY_DELAY_FRAMES = 72;
const SWAP_ANIMATION_FRAMES = Math.round(SWAP_ANIMATION_MS / COMBAT_FRAME_MS);
const SWAP_COOLDOWN_FRAMES = Math.round(SWAP_COOLDOWN_MS / COMBAT_FRAME_MS);

/** A swap or deploy waiting on its animation to finish. */
interface PendingDeploy {
  readonly toIndex: number;
  readonly forced: boolean;
  framesRemaining: number;
}

/**
 * Roster management: who is on the field, tag-ins, KO replacements, and the
 * end of the match.
 *
 * Two ways a fighter changes:
 *
 * - **Forced** — the deployed monster is KO'd, the next living one is sent out
 *   automatically after the KO animation. Pokemon's model.
 * - **Voluntary** — the player tags out on a cooldown, gaining brief
 *   invulnerability on the way in. This is the momentum lever: bail out of a
 *   bad matchup, or rotate a low-health monster to safety before it dies.
 *
 * Both go through {@link performDeploy}, so a fighter entering the arena is
 * always set up identically no matter why it entered.
 */
export class TeamSystem implements System {
  readonly id = 'TeamSystem';

  private registry!: BattleRegistry;
  private world!: WorldSystem;
  private store!: GameStore;
  private bus!: EventBus;

  private readonly pending = new Map<Side, PendingDeploy>();
  private readonly swapCooldown = new Map<Side, number>();
  private isMatchOver = false;

  init(context: GameContext): void {
    this.registry = context.require(BATTLE_REGISTRY);
    this.world = context.require(WORLD_SERVICE);
    this.store = context.store;
    this.bus = context.bus;

    this.bus.on('combat:ko', ({ side }) => this.onKnockout(side));
    this.bus.on('team:swap-requested', ({ side, toIndex }) => this.requestSwap(side, toIndex));
  }

  /** Reset per-match state. Called when a new battle starts. */
  reset(): void {
    this.pending.clear();
    this.swapCooldown.clear();
    this.isMatchOver = false;
  }

  step(): void {
    if (this.isMatchOver) return;

    for (const side of ['player', 'opponent'] as const) {
      const cooldown = this.swapCooldown.get(side) ?? 0;
      if (cooldown > 0) this.swapCooldown.set(side, cooldown - 1);

      const pending = this.pending.get(side);
      if (pending) {
        pending.framesRemaining -= 1;
        if (pending.framesRemaining <= 0) {
          this.pending.delete(side);
          this.performDeploy(side, pending.toIndex, pending.forced);
        }
      }
    }

    this.syncStore();
  }

  // -- Swapping ------------------------------------------------------------

  /**
   * Ask for a tag-in. Rejected silently if the target is invalid, already out,
   * KO'd, on cooldown, or if a swap is already in flight — the UI reads the
   * same cooldown value, so a rejected request means the player pressed early.
   */
  requestSwap(side: Side, toIndex: number): void {
    if (this.isMatchOver) return;
    if (this.pending.has(side)) return;
    if ((this.swapCooldown.get(side) ?? 0) > 0) return;

    const team = this.registry.getTeam(side);
    const current = this.registry.getActiveIndex(side);
    const target = team[toIndex];
    if (!target || toIndex === current || target.health <= 0) return;

    this.pending.set(side, {
      toIndex,
      forced: false,
      framesRemaining: SWAP_ANIMATION_FRAMES,
    });
    this.swapCooldown.set(side, SWAP_COOLDOWN_FRAMES);
    this.bus.emit('audio:sfx', { cue: 'swap' });
  }

  /** Convenience for the "cycle to the next living monster" hotkey. */
  requestSwapToNext(side: Side): void {
    const next = this.registry.findNextLiving(side, this.registry.getActiveIndex(side));
    if (next >= 0) this.requestSwap(side, next);
  }

  // -- KO handling ---------------------------------------------------------

  private onKnockout(side: Side): void {
    const koIndex = this.registry.getActiveIndex(side);
    const next = this.registry.findNextLiving(side, koIndex);

    if (next < 0) {
      this.endMatch(side === 'player' ? 'opponent' : 'player');
      return;
    }

    // A forced swap overrides any voluntary one already queued.
    this.pending.set(side, {
      toIndex: next,
      forced: true,
      framesRemaining: KO_DEPLOY_DELAY_FRAMES,
    });
  }

  // -- Deployment ----------------------------------------------------------

  private performDeploy(side: Side, toIndex: number, forced: boolean): void {
    const fromIndex = this.registry.getActiveIndex(side);
    const outgoing = this.registry.getActive(side);
    const incoming = this.registry.getTeam(side)[toIndex];
    if (!incoming) return;

    // Enter where the outgoing fighter stood if it is tagging out cleanly, so
    // a swap holds stage position instead of teleporting to the corner.
    const spawn = this.world.getFighterSpawn(side);
    const position =
      !forced && outgoing && outgoing.health > 0
        ? { x: outgoing.getPosition().x, y: outgoing.getPosition().y }
        : spawn;

    if (outgoing) {
      this.benchActor(outgoing);
    }

    const facing = side === 'player' ? 1 : -1;
    const deployable = incoming as CombatActor & {
      resetForDeploy?: (x: number, y: number, facing: 1 | -1) => void;
    };

    if (deployable.resetForDeploy) {
      // Preserve health on a voluntary tag-out; a full reset is only correct
      // for a fighter that has never been out.
      const preservedHealth = incoming.health;
      deployable.resetForDeploy(position.x, position.y, facing);
      incoming.health = preservedHealth;
    } else {
      incoming.setPosition(position.x, position.y);
      incoming.setVelocity(0, 0);
    }

    incoming.isDeployed = true;
    incoming.state = 'idle';
    incoming.invulnFrames = forced ? DEPLOY_INVULN_FRAMES : SWAP_INVULN_FRAMES;
    incoming.setVisible(true);

    this.registry.setActiveIndex(side, toIndex);

    this.bus.emit('team:swapped', { side, fromIndex, toIndex, forced });
    this.bus.emit('team:deploy', { side, instanceId: incoming.instanceId, index: toIndex });
    this.bus.emit('audio:sfx', { cue: 'deploy' });
  }

  private benchActor(actor: CombatActor): void {
    const benchable = actor as CombatActor & { bench?: () => void };
    if (benchable.bench) {
      benchable.bench();
      return;
    }
    actor.isDeployed = false;
    actor.setVisible(false);
  }

  // -- Match end -----------------------------------------------------------

  private endMatch(winner: Side): void {
    if (this.isMatchOver) return;
    this.isMatchOver = true;

    // The KO that ends the match happens *inside* `CombatSystem.step`, before
    // this frame's `syncStore` would have run — and `step` short-circuits once
    // `isMatchOver` is set, so without an explicit sync here the killing blow
    // never reaches the store and the result screen shows the losing team's
    // last monster still alive.
    this.syncStore();

    this.store.setBattleField('winner', winner);
    this.store.recordMatchResult(winner === 'player');

    // Beating a species adds it to the collection — the hook the catching
    // system will hang off once the overworld exists.
    if (winner === 'player') {
      for (const actor of this.registry.getTeam('opponent')) {
        this.store.addToCollection(actor.definition.id);
      }
    }

    this.bus.emit('battle:ended', { winner });
    this.bus.emit('audio:sfx', { cue: winner === 'player' ? 'victory' : 'defeat' });
  }

  // -- Store synchronisation ----------------------------------------------

  /**
   * Push gameplay state into the store once per frame.
   *
   * Every write goes through the store's identity check, so a frame in which
   * nothing changed produces no new objects and therefore no React render.
   * That is the whole reason health can be read from React at all without the
   * UI re-rendering sixty times a second.
   */
  private syncStore(): void {
    for (const side of ['player', 'opponent'] as const) {
      const team = this.registry.getTeam(side);
      const pending = this.pending.get(side);
      const cooldownFrames = this.swapCooldown.get(side) ?? 0;

      team.forEach((actor, index) => {
        this.store.updateFighter(side, index, (snapshot) => {
          const charge =
            actor.signatureCooldown <= 0
              ? 1
              : clamp01(
                  1 -
                    actor.signatureCooldown /
                      (actor.moveset.byInput.get('signature')?.cooldown ?? 1),
                );
          const isKO = actor.health <= 0;

          if (
            snapshot.health === actor.health &&
            snapshot.isKO === isKO &&
            Math.abs(snapshot.signatureCharge - charge) < 0.01
          ) {
            return snapshot;
          }
          return { ...snapshot, health: actor.health, isKO, signatureCharge: charge };
        });
      });

      this.store.updateTeam(side, (snapshot) => {
        const activeIndex = this.registry.getActiveIndex(side);
        const swapCooldownMs = Math.round(cooldownFrames * COMBAT_FRAME_MS);
        const isSwapping = pending !== undefined;

        if (
          snapshot.activeIndex === activeIndex &&
          snapshot.swapCooldownMs === swapCooldownMs &&
          snapshot.isSwapping === isSwapping
        ) {
          return snapshot;
        }
        return { ...snapshot, activeIndex, swapCooldownMs, isSwapping };
      });
    }
  }
}
