import { ELEMENTS, getOpponentTrainerId, MONSTER_LIST, TEAM_SIZE, WEAPON_LIST } from '@/data';
import type {
  BattleSnapshot,
  FighterSnapshot,
  LoadoutEntry,
  MonsterDefinition,
  Side,
  TeamSnapshot,
  TrainerId,
} from '@/types';
import { toFighterInstanceId } from '@/types';
import { getMonster } from '@/data';
import { randomPick, shuffled } from '@/utils/math';

/**
 * Builds the initial battle state.
 *
 * Kept out of `GameScene` on purpose: constructing a match is a pure function
 * of two loadouts, and having it here means the same code path would serve a
 * replay, a rematch, or a future online match without a Phaser scene existing.
 */

/** Stable instance id for a team slot. */
function instanceIdFor(side: Side, slot: number): ReturnType<typeof toFighterInstanceId> {
  return toFighterInstanceId(`${side}-${slot}`);
}

function createFighterSnapshot(side: Side, slot: number, entry: LoadoutEntry): FighterSnapshot {
  const maxHealth = getMonster(entry.monsterId).stats.maxHealth;
  return {
    instanceId: instanceIdFor(side, slot),
    monsterId: entry.monsterId,
    weaponId: entry.weaponId,
    health: maxHealth,
    maxHealth,
    isKO: false,
    signatureCharge: 1,
  };
}

function createTeamSnapshot(
  side: Side,
  trainerId: TrainerId,
  loadout: readonly LoadoutEntry[],
): TeamSnapshot {
  return {
    side,
    trainerId,
    members: loadout.map((entry, slot) => createFighterSnapshot(side, slot, entry)),
    activeIndex: 0,
    swapCooldownMs: 0,
    isSwapping: false,
  };
}

/** Assemble a complete, freshly-started battle. */
export function createBattleSnapshot(
  playerTrainerId: TrainerId,
  playerLoadout: readonly LoadoutEntry[],
  opponentLoadout: readonly LoadoutEntry[],
): BattleSnapshot {
  return {
    player: createTeamSnapshot('player', playerTrainerId, playerLoadout),
    opponent: createTeamSnapshot(
      'opponent',
      getOpponentTrainerId(playerTrainerId),
      opponentLoadout,
    ),
    winner: null,
    comboCount: 0,
    bestCombo: 0,
    isPaused: false,
    elapsedMs: 0,
  };
}

/**
 * Pick the bot's team.
 *
 * Chooses three distinct species so the opponent never feels like a copy of
 * itself, and biases one pick toward a monster that is *strong against*
 * something the player brought — enough that the type triangle is noticeable
 * without the bot feeling like it read your team sheet.
 */
export function generateOpponentLoadout(playerLoadout: readonly LoadoutEntry[]): LoadoutEntry[] {
  const playerElements = playerLoadout.map((entry) => getMonster(entry.monsterId).element);

  // One pick is drawn from species whose element beats something the player
  // brought; the rest are random. Exactly one counter is the sweet spot — the
  // matchup is noticeable, but the bot doesn't feel like it cheated.
  const counters = MONSTER_LIST.filter((monster) =>
    playerElements.some((element) => ELEMENTS[monster.element].strongAgainst.includes(element)),
  );

  const picked: MonsterDefinition[] = [];
  const counterPick = randomPick(counters);
  if (counterPick) picked.push(counterPick);

  for (const monster of shuffled(MONSTER_LIST)) {
    if (picked.length >= TEAM_SIZE) break;
    if (picked.some((existing) => existing.id === monster.id)) continue;
    picked.push(monster);
  }

  return picked.slice(0, TEAM_SIZE).map((monster) => ({
    monsterId: monster.id,
    weaponId: randomPick(WEAPON_LIST)?.id ?? 'sword',
  }));
}
