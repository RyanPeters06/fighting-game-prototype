# Adding Content

Concrete recipes. Each names the exact files to touch.

The architecture's main claim is that content is data. If one of these recipes makes you
edit a system, that's a design smell worth fixing rather than working around.

---

## Add a monster

**Files:** `src/types/core.ts`, `src/data/monsters.ts`

1. Widen the id union in `src/types/core.ts`:

   ```ts
   export type MonsterId = 'cindercub' | … | 'yournewmon';
   ```

   TypeScript will now error everywhere the roster must be updated. Follow the errors.

2. Add the definition to `MONSTERS` in `src/data/monsters.ts`:

   ```ts
   yournewmon: {
     id: 'yournewmon',
     name: 'Yournewmon',
     element: 'volt',
     build: 'winged',                     // picks the silhouette renderer
     palette: { primary: 0x…, secondary: 0x…, accent: 0x…, eye: 0x… },
     stats: { maxHealth: 105, power: 1.0, speed: 1.05, weight: 0.95, jump: 1.0, airJumps: 1 },
     description: 'One sentence on how it plays, not how it looks.',
     hurtbox: { width: 44, height: 60 },
     signature: signature({
       id: 'sig.yournewmon',
       name: 'Move Name',
       startup: 16, active: 12, recovery: 26,
       hitboxes: [{ startFrame: 16, endFrame: 27, offsetX: 34, offsetY: 0, width: 64, height: 56 }],
       damage: 20,
       knockback: { x: 500, y: -300 },
       hitstun: 30, hitstop: 10,
       element: 'volt',
       shake: 9,
     }),
   },
   ```

3. Append it to `MONSTER_LIST` (this is roster display order).

That's it. Sprites, animations, the team-select card, the HUD portrait and the bot's
draft pool all pick it up automatically.

**`build` options:** `quadruped`, `serpent`, `sprite`, `winged`, `brute`. To add a new
silhouette, write a `BuildRenderer` in `src/utils/spriteFactory.ts` and register it in
`BUILD_RENDERERS` — it receives a pose and shading ramp and draws the body.

**Stat guidance:** `maxHealth` is absolute (82–145 today); everything else is a
multiplier where 1.0 is baseline. Make the spread wide — a monster that is 5% different
from another isn't a choice.

---

## Add a weapon

**Files:** `src/types/core.ts`, `src/data/weapons.ts`

1. Widen `WeaponId` in `src/types/core.ts`.
2. Add an entry to `WEAPONS` with **all five** light-attack inputs plus any chain moves:

   ```ts
   bow: {
     id: 'bow',
     name: 'Bow',
     archetype: 'fast',
     tint: 0x9ad17a,
     description: 'One sentence on the playstyle.',
     moves: {
       neutralLight: { /* … */ },
       sideLight:    { /* … */ },
       downLight:    { /* … */ },   // conventionally the launcher
       airLight:     { /* … */ },
       airDownLight: { /* … */ },   // conventionally the spike
     },
     chain: [ /* moves reachable only via cancelInto */ ],
   },
   ```

3. Append to `WEAPON_LIST`.

No gameplay code changes. The weapon supplies the entire light-attack table; every
monster can equip it and will play differently with it.

See [COMBAT.md](COMBAT.md) for what each frame-data field means and how to balance it.

---

## Add an arena

**Files:** `src/assets/maps/`, `src/scenes/BootScene.ts`

1. Author a map in [Tiled](https://www.mapeditor.org/) at 16px tiles, or copy and edit
   `tools/generate-map.mjs`. Export as JSON.

   The map must contain:

   - One or more **tile layers** (visual only — tiles never collide).
   - An **object layer named `collision`** with rectangles. A `oneWay: true` boolean
     property makes a rectangle a drop-through platform; anything else is solid.
   - An **object layer named `spawns`** with _point_ objects named `player-spawn`,
     `opponent-spawn`, `player-trainer`, `opponent-trainer`.
   - Map properties `displayName`, `backdropKey`, `midgroundKey`.

2. Drop the JSON in `src/assets/maps/` and register it:

   ```ts
   // src/scenes/BootScene.ts
   import arenaRuins from '@/assets/maps/arena_ruins.json';

   export const ARENAS = {
     arena_grove: arenaGroveMap as TiledMap,
     arena_ruins: arenaRuins as TiledMap,
   };
   ```

`WorldSystem` parses it into a renderer-agnostic `ArenaLayout`; `GameScene` builds the
tilemap and static bodies from that.

> **Note:** collision comes from the object layer, _not_ from tile properties. That means
> the floor's appearance and its position are independent, and one rectangle replaces
> two hundred tile bodies.

**Currently only the first registered arena is used.** Selecting between arenas needs a
small change in `GameScene.create()` to read a chosen key from the store.

---

## Add an item

**File:** `src/systems/InventorySystem.ts`

1. Add an entry to `ITEMS`:

   ```ts
   'potion.large': {
     id: 'potion.large',
     name: 'Deep Tonic',
     description: 'Restores 70 health to the deployed monster.',
     effect: { kind: 'heal', amount: 70 },
     maxStack: 5,
   },
   ```

2. If it needs a new _kind_ of effect, extend the `ItemEffect` union. It's a tagged union,
   so TypeScript will flag every place that must handle the new case.

`InventorySystem.consume(itemId)` spends the item and returns its effect for the caller to
apply — it deliberately does not apply effects itself, which would couple inventory to
combat. **Items are not yet usable mid-fight**; wiring that up means adding a HUD button
that calls `consume` and applies the result to the deployed actor.

---

## Add a sound

**File:** `src/systems/AudioSystem.ts`

Add a recipe to `SFX`, then `bus.emit('audio:sfx', { cue: 'yourcue' })` from anywhere:

```ts
yourcue: { type: 'square', frequency: 440, endFrequency: 180, durationMs: 140, gain: 0.25 },
```

`type` can be any `OscillatorType` or `'noise'`. There are no audio files.

---

## Add an objective

**File:** `src/systems/QuestSystem.ts`

1. Add a `QuestDefinition` to `QUESTS`.
2. Subscribe to whatever bus event should advance it, inside `init()`.

Because progress is derived from events, a quest can be added without any other system
knowing it exists.

---

## Add a UI screen

**Files:** `src/types/state.ts`, `src/ui/App.tsx`, `src/main.ts`

1. Add the phase to `GamePhase` in `src/types/state.ts`.
2. Add it to `PHASE_SCENES` in `src/main.ts` (which Phaser scene runs behind it, or
   `null`).
3. Add the branch in `src/ui/App.tsx`.

Read state with `useGameStore(selector)` — never through React context, and never a
selector that returns the whole state.
