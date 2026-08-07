import type { GameContext, System } from '@/core/GameContext';
import { ServiceKey } from '@/core/GameContext';
import { Enemy } from '@/entities/Enemy';
import type { CombatActor, Facing } from '@/types';

import { BATTLE_REGISTRY, type BattleRegistry } from './BattleRegistry';
import { TEAM_SERVICE, type TeamSystem } from './TeamSystem';

export const AI_SERVICE = new ServiceKey<AISystem>('AISystem');

/** Below this fraction of max health the bot considers tagging out. */
const RETREAT_HEALTH_FRACTION = 1 / 3;
/** Vertical gap above which the bot will try to jump to reach its target. */
const VERTICAL_CHASE_THRESHOLD = 70;
/** Extra margin beyond raw reach where the bot is willing to commit. */
const ATTACK_RANGE_MARGIN = 18;

/**
 * The bot trainer.
 *
 * Fills in an {@link import('@/types').FighterIntent} exactly the way the
 * keyboard does, so the bot is subject to every rule the player is: the same
 * startup frames, the same dodge cooldown, the same swap timer. It cannot
 * read hidden state or act on frames the player couldn't.
 *
 * The behaviour is intentionally *committed* rather than reactive. Re-planning
 * only every `decisionIntervalFrames` produces an opponent that walks into
 * things, over-extends, and can be baited — which reads as a player making
 * choices. A bot that re-evaluated every frame would be both harder and far
 * less satisfying to beat.
 */
export class AISystem implements System {
  readonly id = 'AISystem';

  private registry!: BattleRegistry;
  private team!: TeamSystem;

  init(context: GameContext): void {
    this.registry = context.require(BATTLE_REGISTRY);
    this.team = context.require(TEAM_SERVICE);
  }

  step(): void {
    const self = this.registry.getActive('opponent');
    if (!(self instanceof Enemy)) return;

    const target = this.registry.getActive('player');
    if (!target || self.health <= 0) {
      this.clearIntent(self);
      return;
    }

    // Frozen or stunned: no inputs would be accepted anyway, and clearing the
    // intent stops stale presses firing the instant the fighter recovers.
    if (self.hitstopFrames > 0 || self.state === 'hitstun' || self.state === 'ko') {
      this.clearIntent(self);
      return;
    }

    if (self.decisionCooldown > 0) {
      self.decisionCooldown -= 1;
      this.applyCommittedPlan(self, target);
      return;
    }

    this.plan(self, target);
    self.decisionCooldown = self.profile.decisionIntervalFrames;
  }

  // -- Planning ------------------------------------------------------------

  private plan(self: Enemy, target: CombatActor): void {
    const selfPos = self.getPosition();
    const targetPos = target.getPosition();
    const dx = targetPos.x - selfPos.x;
    const dy = targetPos.y - selfPos.y;
    const distance = Math.abs(dx);
    const direction = Math.sign(dx) || 1;
    const { profile } = self;

    this.clearIntent(self);
    self.facing = direction as Facing;
    (self as CombatActor & { setFacing?: (f: Facing) => void }).setFacing?.(self.facing);

    // Tag out when hurt, if there is somewhere better to go.
    const healthFraction = self.health / self.definition.stats.maxHealth;
    if (healthFraction < RETREAT_HEALTH_FRACTION && Math.random() < profile.retreatInstinct) {
      this.team.requestSwapToNext('opponent');
    }

    const reach = this.getReach(self);
    const inRange = distance <= reach + ATTACK_RANGE_MARGIN;

    // React to an incoming attack rather than to proximity: only dodge once
    // the opponent has actually committed to a move that is still in startup.
    if (this.isThreatened(target, distance, reach) && Math.random() < profile.reactionSkill) {
      self.intent.dodgePressed = true;
      self.plannedMoveX = -direction;
      self.isCommittingToAttack = false;
      return;
    }

    if (inRange) {
      self.isCommittingToAttack = Math.random() < profile.aggression;
      if (self.isCommittingToAttack) {
        // Signature when it is up and the opponent is committed to something.
        if (self.signatureCooldown <= 0 && Math.random() < 0.5) {
          self.intent.signaturePressed = true;
        } else {
          self.intent.attackPressed = true;
          // Vary the attack: aim down for the launcher some of the time, which
          // is what lets the bot start a juggle instead of only poking.
          self.intent.aimY = Math.random() < 0.3 ? 1 : 0;
        }
      }
      // Slight spacing drift so it doesn't stand perfectly still.
      self.plannedMoveX = distance < profile.preferredSpacing * 0.5 ? -direction * 0.5 : 0;
    } else {
      self.isCommittingToAttack = false;
      self.plannedMoveX = direction;
    }

    // Chase vertically toward platforms.
    if (dy < -VERTICAL_CHASE_THRESHOLD && Math.random() < profile.platformAwareness) {
      self.intent.jumpPressed = true;
      self.jumpHoldFrames = 12;
    } else if (dy > VERTICAL_CHASE_THRESHOLD && !self.isGrounded()) {
      self.intent.fastFall = true;
      self.intent.aimY = 1;
    }
  }

  /**
   * Between decisions the bot keeps walking the way it decided to walk, but
   * stops pressing buttons — presses are edges and must not repeat.
   */
  private applyCommittedPlan(self: Enemy, target: CombatActor): void {
    const { intent } = self;
    intent.attackPressed = false;
    intent.signaturePressed = false;
    intent.dodgePressed = false;
    intent.jumpPressed = false;

    intent.moveX = self.plannedMoveX;

    if (self.jumpHoldFrames > 0) {
      self.jumpHoldFrames -= 1;
      intent.jumpHeld = true;
    } else {
      intent.jumpHeld = false;
    }

    const dy = target.getPosition().y - self.getPosition().y;
    intent.fastFall = dy > VERTICAL_CHASE_THRESHOLD && !self.isGrounded();
  }

  // -- Helpers -------------------------------------------------------------

  private clearIntent(self: CombatActor): void {
    const { intent } = self;
    intent.moveX = 0;
    intent.aimY = 0;
    intent.jumpPressed = false;
    intent.jumpHeld = false;
    intent.attackPressed = false;
    intent.signaturePressed = false;
    intent.dodgePressed = false;
    intent.fastFall = false;
    intent.dropThrough = false;
  }

  /**
   * How far the fighter's basic attack actually reaches, derived from its
   * hitbox data. Reading it from the move rather than hardcoding a number
   * means a new weapon automatically gets sensible spacing behaviour.
   */
  private getReach(actor: CombatActor): number {
    const move = actor.moveset.byInput.get('neutralLight');
    if (!move) return 60;
    let furthest = 0;
    for (const box of move.hitboxes) {
      furthest = Math.max(furthest, box.offsetX + box.width / 2);
    }
    return furthest;
  }

  /** True when the target has a move in startup that could plausibly land. */
  private isThreatened(target: CombatActor, distance: number, reach: number): boolean {
    const move = target.currentMove;
    if (!move) return false;
    if (target.moveFrame >= move.startup) return false; // Already too late.
    return distance <= reach + 60;
  }
}
