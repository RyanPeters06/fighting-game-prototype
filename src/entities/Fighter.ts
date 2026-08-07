import Phaser from 'phaser';

import { resolveMoveset } from '@/data';
import { MAX_FALL_SPEED } from '@/systems/physics';
import type {
  CombatActor,
  Facing,
  FighterInstanceId,
  FighterIntent,
  FighterState,
  LoadoutEntry,
  MonsterDefinition,
  MoveDefinition,
  Rect,
  ResolvedMoveset,
  Side,
  Vec2,
  WeaponDefinition,
} from '@/types';
import { createEmptyIntent } from '@/types';
import { getMonster, getWeapon } from '@/data';
import { monsterTextureKey, MONSTER_FRAME_HEIGHT } from '@/utils/spriteFactory';

/** Everything needed to spawn a fighter. */
export interface FighterConfig {
  readonly instanceId: FighterInstanceId;
  readonly side: Side;
  readonly slotIndex: number;
  readonly loadout: LoadoutEntry;
  readonly x: number;
  readonly y: number;
  readonly facing: Facing;
}

/**
 * A monster in the arena.
 *
 * This class is the *rendering and physics* half of a fighter: a Phaser sprite
 * with an Arcade body, an animation state, and the mutable bookkeeping fields
 * that the gameplay systems read and write. It contains no rules — it does not
 * decide when it can attack, how much damage it takes, or when it dies. All of
 * that lives in `MovementSystem` and `CombatSystem`, which see this object only
 * through the {@link CombatActor} interface.
 *
 * The split is what makes the combat model portable: swap Phaser for another
 * renderer and only this file (plus the scenes) changes.
 */
export class Fighter extends Phaser.Physics.Arcade.Sprite implements CombatActor {
  readonly instanceId: FighterInstanceId;
  readonly side: Side;
  readonly slotIndex: number;
  readonly definition: MonsterDefinition;
  readonly weapon: WeaponDefinition;
  readonly moveset: ResolvedMoveset;

  readonly intent: FighterIntent = createEmptyIntent();

  /**
   * Narrows Phaser's generic `GameObject.state` (`string | number`) to this
   * game's finite fighter states. Phaser never reads it, so taking the name
   * over is safe and keeps `actor.state` reading naturally at every call site.
   */
  override state: FighterState = 'spawning';
  facing: Facing;
  health: number;
  isDeployed = false;

  currentMove: MoveDefinition | null = null;
  moveFrame = 0;
  moveHasConnected = false;
  readonly moveHitTargets = new Set<FighterInstanceId>();

  hitstunFrames = 0;
  hitstopFrames = 0;
  invulnFrames = 0;
  dodgeFrame = 0;
  dodgeCooldown = 0;
  signatureCooldown = 0;

  airJumpsUsed = 0;
  coyoteFrames = 0;
  jumpBufferFrames = 0;
  attackBufferFrames = 0;
  dropThroughFrames = 0;

  /** Current animation key, tracked so we don't restart an already-playing one. */
  private currentAnimation = '';
  /** Velocity stashed while frozen in hitstop, restored when it ends. */
  private frozenVelocity: Vec2 | null = null;
  private readonly shadow: Phaser.GameObjects.Image;

  constructor(scene: Phaser.Scene, config: FighterConfig) {
    super(
      scene,
      config.x,
      config.y,
      monsterTextureKey(config.loadout.monsterId, config.loadout.weaponId),
      0,
    );

    this.instanceId = config.instanceId;
    this.side = config.side;
    this.slotIndex = config.slotIndex;
    this.facing = config.facing;
    this.definition = getMonster(config.loadout.monsterId);
    this.weapon = getWeapon(config.loadout.weaponId);
    this.moveset = resolveMoveset(config.loadout);
    this.health = this.definition.stats.maxHealth;

    scene.add.existing(this);
    scene.physics.add.existing(this);

    this.setOrigin(0.5, 1);
    this.setDepth(20);
    this.setFlipX(this.facing === -1);

    const body = this.body as Phaser.Physics.Arcade.Body;
    const { width, height } = this.definition.hurtbox;
    body.setSize(width, height);
    // The sprite frame is taller than the hurtbox and the art is bottom-aligned,
    // so the body is offset to sit at the character's feet.
    body.setOffset((this.width - width) / 2, MONSTER_FRAME_HEIGHT - height - 6);
    body.setMaxVelocity(2000, MAX_FALL_SPEED);
    body.setDragX(0);
    body.setCollideWorldBounds(false);

    // A separate shadow image reads the fighter's height above the floor,
    // which is the cheapest possible fix for "where am I going to land".
    this.shadow = scene.add.image(config.x, 0, 'fx:shadow').setDepth(9).setVisible(false);
  }

  // -- CombatActor: spatial ------------------------------------------------

  getPosition(): Vec2 {
    return { x: this.x, y: this.y };
  }

  override setPosition(x: number, y: number): this {
    super.setPosition(x, y);
    return this;
  }

  getVelocity(): Vec2 {
    const body = this.body as Phaser.Physics.Arcade.Body;
    return { x: body.velocity.x, y: body.velocity.y };
  }

  override setVelocity(x: number, y: number): this {
    const body = this.body as Phaser.Physics.Arcade.Body;
    body.velocity.x = x;
    body.velocity.y = y;
    return this;
  }

  getHurtbox(): Rect {
    const body = this.body as Phaser.Physics.Arcade.Body;
    return { x: body.x, y: body.y, width: body.width, height: body.height };
  }

  isGrounded(): boolean {
    const body = this.body as Phaser.Physics.Arcade.Body;
    return body.blocked.down || body.touching.down;
  }

  setGravityScale(scale: number): void {
    const body = this.body as Phaser.Physics.Arcade.Body;
    body.setGravityY(0);
    body.gravity.y = 0;
    // Gravity is applied by MovementSystem via this scale each fixed step;
    // Arcade's own gravity stays off so per-move float behaviour is exact.
    this.gravityScale = scale;
  }

  /** Current per-move gravity multiplier. Read by `MovementSystem`. */
  gravityScale = 1;

  setMaxFallSpeed(speed: number): void {
    const body = this.body as Phaser.Physics.Arcade.Body;
    body.maxVelocity.y = speed;
  }

  // -- CombatActor: presentation ------------------------------------------

  playAnimation(name: 'idle' | 'run' | 'jump' | 'fall' | 'attack' | 'hurt' | 'ko'): void {
    const key = `${this.texture.key}:${name}`;
    if (this.currentAnimation === key) return;
    this.currentAnimation = key;
    if (this.anims.exists(key)) this.play(key, true);
  }

  flashInvulnerable(active: boolean): void {
    // A 4-frame strobe rather than a constant fade: it stays readable against
    // both the bright sky and the dark treeline.
    this.setAlpha(active ? (Math.floor(this.scene.time.now / 66) % 2 === 0 ? 0.35 : 1) : 1);
  }

  /** Freeze for hitstop, preserving momentum so the hit resumes cleanly. */
  freeze(): void {
    if (this.frozenVelocity) return;
    const body = this.body as Phaser.Physics.Arcade.Body;
    this.frozenVelocity = { x: body.velocity.x, y: body.velocity.y };
    body.velocity.set(0, 0);
    this.anims.pause();
  }

  /** Release a hitstop freeze. */
  unfreeze(): void {
    if (!this.frozenVelocity) return;
    const body = this.body as Phaser.Physics.Arcade.Body;
    body.velocity.set(this.frozenVelocity.x, this.frozenVelocity.y);
    this.frozenVelocity = null;
    this.anims.resume();
  }

  /** Point the sprite (and therefore every mirrored hitbox) at a direction. */
  setFacing(facing: Facing): void {
    this.facing = facing;
    this.setFlipX(facing === -1);
  }

  /** Reset to a freshly-deployed state without reallocating the sprite. */
  resetForDeploy(x: number, y: number, facing: Facing): void {
    this.health = this.definition.stats.maxHealth;
    this.state = 'spawning';
    this.currentMove = null;
    this.moveFrame = 0;
    this.moveHasConnected = false;
    this.moveHitTargets.clear();
    this.hitstunFrames = 0;
    this.hitstopFrames = 0;
    this.dodgeFrame = 0;
    this.dodgeCooldown = 0;
    this.signatureCooldown = 0;
    this.airJumpsUsed = 0;
    this.coyoteFrames = 0;
    this.jumpBufferFrames = 0;
    this.attackBufferFrames = 0;
    this.dropThroughFrames = 0;
    this.frozenVelocity = null;
    this.gravityScale = 1;
    this.currentAnimation = '';

    this.setPosition(x, y);
    this.setVelocity(0, 0);
    this.setFacing(facing);
    this.setAlpha(1);
    this.setActive(true);
    this.setVisible(true);
    (this.body as Phaser.Physics.Arcade.Body).enable = true;
  }

  /** Hide and disable, used when a fighter is benched or KO'd. */
  bench(): void {
    this.isDeployed = false;
    this.setActive(false);
    this.setVisible(false);
    this.shadow.setVisible(false);
    const body = this.body as Phaser.Physics.Arcade.Body;
    body.enable = false;
    body.velocity.set(0, 0);
  }

  /**
   * Keeps the drop shadow under the fighter and scales it with altitude.
   * Called from the scene's render step, not the fixed step — it is pure
   * presentation and does not need to be deterministic.
   */
  updateShadow(groundY: number): void {
    if (!this.visible) {
      this.shadow.setVisible(false);
      return;
    }
    const height = Math.max(0, groundY - this.y);
    const t = Math.min(1, height / 260);
    this.shadow.setVisible(true);
    this.shadow.setPosition(this.x, groundY - 2);
    this.shadow.setScale(1 - t * 0.45);
    this.shadow.setAlpha(0.5 - t * 0.32);
  }

  override destroy(fromScene?: boolean): void {
    this.shadow.destroy();
    super.destroy(fromScene);
  }
}
