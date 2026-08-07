import { memo } from 'react';

import { ELEMENTS } from '@/data';
import type { ElementId } from '@/types';
import { clamp01, hexToCss } from '@/utils/math';

interface HealthBarProps {
  readonly health: number;
  readonly maxHealth: number;
  readonly element: ElementId;
  /** Mirrors the fill and label for the right-hand side of the screen. */
  readonly align?: 'left' | 'right';
  readonly compact?: boolean;
}

/**
 * A chunky segmented health bar.
 *
 * Memoised on its props because it is the most frequently updated component in
 * the app: with the store's slice selectors, a hit re-renders this and nothing
 * else. The delayed "chip" layer behind the fill is a fighting-game convention
 * that makes the size of a hit legible after the fact — you can see how much
 * that combo actually took.
 */
export const HealthBar = memo(function HealthBar({
  health,
  maxHealth,
  element,
  align = 'left',
  compact = false,
}: HealthBarProps) {
  const fraction = clamp01(maxHealth > 0 ? health / maxHealth : 0);
  const color = ELEMENTS[element].color;
  const glow = ELEMENTS[element].glow;

  // Turn red as the fighter approaches a KO, since that is when knockback
  // scaling makes them genuinely fragile.
  const isCritical = fraction <= 0.25;
  const fillColor = isCritical ? '#ff3b3b' : hexToCss(color);

  return (
    <div className={compact ? 'w-full' : 'w-full'}>
      <div
        className={`relative h-${compact ? '3' : '5'} overflow-hidden border-2 border-ink bg-ink/80`}
        style={{ height: compact ? 12 : 22 }}
      >
        {/* Chip layer: lags behind the real value to show recent damage. */}
        <div
          className="absolute inset-y-0 bg-white/25 transition-[width] duration-500 ease-out"
          style={{
            width: `${fraction * 100}%`,
            [align === 'left' ? 'left' : 'right']: 0,
          }}
        />
        <div
          className={`absolute inset-y-0 transition-[width] duration-150 ease-out ${
            isCritical ? 'animate-pulse-soft' : ''
          }`}
          style={{
            width: `${fraction * 100}%`,
            background: `linear-gradient(180deg, ${hexToCss(glow)} 0%, ${fillColor} 45%, ${fillColor} 100%)`,
            [align === 'left' ? 'left' : 'right']: 0,
          }}
        />
        {/* Quarter markers, so relative health is readable at a glance. */}
        {[0.25, 0.5, 0.75].map((mark) => (
          <div
            key={mark}
            className="absolute inset-y-0 w-px bg-ink/70"
            style={{ left: `${mark * 100}%` }}
          />
        ))}
      </div>

      {!compact && (
        <div
          className={`mt-1 flex text-[10px] text-parchment/70 ${
            align === 'right' ? 'justify-end' : 'justify-start'
          }`}
        >
          <span>
            {Math.ceil(health)} / {maxHealth}
          </span>
        </div>
      )}
    </div>
  );
});
