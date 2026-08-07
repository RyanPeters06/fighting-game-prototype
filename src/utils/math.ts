import type { Rect } from '@/types';

/** Clamp `value` into the inclusive range [`min`, `max`]. */
export function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

/** Clamp into [0, 1]. */
export function clamp01(value: number): number {
  return clamp(value, 0, 1);
}

/** Linear interpolation. `t` is not clamped. */
export function lerp(from: number, to: number, t: number): number {
  return from + (to - from) * t;
}

/**
 * Move `current` toward `target` by at most `maxDelta`.
 *
 * Preferred over `lerp` for physics because it is frame-rate independent when
 * `maxDelta` is scaled by delta time, and it actually *reaches* the target
 * instead of asymptotically approaching it.
 */
export function approach(current: number, target: number, maxDelta: number): number {
  if (current < target) return Math.min(current + maxDelta, target);
  if (current > target) return Math.max(current - maxDelta, target);
  return target;
}

/** Standard AABB overlap test. Touching edges do not count as overlapping. */
export function rectsOverlap(a: Rect, b: Rect): boolean {
  return (
    a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y
  );
}

/** Centre point of a rect. */
export function rectCenter(rect: Rect): { x: number; y: number } {
  return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
}

/** Random float in [min, max). */
export function randomRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

/** Random integer in [min, max] inclusive. */
export function randomInt(min: number, max: number): number {
  return Math.floor(randomRange(min, max + 1));
}

/** Pick a random element. Returns `undefined` only for an empty input. */
export function randomPick<T>(items: readonly T[]): T | undefined {
  return items[Math.floor(Math.random() * items.length)];
}

/**
 * Fisher-Yates shuffle returning a new array. Used to build the bot's team so
 * every match is a different matchup.
 */
export function shuffled<T>(items: readonly T[]): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const a = result[i];
    const b = result[j];
    // `noUncheckedIndexedAccess` — both are provably defined for i,j in range.
    if (a !== undefined && b !== undefined) {
      result[i] = b;
      result[j] = a;
    }
  }
  return result;
}

/** Convert a 0xRRGGBB integer into a `#rrggbb` CSS string. */
export function hexToCss(color: number): string {
  return `#${color.toString(16).padStart(6, '0')}`;
}

/**
 * Scale a 0xRRGGBB colour's brightness by `factor`, clamping each channel.
 * Used by the pixel-art generator to derive shading ramps from one base colour.
 */
export function shadeColor(color: number, factor: number): number {
  const r = clamp(Math.round(((color >> 16) & 0xff) * factor), 0, 255);
  const g = clamp(Math.round(((color >> 8) & 0xff) * factor), 0, 255);
  const b = clamp(Math.round((color & 0xff) * factor), 0, 255);
  return (r << 16) | (g << 8) | b;
}
