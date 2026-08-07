import type { GameContext, System } from '@/core/GameContext';
import { ServiceKey } from '@/core/GameContext';
import type { Rect, Side, Vec2 } from '@/types';

export const WORLD_SERVICE = new ServiceKey<WorldSystem>('WorldSystem');

// ---------------------------------------------------------------------------
// Tiled JSON — only the fields we actually consume.
// ---------------------------------------------------------------------------

interface TiledProperty {
  readonly name: string;
  readonly type: string;
  readonly value: string | number | boolean;
}

interface TiledObject {
  readonly id: number;
  readonly name: string;
  readonly type?: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly point?: boolean;
  readonly properties?: readonly TiledProperty[];
}

interface TiledLayer {
  readonly id: number;
  readonly name: string;
  readonly type: 'tilelayer' | 'objectgroup';
  readonly width?: number;
  readonly height?: number;
  readonly data?: readonly number[];
  readonly objects?: readonly TiledObject[];
}

/** The subset of a Tiled map export this game reads. */
export interface TiledMap {
  readonly width: number;
  readonly height: number;
  readonly tilewidth: number;
  readonly tileheight: number;
  readonly layers: readonly TiledLayer[];
  readonly properties?: readonly TiledProperty[];
}

// ---------------------------------------------------------------------------
// Parsed, renderer-agnostic arena description.
// ---------------------------------------------------------------------------

/** A solid or one-way collider from the map's `collision` object layer. */
export interface ArenaCollider {
  readonly name: string;
  readonly rect: Rect;
  /**
   * One-way colliders only stop a fighter moving downward, and are ignored
   * entirely while the fighter is dropping through. This is what makes the
   * platforms feel like Brawlhalla platforms rather than walls.
   */
  readonly oneWay: boolean;
}

/** A named point from the map's `spawns` object layer. */
export interface ArenaSpawn extends Vec2 {
  readonly name: string;
}

/** A tile layer's raw indices, for the scene to build a Phaser tilemap from. */
export interface ArenaTileLayer {
  readonly name: string;
  readonly width: number;
  readonly height: number;
  readonly data: readonly number[];
}

/** Everything about an arena, with no Phaser types anywhere in it. */
export interface ArenaLayout {
  readonly key: string;
  readonly displayName: string;
  readonly widthPx: number;
  readonly heightPx: number;
  readonly tileWidth: number;
  readonly tileHeight: number;
  readonly backdropKey: string;
  readonly midgroundKey: string;
  readonly tileLayers: readonly ArenaTileLayer[];
  readonly colliders: readonly ArenaCollider[];
  readonly spawns: Readonly<Record<string, ArenaSpawn>>;
  /** Y coordinate of the main floor surface, used for shadows and respawns. */
  readonly groundY: number;
}

/**
 * Parses Tiled maps into {@link ArenaLayout} and answers spatial queries.
 *
 * Deliberately produces *plain data* rather than Phaser objects. The scene is
 * what turns an `ArenaLayout` into a tilemap and static bodies; this system
 * only knows about rectangles and named points. The payoff is that adding
 * `arena_ruins.json` is a data drop with no code change, and that arena layout
 * can be reasoned about (or validated in a test) without a running renderer.
 */
export class WorldSystem implements System {
  readonly id = 'WorldSystem';

  private layout: ArenaLayout | null = null;

  init(_context: GameContext): void {
    // No wiring needed — this system is queried, not ticked.
  }

  /** Parse a Tiled export. Throws with a useful message on a malformed map. */
  loadArena(key: string, map: TiledMap): ArenaLayout {
    const properties = readProperties(map.properties);

    const tileLayers: ArenaTileLayer[] = [];
    const colliders: ArenaCollider[] = [];
    const spawns: Record<string, ArenaSpawn> = {};

    for (const layer of map.layers) {
      if (layer.type === 'tilelayer') {
        if (!layer.data || layer.width === undefined || layer.height === undefined) {
          throw new Error(`[WorldSystem] tile layer "${layer.name}" in "${key}" has no data.`);
        }
        tileLayers.push({
          name: layer.name,
          width: layer.width,
          height: layer.height,
          data: layer.data,
        });
        continue;
      }

      for (const object of layer.objects ?? []) {
        if (object.point) {
          spawns[object.name] = { name: object.name, x: object.x, y: object.y };
          continue;
        }
        const props = readProperties(object.properties);
        colliders.push({
          name: object.name,
          oneWay: props.oneWay === true,
          rect: { x: object.x, y: object.y, width: object.width, height: object.height },
        });
      }
    }

    const floor = colliders.find((collider) => collider.name === 'floor');

    this.layout = {
      key,
      displayName: typeof properties.displayName === 'string' ? properties.displayName : key,
      widthPx: map.width * map.tilewidth,
      heightPx: map.height * map.tileheight,
      tileWidth: map.tilewidth,
      tileHeight: map.tileheight,
      backdropKey: typeof properties.backdropKey === 'string' ? properties.backdropKey : '',
      midgroundKey: typeof properties.midgroundKey === 'string' ? properties.midgroundKey : '',
      tileLayers,
      colliders,
      spawns,
      groundY: floor ? floor.rect.y : map.height * map.tileheight,
    };

    return this.layout;
  }

  /** The arena currently loaded. Throws if queried before `loadArena`. */
  getLayout(): ArenaLayout {
    if (!this.layout) throw new Error('[WorldSystem] no arena loaded.');
    return this.layout;
  }

  /** True once an arena has been parsed. */
  get hasArena(): boolean {
    return this.layout !== null;
  }

  /** A named spawn point, or the arena centre if the map omits it. */
  getSpawn(name: string): Vec2 {
    const layout = this.getLayout();
    const spawn = layout.spawns[name];
    if (spawn) return { x: spawn.x, y: spawn.y };
    console.warn(`[WorldSystem] map "${layout.key}" has no spawn "${name}"; using centre.`);
    return { x: layout.widthPx / 2, y: layout.groundY };
  }

  /** Where a side's fighters enter the arena. */
  getFighterSpawn(side: Side): Vec2 {
    return this.getSpawn(side === 'player' ? 'player-spawn' : 'opponent-spawn');
  }

  /** Where a side's trainer stands. */
  getTrainerSpawn(side: Side): Vec2 {
    return this.getSpawn(side === 'player' ? 'player-trainer' : 'opponent-trainer');
  }

  /** Y coordinate of the floor surface. */
  get groundY(): number {
    return this.getLayout().groundY;
  }

  destroy(): void {
    this.layout = null;
  }
}

/** Flatten a Tiled property array into a plain record. */
function readProperties(
  properties: readonly TiledProperty[] | undefined,
): Record<string, string | number | boolean> {
  const result: Record<string, string | number | boolean> = {};
  for (const property of properties ?? []) {
    result[property.name] = property.value;
  }
  return result;
}
