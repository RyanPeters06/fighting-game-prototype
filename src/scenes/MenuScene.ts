import Phaser from 'phaser';

import type { GameContext } from '@/core/GameContext';
import { MONSTER_LIST, WEAPON_LIST } from '@/data';
import { WORLD_WIDTH, WORLD_HEIGHT } from '@/systems/physics';
import { monsterTextureKey, TEXTURE_BACKDROP, TEXTURE_MIDGROUND } from '@/utils/spriteFactory';
import { randomRange } from '@/utils/math';

import { SCENE_KEYS } from './sceneKeys';

/** One drifting monster in the menu backdrop. */
interface Drifter {
  readonly sprite: Phaser.GameObjects.Sprite;
  readonly speed: number;
  readonly bobAmplitude: number;
  readonly bobPhase: number;
  readonly baseY: number;
}

/**
 * The animated backdrop behind the React menus.
 *
 * Runs while the player is on the title, trainer-select and team-select
 * screens. It is not interactive and holds no game state — its entire job is
 * to make the menus feel like they belong to a game rather than to a form.
 *
 * Note that the menus themselves are React, rendered *above* this canvas. The
 * two never talk: this scene doesn't know which screen is showing, and the
 * React layer doesn't know this scene exists.
 */
export class MenuScene extends Phaser.Scene {
  private drifters: Drifter[] = [];
  private midground!: Phaser.GameObjects.Image;

  constructor() {
    super(SCENE_KEYS.MENU);
  }

  create(): void {
    const context = this.registry.get('context') as GameContext;

    this.add.image(0, 0, TEXTURE_BACKDROP).setOrigin(0, 0).setDepth(0);
    this.midground = this.add.image(0, 0, TEXTURE_MIDGROUND).setOrigin(0, 0).setDepth(1);
    this.midground.setAlpha(0.9);

    // A dark vignette so white UI text stays readable over a bright sky.
    this.add.rectangle(0, 0, WORLD_WIDTH, WORLD_HEIGHT, 0x0b0d1a, 0.45).setOrigin(0, 0).setDepth(2);

    this.spawnDrifters();

    context.bus.emit('audio:music', { track: 'menu' });

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.drifters = [];
    });
  }

  /** A few monsters wandering across the treeline, purely for atmosphere. */
  private spawnDrifters(): void {
    this.drifters = MONSTER_LIST.slice(0, 5).map((monster, index) => {
      const weapon = WEAPON_LIST[index % WEAPON_LIST.length] ?? WEAPON_LIST[0];
      const baseY = randomRange(WORLD_HEIGHT * 0.42, WORLD_HEIGHT * 0.72);
      const key = monsterTextureKey(monster.id, weapon?.id ?? 'sword');

      const sprite = this.add
        .sprite(randomRange(0, WORLD_WIDTH), baseY, key, 0)
        .setDepth(3 + index)
        .setScale(randomRange(0.7, 1.15))
        .setAlpha(0.75)
        .setTint(0x9aa0c8);

      const animation = `${key}:idle`;
      if (this.anims.exists(animation)) sprite.play(animation);

      return {
        sprite,
        speed: randomRange(8, 22) * (index % 2 === 0 ? 1 : -1),
        bobAmplitude: randomRange(4, 12),
        bobPhase: randomRange(0, Math.PI * 2),
        baseY,
      };
    });
  }

  override update(time: number, delta: number): void {
    const seconds = delta / 1000;

    for (const drifter of this.drifters) {
      drifter.sprite.x += drifter.speed * seconds;
      drifter.sprite.setFlipX(drifter.speed < 0);
      drifter.sprite.y =
        drifter.baseY + Math.sin(time / 900 + drifter.bobPhase) * drifter.bobAmplitude;

      // Wrap around the edges so the scene never empties out.
      if (drifter.sprite.x < -80) drifter.sprite.x = WORLD_WIDTH + 80;
      if (drifter.sprite.x > WORLD_WIDTH + 80) drifter.sprite.x = -80;
    }

    // A very slow horizontal drift on the treeline sells depth for free.
    this.midground.x = Math.sin(time / 12000) * 14;
  }
}
