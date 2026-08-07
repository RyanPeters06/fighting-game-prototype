import { memo } from 'react';

import { ELEMENTS, getMonster, getWeapon } from '@/data';
import type { MonsterDefinition, WeaponId } from '@/types';
import { hexToCss } from '@/utils/math';
import { getMonsterPortraitUrl } from '@/utils/spriteFactory';

interface MonsterCardProps {
  readonly monster: MonsterDefinition;
  readonly weaponId: WeaponId;
  readonly isSelected: boolean;
  /** Position in the team, 1-based. Shown as a badge when selected. */
  readonly selectionOrder?: number;
  readonly onToggle: () => void;
  readonly onCycleWeapon: () => void;
}

/** A single stat as a labelled bar, so the roster spread is readable at a glance. */
function StatBar({ label, value, max }: { label: string; value: number; max: number }) {
  const fraction = Math.max(0, Math.min(1, value / max));
  return (
    <div className="flex items-center gap-2">
      <span className="w-10 shrink-0 text-[7px] uppercase text-parchment/50">{label}</span>
      <div className="h-1.5 flex-1 bg-ink/70">
        <div className="h-full bg-parchment/70" style={{ width: `${fraction * 100}%` }} />
      </div>
    </div>
  );
}

/**
 * A selectable monster in the team-select grid.
 *
 * Shows the real in-game sprite (not a separate illustration), the element,
 * the equipped weapon, and the four stats that actually differentiate the
 * roster. Clicking the card toggles selection; clicking the weapon chip cycles
 * the weapon without disturbing selection — those are two different decisions
 * and conflating them into one click target made the screen feel fiddly.
 */
export const MonsterCard = memo(function MonsterCard({
  monster,
  weaponId,
  isSelected,
  selectionOrder,
  onToggle,
  onCycleWeapon,
}: MonsterCardProps) {
  const element = ELEMENTS[monster.element];
  const weapon = getWeapon(weaponId);
  const portrait = getMonsterPortraitUrl(getMonster(monster.id), weapon);

  return (
    <div
      className={`panel ui-interactive relative flex flex-col gap-3 p-3 transition-transform duration-100 ${
        isSelected ? 'scale-[1.02] border-volt' : 'hover:border-parchment/60'
      }`}
      style={isSelected ? { boxShadow: `0 0 0 3px ${hexToCss(element.color)}` } : undefined}
    >
      {selectionOrder !== undefined && (
        <div className="absolute -left-2 -top-2 z-10 flex h-7 w-7 items-center justify-center border-2 border-ink bg-volt text-[10px] text-ink">
          {selectionOrder}
        </div>
      )}

      <button
        type="button"
        onClick={onToggle}
        aria-pressed={isSelected}
        aria-label={`${isSelected ? 'Remove' : 'Add'} ${monster.name}`}
        className="ui-interactive flex flex-col items-center gap-2 focus-visible:outline-none"
      >
        <div
          className="flex h-24 w-full items-end justify-center border-2 border-ink/60"
          style={{
            background: `radial-gradient(circle at 50% 90%, ${hexToCss(element.color)}33, #0b0d1a 72%)`,
          }}
        >
          <img
            src={portrait}
            alt=""
            className="h-[72px] w-[80px]"
            style={{ imageRendering: 'pixelated' }}
          />
        </div>

        <div className="flex w-full items-center justify-between">
          <span className="text-[11px]">{monster.name}</span>
          <span
            className="px-1.5 py-0.5 text-[7px] uppercase"
            style={{ backgroundColor: hexToCss(element.color), color: '#0b0d1a' }}
          >
            {element.name}
          </span>
        </div>
      </button>

      <p className="min-h-[44px] text-[8px] leading-relaxed text-parchment/60">
        {monster.description}
      </p>

      <div className="flex flex-col gap-1">
        <StatBar label="HP" value={monster.stats.maxHealth} max={150} />
        <StatBar label="PWR" value={monster.stats.power} max={1.3} />
        <StatBar label="SPD" value={monster.stats.speed} max={1.3} />
        <StatBar label="WGT" value={monster.stats.weight} max={1.5} />
        <StatBar label="AIR" value={monster.stats.airJumps} max={3} />
      </div>

      <button
        type="button"
        onClick={onCycleWeapon}
        className="ui-interactive flex items-center justify-between border-2 border-edge bg-ink/60 px-2 py-2 text-[8px] hover:border-volt"
        title="Change weapon — this replaces the monster's entire light-attack moveset"
      >
        <span className="text-parchment/50">WEAPON</span>
        <span style={{ color: hexToCss(weapon.tint) }}>{weapon.name} &gt;</span>
      </button>
    </div>
  );
});
