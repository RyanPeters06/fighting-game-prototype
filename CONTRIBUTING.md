# Contributing

Conventions for keeping this codebase consistent. Read
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) first — most of these rules follow from it.

## Setup

```bash
npm install
```

```bash
npm run dev
```

## Before you commit

```bash
npm run typecheck && npm run lint && npm run build
```

All three must be clean. `npm run format` applies Prettier.

## The rules that matter

These aren't style preferences — breaking them undoes the architecture.

1. **Systems never import a Scene.** If a system needs something from the world, it goes
   through `GameContext`, the `EventBus`, or a plain-data structure like `ArenaLayout`.

2. **Systems never import each other to call a method.** Emit an event
   (`core/EventBus.ts`) for notifications, or use `context.require(SERVICE_KEY)` for
   commands that need a return value.

3. **Scenes decide nothing.** They create sprites, wire colliders, and draw feedback.
   Rules live in systems.

4. **React never reads state through context.** Always `useGameStore(selector)` with the
   narrowest possible selector. A selector returning the whole state re-renders on every
   frame of combat.

5. **Never write to the store every frame.** It allocates a new slice and wakes every
   listener. High-frequency, low-importance values get published at a reduced rate — see
   `CLOCK_SYNC_INTERVAL_FRAMES` in `BattleDirector`.

6. **Gameplay logic goes in the fixed step, presentation in `update()`.** Anything that
   affects the outcome of a fight must run in `BattleDirector.step()`. Anything cosmetic
   (shadows, particles, camera) can run per rendered frame and is safe to drop.

7. **Content is data.** Adding a monster, weapon, map or item should not require editing
   a system. If it does, that's a design problem worth fixing — see
   [docs/ADDING_CONTENT.md](docs/ADDING_CONTENT.md).

## Naming

| Thing                | Convention                          | Example                          |
| -------------------- | ----------------------------------- | -------------------------------- |
| Files (classes)      | PascalCase                          | `CombatSystem.ts`                |
| Files (modules/data) | camelCase                           | `spriteFactory.ts`, `weapons.ts` |
| React components     | PascalCase                          | `HealthBar.tsx`                  |
| Types & interfaces   | PascalCase, no `I` prefix           | `MoveDefinition`                 |
| Constants            | SCREAMING_SNAKE                     | `JUMP_BUFFER_FRAMES`             |
| Service keys         | SCREAMING_SNAKE, `_SERVICE` suffix  | `AUDIO_SERVICE`                  |
| Events               | `domain:kebab-case`                 | `combat:move-started`            |
| Move ids             | `weapon.moveName` / `sig.monsterId` | `sword.neutral1`                 |

Booleans read as assertions: `isDeployed`, `hasArena`, `canSwap`.

Anything measured in frames ends in `Frames`. Anything in milliseconds ends in `Ms`. This
matters — the codebase mixes both deliberately and untagged numbers are a real bug source.

## Comments

Comment **why**, not what. The code says what it does; the comment should say what a
reader couldn't work out — the tradeoff, the constraint, the bug it prevents.

Every exported class and every non-obvious system gets a doc comment explaining its role
and the reasoning behind its design. Frame-data numbers get comments when the value is a
balance decision rather than an arbitrary choice.

## TypeScript

Strict mode is fully on, including `noUncheckedIndexedAccess` and
`exactOptionalPropertyTypes`. Consequences you'll hit:

- Array access is `T | undefined`. Use `?? fallback` or a guard; don't reach for `!`.
- Conditional optional props need spreading:
  `{...(value !== undefined ? { prop: value } : {})}`.

`any` is an error. Use `unknown` and narrow.

## Commits

Conventional-commit prefixes: `feat:`, `fix:`, `refactor:`, `docs:`, `chore:`, `perf:`,
with an optional scope — `feat(combat):`.

The body should say **why**, and note any behaviour a player would notice. If you found a
bug by playing, say how you found it — that's the most useful line in the message.

Update [docs/PROGRESS.md](docs/PROGRESS.md) in the same commit as work that changes the
project's state. It's the primary handoff document and stale is worse than absent.

## Tuning combat

Turn on **Options → Show hitboxes**, then edit `src/data/weapons.ts` or
`src/systems/physics.ts`. See [docs/COMBAT.md](docs/COMBAT.md) for what every constant
does and rules of thumb for balancing. Vite hot-reloads, so the iteration loop is fast.
