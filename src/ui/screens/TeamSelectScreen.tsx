import { useCallback, useState } from 'react';

import { MONSTER_LIST, TEAM_SIZE, WEAPON_LIST } from '@/data';
import { generateOpponentLoadout } from '@/systems/battleFactory';
import { createBattleSnapshot } from '@/systems/battleFactory';
import type { LoadoutEntry, MonsterId, WeaponId } from '@/types';

import { ControlsHint } from '../components/ControlsHint';
import { MonsterCard } from '../components/MonsterCard';
import { useGame } from '../GameContextProvider';

/**
 * Team building: pick three monsters and a weapon for each.
 *
 * Selection order is preserved and shown as a badge, because it is not
 * cosmetic — slot 1 is who you start the fight with, and slots 2 and 3 are
 * what the number keys tag in. Making that visible here saves explaining it
 * during the fight.
 */
export function TeamSelectScreen() {
  const context = useGame();

  const [selection, setSelection] = useState<LoadoutEntry[]>([]);
  const [weapons, setWeapons] = useState<Record<string, WeaponId>>(() =>
    Object.fromEntries(MONSTER_LIST.map((monster) => [monster.id, 'sword'])),
  );

  const toggle = useCallback(
    (monsterId: MonsterId) => {
      setSelection((current) => {
        const existing = current.findIndex((entry) => entry.monsterId === monsterId);
        if (existing >= 0) {
          context.bus.emit('audio:sfx', { cue: 'uiBack' });
          return current.filter((_, index) => index !== existing);
        }
        if (current.length >= TEAM_SIZE) return current;
        context.bus.emit('audio:sfx', { cue: 'uiMove' });
        return [...current, { monsterId, weaponId: weapons[monsterId] ?? 'sword' }];
      });
    },
    [context.bus, weapons],
  );

  const cycleWeapon = useCallback(
    (monsterId: MonsterId) => {
      context.bus.emit('audio:sfx', { cue: 'uiMove' });
      const current = weapons[monsterId] ?? 'sword';
      const index = WEAPON_LIST.findIndex((weapon) => weapon.id === current);
      const next = WEAPON_LIST[(index + 1) % WEAPON_LIST.length]?.id ?? 'sword';

      setWeapons((state) => ({ ...state, [monsterId]: next }));
      // Keep an already-selected entry in sync so the badge and the fight agree.
      setSelection((state) =>
        state.map((entry) =>
          entry.monsterId === monsterId ? { ...entry, weaponId: next } : entry,
        ),
      );
    },
    [context.bus, weapons],
  );

  const randomise = () => {
    context.bus.emit('audio:sfx', { cue: 'uiMove' });
    const shuffledRoster = [...MONSTER_LIST].sort(() => Math.random() - 0.5);
    setSelection(
      shuffledRoster.slice(0, TEAM_SIZE).map((monster) => ({
        monsterId: monster.id,
        weaponId: WEAPON_LIST[Math.floor(Math.random() * WEAPON_LIST.length)]?.id ?? 'sword',
      })),
    );
  };

  /** Lock the team in, generate the bot's, and build the battle state. */
  const startBattle = () => {
    const trainerId = context.store.getState().selectedTrainerId;
    if (!trainerId || selection.length !== TEAM_SIZE) return;

    context.bus.emit('audio:sfx', { cue: 'uiConfirm' });

    const opponentLoadout = generateOpponentLoadout(selection);
    context.store.setPlayerLoadout(selection);
    context.store.setOpponentLoadout(opponentLoadout);
    context.store.setBattle(createBattleSnapshot(trainerId, selection, opponentLoadout));
    context.store.setPhase('battleIntro');
  };

  const back = () => {
    context.bus.emit('audio:sfx', { cue: 'uiBack' });
    context.store.setPhase('trainerSelect');
  };

  const isReady = selection.length === TEAM_SIZE;

  return (
    <div className="scanlines relative flex h-full w-full flex-col gap-4 overflow-y-auto px-6 py-6">
      {/* Right padding leaves room for the always-present OPTIONS button. */}
      <header className="flex flex-wrap items-end justify-between gap-3 pr-28">
        <div>
          <h2 className="text-lg">BUILD YOUR TEAM</h2>
          <p className="mt-1 text-[8px] text-parchment/50">
            Pick {TEAM_SIZE}. The weapon decides the moveset; the monster decides the stats and the
            signature.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-[10px] text-volt">
            {selection.length} / {TEAM_SIZE}
          </span>
          <button type="button" onClick={randomise} className="btn px-3 py-2 text-[8px]">
            RANDOM
          </button>
        </div>
      </header>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {MONSTER_LIST.map((monster) => {
          const orderIndex = selection.findIndex((entry) => entry.monsterId === monster.id);
          return (
            <MonsterCard
              key={monster.id}
              monster={monster}
              weaponId={weapons[monster.id] ?? 'sword'}
              isSelected={orderIndex >= 0}
              {...(orderIndex >= 0 ? { selectionOrder: orderIndex + 1 } : {})}
              onToggle={() => toggle(monster.id)}
              onCycleWeapon={() => cycleWeapon(monster.id)}
            />
          );
        })}
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_auto]">
        <ControlsHint />
        <div className="flex items-end justify-end gap-4">
          <button type="button" onClick={back} className="btn text-[10px]">
            BACK
          </button>
          <button
            type="button"
            onClick={startBattle}
            disabled={!isReady}
            className="btn btn-primary text-[10px]"
          >
            {isReady ? 'FIGHT' : `PICK ${TEAM_SIZE - selection.length} MORE`}
          </button>
        </div>
      </div>
    </div>
  );
}
