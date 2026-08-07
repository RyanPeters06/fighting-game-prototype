import { createContext, useContext, type ReactNode } from 'react';

import type { GameContext } from '@/core/GameContext';

const ReactGameContext = createContext<GameContext | null>(null);

/**
 * Makes the {@link GameContext} available to the React tree.
 *
 * The context value is the *same object* for the lifetime of the app and is
 * never replaced, so this provider can never itself cause a re-render. All
 * reactivity comes from `useGameStore`, which subscribes to the store directly
 * rather than piping state through React context — piping it would re-render
 * every consumer on every change, which is exactly what we are trying to
 * avoid.
 */
export function GameContextProvider({
  context,
  children,
}: {
  context: GameContext;
  children: ReactNode;
}) {
  return <ReactGameContext.Provider value={context}>{children}</ReactGameContext.Provider>;
}

/** Access the game context. Throws outside the provider, which is a bug. */
export function useGame(): GameContext {
  const context = useContext(ReactGameContext);
  if (!context) {
    throw new Error('useGame must be used inside <GameContextProvider>.');
  }
  return context;
}
