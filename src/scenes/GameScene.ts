import Phaser from 'phaser';

import type { GameContext } from '@/core/GameContext';
import { getTrainer } from '@/data';
import { Enemy } from '@/entities/Enemy';
import type { Fighter, FighterConfig } from '@/entities/Fighter';
import { Player } from '@/entities/Player';
import { Trainer } from '@/entities/Trainer';
import { BATTLE_DIRECTOR, type BattleDirector } from '@/systems/BattleDirector';
import { BATTLE_REGISTRY, type BattleRegistry } from '@/systems/BattleRegistry';
import { COMBAT_SERVICE, type CombatSystem } from '@/systems/CombatSystem';
import { WORLD_HEIGHT, WORLD_WIDTH } from '@/systems/physics';
import { WORLD_SERVICE, type ArenaLayout, type WorldSystem } from '@/systems/WorldSystem';
import type { Facing, LoadoutEntry, Side } from '@/types';
import { toFighterInstanceId } from '@/types';
import { hexToCss } from '@/utils/math';
import {
  TEXTURE_BACKDROP,
  TEXTURE_MIDGROUND,
  TEXTURE_SPARK,
  TEXTURE_TILESET,
} from '@/utils/spriteFactory';

import { SCENE_KEYS } from './sceneKeys';

/** Tolerance in pixels for landing on a one-way platform. */
const PLATFORM_LANDING_TOLERANCE = 6;

/**
 * The arena: builds the world, spawns the fighters and trainers, and renders
 * combat feedback.
 *
 * What this scene does *not* do is decide anything. It creates objects, wires
 * Arcade colliders, and listens to the bus to draw sparks and shake the
 * camera. Every rule — who can attack, what a hit costs, when a monster is
 * swapped — lives in the systems, which is why this file stays readable even
 * as the combat model grows.
 */
export class GameScene extends Phaser.Scene {
  private context!: GameContext;
  private registry_!: BattleRegistry;
  private world!: WorldSystem;
  private director!: BattleDirector;
  private combat!: CombatSystem;

  private fighters: Fighter[] = [];
  private trainers = new Map<Side, Trainer>();
  private layout!: ArenaLayout;

  private solids!: Phaser.Physics.Arcade.StaticGroup;
  private platforms!: Phaser.Physics.Arcade.StaticGroup;
  private sparks!: Phaser.GameObjects.Particles.ParticleEmitter;
  private hitboxDebug!: Phaser.GameObjects.Graphics;

  constructor() {
    super(SCENE_KEYS.GAME);
  }

  create(): void {
    this.context = this.registry.get('context') as GameContext;
    this.registry_ = this.context.require(BATTLE_REGISTRY);
    this.world = this.context.require(WORLD_SERVICE);
    this.director = this.context.require(BATTLE_DIRECTOR);
    this.combat = this.context.require(COMBAT_SERVICE);

    this.layout = this.world.getLayout();

    this.buildBackground();
    this.buildTilemap();
    this.buildColliders();
    this.buildTrainers();
    this.buildFighters();
    this.buildEffects();
    this.wireEvents();

    this.cameras.main.setBounds(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
    this.cameras.main.fadeIn(420, 0, 0, 0);

    this.context.bus.emit('audio:music', { track: 'battle' });
    this.startIntro();

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.teardown());
  }

  // -- World construction --------------------------------------------------

  private buildBackground(): void {
    this.add.image(0, 0, TEXTURE_BACKDROP).setOrigin(0, 0).setDepth(0).setScrollFactor(0.15);
    this.add.image(0, 0, TEXTURE_MIDGROUND).setOrigin(0, 0).setDepth(1).setScrollFactor(0.45);
  }

  /**
   * Turn the parsed tile layers into a Phaser tilemap.
   *
   * The map is built from raw index arrays rather than registered in Phaser's
   * tilemap cache, because `WorldSystem` has already parsed the Tiled file into
   * plain data. Tiled uses gid 0 for "empty" and 1-based indices otherwise;
   * Phaser wants -1 and 0-based, hence the shift.
   */
  private buildTilemap(): void {
    const map = this.make.tilemap({
      tileWidth: this.layout.tileWidth,
      tileHeight: this.layout.tileHeight,
      width: this.layout.widthPx / this.layout.tileWidth,
      height: this.layout.heightPx / this.layout.tileHeight,
    });

    const tileset = map.addTilesetImage(
      'grove',
      TEXTURE_TILESET,
      this.layout.tileWidth,
      this.layout.tileHeight,
      0,
      0,
    );
    if (!tileset) {
      console.error('[GameScene] could not create tileset; terrain will not render.');
      return;
    }

    this.layout.tileLayers.forEach((tileLayer, index) => {
      const layer = map.createBlankLayer(tileLayer.name, tileset, 0, 0);
      if (!layer) return;
      layer.setDepth(2 + index);

      for (let row = 0; row < tileLayer.height; row += 1) {
        for (let column = 0; column < tileLayer.width; column += 1) {
          const gid = tileLayer.data[row * tileLayer.width + column] ?? 0;
          if (gid === 0) continue;
          layer.putTileAt(gid - 1, column, row);
        }
      }
    });
  }

  /**
   * Colliders come from the map's object layer, not from tile properties.
   *
   * Separating collision from visuals means the artist can change what the
   * floor *looks* like without changing where it *is*, and it lets a single
   * rectangle stand in for two hundred tiles — which matters, because Arcade
   * checks every body against every static body every frame.
   */
  private buildColliders(): void {
    this.solids = this.physics.add.staticGroup();
    this.platforms = this.physics.add.staticGroup();

    for (const collider of this.layout.colliders) {
      const { x, y, width, height } = collider.rect;
      const rectangle = this.add.rectangle(x + width / 2, y + height / 2, width, height);
      rectangle.setVisible(false);

      const group = collider.oneWay ? this.platforms : this.solids;
      group.add(rectangle);

      const body = rectangle.body as Phaser.Physics.Arcade.StaticBody | null;
      if (body && collider.oneWay) {
        // A one-way platform only ever stops downward motion.
        body.checkCollision.down = false;
        body.checkCollision.left = false;
        body.checkCollision.right = false;
      }
    }
  }

  private buildTrainers(): void {
    const battle = this.context.store.getState().battle;
    if (!battle) return;

    for (const side of ['player', 'opponent'] as const) {
      const spawn = this.world.getTrainerSpawn(side);
      const definition = getTrainer(battle[side].trainerId);
      const trainer = new Trainer(this, definition, spawn.x, spawn.y, side === 'player' ? 1 : -1);
      this.trainers.set(side, trainer);
    }
  }

  private buildFighters(): void {
    const state = this.context.store.getState();
    const playerLoadout = state.playerLoadout;
    const opponentLoadout = state.opponentLoadout;

    this.fighters = [
      ...this.createTeam('player', playerLoadout),
      ...this.createTeam('opponent', opponentLoadout),
    ];

    const playerTeam = this.fighters.filter((fighter) => fighter.side === 'player');
    const opponentTeam = this.fighters.filter((fighter) => fighter.side === 'opponent');
    this.registry_.setTeam('player', playerTeam);
    this.registry_.setTeam('opponent', opponentTeam);

    // Only slot 0 starts on the field; the rest are benched off-screen.
    playerTeam.forEach((fighter, index) => this.setInitialDeployment(fighter, index === 0));
    opponentTeam.forEach((fighter, index) => this.setInitialDeployment(fighter, index === 0));

    this.physics.add.collider(this.fighters, this.solids);
    this.physics.add.collider(
      this.fighters,
      this.platforms,
      undefined,
      this.shouldCollideWithPlatform,
      this,
    );
  }

  private createTeam(side: Side, loadout: readonly LoadoutEntry[]): Fighter[] {
    const spawn = this.world.getFighterSpawn(side);
    // Each side enters facing the centre of the arena.
    const facing: Facing = side === 'player' ? 1 : -1;

    return loadout.map((entry, slot): Fighter => {
      const config: FighterConfig = {
        instanceId: toFighterInstanceId(`${side}-${slot}`),
        side,
        slotIndex: slot,
        loadout: entry,
        x: spawn.x,
        y: spawn.y,
        facing,
      };
      return side === 'player' ? new Player(this, config) : new Enemy(this, config);
    });
  }

  private setInitialDeployment(fighter: Fighter, isDeployed: boolean): void {
    if (isDeployed) {
      fighter.isDeployed = true;
      fighter.state = 'idle';
      return;
    }
    fighter.bench();
  }

  /**
   * One-way platform rule: pass through unless falling onto it from above.
   *
   * `body.prev` is the position at the start of the frame, so comparing the
   * *previous* feet position against the platform top is what stops a fighter
   * snapping to the surface after already being halfway through it.
   */
  private readonly shouldCollideWithPlatform = (
    fighterObject: unknown,
    platformObject: unknown,
  ): boolean => {
    const fighter = fighterObject as Fighter;
    const platform = platformObject as Phaser.GameObjects.Rectangle;

    const body = fighter.body as Phaser.Physics.Arcade.Body | null;
    const platformBody = platform.body as Phaser.Physics.Arcade.StaticBody | null;
    if (!body || !platformBody) return false;

    if (fighter.dropThroughFrames > 0) return false;
    if (body.velocity.y < 0) return false;

    return body.prev.y + body.height <= platformBody.y + PLATFORM_LANDING_TOLERANCE;
  };

  // -- Presentation --------------------------------------------------------

  private buildEffects(): void {
    this.sparks = this.add.particles(0, 0, TEXTURE_SPARK, {
      lifespan: 320,
      speed: { min: 60, max: 260 },
      scale: { start: 0.9, end: 0 },
      alpha: { start: 1, end: 0 },
      blendMode: Phaser.BlendModes.ADD,
      emitting: false,
    });
    this.sparks.setDepth(40);

    this.hitboxDebug = this.add.graphics().setDepth(60);
  }

  private wireEvents(): void {
    const { bus } = this.context;

    bus.on('fx:impact', ({ position, color, scale }) => {
      this.sparks.setParticleTint(color);
      this.sparks.setParticleScale(scale * 0.9, scale * 0.9);
      this.sparks.emitParticleAt(position.x, position.y, Math.round(6 + scale * 5));
    });

    bus.on('fx:damage-number', ({ position, amount, isCritical }) => {
      this.spawnDamageNumber(position.x, position.y, amount, isCritical);
    });

    bus.on('fx:shake', ({ intensity, durationMs }) => {
      this.cameras.main.shake(durationMs, intensity / 900);
    });

    // The trainer reacts to what their monster is doing — the visual claim
    // that the person at the back is the one fighting.
    bus.on('combat:move-started', ({ fighterId, move }) => {
      if (move.kind !== 'signature') return;
      const actor = this.registry_.get(fighterId);
      if (actor) this.trainers.get(actor.side)?.playFocus();
    });

    bus.on('combat:ko', ({ side }) => {
      this.trainers.get(side === 'player' ? 'opponent' : 'player')?.playCheer();
      this.cameras.main.flash(180, 255, 255, 255);
    });

    bus.on('team:deploy', ({ side }) => {
      this.trainers.get(side)?.playFocus(36);
      const actor = this.registry_.getActive(side);
      if (actor) {
        this.sparks.setParticleTint(0xffffff);
        this.sparks.emitParticleAt(actor.getPosition().x, actor.getPosition().y - 30, 18);
      }
    });

    bus.on('battle:ended', ({ winner }) => {
      this.trainers.get(winner)?.playCheer(600);
      this.cameras.main.fadeOut(900, 0, 0, 0);
      this.time.delayedCall(950, () => {
        this.context.store.setPhase('result');
      });
    });
  }

  private spawnDamageNumber(x: number, y: number, amount: number, isCritical: boolean): void {
    const label = this.add
      .text(x, y, `${amount}`, {
        fontFamily: '"Press Start 2P", monospace',
        fontSize: isCritical ? '18px' : '14px',
        color: isCritical ? hexToCss(0xffd23f) : '#ffffff',
        stroke: '#12101f',
        strokeThickness: 4,
      })
      .setOrigin(0.5, 0.5)
      .setDepth(50);

    this.tweens.add({
      targets: label,
      y: y - 46,
      alpha: 0,
      scale: isCritical ? 1.4 : 1.1,
      duration: 720,
      ease: 'Cubic.easeOut',
      onComplete: () => label.destroy(),
    });
  }

  /** Trainer intro bark, then hand control to the player. */
  private startIntro(): void {
    const battle = this.context.store.getState().battle;
    if (!battle) return;

    const trainer = getTrainer(battle.player.trainerId);
    this.context.bus.emit('dialogue:show', {
      speaker: trainer.name,
      text: trainer.barks.intro,
      accent: trainer.palette.visor,
    });

    this.trainers.get('player')?.playFocus(60);
    this.trainers.get('opponent')?.playFocus(60);

    this.time.delayedCall(700, () => {
      this.context.store.setPhase('battle');
      this.director.start();
    });
  }

  // -- Per-render-frame work ----------------------------------------------

  /**
   * Presentation only. Gameplay advances in `BattleDirector`'s fixed step, so
   * everything here is safe to skip on a dropped frame.
   */
  override update(): void {
    const groundY = this.layout.groundY;
    for (const fighter of this.fighters) {
      if (fighter.isDeployed) fighter.updateShadow(groundY);
    }

    for (const trainer of this.trainers.values()) {
      trainer.step();
    }

    this.drawHitboxDebug();
  }

  /** Frame-data debugging: draw live hitboxes and hurtboxes on demand. */
  private drawHitboxDebug(): void {
    this.hitboxDebug.clear();
    if (!this.context.store.getState().settings.showHitboxes) return;

    this.hitboxDebug.lineStyle(1, 0x3ad1ff, 0.9);
    for (const fighter of this.registry_.getDeployed()) {
      const box = fighter.getHurtbox();
      this.hitboxDebug.strokeRect(box.x, box.y, box.width, box.height);
    }

    this.hitboxDebug.fillStyle(0xff5c3a, 0.3);
    this.hitboxDebug.lineStyle(1, 0xff5c3a, 1);
    for (const hitbox of this.combat.getActiveHitboxes()) {
      const { x, y, width, height } = hitbox.rect;
      this.hitboxDebug.fillRect(x, y, width, height);
      this.hitboxDebug.strokeRect(x, y, width, height);
    }
  }

  private teardown(): void {
    this.director.stop();
    this.registry_.clear();
    this.fighters = [];
    this.trainers.clear();
  }
}
