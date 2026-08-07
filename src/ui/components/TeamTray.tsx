import { memo } from 'react';

import { ELEMENTS, getMonster, getWeapon } from '@/data';
import type { Side, TeamSnapshot } from '@/types';
import { clamp01, hexToCss } from '@/utils/math';
import { getMonsterPortraitUrl } from '@/utils/spriteFactory';

import { HealthBar } from './HealthBar';

interface TeamTrayProps {
  readonly team: TeamSnapshot;
  readonly side: Side;
  /** Only the player's tray is clickable. */
  readonly onSwap?: (index: number) => void;
}

/**
 * The three-monster roster strip.
 *
 * Doubles as the tag-in control for the player: each slot is a button bound to
 * the matching number key, and the cooldown is drawn as a sweep across the
 * whole tray so "can I switch right now" is answerable without reading a
 * number. KO'd slots are struck through and disabled, which is also the fastest
 * way for the player to see how the match is actually going.
 */
export const TeamTray = memo(function TeamTray({ team, side, onSwap }: TeamTrayProps) {
  const isPlayer = side === 'player';
  const cooldownFraction = clamp01(team.swapCooldownMs / 4500);
  const canSwap = team.swapCooldownMs <= 0 && !team.isSwapping;

  return (
    <div className={`flex flex-col gap-1 ${isPlayer ? 'items-start' : 'items-end'}`}>
      <div className={`flex gap-1 ${isPlayer ? '' : 'flex-row-reverse'}`}>
        {team.members.map((member, index) => {
          const monster = getMonster(member.monsterId);
          const weapon = getWeapon(member.weaponId);
          const element = ELEMENTS[monster.element];
          const isActive = index === team.activeIndex;
          const isSelectable = isPlayer && canSwap && !member.isKO && !isActive;

          const content = (
            <>
              <div
                className="relative h-14 w-14 overflow-hidden border-2"
                style={{
                  borderColor: isActive ? hexToCss(element.color) : '#3a4470',
                  background: `radial-gradient(circle at 50% 85%, ${hexToCss(element.color)}30, #0b0d1a 70%)`,
                }}
              >
                <img
                  src={getMonsterPortraitUrl(monster, weapon)}
                  alt={monster.name}
                  className="absolute left-1/2 top-1 h-[52px] w-[58px] -translate-x-1/2"
                  style={{
                    imageRendering: 'pixelated',
                    filter: member.isKO ? 'grayscale(1) brightness(0.45)' : undefined,
                  }}
                />
                {member.isKO && (
                  <div className="absolute inset-0 flex items-center justify-center bg-ink/60 text-[8px] text-ember">
                    KO
                  </div>
                )}
                {isActive && !member.isKO && (
                  <div
                    className="absolute inset-x-0 bottom-0 h-1"
                    style={{ backgroundColor: hexToCss(element.color) }}
                  />
                )}
              </div>

              <div className="mt-0.5 h-1.5 w-14">
                <HealthBar
                  health={member.health}
                  maxHealth={member.maxHealth}
                  element={monster.element}
                  compact
                />
              </div>

              {isPlayer && (
                <div className="mt-0.5 text-center text-[7px] text-parchment/40">{index + 1}</div>
              )}
            </>
          );

          return isPlayer ? (
            <button
              key={member.instanceId}
              type="button"
              disabled={!isSelectable}
              onClick={() => onSwap?.(index)}
              title={
                member.isKO
                  ? `${monster.name} is knocked out`
                  : isActive
                    ? `${monster.name} is deployed`
                    : `Tag in ${monster.name} (press ${index + 1})`
              }
              className={`ui-interactive flex flex-col transition-transform duration-100 ${
                isSelectable ? 'hover:-translate-y-1' : 'cursor-default'
              } disabled:cursor-not-allowed`}
            >
              {content}
            </button>
          ) : (
            <div key={member.instanceId} className="flex flex-col">
              {content}
            </div>
          );
        })}
      </div>

      {isPlayer && (
        <div className="h-1 w-[176px] bg-ink/70">
          <div
            className="h-full transition-[width] duration-100"
            style={{
              width: `${(1 - cooldownFraction) * 100}%`,
              backgroundColor: canSwap ? '#ffd23f' : '#3a4470',
            }}
          />
        </div>
      )}
    </div>
  );
});
