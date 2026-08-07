import type {
  BattleSnapshot,
  DialogueLine,
  FighterSnapshot,
  GamePhase,
  GameState,
  ItemStack,
  LoadoutEntry,
  MonsterId,
  QuestSnapshot,
  SettingsState,
  Side,
  TeamSnapshot,
  TrainerId,
} from '@/types';

/** Called with the new state whenever a notification flushes. */
export type StoreListener = (state: GameState) => void;

/** Default options. Also the shape `SaveSystem` migrates old saves toward. */
export const DEFAULT_SETTINGS: SettingsState = {
  masterVolume: 0.7,
  sfxVolume: 0.8,
  musicVolume: 0.45,
  screenShake: true,
  showHitboxes: false,
  showDamageNumbers: true,
};

const INITIAL_STATE: GameState = {
  phase: 'boot',
  selectedTrainerId: null,
  playerLoadout: [],
  opponentLoadout: [],
  battle: null,
  settings: DEFAULT_SETTINGS,
  dialogue: null,
  quests: [],
  inventory: [],
  collection: [],
  matchesWon: 0,
  matchesPlayed: 0,
};

/**
 * The single source of truth for gameplay state, with **no dependency on
 * Phaser or React**.
 *
 * Two design rules make this work:
 *
 * 1. *State is replaced, never mutated.* Every mutation produces new objects
 *    for the slices that changed and reuses the identical object for the ones
 *    that didn't. That makes `Object.is` a correct and extremely cheap change
 *    check, which is how the React layer avoids re-rendering the world when
 *    one health bar ticks.
 *
 * 2. *Notifications are coalesced to one per animation frame.* Combat can
 *    write to the store many times in a single tick (damage, hitstun, combo
 *    counter, cooldowns). Listeners should see the settled result once, not
 *    every intermediate step. `flush()` exists for tests and for the rare
 *    caller that needs synchronous delivery.
 */
export class GameStore {
  private state: GameState = INITIAL_STATE;
  private readonly listeners = new Set<StoreListener>();
  private pendingFrame: number | null = null;

  // -- Reads ---------------------------------------------------------------

  /** The current snapshot. Safe to hold; it is never mutated in place. */
  getState = (): GameState => this.state;

  /** Subscribe to settled state changes. Returns an unsubscribe function. */
  subscribe = (listener: StoreListener): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  // -- Core write ----------------------------------------------------------

  /**
   * Apply a partial update. The updater receives the current state and returns
   * only the slices that changed; if nothing actually changed by reference, no
   * notification is scheduled.
   */
  update(updater: (state: GameState) => Partial<GameState>): void {
    const patch = updater(this.state);
    let changed = false;

    for (const key of Object.keys(patch) as (keyof GameState)[]) {
      if (!Object.is(this.state[key], patch[key])) {
        changed = true;
        break;
      }
    }
    if (!changed) return;

    this.state = { ...this.state, ...patch };
    this.scheduleNotify();
  }

  /** Deliver any pending notification immediately. */
  flush(): void {
    if (this.pendingFrame !== null) {
      cancelAnimationFrame(this.pendingFrame);
      this.pendingFrame = null;
    }
    this.notify();
  }

  /** Drops all listeners and resets to the initial state. */
  reset(): void {
    this.state = INITIAL_STATE;
    this.flush();
  }

  private scheduleNotify(): void {
    if (this.pendingFrame !== null) return;
    this.pendingFrame = requestAnimationFrame(() => {
      this.pendingFrame = null;
      this.notify();
    });
  }

  private notify(): void {
    const snapshot = this.state;
    for (const listener of [...this.listeners]) {
      try {
        listener(snapshot);
      } catch (error) {
        console.error('[GameStore] listener threw:', error);
      }
    }
  }

  // -- Actions -------------------------------------------------------------
  // Named intents rather than raw setters. Every write to the store goes
  // through one of these, which keeps the set of legal transitions greppable.

  setPhase(phase: GamePhase): void {
    this.update(() => ({ phase }));
  }

  selectTrainer(trainerId: TrainerId): void {
    this.update(() => ({ selectedTrainerId: trainerId }));
  }

  setPlayerLoadout(loadout: readonly LoadoutEntry[]): void {
    this.update(() => ({ playerLoadout: loadout }));
  }

  setOpponentLoadout(loadout: readonly LoadoutEntry[]): void {
    this.update(() => ({ opponentLoadout: loadout }));
  }

  setBattle(battle: BattleSnapshot | null): void {
    this.update(() => ({ battle }));
  }

  /** Replace one side's team slice, preserving the other side's identity. */
  updateTeam(side: Side, mutate: (team: TeamSnapshot) => TeamSnapshot): void {
    this.update((state) => {
      if (!state.battle) return {};
      const current = state.battle[side];
      const next = mutate(current);
      if (Object.is(current, next)) return {};
      return { battle: { ...state.battle, [side]: next } };
    });
  }

  /**
   * Replace one fighter's snapshot. This is the hot path during combat, so it
   * short-circuits hard when nothing changed.
   */
  updateFighter(
    side: Side,
    instanceIndex: number,
    mutate: (fighter: FighterSnapshot) => FighterSnapshot,
  ): void {
    this.updateTeam(side, (team) => {
      const current = team.members[instanceIndex];
      if (!current) return team;
      const next = mutate(current);
      if (Object.is(current, next)) return team;

      const members = [...team.members];
      members[instanceIndex] = next;
      return { ...team, members };
    });
  }

  setBattleField<K extends keyof BattleSnapshot>(key: K, value: BattleSnapshot[K]): void {
    this.update((state) => {
      if (!state.battle || Object.is(state.battle[key], value)) return {};
      return { battle: { ...state.battle, [key]: value } };
    });
  }

  updateSettings(patch: Partial<SettingsState>): void {
    this.update((state) => ({ settings: { ...state.settings, ...patch } }));
  }

  setDialogue(dialogue: DialogueLine | null): void {
    this.update(() => ({ dialogue }));
  }

  setQuests(quests: readonly QuestSnapshot[]): void {
    this.update(() => ({ quests }));
  }

  setInventory(inventory: readonly ItemStack[]): void {
    this.update(() => ({ inventory }));
  }

  /** Records a defeated species into the collection, ignoring duplicates. */
  addToCollection(monsterId: MonsterId): void {
    this.update((state) =>
      state.collection.includes(monsterId)
        ? {}
        : { collection: [...state.collection, monsterId] },
    );
  }

  recordMatchResult(didWin: boolean): void {
    this.update((state) => ({
      matchesPlayed: state.matchesPlayed + 1,
      matchesWon: state.matchesWon + (didWin ? 1 : 0),
    }));
  }

  /** Restores persisted fields from a save payload without clobbering the rest. */
  hydrate(patch: Partial<GameState>): void {
    this.update(() => patch);
    this.flush();
  }
}
