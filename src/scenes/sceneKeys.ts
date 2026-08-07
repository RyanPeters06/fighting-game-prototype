/**
 * Scene keys, in one place.
 *
 * `main.ts` maps store phases onto these, so the string literals never appear
 * anywhere a typo could silently start the wrong scene.
 */
export const SCENE_KEYS = {
  BOOT: 'BootScene',
  MENU: 'MenuScene',
  GAME: 'GameScene',
} as const;

export type SceneKey = (typeof SCENE_KEYS)[keyof typeof SCENE_KEYS];
