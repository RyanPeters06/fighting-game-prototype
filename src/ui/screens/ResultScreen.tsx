import { ELEMENTS, getMonster, getTrainer } from '@/data';
import { generateOpponentLoadout, createBattleSnapshot } from '@/systems/battleFactory';
import type { TeamSnapshot } from '@/types';
import { hexToCss } from '@/utils/math';
import { getMonsterPortraitUrl } from '@/utils/spriteFactory';

import { useGame } from '../GameContextProvider';
import { useGameStore } from '../hooks/useGameStore';
import { getWeapon } from '@/data';

/** A per-monster survival readout, so the result says *how* it went. */
function TeamSummary({ team, label }: { team: TeamSnapshot; label: string }) {
  return (
    <div className="flex flex-col items-center gap-2">
      <span className="text-[8px] uppercase tracking-widest text-parchment/40">{label}</span>
      <div className="flex gap-2">
        {team.members.map((member) => {
          const monster = getMonster(member.monsterId);
          const element = ELEMENTS[monster.element];
          const healthFraction = member.maxHealth > 0 ? member.health / member.maxHealth : 0;

          return (
            <div key={member.instanceId} className="flex w-16 flex-col items-center gap-1">
              <div
                className="h-14 w-14 overflow-hidden border-2"
                style={{
                  borderColor: member.isKO ? '#3a4470' : hexToCss(element.color),
                  background: '#0b0d1a',
                }}
              >
                <img
                  src={getMonsterPortraitUrl(monster, getWeapon(member.weaponId))}
                  alt={monster.name}
                  className="h-[52px] w-[58px] translate-x-[-2px]"
                  style={{
                    imageRendering: 'pixelated',
                    filter: member.isKO ? 'grayscale(1) brightness(0.4)' : undefined,
                  }}
                />
              </div>
              <span className="text-[6px] text-parchment/50">{monster.name}</span>
              <span className={`text-[6px] ${member.isKO ? 'text-ember' : 'text-leaf'}`}>
                {member.isKO ? 'KO' : `${Math.round(healthFraction * 100)}%`}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Post-match results, with a rematch that keeps the player's team but rolls a
 * fresh opponent.
 *
 * Rematch deliberately does not return to team select: the fastest possible
 * loop back into a fight is what makes a combat prototype testable, and the
 * new opponent composition keeps it from being the identical match twice.
 */
export function ResultScreen() {
  const context = useGame();
  const battle = useGameStore((state) => state.battle);
  const quests = useGameStore((state) => state.quests);

  if (!battle) return null;

  const didWin = battle.winner === 'player';
  const trainer = getTrainer(battle.player.trainerId);
  const seconds = Math.floor(battle.elapsedMs / 1000);

  const rematch = () => {
    context.bus.emit('audio:sfx', { cue: 'uiConfirm' });
    const playerLoadout = context.store.getState().playerLoadout;
    const opponentLoadout = generateOpponentLoadout(playerLoadout);
    context.store.setOpponentLoadout(opponentLoadout);
    context.store.setBattle(
      createBattleSnapshot(battle.player.trainerId, playerLoadout, opponentLoadout),
    );
    context.store.setPhase('battleIntro');
  };

  const changeTeam = () => {
    context.bus.emit('audio:sfx', { cue: 'uiBack' });
    context.store.setBattle(null);
    context.store.setPhase('teamSelect');
  };

  const toTitle = () => {
    context.bus.emit('audio:sfx', { cue: 'uiBack' });
    context.store.setBattle(null);
    context.store.setPhase('title');
  };

  return (
    <div className="scanlines relative flex h-full w-full flex-col items-center justify-center gap-7 overflow-y-auto px-6 py-8">
      <header className="animate-slide-up text-center">
        <h2 className={`text-4xl ${didWin ? 'text-volt' : 'text-ember'}`}>
          {didWin ? 'VICTORY' : 'DEFEAT'}
        </h2>
        <p className="mt-3 max-w-lg text-[9px] italic leading-relaxed text-parchment/60">
          &ldquo;{didWin ? trainer.barks.victory : trainer.barks.defeat}&rdquo;
        </p>
      </header>

      <div className="flex flex-wrap items-start justify-center gap-10">
        <TeamSummary team={battle.player} label="Your team" />
        <TeamSummary team={battle.opponent} label="Opponent" />
      </div>

      <div className="flex gap-8 text-[8px] text-parchment/50">
        <span>
          TIME <span className="text-parchment/80">{seconds}s</span>
        </span>
        <span>
          BEST COMBO <span className="text-parchment/80">{battle.comboCount}</span>
        </span>
      </div>

      {quests.length > 0 && (
        <div className="panel w-full max-w-md p-4">
          <h3 className="mb-3 text-[9px] uppercase tracking-widest text-volt">Objectives</h3>
          <ul className="flex flex-col gap-2">
            {quests.map((quest) => (
              <li key={quest.id} className="flex items-center justify-between gap-3">
                <span
                  className={`text-[8px] ${quest.isComplete ? 'text-leaf' : 'text-parchment/50'}`}
                >
                  {quest.isComplete ? '[x]' : '[ ]'} {quest.title}
                </span>
                <span className="text-[7px] text-parchment/35">
                  {quest.progress}/{quest.goal}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="flex flex-wrap justify-center gap-4">
        <button type="button" onClick={rematch} className="btn btn-primary text-[10px]">
          REMATCH
        </button>
        <button type="button" onClick={changeTeam} className="btn text-[10px]">
          CHANGE TEAM
        </button>
        <button type="button" onClick={toTitle} className="btn text-[10px]">
          TITLE
        </button>
      </div>
    </div>
  );
}
