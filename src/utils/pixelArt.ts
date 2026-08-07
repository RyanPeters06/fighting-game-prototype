import { clamp, hexToCss, shadeColor } from './math';

/**
 * Minimal pixel-art drawing primitives.
 *
 * Everything the game renders is generated at boot by this module rather than
 * loaded from PNGs. That is a deliberate trade: the prototype ships with zero
 * binary assets and zero licensing questions, and the *shape* of the pipeline
 * is identical to a real one — recipes produce canvases, canvases are
 * registered as textures with named frames, and gameplay only ever refers to
 * texture keys and animation names. Swapping in hand-drawn art later means
 * replacing `spriteFactory.ts`, and nothing else.
 *
 * All coordinates are in *texture pixels*, 1:1 with canvas pixels. The canvas
 * is never scaled here; Phaser scales it at draw time with smoothing off.
 */
export class PixelPainter {
  readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;

  constructor(width: number, height: number) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = width;
    this.canvas.height = height;

    const context = this.canvas.getContext('2d', { willReadFrequently: false });
    if (!context) throw new Error('[PixelPainter] 2D canvas context unavailable.');
    this.ctx = context;
    this.ctx.imageSmoothingEnabled = false;
  }

  get width(): number {
    return this.canvas.width;
  }

  get height(): number {
    return this.canvas.height;
  }

  /** Set the origin for all subsequent draws until the matching `restore`. */
  save(offsetX = 0, offsetY = 0): void {
    this.ctx.save();
    this.ctx.translate(Math.round(offsetX), Math.round(offsetY));
  }

  restore(): void {
    this.ctx.restore();
  }

  /** Global alpha for subsequent draws. */
  setAlpha(alpha: number): void {
    this.ctx.globalAlpha = clamp(alpha, 0, 1);
  }

  rect(x: number, y: number, width: number, height: number, color: number): void {
    this.ctx.fillStyle = hexToCss(color);
    this.ctx.fillRect(Math.round(x), Math.round(y), Math.round(width), Math.round(height));
  }

  pixel(x: number, y: number, color: number): void {
    this.rect(x, y, 1, 1, color);
  }

  /**
   * A filled ellipse rasterised to whole pixels. Drawing scanline-by-scanline
   * rather than using `ctx.arc` keeps edges hard, which is what makes the
   * result read as pixel art instead of a smooth vector blob.
   */
  ellipse(cx: number, cy: number, rx: number, ry: number, color: number): void {
    if (rx <= 0 || ry <= 0) return;
    this.ctx.fillStyle = hexToCss(color);
    const top = Math.ceil(cy - ry);
    const bottom = Math.floor(cy + ry);
    for (let y = top; y <= bottom; y += 1) {
      const dy = (y + 0.5 - cy) / ry;
      const inner = 1 - dy * dy;
      if (inner <= 0) continue;
      const halfWidth = rx * Math.sqrt(inner);
      const left = Math.round(cx - halfWidth);
      const right = Math.round(cx + halfWidth);
      this.ctx.fillRect(left, y, Math.max(1, right - left), 1);
    }
  }

  /** A rectangle with the corner pixels removed — reads as a rounded blob. */
  blob(x: number, y: number, width: number, height: number, color: number): void {
    this.rect(x + 1, y, width - 2, height, color);
    this.rect(x, y + 1, width, height - 2, color);
  }

  /** A 1px-thick line, Bresenham. Used for limbs, weapons and tile detail. */
  line(x0: number, y0: number, x1: number, y1: number, color: number, thickness = 1): void {
    let x = Math.round(x0);
    let y = Math.round(y0);
    const endX = Math.round(x1);
    const endY = Math.round(y1);
    const dx = Math.abs(endX - x);
    const dy = -Math.abs(endY - y);
    const stepX = x < endX ? 1 : -1;
    const stepY = y < endY ? 1 : -1;
    let error = dx + dy;

    for (;;) {
      this.rect(x, y, thickness, thickness, color);
      if (x === endX && y === endY) break;
      const doubled = 2 * error;
      if (doubled >= dy) {
        error += dy;
        x += stepX;
      }
      if (doubled <= dx) {
        error += dx;
        y += stepY;
      }
    }
  }

  /** A vertical two-stop gradient, dithered into `bands` flat colour bands. */
  gradientBands(
    x: number,
    y: number,
    width: number,
    height: number,
    topColor: number,
    bottomColor: number,
    bands: number,
  ): void {
    const bandHeight = height / bands;
    for (let i = 0; i < bands; i += 1) {
      const t = bands === 1 ? 0 : i / (bands - 1);
      this.rect(
        x,
        y + i * bandHeight,
        width,
        Math.ceil(bandHeight),
        mixColors(topColor, bottomColor, t),
      );
    }
  }

  /**
   * Scatter `count` single pixels inside a rect using a seeded RNG, so the
   * same texture is produced on every run. Deterministic art matters more than
   * it sounds: screenshots and visual diffs stay stable.
   */
  speckle(
    x: number,
    y: number,
    width: number,
    height: number,
    color: number,
    count: number,
    seed: number,
  ): void {
    const random = createSeededRandom(seed);
    for (let i = 0; i < count; i += 1) {
      this.pixel(x + Math.floor(random() * width), y + Math.floor(random() * height), color);
    }
  }

  /** Read the pixel data back, for post-processing passes like outlining. */
  private getImageData(): ImageData {
    return this.ctx.getImageData(0, 0, this.width, this.height);
  }

  private putImageData(data: ImageData): void {
    this.ctx.putImageData(data, 0, 0);
  }

  /**
   * Add a 1px outline around every opaque cluster within `[x, y, w, h]`.
   *
   * A dark contour is what separates a pixel-art character from the
   * background at small sizes, and doing it as a post-pass means each body
   * part doesn't have to be drawn with its own border.
   */
  outlineRegion(x: number, y: number, width: number, height: number, color: number): void {
    const image = this.getImageData();
    const { data } = image;
    const stride = this.width * 4;
    const r = (color >> 16) & 0xff;
    const g = (color >> 8) & 0xff;
    const b = color & 0xff;

    const isOpaque = (px: number, py: number): boolean => {
      if (px < 0 || py < 0 || px >= this.width || py >= this.height) return false;
      return (data[py * stride + px * 4 + 3] ?? 0) > 8;
    };

    const targets: number[] = [];
    const maxX = Math.min(this.width, x + width);
    const maxY = Math.min(this.height, y + height);
    for (let py = Math.max(0, y); py < maxY; py += 1) {
      for (let px = Math.max(0, x); px < maxX; px += 1) {
        if (isOpaque(px, py)) continue;
        if (
          isOpaque(px - 1, py) ||
          isOpaque(px + 1, py) ||
          isOpaque(px, py - 1) ||
          isOpaque(px, py + 1)
        ) {
          targets.push(py * stride + px * 4);
        }
      }
    }

    for (const index of targets) {
      data[index] = r;
      data[index + 1] = g;
      data[index + 2] = b;
      data[index + 3] = 255;
    }
    this.putImageData(image);
  }
}

/** Blend two 0xRRGGBB colours. `t` of 0 returns `a`, 1 returns `b`. */
export function mixColors(a: number, b: number, t: number): number {
  const amount = clamp(t, 0, 1);
  const ar = (a >> 16) & 0xff;
  const ag = (a >> 8) & 0xff;
  const ab = a & 0xff;
  const br = (b >> 16) & 0xff;
  const bg = (b >> 8) & 0xff;
  const bb = b & 0xff;
  const r = Math.round(ar + (br - ar) * amount);
  const g = Math.round(ag + (bg - ag) * amount);
  const bl = Math.round(ab + (bb - ab) * amount);
  return (r << 16) | (g << 8) | bl;
}

/** Convenience wrappers used constantly by the sprite recipes. */
export const lighten = (color: number, amount = 1.25): number => shadeColor(color, amount);
export const darken = (color: number, amount = 0.65): number => shadeColor(color, amount);

/**
 * Mulberry32 — a tiny, fast, well-distributed seeded PRNG.
 *
 * Used instead of `Math.random` anywhere the output ends up in a texture, so
 * generated art is byte-identical across reloads.
 */
export function createSeededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
