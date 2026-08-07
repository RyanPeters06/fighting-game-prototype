import type { EventBus } from '@/core/EventBus';
import type { GameContext, System } from '@/core/GameContext';
import { ServiceKey } from '@/core/GameContext';
import { ELEMENTS, getElementMultiplier } from '@/data/elements';
import type { GameStore } from '@/core/GameStore';
import type {
  ActiveHitbox,
  CombatActor,
  FighterInstanceId,
  MoveDefinition,
  MoveInput,
  Rect,
} from '@/types';
import { clamp, clamp01, rectsOverlap } from '@/utils/math';

import { BATTLE_REGISTRY, type BattleRegistry } from './BattleRegistry';
import {
  COMBO_DAMAGE_DECAY,
  DODGE_COOLDOWN_FRAMES,
  DODGE_IFRAME_END,
  DODGE_IFRAME_START,
  DODGE_TOTAL_FRAMES,
  JUGGLE_DAMAGE_MULTIPLIER,
  KNOCKBACK_RAGE_AT_ZERO_HEALTH,
  KNOCKBACK_SCALE,
  KO_HITSTOP_FRAMES,
  MIN_COMBO_DAMAGE_SCALE,
} from './physics';

export const COMBAT_SERVICE = new ServiceKey<CombatSystem>('CombatSystem');

/** Bookkeeping for a combo being received by one fighter. */
interface ComboState {
  hits: number;
  totalDamage: number;
}

/**
 * The rules of fighting: what a fighter is allowed to do, when a hitbox is
 * live, what happens when one touches a hurtbox.
 *
 * ## Why manual AABB instead of Arcade overlap
 *
 * Attack collision needs things Arcade's overlap does not give cheaply:
 * hitboxes that exist only on specific *frames*, one-hit-per-swing tracking,
 * and resolution that happens at a fixed rate regardless of render rate. Doing
 * it by hand is about forty lines, is fully deterministic, and means a hit
 * either connects or doesn't for reasons that are readable in this file.
 * Arcade is still used for bodies against terrain, which is what it is for.
 *
 * ## The shape of a hit
 *
 * `damage` is scaled by the attacker's power, elemental matchup, and how deep
 * into a combo the victim already is. `knockback` is scaled by the same power,
 * divided by the victim's weight, and *increased* as the victim's health drops
 * — so the blow that finishes someone visibly sends them further than the one
 * that opened on them. That escalation is most of why a fight reads as having
 * a climax rather than just a health bar draining.
 */
export class CombatSystem implements System {
  readonly id = 'CombatSystem';

  private registry!: BattleRegistry;
  private bus!: EventBus;
  private store!: GameStore;

  /** Combos indexed by the *victim*, cleared when they leave hitstun. */
  private readonly combos = new Map<FighterInstanceId, ComboState>();
  /** Rebuilt every step; exposed so the debug overlay can draw it. */
  private readonly activeHitboxes: ActiveHitbox[] = [];

  init(context: GameContext): void {
    this.registry = context.require(BATTLE_REGISTRY);
    this.bus = context.bus;
    this.store = context.store;
  }

  /** Live hitboxes for the current frame. Read by the debug renderer. */
  getActiveHitboxes(): readonly ActiveHitbox[] {
    return this.activeHitboxes;
  }

  /** Advance combat by one logical frame. */
  step(): void {
    const deployed = this.registry.getDeployed();

    for (const actor of deployed) {
      if (this.tickHitstop(actor)) continue;
      this.tickHitstun(actor);
      this.tickDodge(actor);
      this.tickMove(actor);
      this.handleIntent(actor);
    }

    this.resolveHits(deployed);
  }

  /** Wipe per-battle state. Called when a match ends. */
  reset(): void {
    this.combos.clear();
    this.activeHitboxes.length = 0;
  }

  // -- Timers --------------------------------------------------------------

  /** Returns true if the actor is frozen and the rest of the step must skip. */
  private tickHitstop(actor: CombatActor): boolean {
    if (actor.hitstopFrames <= 0) return false;

    actor.hitstopFrames -= 1;
    const freezable = actor as CombatActor & { freeze?: () => void; unfreeze?: () => void };
    if (actor.hitstopFrames > 0) {
      freezable.freeze?.();
      return true;
    }
    freezable.unfreeze?.();
    return false;
  }

  private tickHitstun(actor: CombatActor): void {
    if (actor.hitstunFrames <= 0) return;

    actor.hitstunFrames -= 1;
    if (actor.hitstunFrames > 0) return;

    // Leaving hitstun ends the combo that was being run on this fighter.
    const combo = this.combos.get(actor.instanceId);
    if (combo && combo.hits > 1) {
      this.bus.emit('combat:combo-ended', {
        side: actor.side === 'player' ? 'opponent' : 'player',
        hits: combo.hits,
      });
    }
    this.combos.delete(actor.instanceId);

    if (actor.state === 'hitstun') this.setState(actor, 'idle');
    this.store.setBattleField('comboCount', 0);
  }

  private tickDodge(actor: CombatActor): void {
    if (actor.state !== 'dodge') return;

    actor.dodgeFrame += 1;
    if (actor.dodgeFrame >= DODGE_TOTAL_FRAMES) {
      actor.dodgeFrame = 0;
      actor.dodgeCooldown = DODGE_COOLDOWN_FRAMES;
      this.setState(actor, 'idle');
    }
  }

  private tickMove(actor: CombatActor): void {
    const move = actor.currentMove;
    if (!move) return;

    actor.moveFrame += 1;
    const total = move.startup + move.active + move.recovery;
    if (actor.moveFrame >= total) {
      this.bus.emit('combat:move-ended', { fighterId: actor.instanceId, move });
      actor.currentMove = null;
      actor.moveFrame = 0;
      actor.moveHasConnected = false;
      actor.moveHitTargets.clear();
      if (actor.state === 'attack') this.setState(actor, 'idle');
    }
  }

  // -- Intent handling -----------------------------------------------------

  private handleIntent(actor: CombatActor): void {
    const { intent } = actor;

    if (intent.dodgePressed && this.canDodge(actor)) {
      this.startDodge(actor);
      return;
    }

    if (intent.attackPressed || intent.signaturePressed) {
      actor.attackBufferFrames = 8;
    }
    if (actor.attackBufferFrames <= 0) return;

    // Signature takes priority: it is the deliberate, committed option.
    if (intent.signaturePressed && actor.signatureCooldown <= 0 && this.canAct(actor)) {
      const signature = actor.moveset.byInput.get('signature');
      if (signature) {
        this.startMove(actor, signature);
        actor.signatureCooldown = signature.cooldown ?? 0;
        actor.attackBufferFrames = 0;
        return;
      }
    }

    const chained = this.tryChain(actor);
    if (chained) {
      actor.attackBufferFrames = 0;
      return;
    }

    if (!this.canAct(actor)) return;

    const move = actor.moveset.byInput.get(this.selectInput(actor));
    if (move) {
      this.startMove(actor, move);
      actor.attackBufferFrames = 0;
    }
  }

  /**
   * Pick which light attack the current stance produces. Down beats direction,
   * and the airborne variants are entirely separate moves — the same button
   * covers five options depending on stance, which is the Brawlhalla model.
   */
  private selectInput(actor: CombatActor): MoveInput {
    const airborne = !actor.isGrounded();
    if (airborne) return actor.intent.aimY > 0 ? 'airDownLight' : 'airLight';
    if (actor.intent.aimY > 0) return 'downLight';
    return actor.intent.moveX !== 0 ? 'sideLight' : 'neutralLight';
  }

  /**
   * Continue a combo string if the current move has connected and its cancel
   * window is open. Gating on `moveHasConnected` is what stops a player from
   * mashing the whole chain into empty air.
   */
  private tryChain(actor: CombatActor): boolean {
    const move = actor.currentMove;
    if (!move?.cancelInto?.length) return false;
    if (!actor.moveHasConnected) return false;
    if (actor.moveFrame < (move.cancelFromFrame ?? move.startup + move.active)) return false;

    const nextId = move.cancelInto[0];
    if (nextId === undefined) return false;
    const next = actor.moveset.byId.get(nextId);
    if (!next) return false;

    this.startMove(actor, next);
    return true;
  }

  private canAct(actor: CombatActor): boolean {
    return (
      actor.state !== 'ko' &&
      actor.state !== 'hitstun' &&
      actor.state !== 'dodge' &&
      actor.currentMove === null
    );
  }

  private canDodge(actor: CombatActor): boolean {
    return (
      actor.dodgeCooldown <= 0 &&
      actor.state !== 'ko' &&
      actor.state !== 'dodge' &&
      actor.state !== 'hitstun'
    );
  }

  private startDodge(actor: CombatActor): void {
    actor.currentMove = null;
    actor.moveFrame = 0;
    actor.moveHitTargets.clear();
    actor.dodgeFrame = 0;
    this.setState(actor, 'dodge');
    this.bus.emit('combat:dodge', { fighterId: actor.instanceId });
    this.bus.emit('audio:sfx', { cue: 'dodge' });
  }

  private startMove(actor: CombatActor, move: MoveDefinition): void {
    actor.currentMove = move;
    actor.moveFrame = 0;
    actor.moveHasConnected = false;
    actor.moveHitTargets.clear();
    this.setState(actor, 'attack');

    if (move.selfVelocity) {
      const velocity = actor.getVelocity();
      actor.setVelocity(
        move.selfVelocity.x !== 0 ? actor.facing * move.selfVelocity.x : velocity.x,
        move.selfVelocity.y !== 0 ? move.selfVelocity.y : velocity.y,
      );
    }

    this.bus.emit('combat:move-started', { fighterId: actor.instanceId, move });
    this.bus.emit('audio:sfx', {
      cue: move.kind === 'signature' ? 'signature' : 'swing',
      detune: move.kind === 'signature' ? 0 : (move.startup - 8) * 20,
    });
  }

  private setState(actor: CombatActor, next: CombatActor['state']): void {
    if (actor.state === next) return;
    const from = actor.state;
    actor.state = next;
    this.bus.emit('combat:state-changed', { fighterId: actor.instanceId, from, to: next });
  }

  // -- Hit resolution ------------------------------------------------------

  private resolveHits(deployed: readonly CombatActor[]): void {
    this.activeHitboxes.length = 0;

    for (const attacker of deployed) {
      const boxes = this.buildHitboxes(attacker);
      this.activeHitboxes.push(...boxes);
      if (boxes.length === 0) continue;

      for (const victim of deployed) {
        if (victim === attacker || victim.side === attacker.side) continue;
        if (!this.isHittable(victim)) continue;
        if (attacker.moveHitTargets.has(victim.instanceId)) continue;

        const hurtbox = victim.getHurtbox();
        const contact = boxes.find((box) => rectsOverlap(box.rect, hurtbox));
        if (!contact) continue;

        attacker.moveHitTargets.add(victim.instanceId);
        attacker.moveHasConnected = true;
        this.applyHit(attacker, victim, contact.move, contact.rect, hurtbox);
      }
    }
  }

  /** Resolve a move's authored hitboxes into world-space rects for this frame. */
  private buildHitboxes(actor: CombatActor): ActiveHitbox[] {
    const move = actor.currentMove;
    if (!move || actor.state !== 'attack') return [];

    const position = actor.getPosition();
    const centreY = position.y - actor.definition.hurtbox.height / 2;
    const result: ActiveHitbox[] = [];

    for (const box of move.hitboxes) {
      if (actor.moveFrame < box.startFrame || actor.moveFrame > box.endFrame) continue;
      result.push({
        move,
        ownerId: actor.instanceId,
        rect: {
          x: position.x + actor.facing * box.offsetX - box.width / 2,
          y: centreY + box.offsetY - box.height / 2,
          width: box.width,
          height: box.height,
        },
      });
    }
    return result;
  }

  /** Dodge i-frames, deploy invulnerability, and being KO'd all block hits. */
  private isHittable(victim: CombatActor): boolean {
    if (victim.state === 'ko' || victim.health <= 0) return false;
    if (victim.invulnFrames > 0) return false;
    if (
      victim.state === 'dodge' &&
      victim.dodgeFrame >= DODGE_IFRAME_START &&
      victim.dodgeFrame <= DODGE_IFRAME_END
    ) {
      return false;
    }
    return true;
  }

  private applyHit(
    attacker: CombatActor,
    victim: CombatActor,
    move: MoveDefinition,
    hitbox: Rect,
    hurtbox: Rect,
  ): void {
    const combo = this.combos.get(victim.instanceId) ?? { hits: 0, totalDamage: 0 };

    // -- Damage ------------------------------------------------------------
    const attackElement = move.element ?? attacker.definition.element;
    const elementMultiplier = getElementMultiplier(attackElement, victim.definition.element);
    const comboScale = Math.max(MIN_COMBO_DAMAGE_SCALE, COMBO_DAMAGE_DECAY ** combo.hits);
    const juggleScale =
      !victim.isGrounded() && victim.hitstunFrames > 0 ? JUGGLE_DAMAGE_MULTIPLIER : 1;

    const damage = Math.max(
      1,
      Math.round(
        move.damage *
          attacker.definition.stats.power *
          elementMultiplier *
          comboScale *
          juggleScale,
      ),
    );

    victim.health = Math.max(0, victim.health - damage);
    const isKO = victim.health <= 0;

    combo.hits += 1;
    combo.totalDamage += damage;
    this.combos.set(victim.instanceId, combo);

    // -- Knockback ---------------------------------------------------------
    // Rage: the lower the victim's health, the further they travel. This is
    // what makes a finishing blow *look* like a finishing blow.
    const healthFraction = clamp01(victim.health / victim.definition.stats.maxHealth);
    const rage = 1 + (1 - healthFraction) * (KNOCKBACK_RAGE_AT_ZERO_HEALTH - 1);
    const weightDivisor = Math.max(0.4, victim.definition.stats.weight);
    const power = attacker.definition.stats.power;

    const knockbackX =
      (attacker.facing * move.knockback.x * power * rage * KNOCKBACK_SCALE) / weightDivisor;
    const knockbackY = (move.knockback.y * power * rage * KNOCKBACK_SCALE) / weightDivisor;

    victim.setVelocity(knockbackX, knockbackY);
    victim.facing = attacker.facing === 1 ? -1 : 1;
    (victim as CombatActor & { setFacing?: (f: -1 | 1) => void }).setFacing?.(victim.facing);

    // -- Stun and freeze ---------------------------------------------------
    victim.hitstunFrames = Math.round(move.hitstun * rage);
    victim.currentMove = null;
    victim.moveFrame = 0;
    victim.moveHitTargets.clear();
    this.setState(victim, isKO ? 'ko' : 'hitstun');

    const hitstop = move.hitstop + (isKO ? KO_HITSTOP_FRAMES : 0);
    attacker.hitstopFrames = hitstop;
    victim.hitstopFrames = hitstop;

    // -- Broadcast ---------------------------------------------------------
    const contactPoint = {
      x:
        (Math.max(hitbox.x, hurtbox.x) +
          Math.min(hitbox.x + hitbox.width, hurtbox.x + hurtbox.width)) /
        2,
      y:
        (Math.max(hitbox.y, hurtbox.y) +
          Math.min(hitbox.y + hitbox.height, hurtbox.y + hurtbox.height)) /
        2,
    };

    this.bus.emit('combat:hit', {
      attackerId: attacker.instanceId,
      victimId: victim.instanceId,
      move,
      damage,
      victimHealthRemaining: victim.health,
      comboCount: combo.hits,
      contactPoint,
      isKO,
    });

    this.bus.emit('fx:impact', {
      position: contactPoint,
      color: ELEMENTS[attackElement].glow,
      scale: clamp(0.6 + move.damage / 18, 0.6, 2.4),
    });

    if (this.store.getState().settings.showDamageNumbers) {
      this.bus.emit('fx:damage-number', {
        position: contactPoint,
        amount: damage,
        isCritical: elementMultiplier > 1,
      });
    }

    if (this.store.getState().settings.screenShake) {
      this.bus.emit('fx:shake', {
        intensity: (move.shake ?? 3) * (isKO ? 2.2 : 1),
        durationMs: isKO ? 320 : 130,
      });
    }

    this.bus.emit('audio:sfx', {
      cue: isKO ? 'ko' : move.kind === 'signature' ? 'signatureHit' : 'hit',
      detune: Math.min(600, combo.hits * 70),
    });

    // The player's combo counter tracks hits landed *on the opponent*.
    if (victim.side === 'opponent') {
      this.store.setBattleField('comboCount', combo.hits);
      // `comboCount` is reset the moment the victim leaves hitstun, so the
      // running maximum has to be recorded here to survive for the results.
      const best = this.store.getState().battle?.bestCombo ?? 0;
      if (combo.hits > best) this.store.setBattleField('bestCombo', combo.hits);
    }

    if (isKO) {
      this.combos.delete(victim.instanceId);
      this.bus.emit('combat:ko', { fighterId: victim.instanceId, side: victim.side });
    }
  }
}
