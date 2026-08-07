# Architecture

How the code is organised, and why it's organised that way.

---

## The one rule

**Gameplay state lives outside Phaser, and React never renders on the game loop.**

```
                    commands
       ┌──────────────────────────────────┐
       │                                  ▼
┌─────────────┐                   ┌──────────────┐
│  React UI   │                   │   Systems    │
│  (overlay)  │                   │  (plain TS)  │
└─────────────┘                   └──────────────┘
       ▲                             │        │
       │ subscribe (slices)          │        │ read/write sprites
       │                             ▼        ▼
┌─────────────┐   events      ┌──────────┐  ┌──────────────┐
│  GameStore  │◄──────────────│ EventBus │  │ Phaser Scenes│
│ (plain TS)  │               └──────────┘  │  + Entities  │
└─────────────┘                             └──────────────┘
```

Two DOM layers, siblings, never nested:

```html
<div id="game-root"></div>
<!-- Phaser canvas, owns the game loop -->
<div id="ui-root"></div>
<!-- React overlay, pointer-events: none -->
```

`#ui-root` ignores pointer events by default so clicks fall through to the canvas;
interactive panels opt back in with `.ui-interactive`. This is what lets a full-screen
HUD sit over a game you can still play.

---

## Directory map

```
src/
  main.ts          Entry point: builds systems, starts Phaser, mounts React
  core/            EventBus, GameStore, GameContext (DI) — no Phaser, no React
  types/           The shared vocabulary. Imports nothing from src/.
  data/            Content: monsters, weapons, movesets, trainers, elements
  systems/         Game rules. Never import a Scene.
  entities/        Phaser sprites: Fighter, Player, Enemy, Trainer, NPC
  scenes/          Boot, Menu, Game. Thin — they create objects, not rules.
  ui/              React: App, screens/, components/, hooks/
  utils/           Maths, procedural pixel art, sprite factory
  assets/maps/     Tiled JSON
tools/             generate-map.mjs — regenerates the arena
```

Dependency direction is strictly one way: `types` ← `data`/`utils` ← `systems` ←
`entities`/`scenes` ← `main`. There are no cycles.

---

## Core

### `GameStore`

A plain-TypeScript store with two properties that carry the whole performance story:

1. **State is replaced, never mutated.** Every write produces new objects only for the
   slices that changed and reuses the identical object for the ones that didn't. That
   makes `Object.is` a correct and extremely cheap change check.
2. **Notifications are coalesced to one per animation frame.** Combat writes many times
   per tick; listeners see the settled result once.

Writes go through named actions (`setPhase`, `updateFighter`, `setBattleField`), not raw
setters, so the set of legal transitions is greppable.

### `EventBus`

Typed pub/sub. `GameEventMap` in `core/EventBus.ts` is the contract between systems.

> If you find yourself importing one system into another to call a method on it, add an
> event instead. That rule is what keeps the graph acyclic.

Emits during an emit are queued and drained afterwards, so a handler that emits back into
the bus (hit → KO → deploy → …) can't recurse without bound.

### `GameContext`

A DI container using `ServiceKey<T>` — a typed key carrying its service type via a
phantom field. A system depends on another _without importing it_:

```ts
export const AUDIO_SERVICE = new ServiceKey<AudioSystem>('AudioSystem');
// elsewhere:
const audio = context.require(AUDIO_SERVICE);
```

`GameContext` also owns system registration order, which is update order.

---

## The frame

`BattleDirector` is the only place "what happens in a frame" is written down:

```ts
step() {
  handleTeamHotkeys();   // 1. swap requests
  samplePlayerIntent();  // 2. latch input edges
  ai.step();             // 3. bot decides
  movement.step();       // 4. intent -> velocity
  combat.step();         // 5. resolve attacks and damage
  team.step();           // 6. settle KOs and swaps
}
```

Ordering is deliberate, not incidental:

- **Input before AI** so both sides act on the same frame.
- **Movement before combat** so a hitbox is built from the position the fighter actually
  ended the frame at.
- **Combat before teams** so a KO is handled the moment it happens, not a frame late.

It runs at a **fixed 60Hz** with an accumulator, capped at 5 steps per rendered frame
(beyond that we assume the tab was suspended and discard the backlog rather than
fast-forwarding through three seconds of combat). Fixed stepping is what makes "5 frames
of startup" mean 83ms on every machine.

### Physics split

Arcade Physics integrates position and resolves collision against terrain. **Gravity is
applied by `MovementSystem` on the fixed step, not by Arcade** — because per-move
`gravityScale`, variable jump height and apex gravity all need to change per _logical_
frame, and leaving that to Arcade would make jump height depend on the player's monitor.

---

## Systems

Every system implements `System { id, init?, update?, destroy? }` and receives
`GameContext`. **None of them import a Scene.**

| System                                               | Owns                                                                  |
| ---------------------------------------------------- | --------------------------------------------------------------------- |
| `InputSystem`                                        | DOM keyboard → logical actions, with one-logical-frame edge detection |
| `MovementSystem`                                     | Acceleration, gravity, jumps, fast-fall, dodge movement               |
| `CombatSystem`                                       | Frame data, hitbox↔hurtbox, damage, knockback, hitstun, combos        |
| `TeamSystem`                                         | Roster, tag-ins, KO replacement, match end, store sync                |
| `AISystem`                                           | Bot decisions (writes the same intent struct as the keyboard)         |
| `BattleDirector`                                     | The fixed-step loop and system ordering                               |
| `WorldSystem`                                        | Parses Tiled JSON into renderer-agnostic `ArenaLayout`                |
| `SaveSystem`                                         | Persistence behind a swappable `StorageAdapter`                       |
| `AudioSystem`                                        | Web Audio synthesis                                                   |
| `InventorySystem` / `DialogueSystem` / `QuestSystem` | Items, barks, objectives                                              |
| `BattleRegistry`                                     | Lookup service (not ticked): who is in the arena, who is deployed     |

### The `CombatActor` seam

Systems are written against the `CombatActor` interface (`types/actors.ts`), not against
the `Fighter` sprite. `Fighter` is the only implementation, but the indirection means the
combat model has no rendering concern in it and could be exercised with a plain object.

### The `FighterIntent` seam

A frame of control input, normalised so the keyboard and the bot produce the same shape.
This is what makes local co-op, replays and netcode _additive_ rather than invasive:
anything that can fill in an intent can drive a fighter.

---

## Scenes

Thin by design. They create sprites, wire Arcade colliders, and listen to the bus to draw
sparks and shake the camera. They decide nothing.

- **`BootScene`** — generates every texture and animation, parses the arena, restores the
  save, then sets phase to `title`. By the time anything else runs, every texture key
  resolves; there is no loading state to thread through the UI.
- **`MenuScene`** — animated backdrop behind the React menus. Doesn't know which screen
  is showing.
- **`GameScene`** — builds the arena from `ArenaLayout`, spawns fighters and trainers,
  renders combat feedback.

Scene lifetime is a function of application state. `main.ts` maps `store.phase` to a
scene key and starts/stops accordingly — one place, a few lines.

---

## Art pipeline

All art is generated at boot by `utils/spriteFactory.ts` from recipes, then registered as
Phaser textures with named frames. Gameplay only ever refers to texture keys and
animation names.

Frames come from a **pose table** rather than being drawn individually: a pose is a
handful of body offsets (bob, lean, leg spread, weapon angle), and each monster build
renders those offsets its own way. That's why fourteen frames × six monsters × two
weapons is a few hundred lines instead of a few thousand — and why every monster
automatically animates consistently.

Replacing this with hand-drawn PNGs means changing `BootScene`'s loader and nothing else.

---

## UI

```
ui/
  App.tsx                 Routes on store.phase
  GameContextProvider     Provides the context object — never changes, never re-renders
  hooks/useGameStore      useSyncExternalStore + per-slice selector with cached snapshot
  screens/                Title, TrainerSelect, TeamSelect, BattleHud, Result, Pause, Settings
  components/             HealthBar, TeamTray, MonsterCard, DialogueBox, ControlsHint
```

`useGameStore(selector, isEqual?)` is the performance story. The store notifies; a
component re-renders only if the value its selector returns actually changed. A health
bar reading one fighter's health re-renders when that number moves and at no other time.

The context object is deliberately _not_ used to pass state — piping state through React
context would re-render every consumer on every change, which is exactly what this design
avoids.

**Measured**: 8 seconds of active combat at 60fps (480 rendered frames) produces ~45
store notifications and ~36 DOM mutations in the UI overlay.

---

## Persistence

`SaveSystem` sits behind an async key-value `StorageAdapter` — the intersection of what
IndexedDB, localStorage and an HTTP API can all provide. Adapters are tried in order:
IndexedDB → localStorage → in-memory. A cloud save is a fourth implementation of the same
interface and nothing above it changes.

An in-progress battle is **deliberately not saved**: restoring one would mean serialising
velocities and frame counters, and mid-fight resume isn't a feature this game wants. What
survives a reload is what the player accumulated.
