import { writeFileSync, mkdirSync } from 'node:fs';

const W = 80;
const H = 45;
const T = 16;

const TILE = {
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
};

const terrain = new Array(W * H).fill(0);
const decor = new Array(W * H).fill(0);
const idx = (c, r) => r * W + c;

// --- Floor: grass crust over dirt, darkening with depth -------------------
const FLOOR_ROW = 40;
for (let c = 0; c < W; c++) {
  terrain[idx(c, FLOOR_ROW)] = TILE.GRASS_TOP;
  terrain[idx(c, FLOOR_ROW + 1)] = TILE.DIRT;
  terrain[idx(c, FLOOR_ROW + 2)] = TILE.DIRT;
  terrain[idx(c, FLOOR_ROW + 3)] = TILE.DIRT_DARK;
  terrain[idx(c, FLOOR_ROW + 4)] = TILE.DIRT_DARK;
}

// --- Side walls: rock columns that visually justify the arena bounds ------
for (let r = 28; r < H; r++) {
  for (let c = 0; c < 3; c++) terrain[idx(c, r)] = c === 2 ? TILE.WALL : TILE.WALL_DARK;
  for (let c = W - 3; c < W; c++) terrain[idx(c, r)] = c === W - 3 ? TILE.WALL : TILE.WALL_DARK;
}

// --- Platforms -----------------------------------------------------------
function platform(row, fromCol, toCol) {
  for (let c = fromCol; c <= toCol; c++) {
    terrain[idx(c, row)] =
      c === fromCol ? TILE.STONE_LEFT : c === toCol ? TILE.STONE_RIGHT : TILE.STONE_MID;
  }
}
platform(31, 10, 24); // left
platform(31, 55, 69); // right
platform(22, 32, 47); // centre

// --- Decor ---------------------------------------------------------------
const tuftCols = [6, 9, 17, 23, 30, 36, 44, 51, 58, 63, 70, 74];
for (const c of tuftCols) decor[idx(c, FLOOR_ROW - 1)] = TILE.GRASS_TUFT;

const vineSpots = [
  [12, 32], [21, 32], [58, 32], [66, 32], [35, 23], [44, 23],
];
for (const [c, r] of vineSpots) decor[idx(c, r)] = TILE.VINE;

// --- Object layers -------------------------------------------------------
let objectId = 1;
const nextId = () => objectId++;

const collisionObjects = [
  { name: 'floor', x: 0, y: FLOOR_ROW * T, width: W * T, height: (H - FLOOR_ROW) * T },
  { name: 'wall-left', x: -32, y: -64, width: 80, height: H * T + 64 },
  { name: 'wall-right', x: (W - 3) * T, y: -64, width: 80, height: H * T + 64 },
  // Ceiling keeps fighters on screen; the camera never scrolls in this arena.
  { name: 'ceiling', x: 0, y: -64, width: W * T, height: 64 },
].map((o) => ({
  id: nextId(),
  name: o.name,
  type: 'solid',
  x: o.x,
  y: o.y,
  width: o.width,
  height: o.height,
  rotation: 0,
  visible: true,
  properties: [{ name: 'oneWay', type: 'bool', value: false }],
}));

const platformObjects = [
  { name: 'platform-left', col: 10, endCol: 24, row: 31 },
  { name: 'platform-right', col: 55, endCol: 69, row: 31 },
  { name: 'platform-centre', col: 32, endCol: 47, row: 22 },
].map((p) => ({
  id: nextId(),
  name: p.name,
  type: 'platform',
  x: p.col * T,
  y: p.row * T,
  width: (p.endCol - p.col + 1) * T,
  height: T,
  rotation: 0,
  visible: true,
  properties: [{ name: 'oneWay', type: 'bool', value: true }],
}));

const spawnObjects = [
  { name: 'player-spawn', x: 300, y: 630 },
  { name: 'opponent-spawn', x: 980, y: 630 },
  { name: 'player-trainer', x: 130, y: FLOOR_ROW * T },
  { name: 'opponent-trainer', x: 1150, y: FLOOR_ROW * T },
].map((s) => ({
  id: nextId(),
  name: s.name,
  type: 'spawn',
  point: true,
  x: s.x,
  y: s.y,
  width: 0,
  height: 0,
  rotation: 0,
  visible: true,
  properties: [],
}));

const map = {
  compressionlevel: -1,
  width: W,
  height: H,
  tilewidth: T,
  tileheight: T,
  infinite: false,
  orientation: 'orthogonal',
  renderorder: 'right-down',
  type: 'map',
  version: '1.10',
  tiledversion: '1.10.2',
  nextlayerid: 6,
  nextobjectid: objectId,
  properties: [
    { name: 'displayName', type: 'string', value: 'Sunfall Grove' },
    { name: 'backdropKey', type: 'string', value: 'backdrop:grove' },
    { name: 'midgroundKey', type: 'string', value: 'midground:grove' },
  ],
  tilesets: [
    {
      firstgid: 1,
      name: 'grove',
      image: '../tilesets/grove.png',
      imagewidth: 160,
      imageheight: 16,
      tilewidth: T,
      tileheight: T,
      tilecount: 10,
      columns: 10,
      margin: 0,
      spacing: 0,
    },
  ],
  layers: [
    {
      id: 1,
      name: 'terrain',
      type: 'tilelayer',
      x: 0,
      y: 0,
      width: W,
      height: H,
      opacity: 1,
      visible: true,
      data: terrain,
    },
    {
      id: 2,
      name: 'decor',
      type: 'tilelayer',
      x: 0,
      y: 0,
      width: W,
      height: H,
      opacity: 1,
      visible: true,
      data: decor,
    },
    {
      id: 3,
      name: 'collision',
      type: 'objectgroup',
      draworder: 'topdown',
      opacity: 1,
      visible: true,
      x: 0,
      y: 0,
      objects: [...collisionObjects, ...platformObjects],
    },
    {
      id: 4,
      name: 'spawns',
      type: 'objectgroup',
      draworder: 'topdown',
      opacity: 1,
      visible: true,
      x: 0,
      y: 0,
      objects: spawnObjects,
    },
  ],
};

const outDir = process.argv[2];
mkdirSync(outDir, { recursive: true });
writeFileSync(`${outDir}/arena_grove.json`, JSON.stringify(map, null, 1) + '\n');
console.log('wrote arena_grove.json', W, 'x', H, 'objects:', objectId - 1);
