import type { EventBus } from '@/core/EventBus';
import type { GameContext, System } from '@/core/GameContext';
import { ServiceKey } from '@/core/GameContext';
import { DEFAULT_SETTINGS, type GameStore } from '@/core/GameStore';
import type { ItemStack, MonsterId, SettingsState, TrainerId } from '@/types';

export const SAVE_SERVICE = new ServiceKey<SaveSystem>('SaveSystem');

/** Bump when the payload shape changes; `migrate` handles the upgrade. */
const SAVE_VERSION = 1;
const SAVE_SLOT = 'default';
const STORAGE_PREFIX = 'monster-brawler';

/**
 * Persistence backend.
 *
 * The whole point of this interface is that it is *async and key-value*, which
 * is the intersection of what IndexedDB, localStorage, and an HTTP API can all
 * provide. A cloud save is a fourth implementation of this and nothing above
 * it changes.
 */
export interface StorageAdapter {
  readonly name: string;
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  remove(key: string): Promise<void>;
  /** Whether this adapter can run in the current environment. */
  isAvailable(): boolean;
}

/** Primary adapter: IndexedDB, via a single object store. */
export class IndexedDbAdapter implements StorageAdapter {
  readonly name = 'IndexedDB';
  private static readonly DB_NAME = `${STORAGE_PREFIX}-db`;
  private static readonly STORE_NAME = 'saves';
  private database: IDBDatabase | null = null;

  isAvailable(): boolean {
    return typeof indexedDB !== 'undefined';
  }

  async get(key: string): Promise<string | null> {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(IndexedDbAdapter.STORE_NAME, 'readonly');
      const request = transaction.objectStore(IndexedDbAdapter.STORE_NAME).get(key);
      request.onsuccess = () => resolve((request.result as string | undefined) ?? null);
      request.onerror = () => reject(request.error ?? new Error('IndexedDB read failed'));
    });
  }

  async set(key: string, value: string): Promise<void> {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(IndexedDbAdapter.STORE_NAME, 'readwrite');
      transaction.objectStore(IndexedDbAdapter.STORE_NAME).put(value, key);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error('IndexedDB write failed'));
    });
  }

  async remove(key: string): Promise<void> {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(IndexedDbAdapter.STORE_NAME, 'readwrite');
      transaction.objectStore(IndexedDbAdapter.STORE_NAME).delete(key);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error('IndexedDB delete failed'));
    });
  }

  private open(): Promise<IDBDatabase> {
    if (this.database) return Promise.resolve(this.database);
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(IndexedDbAdapter.DB_NAME, 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(IndexedDbAdapter.STORE_NAME)) {
          db.createObjectStore(IndexedDbAdapter.STORE_NAME);
        }
      };
      request.onsuccess = () => {
        this.database = request.result;
        resolve(request.result);
      };
      request.onerror = () => reject(request.error ?? new Error('IndexedDB open failed'));
    });
  }
}

/** Fallback adapter for private-browsing modes where IndexedDB is blocked. */
export class LocalStorageAdapter implements StorageAdapter {
  readonly name = 'localStorage';

  isAvailable(): boolean {
    try {
      const probe = `${STORAGE_PREFIX}-probe`;
      localStorage.setItem(probe, '1');
      localStorage.removeItem(probe);
      return true;
    } catch {
      return false;
    }
  }

  get(key: string): Promise<string | null> {
    return Promise.resolve(localStorage.getItem(`${STORAGE_PREFIX}:${key}`));
  }

  set(key: string, value: string): Promise<void> {
    localStorage.setItem(`${STORAGE_PREFIX}:${key}`, value);
    return Promise.resolve();
  }

  remove(key: string): Promise<void> {
    localStorage.removeItem(`${STORAGE_PREFIX}:${key}`);
    return Promise.resolve();
  }
}

/** Last-resort adapter so the game still runs with all storage denied. */
export class MemoryAdapter implements StorageAdapter {
  readonly name = 'memory';
  private readonly map = new Map<string, string>();

  isAvailable(): boolean {
    return true;
  }

  get(key: string): Promise<string | null> {
    return Promise.resolve(this.map.get(key) ?? null);
  }

  set(key: string, value: string): Promise<void> {
    this.map.set(key, value);
    return Promise.resolve();
  }

  remove(key: string): Promise<void> {
    this.map.delete(key);
    return Promise.resolve();
  }
}

/** The serialised save payload. Only genuinely persistent fields belong here. */
export interface SavePayload {
  readonly version: number;
  readonly savedAt: string;
  readonly settings: SettingsState;
  readonly selectedTrainerId: TrainerId | null;
  readonly collection: readonly MonsterId[];
  readonly inventory: readonly ItemStack[];
  readonly matchesWon: number;
  readonly matchesPlayed: number;
}

/**
 * Reads and writes the persistent slice of {@link GameState}.
 *
 * Explicitly *not* a snapshot of the whole store: an in-progress battle is
 * intentionally not saved, because restoring one would mean serialising
 * velocities and frame counters, and a mid-fight resume is not a feature this
 * game wants. What survives a reload is what the player accumulated —
 * settings, collection, record — which is exactly the set that a cloud
 * backend would also want.
 */
export class SaveSystem implements System {
  readonly id = 'SaveSystem';

  private store!: GameStore;
  private bus!: EventBus;
  private adapter: StorageAdapter = new MemoryAdapter();
  private writeTimer: number | null = null;

  init(context: GameContext): void {
    this.store = context.store;
    this.bus = context.bus;
    this.adapter = SaveSystem.selectAdapter();

    // Persist on any change to a persistent field, debounced so a rapid
    // settings slider doesn't hammer IndexedDB.
    this.store.subscribe(() => this.scheduleWrite());
  }

  destroy(): void {
    if (this.writeTimer !== null) clearTimeout(this.writeTimer);
  }

  /** Pick the best backend available in this browser. */
  private static selectAdapter(): StorageAdapter {
    for (const candidate of [new IndexedDbAdapter(), new LocalStorageAdapter()]) {
      if (candidate.isAvailable()) return candidate;
    }
    console.warn('[SaveSystem] no persistent storage available; progress will not be kept.');
    return new MemoryAdapter();
  }

  /** Which backend is in use. Surfaced in the settings menu. */
  get backendName(): string {
    return this.adapter.name;
  }

  /** Load and apply the save, if one exists. Safe to call before the UI mounts. */
  async load(): Promise<void> {
    try {
      const raw = await this.adapter.get(SAVE_SLOT);
      if (!raw) return;

      const parsed = JSON.parse(raw) as Partial<SavePayload>;
      const payload = migrate(parsed);

      this.store.hydrate({
        settings: payload.settings,
        selectedTrainerId: payload.selectedTrainerId,
        collection: payload.collection,
        inventory: payload.inventory,
        matchesWon: payload.matchesWon,
        matchesPlayed: payload.matchesPlayed,
      });
      this.bus.emit('save:loaded', { slot: SAVE_SLOT });
    } catch (error) {
      // A corrupt save must never stop the game from starting.
      console.error('[SaveSystem] failed to load; starting fresh.', error);
    }
  }

  /** Write immediately, bypassing the debounce. */
  async save(): Promise<void> {
    const state = this.store.getState();
    const payload: SavePayload = {
      version: SAVE_VERSION,
      savedAt: new Date().toISOString(),
      settings: state.settings,
      selectedTrainerId: state.selectedTrainerId,
      collection: state.collection,
      inventory: state.inventory,
      matchesWon: state.matchesWon,
      matchesPlayed: state.matchesPlayed,
    };

    try {
      await this.adapter.set(SAVE_SLOT, JSON.stringify(payload));
      this.bus.emit('save:written', { slot: SAVE_SLOT });
    } catch (error) {
      console.error('[SaveSystem] write failed.', error);
    }
  }

  /** Delete the save and reset the persistent fields to defaults. */
  async clear(): Promise<void> {
    await this.adapter.remove(SAVE_SLOT);
    this.store.hydrate({
      settings: DEFAULT_SETTINGS,
      collection: [],
      inventory: [],
      matchesWon: 0,
      matchesPlayed: 0,
    });
  }

  private scheduleWrite(): void {
    if (this.writeTimer !== null) clearTimeout(this.writeTimer);
    this.writeTimer = window.setTimeout(() => {
      this.writeTimer = null;
      void this.save();
    }, 400);
  }
}

/**
 * Bring an older payload up to the current version.
 *
 * Written as a fill-in-the-gaps merge rather than a chain of version steps
 * because the payload is small and flat. When it stops being either, this
 * becomes a switch on `version`.
 */
function migrate(raw: Partial<SavePayload>): SavePayload {
  return {
    version: SAVE_VERSION,
    savedAt: raw.savedAt ?? new Date().toISOString(),
    settings: { ...DEFAULT_SETTINGS, ...(raw.settings ?? {}) },
    selectedTrainerId: raw.selectedTrainerId ?? null,
    collection: raw.collection ?? [],
    inventory: raw.inventory ?? [],
    matchesWon: raw.matchesWon ?? 0,
    matchesPlayed: raw.matchesPlayed ?? 0,
  };
}
