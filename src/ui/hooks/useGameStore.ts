import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react';

import type { EventBus, GameEventHandler, GameEventName } from '@/core/EventBus';
import type { GameState } from '@/types';

import { useGame } from '../GameContextProvider';

/**
 * Subscribe to a *slice* of game state.
 *
 * This is the single most important piece of the UI's performance story. The
 * store notifies once per animation frame during a fight, but a component only
 * re-renders when the value its selector returns actually changes. A health
 * bar reading `battle.player.members[0].health` re-renders when that number
 * moves and at no other time — not when the opponent takes damage, not when
 * the combo counter ticks.
 *
 * The cached snapshot exists because `useSyncExternalStore` requires
 * `getSnapshot` to return a referentially stable value between renders when
 * nothing changed; a selector that builds an object would otherwise loop
 * forever. Pass an `isEqual` comparator when a selector must return a new
 * object each call.
 */
export function useGameStore<T>(
  selector: (state: GameState) => T,
  isEqual: (a: T, b: T) => boolean = Object.is,
): T {
  const context = useGame();

  const selectorRef = useRef(selector);
  const isEqualRef = useRef(isEqual);
  selectorRef.current = selector;
  isEqualRef.current = isEqual;

  const cache = useRef<{ state: GameState; value: T } | null>(null);

  const getSnapshot = useCallback((): T => {
    const state = context.store.getState();
    const cached = cache.current;

    if (cached?.state === state) return cached.value;

    const nextValue = selectorRef.current(state);
    // Reuse the previous value when it compares equal so React sees no change.
    if (cached && isEqualRef.current(cached.value, nextValue)) {
      cache.current = { state, value: cached.value };
      return cached.value;
    }

    cache.current = { state, value: nextValue };
    return nextValue;
  }, [context.store]);

  return useSyncExternalStore(context.store.subscribe, getSnapshot, getSnapshot);
}

/** Shallow array equality, for selectors that map over a list. */
export function shallowArrayEqual<T>(a: readonly T[], b: readonly T[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((value, index) => Object.is(value, b[index]));
}

/**
 * Subscribe to a bus event for the lifetime of a component.
 *
 * The handler is held in a ref so a component can use an inline arrow function
 * without resubscribing on every render.
 */
export function useEventBus<K extends GameEventName>(
  eventName: K,
  handler: GameEventHandler<K>,
): void {
  const context = useGame();
  const handlerRef = useRef(handler);
  handlerRef.current = handler;

  useEffect(() => {
    const bus: EventBus = context.bus;
    return bus.on(eventName, (payload) => handlerRef.current(payload));
  }, [context.bus, eventName]);
}
