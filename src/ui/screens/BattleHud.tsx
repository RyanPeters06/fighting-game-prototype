import { memo, useCallback } from 'react';

import { ELEMENTS, getMonster, getTrainer } from '@/data';
import { TEAM_SERVICE } from '@/systems/TeamSystem';
import type { Side, TeamSnapshot } from '@/types';
import { hexToCss } from '@/utils/math';

import { ControlsHint } from '../components/ControlsHint';
import { HealthBar } from '../components/HealthBar';
import { TeamTray } from '../components/TeamTray';
import { useGame } from '../GameContextProvider';
import { useGameStore } from '../hooks/useGameStore';

/**
 * One side's nameplate: trainer, active monster, health, signature meter.
 *
 * Split into its own memoised component so a hit on the left side cannot
 * re-render the right side's DOM.
 */
const SideNameplate = memo(function SideNameplate({
  team,
  side,
}: {
  team: TeamSnapshot;
  side: Side;
}) {
  const active = team.members[team.activeIndex];
  if (!active) return null;

  const monster = getMonster(active.monsterId);
  const trainer = getTrainer(team.trainerId);
  const element = ELEMENTS[monster.element];
  const isPlayer = side === 'player';

  return (
    <div className={`flex w-[340px] flex-col gap-1 ${isPlayer ? 'items-start' : 'items-end'}`}>
      <div className={`flex items-baseline gap-2 ${isPlayer ? '' : 'flex-row-reverse'}`}>
        <span className="text-[11px]">{monster.name}</span>
        <span
          className="px-1 py-0.5 text-[6px] uppercase"
          style={{ backgroundColor: hexToCss(element.color), color: '#0b0d1a' }}
        >
          {element.name}
        </span>
        <span className="text-[7px] text-parchment/40">{trainer.name}</span>
      </div>

      <HealthBar
        health={active.health}
        maxHealth={active.maxHealth}
        element={monster.element}
        align={isPlayer ? 'left' : 'right'}
      />

      {/* Signature meter — the one resource the player actively manages. */}
      <div className="h-1.5 w-full bg-ink/70">
        <div
          className="h-full transition-[width] duration-100"
          style={{
            width: `${active.signatureCharge * 100}%`,
            backgroundColor: active.signatureCharge >= 1 ? '#ffd23f' : '#5a6390',
            marginLeft: isPlayer ? 0 : 'auto',
          }}
        />
      </div>
      <span
        className={`text-[6px] ${active.signatureCharge >= 1 ? 'text-volt' : 'text-parchment/35'}`}
      >
        {active.signatureCharge >= 1 ? `SIG READY — ${monster.signature.name} [K]` : 'SIG CHARGING'}
      </span>
    </div>
  );
});

/** The combo counter. Only mounts while a combo is actually running. */
const ComboCounter = memo(function ComboCounter({ hits }: { hits: number }) {
  if (hits < 2) return null;
  return (
    <div className="animate-fade-in absolute left-1/2 top-32 -translate-x-1/2 text-center">
      <div className="text-3xl text-volt drop-shadow-[0_3px_0_rgba(0,0,0,0.8)]">{hits}</div>
      <div className="text-[8px] uppercase tracking-widest text-volt/70">hit combo</div>
    </div>
  );
});

/**
 * The in-fight HUD.
 *
 * Every piece of this reads a narrow slice of the store, so the whole HUD
 * re-renders only when something it actually displays changes — not once per
 * animation frame. The Phaser loop is entirely unaffected by any of it.
 */
export function BattleHud() {
  const context = useGame();

  const playerTeam = useGameStore((state) => state.battle?.player ?? null);
  const opponentTeam = useGameStore((state) => state.battle?.opponent ?? null);
  const comboCount = useGameStore((state) => state.battle?.comboCount ?? 0);

  const requestSwap = useCallback(
    (index: number) => {
      context.require(TEAM_SERVICE).requestSwap('player', index);
    },
    [context],
  );

  if (!playerTeam || !opponentTeam) return null;

  return (
    <div className="relative h-full w-full">
      <div className="flex items-start justify-between px-6 pt-5">
        <SideNameplate team={playerTeam} side="player" />
        <SideNameplate team={opponentTeam} side="opponent" />
      </div>

      <ComboCounter hits={comboCount} />

      <div className="absolute inset-x-0 bottom-4 flex items-end justify-between px-6">
        <TeamTray team={playerTeam} side="player" onSwap={requestSwap} />
        <div className="hidden max-w-md pb-1 sm:block">
          <ControlsHint compact />
        </div>
        <TeamTray team={opponentTeam} side="opponent" />
      </div>
    </div>
  );
}
