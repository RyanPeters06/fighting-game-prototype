import { ELEMENTS } from '@/data/elements';
import { TILE_SIZE, WORLD_HEIGHT, WORLD_WIDTH } from '@/systems/physics';
import type {
  MonsterDefinition,
  SpritePalette,
  TrainerDefinition,
  WeaponDefinition,
} from '@/types';

import { createSeededRandom, darken, lighten, mixColors, PixelPainter } from './pixelArt';

/**
 * Builds every texture the game uses, at boot, from data.
 *
 * The layout contract with the rest of the codebase is deliberately narrow:
 * callers only ever use the exported *keys* and the frame-index constants
 * below. Nothing outside this file knows that the art is generated rather than
 * loaded, which is what makes replacing it with real PNGs a one-file change.
 */

// -- Sheet geometry ---------------------------------------------------------

/** Monster frame box. Wide enough to contain a fully extended scythe swing. */
export const MONSTER_FRAME_WIDTH = 80;
export const MONSTER_FRAME_HEIGHT = 72;
/** Where the monster's feet sit within its frame. */
const MONSTER_GROUND_Y = 66;
const MONSTER_CENTER_X = 40;

export const TRAINER_FRAME_WIDTH = 48;
export const TRAINER_FRAME_HEIGHT = 72;

/**
 * Frame indices within a monster sheet. Animations are defined against these
 * in `BootScene`, so reordering the sheet only requires editing this table.
 */
export const MONSTER_FRAMES = {
  idle: [0, 1, 2, 1],
  run: [3, 4, 5, 6],
  jump: [7],
  fall: [8],
  attack: [9, 10, 11],
  hurt: [12],
  ko: [13],
} as const;

const MONSTER_FRAME_COUNT = 14;

export const TRAINER_FRAMES = {
  idle: [0, 1],
  focus: [2],
  cheer: [3],
} as const;

const TRAINER_FRAME_COUNT = 4;

// -- Texture keys -----------------------------------------------------------

/** Texture key for a monster wielding a specific weapon. */
export function monsterTextureKey(monsterId: string, weaponId: string): string {
  return `monster:${monsterId}:${weaponId}`;
}

/** Texture key for a trainer. */
export function trainerTextureKey(trainerId: string): string {
  return `trainer:${trainerId}`;
}

export const TEXTURE_TILESET = 'tileset:grove';
export const TEXTURE_BACKDROP = 'backdrop:grove';
export const TEXTURE_MIDGROUND = 'midground:grove';
export const TEXTURE_SPARK = 'fx:spark';
export const TEXTURE_DUST = 'fx:dust';
export const TEXTURE_SHADOW = 'fx:shadow';

// -- Pose model -------------------------------------------------------------

/**
 * A single animation frame described as a handful of body offsets. Generating
 * frames from a pose table rather than drawing 14 sprites by hand is what
 * keeps this file a few hundred lines instead of a few thousand — and it means
 * every monster build automatically gets the same, consistent animation.
 */
interface Pose {
  /** Vertical body offset. Negative is up. */
  readonly bob: number;
  /** Horizontal body offset, in facing direction. */
  readonly lean: number;
  /** Distance between the front and back legs. */
  readonly legSpread: number;
  /** How far the leading leg is lifted. */
  readonly legLift: number;
  /** Body height reduction — the squash of a landing or a KO. */
  readonly squash: number;
  /** Weapon swing angle in degrees. 0 points forward, negative is up. */
  readonly weaponAngle: number;
  /** How far the weapon is held from the body. */
  readonly weaponReach: number;
  /** 1 = open, 0 = shut. */
  readonly eyeOpen: number;
}

const POSE_DEFAULT: Pose = {
  bob: 0,
  lean: 0,
  legSpread: 5,
  legLift: 0,
  squash: 0,
  weaponAngle: -20,
  weaponReach: 12,
  eyeOpen: 1,
};

function pose(overrides: Partial<Pose>): Pose {
  return { ...POSE_DEFAULT, ...overrides };
}

/** Ordered to match {@link MONSTER_FRAMES}. */
const MONSTER_POSES: readonly Pose[] = [
  pose({}), // 0 idle neutral
  pose({ bob: -1 }), // 1 idle mid-breath
  pose({ bob: -2 }), // 2 idle top-of-breath
  pose({ lean: 2, legSpread: 9, legLift: 3, bob: -1 }), // 3 run contact
  pose({ lean: 3, legSpread: 3, legLift: 6, bob: -3 }), // 4 run pass
  pose({ lean: 2, legSpread: 9, legLift: 3, bob: -1 }), // 5 run contact (mirror)
  pose({ lean: 3, legSpread: 3, legLift: 6, bob: -3 }), // 6 run pass (mirror)
  pose({ bob: -4, legSpread: 2, legLift: 5, weaponAngle: -55, weaponReach: 10 }), // 7 jump
  pose({ bob: -2, legSpread: 8, legLift: -2, weaponAngle: -5, weaponReach: 11 }), // 8 fall
  pose({ lean: -3, weaponAngle: -95, weaponReach: 13 }), // 9 attack windup
  pose({ lean: 4, weaponAngle: -10, weaponReach: 26, bob: -1 }), // 10 attack swing
  pose({ lean: 2, weaponAngle: 45, weaponReach: 20, squash: 2 }), // 11 attack follow-through
  pose({ lean: -4, bob: -1, squash: 1, weaponAngle: -70, weaponReach: 9, eyeOpen: 0.4 }), // 12 hurt
  pose({ bob: 6, squash: 10, legSpread: 12, weaponAngle: 80, weaponReach: 8, eyeOpen: 0 }), // 13 ko
];

// ===========================================================================
// Monster rendering
// ===========================================================================

/** Derived shading ramp so every build shades consistently. */
interface Shades {
  readonly base: number;
  readonly light: number;
  readonly dark: number;
  readonly belly: number;
  readonly accent: number;
  readonly accentDark: number;
  readonly outline: number;
  readonly eye: number;
}

function buildShades(palette: SpritePalette): Shades {
  return {
    base: palette.primary,
    light: lighten(palette.primary, 1.28),
    dark: darken(palette.primary, 0.68),
    belly: palette.secondary,
    accent: palette.accent,
    accentDark: darken(palette.accent, 0.7),
    outline: darken(palette.accent, 0.45),
    eye: palette.eye,
  };
}

/** Draws a leg as a tapered two-segment limb. */
function drawLeg(
  painter: PixelPainter,
  hipX: number,
  hipY: number,
  footX: number,
  footY: number,
  color: number,
  thickness: number,
): void {
  const kneeX = (hipX + footX) / 2;
  const kneeY = (hipY + footY) / 2 - 2;
  painter.line(hipX, hipY, kneeX, kneeY, color, thickness);
  painter.line(kneeX, kneeY, footX, footY, color, Math.max(1, thickness - 1));
  painter.rect(footX - 2, footY - 1, 5, 2, darken(color, 0.75));
}

/** The eye, plus a highlight pixel that gives the sprite its read. */
function drawEye(painter: PixelPainter, x: number, y: number, shades: Shades, open: number): void {
  if (open <= 0.05) {
    painter.rect(x - 2, y, 5, 1, shades.outline);
    return;
  }
  const height = Math.max(1, Math.round(3 * open));
  painter.rect(x - 2, y, 5, height, shades.eye);
  painter.pixel(x + 1, y, 0xffffff);
  painter.rect(x - 1, y, 2, height, darken(shades.eye, 0.35));
}

type BuildRenderer = (painter: PixelPainter, def: MonsterDefinition, p: Pose, s: Shades) => void;

const drawQuadruped: BuildRenderer = (painter, _def, p, s) => {
  const bodyY = MONSTER_GROUND_Y - 26 + p.bob + p.squash;
  const bodyX = MONSTER_CENTER_X + p.lean;

  // Back legs, then body, then front legs, so the body separates the pairs.
  drawLeg(painter, bodyX - 8, bodyY + 8, bodyX - 8 - p.legSpread, MONSTER_GROUND_Y, s.dark, 4);
  drawLeg(
    painter,
    bodyX + 6,
    bodyY + 8,
    bodyX + 6 + p.legSpread,
    MONSTER_GROUND_Y - p.legLift,
    s.dark,
    4,
  );

  painter.ellipse(bodyX, bodyY + 2, 16, 11 - p.squash / 2, s.base);
  painter.ellipse(bodyX, bodyY + 6, 12, 6 - p.squash / 3, s.belly);
  painter.ellipse(bodyX - 4, bodyY - 3, 11, 7, s.light);

  // Tail.
  painter.line(bodyX - 15, bodyY, bodyX - 24, bodyY - 8 + p.bob, s.base, 3);
  painter.ellipse(bodyX - 25, bodyY - 9 + p.bob, 4, 4, s.accent);

  // Head sits forward and slightly above the shoulder line.
  const headX = bodyX + 15;
  const headY = bodyY - 8;
  painter.ellipse(headX, headY, 10, 9, s.base);
  painter.ellipse(headX + 4, headY + 3, 6, 5, s.light);
  // Ears.
  painter.line(headX - 3, headY - 8, headX - 6, headY - 14, s.accent, 3);
  painter.line(headX + 4, headY - 8, headX + 6, headY - 14, s.accent, 3);
  drawEye(painter, headX + 4, headY - 2, s, p.eyeOpen);
  painter.rect(headX + 7, headY + 3, 4, 2, s.accentDark);
};

const drawSerpent: BuildRenderer = (painter, _def, p, s) => {
  const baseY = MONSTER_GROUND_Y + p.squash;
  const x = MONSTER_CENTER_X + p.lean;

  // Coiled base.
  painter.ellipse(x - 2, baseY - 6, 15, 6, s.dark);
  painter.ellipse(x - 2, baseY - 9, 13, 5, s.base);

  // S-curve body, drawn as a stack of shrinking ellipses.
  for (let i = 0; i < 7; i += 1) {
    const t = i / 6;
    const segY = baseY - 12 - i * 5 + p.bob * t;
    const segX = x + Math.sin(t * Math.PI * 1.4) * 7;
    painter.ellipse(segX, segY, 10 - i * 0.8, 5, i % 2 === 0 ? s.base : s.light);
    painter.ellipse(segX + 2, segY + 1, 5 - i * 0.4, 2, s.belly);
  }

  const headX = x + Math.sin(Math.PI * 1.4) * 7 + 4;
  const headY = baseY - 48 + p.bob;
  painter.ellipse(headX, headY, 11, 8, s.base);
  painter.ellipse(headX + 4, headY + 2, 6, 4, s.light);
  // Fins.
  painter.line(headX - 4, headY - 6, headX - 10, headY - 12, s.accent, 3);
  painter.line(headX - 2, headY - 7, headX - 4, headY - 15, s.accent, 2);
  drawEye(painter, headX + 4, headY - 2, s, p.eyeOpen);
  painter.rect(headX + 8, headY + 1, 4, 2, s.accentDark);
};

const drawSprite: BuildRenderer = (painter, _def, p, s) => {
  const bodyY = MONSTER_GROUND_Y - 20 + p.bob + p.squash;
  const bodyX = MONSTER_CENTER_X + p.lean;

  drawLeg(
    painter,
    bodyX - 4,
    bodyY + 9,
    bodyX - 4 - p.legSpread * 0.6,
    MONSTER_GROUND_Y,
    s.dark,
    3,
  );
  drawLeg(
    painter,
    bodyX + 4,
    bodyY + 9,
    bodyX + 4 + p.legSpread * 0.6,
    MONSTER_GROUND_Y - p.legLift,
    s.dark,
    3,
  );

  painter.ellipse(bodyX, bodyY, 13, 12 - p.squash / 2, s.base);
  painter.ellipse(bodyX + 2, bodyY + 4, 8, 6, s.belly);
  painter.ellipse(bodyX - 3, bodyY - 4, 8, 6, s.light);

  // Leaf crown — three blades fanning back.
  for (let i = 0; i < 3; i += 1) {
    const angle = -1.9 + i * 0.42;
    painter.line(
      bodyX,
      bodyY - 11,
      bodyX + Math.cos(angle) * 13,
      bodyY - 11 + Math.sin(angle) * 13,
      i === 1 ? s.accent : darken(s.accent, 0.85),
      3,
    );
  }
  drawEye(painter, bodyX + 4, bodyY - 3, s, p.eyeOpen);
  drawEye(painter, bodyX - 5, bodyY - 3, s, p.eyeOpen);
};

const drawWinged: BuildRenderer = (painter, _def, p, s) => {
  const bodyY = MONSTER_GROUND_Y - 24 + p.bob + p.squash;
  const bodyX = MONSTER_CENTER_X + p.lean;

  // Wings behind the body. Spread widens as the pose lifts.
  const spread = 14 + Math.abs(p.bob) * 1.6;
  painter.ellipse(bodyX - 12, bodyY - 6, spread * 0.7, 13, darken(s.belly, 0.85));
  painter.ellipse(bodyX + 8, bodyY - 8, spread * 0.55, 11, s.belly);
  painter.ellipse(bodyX - 12, bodyY - 6, spread * 0.45, 8, s.light);

  drawLeg(
    painter,
    bodyX - 3,
    bodyY + 8,
    bodyX - 3 - p.legSpread * 0.5,
    MONSTER_GROUND_Y,
    s.dark,
    3,
  );
  drawLeg(
    painter,
    bodyX + 4,
    bodyY + 8,
    bodyX + 4 + p.legSpread * 0.5,
    MONSTER_GROUND_Y - p.legLift,
    s.dark,
    3,
  );

  painter.ellipse(bodyX, bodyY, 10, 13 - p.squash / 2, s.base);
  painter.ellipse(bodyX + 1, bodyY + 4, 6, 7, s.light);

  const headY = bodyY - 14;
  painter.ellipse(bodyX + 2, headY, 8, 7, s.base);
  // Antennae.
  painter.line(bodyX, headY - 6, bodyX - 5, headY - 14, s.accent, 2);
  painter.line(bodyX + 5, headY - 6, bodyX + 10, headY - 14, s.accent, 2);
  drawEye(painter, bodyX + 4, headY - 2, s, p.eyeOpen);
};

const drawBrute: BuildRenderer = (painter, _def, p, s) => {
  const bodyY = MONSTER_GROUND_Y - 28 + p.bob + p.squash;
  const bodyX = MONSTER_CENTER_X + p.lean;

  drawLeg(
    painter,
    bodyX - 8,
    bodyY + 12,
    bodyX - 8 - p.legSpread * 0.7,
    MONSTER_GROUND_Y,
    s.dark,
    6,
  );
  drawLeg(
    painter,
    bodyX + 8,
    bodyY + 12,
    bodyX + 8 + p.legSpread * 0.7,
    MONSTER_GROUND_Y - p.legLift,
    s.dark,
    6,
  );

  // Wide torso with heavy shoulders — the silhouette does the characterisation.
  painter.ellipse(bodyX, bodyY + 2, 19, 15 - p.squash / 2, s.base);
  painter.ellipse(bodyX, bodyY + 7, 14, 8, s.belly);
  painter.ellipse(bodyX - 12, bodyY - 8, 9, 8, s.light);
  painter.ellipse(bodyX + 12, bodyY - 8, 9, 8, s.light);

  const headY = bodyY - 16;
  painter.ellipse(bodyX + 3, headY, 11, 9, s.base);
  // Horns.
  painter.line(bodyX - 4, headY - 7, bodyX - 10, headY - 16, s.accent, 4);
  painter.line(bodyX + 9, headY - 7, bodyX + 15, headY - 16, s.accent, 4);
  drawEye(painter, bodyX + 6, headY - 2, s, p.eyeOpen);
  // Jaw.
  painter.rect(bodyX + 8, headY + 4, 6, 3, s.accentDark);
  painter.pixel(bodyX + 9, headY + 3, 0xffffff);
  painter.pixel(bodyX + 12, headY + 3, 0xffffff);
};

const BUILD_RENDERERS: Record<MonsterDefinition['build'], BuildRenderer> = {
  quadruped: drawQuadruped,
  serpent: drawSerpent,
  sprite: drawSprite,
  winged: drawWinged,
  brute: drawBrute,
};

/** Draws the equipped weapon, rotated to the pose's swing angle. */
function drawWeapon(painter: PixelPainter, weapon: WeaponDefinition, p: Pose): void {
  const gripX = MONSTER_CENTER_X + p.lean + 10;
  const gripY = MONSTER_GROUND_Y - 30 + p.bob;
  const radians = (p.weaponAngle * Math.PI) / 180;
  const dirX = Math.cos(radians);
  const dirY = Math.sin(radians);
  const steel = weapon.tint;

  if (weapon.id === 'sword') {
    const tipX = gripX + dirX * (p.weaponReach + 20);
    const tipY = gripY + dirY * (p.weaponReach + 20);
    // Crossguard, then blade, then a highlight down one edge.
    painter.line(
      gripX - dirY * 4,
      gripY + dirX * 4,
      gripX + dirY * 4,
      gripY - dirX * 4,
      darken(steel, 0.6),
      2,
    );
    painter.line(gripX, gripY, tipX, tipY, steel, 3);
    painter.line(gripX + dirX * 4, gripY + dirY * 4, tipX, tipY, lighten(steel, 1.35), 1);
    painter.line(gripX - dirX * 6, gripY - dirY * 6, gripX, gripY, 0x5a3b22, 3);
  } else {
    // Scythe: long haft, then a curved head swept back from the tip.
    const tipX = gripX + dirX * (p.weaponReach + 26);
    const tipY = gripY + dirY * (p.weaponReach + 26);
    painter.line(gripX - dirX * 10, gripY - dirY * 10, tipX, tipY, 0x4a3320, 3);
    for (let i = 0; i < 12; i += 1) {
      const t = i / 11;
      const sweep = radians - 1.5 * t;
      painter.rect(
        tipX + Math.cos(sweep) * 14 * t - 1,
        tipY + Math.sin(sweep) * 14 * t - 1,
        3,
        3,
        i > 8 ? lighten(steel, 1.3) : steel,
      );
    }
  }
}

/** Renders one complete monster sheet: all frames, left to right. */
export function createMonsterSheet(
  def: MonsterDefinition,
  weapon: WeaponDefinition,
): HTMLCanvasElement {
  const painter = new PixelPainter(MONSTER_FRAME_WIDTH * MONSTER_FRAME_COUNT, MONSTER_FRAME_HEIGHT);
  const shades = buildShades(def.palette);
  const render = BUILD_RENDERERS[def.build];

  for (let i = 0; i < MONSTER_FRAME_COUNT; i += 1) {
    const framePose = MONSTER_POSES[i] ?? POSE_DEFAULT;
    painter.save(i * MONSTER_FRAME_WIDTH, 0);

    // Contact shadow first so it sits under everything.
    painter.setAlpha(0.28);
    painter.ellipse(MONSTER_CENTER_X, MONSTER_GROUND_Y + 2, 18, 4, 0x000000);
    painter.setAlpha(1);

    render(painter, def, framePose, shades);
    drawWeapon(painter, weapon, framePose);
    painter.restore();

    // Outline per frame, so contours never bleed between neighbours.
    painter.outlineRegion(
      i * MONSTER_FRAME_WIDTH,
      0,
      MONSTER_FRAME_WIDTH,
      MONSTER_FRAME_HEIGHT,
      shades.outline,
    );
  }

  return painter.canvas;
}

// ===========================================================================
// Trainer rendering
// ===========================================================================

/**
 * Trainers are drawn small and slightly desaturated: they stand at the back of
 * the arena and must never compete with the fighters for attention, but they
 * have to be legible enough that the player reads them as *themselves*.
 */
export function createTrainerSheet(def: TrainerDefinition): HTMLCanvasElement {
  const painter = new PixelPainter(TRAINER_FRAME_WIDTH * TRAINER_FRAME_COUNT, TRAINER_FRAME_HEIGHT);
  const { skin, hair, outfit, trim, visor } = def.palette;
  const cx = TRAINER_FRAME_WIDTH / 2;
  const groundY = 68;

  // idle0, idle1 (breathing), focus (arm raised to visor), cheer (both arms up)
  const frames = [
    { bob: 0, armY: 6, armX: 9, cheer: false },
    { bob: -1, armY: 5, armX: 9, cheer: false },
    { bob: -1, armY: -6, armX: 6, cheer: false },
    { bob: -3, armY: -14, armX: 11, cheer: true },
  ];

  frames.forEach((f, i) => {
    painter.save(i * TRAINER_FRAME_WIDTH, 0);

    painter.setAlpha(0.25);
    painter.ellipse(cx, groundY + 2, 11, 3, 0x000000);
    painter.setAlpha(1);

    const hipY = groundY - 18 + f.bob;

    // Legs.
    painter.rect(cx - 6, hipY, 5, 18, darken(outfit, 0.7));
    painter.rect(cx + 1, hipY, 5, 18, darken(outfit, 0.8));
    painter.rect(cx - 7, groundY - 2, 7, 3, 0x2a2320);
    painter.rect(cx, groundY - 2, 7, 3, 0x2a2320);

    // Torso with a trim stripe.
    painter.blob(cx - 8, hipY - 20, 16, 22, outfit);
    painter.rect(cx - 8, hipY - 8, 16, 3, trim);
    painter.rect(cx - 8, hipY - 20, 5, 22, lighten(outfit, 1.18));

    // Arms.
    painter.line(cx - 8, hipY - 16, cx - f.armX, hipY - 16 + f.armY, skin, 3);
    painter.line(cx + 8, hipY - 16, cx + f.armX, hipY - 16 - (f.cheer ? 14 : -f.armY), skin, 3);

    // Head, hair, and the visor that explains the whole premise.
    const headY = hipY - 28;
    painter.ellipse(cx, headY, 7, 8, skin);
    painter.ellipse(cx, headY - 5, 8, 5, hair);
    painter.rect(cx - 8, headY - 8, 16, 4, hair);
    painter.rect(cx - 8, headY - 2, 14, 3, visor);
    painter.pixel(cx + 4, headY - 1, 0xffffff);
    // Emitter node on the temple.
    painter.rect(cx + 5, headY - 3, 3, 5, darken(visor, 0.6));

    painter.restore();
    painter.outlineRegion(
      i * TRAINER_FRAME_WIDTH,
      0,
      TRAINER_FRAME_WIDTH,
      TRAINER_FRAME_HEIGHT,
      0x1a1428,
    );
  });

  return painter.canvas;
}

// ===========================================================================
// Environment
// ===========================================================================

/** Tile indices within the generated tileset, matching the Tiled map's gids. */
export const TILE = {
  EMPTY: 0,
  GRASS_TOP: 1,
  DIRT: 2,
  DIRT_DARK: 3,
  STONE_LEFT: 4,
  STONE_MID: 5,
  STONE_RIGHT: 6,
  WALL: 7,
  WALL_DARK: 8,
  GRASS_TUFT: 9,
  VINE: 10,
} as const;

const TILESET_COLUMNS = 10;

/** One 16x16 tile per column, in the order of {@link TILE}. */
export function createTileset(): HTMLCanvasElement {
  const painter = new PixelPainter(TILE_SIZE * TILESET_COLUMNS, TILE_SIZE);
  const soil = 0x5a4230;
  const soilDark = 0x3d2c1f;
  const grass = 0x4f9e46;
  const grassLight = 0x74c766;
  const stone = 0x6e7590;
  const stoneLight = 0x99a1bd;
  const stoneDark = 0x454b63;

  const at = (index: number): number => (index - 1) * TILE_SIZE;

  // Grass top: soil body with a lit grass crust and a few blades.
  painter.rect(at(TILE.GRASS_TOP), 0, TILE_SIZE, TILE_SIZE, soil);
  painter.rect(at(TILE.GRASS_TOP), 0, TILE_SIZE, 5, grass);
  painter.rect(at(TILE.GRASS_TOP), 0, TILE_SIZE, 2, grassLight);
  painter.speckle(at(TILE.GRASS_TOP), 6, TILE_SIZE, 10, soilDark, 12, 101);

  painter.rect(at(TILE.DIRT), 0, TILE_SIZE, TILE_SIZE, soil);
  painter.speckle(at(TILE.DIRT), 0, TILE_SIZE, TILE_SIZE, soilDark, 16, 202);
  painter.speckle(at(TILE.DIRT), 0, TILE_SIZE, TILE_SIZE, 0x6d5340, 8, 303);

  painter.rect(at(TILE.DIRT_DARK), 0, TILE_SIZE, TILE_SIZE, soilDark);
  painter.speckle(at(TILE.DIRT_DARK), 0, TILE_SIZE, TILE_SIZE, 0x2b1e15, 18, 404);

  // Stone platform: three variants so runs of tiles get proper end caps.
  for (const [index, hasLeft, hasRight] of [
    [TILE.STONE_LEFT, true, false],
    [TILE.STONE_MID, false, false],
    [TILE.STONE_RIGHT, false, true],
  ] as const) {
    const x = at(index);
    painter.rect(x, 0, TILE_SIZE, TILE_SIZE, stone);
    painter.rect(x, 0, TILE_SIZE, 3, stoneLight);
    painter.rect(x, TILE_SIZE - 4, TILE_SIZE, 4, stoneDark);
    painter.speckle(x, 4, TILE_SIZE, 8, stoneDark, 6, 505 + index);
    if (hasLeft) painter.rect(x, 0, 2, TILE_SIZE, stoneDark);
    if (hasRight) painter.rect(x + TILE_SIZE - 2, 0, 2, TILE_SIZE, stoneDark);
  }

  painter.rect(at(TILE.WALL), 0, TILE_SIZE, TILE_SIZE, stoneDark);
  painter.rect(at(TILE.WALL), 0, 3, TILE_SIZE, darken(stoneDark, 1.3));
  painter.speckle(at(TILE.WALL), 0, TILE_SIZE, TILE_SIZE, 0x353a4d, 14, 606);

  painter.rect(at(TILE.WALL_DARK), 0, TILE_SIZE, TILE_SIZE, 0x2a2e3f);
  painter.speckle(at(TILE.WALL_DARK), 0, TILE_SIZE, TILE_SIZE, 0x1d2130, 12, 707);

  // Decorative overlays, drawn on transparent backgrounds.
  painter.line(at(TILE.GRASS_TUFT) + 5, 15, at(TILE.GRASS_TUFT) + 3, 8, grass, 1);
  painter.line(at(TILE.GRASS_TUFT) + 8, 15, at(TILE.GRASS_TUFT) + 8, 6, grassLight, 1);
  painter.line(at(TILE.GRASS_TUFT) + 11, 15, at(TILE.GRASS_TUFT) + 13, 9, grass, 1);

  painter.line(at(TILE.VINE) + 8, 0, at(TILE.VINE) + 6, 15, 0x3f7f38, 2);
  painter.pixel(at(TILE.VINE) + 4, 5, grassLight);
  painter.pixel(at(TILE.VINE) + 10, 9, grassLight);

  return painter.canvas;
}

/** Far background: sky, sun haze, and two mountain ridges. */
export function createBackdrop(): HTMLCanvasElement {
  const painter = new PixelPainter(WORLD_WIDTH, WORLD_HEIGHT);
  const random = createSeededRandom(9001);

  painter.gradientBands(0, 0, WORLD_WIDTH, WORLD_HEIGHT, 0x2a2f5e, 0x8b5a7a, 14);
  painter.gradientBands(
    0,
    WORLD_HEIGHT * 0.55,
    WORLD_WIDTH,
    WORLD_HEIGHT * 0.45,
    0x8b5a7a,
    0xe8926a,
    8,
  );

  // Stars, fading out toward the horizon glow.
  for (let i = 0; i < 140; i += 1) {
    const x = random() * WORLD_WIDTH;
    const y = random() * WORLD_HEIGHT * 0.45;
    painter.setAlpha(0.15 + random() * 0.5);
    painter.pixel(x, y, 0xffffff);
  }
  painter.setAlpha(1);

  painter.setAlpha(0.35);
  painter.ellipse(WORLD_WIDTH * 0.72, WORLD_HEIGHT * 0.42, 150, 90, 0xffc98a);
  painter.setAlpha(0.6);
  painter.ellipse(WORLD_WIDTH * 0.72, WORLD_HEIGHT * 0.42, 62, 62, 0xffe3b0);
  painter.setAlpha(1);

  // Two ridges, the far one lighter, to fake atmospheric depth.
  const ridge = (baseY: number, amplitude: number, color: number, seed: number): void => {
    const noise = createSeededRandom(seed);
    let height = baseY;
    for (let x = 0; x < WORLD_WIDTH; x += 8) {
      height += (noise() - 0.5) * amplitude;
      height = Math.max(baseY - 80, Math.min(baseY + 50, height));
      painter.rect(x, height, 8, WORLD_HEIGHT - height, color);
    }
  };
  ridge(WORLD_HEIGHT * 0.52, 26, 0x4a3f6b, 31);
  ridge(WORLD_HEIGHT * 0.62, 34, 0x332b4d, 47);

  return painter.canvas;
}

/** Near background: tree silhouettes and ground fog, drawn over the backdrop. */
export function createMidground(): HTMLCanvasElement {
  const painter = new PixelPainter(WORLD_WIDTH, WORLD_HEIGHT);
  const random = createSeededRandom(1234);

  for (let i = 0; i < 16; i += 1) {
    const x = 40 + i * 82 + (random() - 0.5) * 40;
    const height = 150 + random() * 130;
    const baseY = WORLD_HEIGHT * 0.78;
    const tone = mixColors(0x1d2438, 0x2c3550, random());

    painter.rect(x - 4, baseY - height * 0.45, 9, height * 0.5, darken(tone, 0.8));
    for (let layer = 0; layer < 3; layer += 1) {
      const layerY = baseY - height * (0.5 + layer * 0.16);
      const radius = 34 - layer * 8;
      painter.ellipse(x, layerY, radius, radius * 0.6, tone);
    }
  }

  painter.setAlpha(0.22);
  painter.gradientBands(
    0,
    WORLD_HEIGHT * 0.7,
    WORLD_WIDTH,
    WORLD_HEIGHT * 0.3,
    0x8fa8c8,
    0x2a3350,
    6,
  );
  painter.setAlpha(1);

  return painter.canvas;
}

/** A 4-point star used for hit sparks. Tinted per element at runtime. */
export function createSpark(): HTMLCanvasElement {
  const painter = new PixelPainter(16, 16);
  painter.rect(7, 0, 2, 16, 0xffffff);
  painter.rect(0, 7, 16, 2, 0xffffff);
  painter.ellipse(8, 8, 4, 4, 0xffffff);
  painter.setAlpha(0.6);
  painter.line(2, 2, 13, 13, 0xffffff, 1);
  painter.line(13, 2, 2, 13, 0xffffff, 1);
  return painter.canvas;
}

/** A soft round puff for landing dust and dash trails. */
export function createDust(): HTMLCanvasElement {
  const painter = new PixelPainter(12, 12);
  painter.setAlpha(0.35);
  painter.ellipse(6, 6, 6, 6, 0xffffff);
  painter.setAlpha(0.7);
  painter.ellipse(6, 6, 4, 4, 0xffffff);
  painter.setAlpha(1);
  painter.ellipse(6, 6, 2, 2, 0xffffff);
  return painter.canvas;
}

/** An ellipse used as a drop shadow beneath airborne fighters. */
export function createShadow(): HTMLCanvasElement {
  const painter = new PixelPainter(40, 12);
  painter.setAlpha(0.4);
  painter.ellipse(20, 6, 19, 5, 0x000000);
  painter.setAlpha(0.6);
  painter.ellipse(20, 6, 13, 3, 0x000000);
  return painter.canvas;
}

// ===========================================================================
// UI portraits
// ===========================================================================

/** Data URLs are generated once per loadout and reused by every card. */
const portraitCache = new Map<string, string>();

/**
 * A single idle frame of a monster as a data URL, for use in React `<img>`
 * tags.
 *
 * The selection screens need the *same* art the arena uses — a card showing a
 * different drawing than the monster you get is exactly the kind of small
 * inconsistency that makes a prototype feel unfinished. Cropping frame 0 out
 * of the real sheet guarantees they can never diverge.
 */
export function getMonsterPortraitUrl(def: MonsterDefinition, weapon: WeaponDefinition): string {
  const cacheKey = `${def.id}:${weapon.id}`;
  const cached = portraitCache.get(cacheKey);
  if (cached) return cached;

  const sheet = createMonsterSheet(def, weapon);
  const frame = new PixelPainter(MONSTER_FRAME_WIDTH, MONSTER_FRAME_HEIGHT);
  const context = frame.canvas.getContext('2d');
  if (context) {
    context.imageSmoothingEnabled = false;
    context.drawImage(
      sheet,
      0,
      0,
      MONSTER_FRAME_WIDTH,
      MONSTER_FRAME_HEIGHT,
      0,
      0,
      MONSTER_FRAME_WIDTH,
      MONSTER_FRAME_HEIGHT,
    );
  }

  const url = frame.canvas.toDataURL('image/png');
  portraitCache.set(cacheKey, url);
  return url;
}

/** A single idle frame of a trainer as a data URL. */
export function getTrainerPortraitUrl(def: TrainerDefinition): string {
  const cacheKey = `trainer:${def.id}`;
  const cached = portraitCache.get(cacheKey);
  if (cached) return cached;

  const sheet = createTrainerSheet(def);
  const frame = new PixelPainter(TRAINER_FRAME_WIDTH, TRAINER_FRAME_HEIGHT);
  const context = frame.canvas.getContext('2d');
  if (context) {
    context.imageSmoothingEnabled = false;
    context.drawImage(
      sheet,
      0,
      0,
      TRAINER_FRAME_WIDTH,
      TRAINER_FRAME_HEIGHT,
      0,
      0,
      TRAINER_FRAME_WIDTH,
      TRAINER_FRAME_HEIGHT,
    );
  }

  const url = frame.canvas.toDataURL('image/png');
  portraitCache.set(cacheKey, url);
  return url;
}

/** Element-tinted spark colour, so combat FX match the move that caused them. */
export function elementSparkColor(elementId: keyof typeof ELEMENTS): number {
  return ELEMENTS[elementId].glow;
}
