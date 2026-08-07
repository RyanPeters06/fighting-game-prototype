import Phaser from 'phaser';

import arenaGroveMap from '@/assets/maps/arena_grove.json';
import type { GameContext } from '@/core/GameContext';
import { MONSTER_LIST, TRAINER_LIST, WEAPON_LIST } from '@/data';
import { INVENTORY_SERVICE } from '@/systems/InventorySystem';
import { SAVE_SERVICE } from '@/systems/SaveSystem';
import { WORLD_SERVICE, type TiledMap, type WorldSystem } from '@/systems/WorldSystem';
import {
  createBackdrop,
  createDust,
  createMidground,
  createMonsterSheet,
  createShadow,
  createSpark,
  createTileset,
  createTrainerSheet,
  monsterTextureKey,
  MONSTER_FRAMES,
  MONSTER_FRAME_HEIGHT,
  MONSTER_FRAME_WIDTH,
  TEXTURE_BACKDROP,
  TEXTURE_DUST,
  TEXTURE_MIDGROUND,
  TEXTURE_SHADOW,
  TEXTURE_SPARK,
  TEXTURE_TILESET,
  trainerTextureKey,
  TRAINER_FRAMES,
  TRAINER_FRAME_HEIGHT,
  TRAINER_FRAME_WIDTH,
} from '@/utils/spriteFactory';

import { SCENE_KEYS } from './sceneKeys';

/** The arena shipped with the prototype. Add entries to ship more. */
export const ARENAS: Readonly<Record<string, TiledMap>> = {
  arena_grove: arenaGroveMap as TiledMap,
};

/**
 * Generates every texture and animation, parses the arena, and restores the
 * save — then hands off to the menu.
 *
 * This scene exists so that *nothing else ever has to think about asset
 * readiness*. By the time any other scene runs, every texture key referenced
 * anywhere in the codebase resolves. There is no loading state to thread
 * through the UI because generation is synchronous and takes single-digit
 * milliseconds.
 */
export class BootScene extends Phaser.Scene {
  constructor() {
    super(SCENE_KEYS.BOOT);
  }

  create(): void {
    const context = this.registry.get('context') as GameContext;

    this.buildEnvironmentTextures();
    this.buildMonsterTextures();
    this.buildTrainerTextures();

    // Parse the arena up front so a malformed map fails loudly at boot rather
    // than halfway into a match.
    const world = context.require(WORLD_SERVICE);
    this.parseArenas(world);

    void this.restoreSave(context);
  }

  // -- Texture construction ------------------------------------------------

  private buildEnvironmentTextures(): void {
    this.addCanvasTexture(TEXTURE_BACKDROP, createBackdrop());
    this.addCanvasTexture(TEXTURE_MIDGROUND, createMidground());
    this.addCanvasTexture(TEXTURE_TILESET, createTileset());
    this.addCanvasTexture(TEXTURE_SPARK, createSpark());
    this.addCanvasTexture(TEXTURE_DUST, createDust());
    this.addCanvasTexture(TEXTURE_SHADOW, createShadow());
  }

  /**
   * One sheet per monster *per weapon*, because the weapon is drawn into the
   * frames. Six monsters times two weapons is twelve small canvases — cheap
   * enough that caching by loadout is simpler than compositing at draw time.
   */
  private buildMonsterTextures(): void {
    for (const monster of MONSTER_LIST) {
      for (const weapon of WEAPON_LIST) {
        const key = monsterTextureKey(monster.id, weapon.id);
        if (this.textures.exists(key)) continue;

        this.addSheet(
          key,
          createMonsterSheet(monster, weapon),
          MONSTER_FRAME_WIDTH,
          MONSTER_FRAME_HEIGHT,
        );
        this.createMonsterAnimations(key);
      }
    }
  }

  private buildTrainerTextures(): void {
    for (const trainer of TRAINER_LIST) {
      const key = trainerTextureKey(trainer.id);
      if (this.textures.exists(key)) continue;

      this.addSheet(key, createTrainerSheet(trainer), TRAINER_FRAME_WIDTH, TRAINER_FRAME_HEIGHT);

      this.anims.create({
        key: `${key}:idle`,
        frames: TRAINER_FRAMES.idle.map((frame) => ({ key, frame })),
        frameRate: 2,
        repeat: -1,
      });
    }
  }

  /**
   * Animation frame rates are chosen to match the combat model rather than to
   * look pretty in isolation: `attack` runs fast enough that the swing frame
   * lands inside a typical move's active window, so what the player sees lines
   * up with when the hitbox is actually live.
   */
  private createMonsterAnimations(key: string): void {
    const definitions: { name: string; frames: readonly number[]; rate: number; repeat: number }[] =
      [
        { name: 'idle', frames: MONSTER_FRAMES.idle, rate: 6, repeat: -1 },
        { name: 'run', frames: MONSTER_FRAMES.run, rate: 14, repeat: -1 },
        { name: 'jump', frames: MONSTER_FRAMES.jump, rate: 1, repeat: 0 },
        { name: 'fall', frames: MONSTER_FRAMES.fall, rate: 1, repeat: 0 },
        { name: 'attack', frames: MONSTER_FRAMES.attack, rate: 18, repeat: 0 },
        { name: 'hurt', frames: MONSTER_FRAMES.hurt, rate: 1, repeat: 0 },
        { name: 'ko', frames: MONSTER_FRAMES.ko, rate: 1, repeat: 0 },
      ];

    for (const definition of definitions) {
      const animationKey = `${key}:${definition.name}`;
      if (this.anims.exists(animationKey)) continue;
      this.anims.create({
        key: animationKey,
        frames: definition.frames.map((frame) => ({ key, frame })),
        frameRate: definition.rate,
        repeat: definition.repeat,
      });
    }
  }

  // -- Helpers -------------------------------------------------------------

  private addCanvasTexture(key: string, canvas: HTMLCanvasElement): void {
    if (this.textures.exists(key)) return;
    this.textures.addCanvas(key, canvas);
  }

  /** Register a horizontal strip and slice it into numbered frames. */
  private addSheet(
    key: string,
    canvas: HTMLCanvasElement,
    frameWidth: number,
    frameHeight: number,
  ): void {
    const texture = this.textures.addCanvas(key, canvas);
    if (!texture) {
      console.error(`[BootScene] failed to register texture "${key}".`);
      return;
    }
    const count = Math.floor(canvas.width / frameWidth);
    for (let index = 0; index < count; index += 1) {
      texture.add(index, 0, index * frameWidth, 0, frameWidth, frameHeight);
    }
  }

  private parseArenas(world: WorldSystem): void {
    for (const [key, map] of Object.entries(ARENAS)) {
      world.loadArena(key, map);
    }
  }

  /**
   * Restore the save, then move to the title screen.
   *
   * Deliberately does not block on storage: if IndexedDB is slow or blocked,
   * the player still reaches the title screen, just without their settings.
   */
  private async restoreSave(context: GameContext): Promise<void> {
    const save = context.require(SAVE_SERVICE);
    const inventory = context.require(INVENTORY_SERVICE);

    try {
      await save.load();
    } catch (error) {
      console.error('[BootScene] save restore failed.', error);
    }

    if (context.store.getState().inventory.length === 0) {
      inventory.grantStarterKit();
    }

    context.store.setPhase('title');
  }
}
