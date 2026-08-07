# Progress

The living dev log. **Start here if you're picking this project up.**

_Last updated: 2026-08-07_

---

## Where the project is

The vertical slice is **complete and playable end to end**: title → trainer select →
pick 3 monsters → 3v3 arena battle vs a bot → result → rematch.

Typecheck, lint and production build are all clean. The full loop has been verified in a
real browser, not just built.

**What it is:** a working platform-fighter core with a real architecture under it.
**What it isn't:** tuned. See [Highest-value next work](#highest-value-next-work).

---

## Verified working

Each of these was confirmed by driving the running game, not by reading the code.

| Area                 | Evidence                                                                               |
| -------------------- | -------------------------------------------------------------------------------------- |
| Boot                 | 16 textures generated, arena parsed, save restored, starter kit granted                |
| Movement             | Run reaches `vx=290`; jump, air-jump, variable height, fast-fall all respond           |
| Stance-based attacks | Airborne `J` correctly selects `sword.air`, grounded+direction selects `sword.side`    |
| Combo chain          | `sword.neutral1 → neutral2 → neutral3`, combo counter 1→2→3, then `combo-ended hits=3` |
| Chain gating         | `neutral1` repeats on whiff and only advances after connecting — as designed           |
| Damage model         | Power, element and combo-decay multipliers all observed in hit payloads                |
| Dodge                | Enters `dodge` state with the i-frame window                                           |
| KO auto-deploy       | Team advanced 0 → 1 → 2 automatically as monsters were knocked out                     |
| Manual tag-in        | Slot 0 → slot 2 on keypress, with a 4500ms cooldown; KO'd slots correctly refused      |
| Match end            | Team wipe → winner set → phase `result`; defeated species added to collection          |
| Save                 | Record and collection persist across reloads; clearing storage resets cleanly          |
| UI performance       | 8s of combat, 480 rendered frames → 45 store notifications, 36 UI DOM mutations        |
| Build                | `npm run build` clean; `dist/` is static with relative paths                           |

---

## Fixed during verification

Three real bugs, all found by playing rather than by review:

1. **The final KO never reached the store.** `TeamSystem.step()` short-circuits once the
   match is over, so the killing blow was never synced — the result screen showed the
   losing team's last monster alive with health remaining. `endMatch()` now syncs
   explicitly first.
2. **"Best combo" showed the live counter**, which resets when the victim leaves hitstun,
   so it almost always read 1. Added `BattleSnapshot.bestCombo` as a running maximum.
3. **The match clock was published every frame**, allocating a new battle slice 60×/second
   and waking every store listener for a value only the result screen reads. Now 4×/second
   with an exact flush on stop — store notifications during combat dropped ~24×.

---

## Known issues and rough edges

Ordered roughly by how much they matter.

- **The combat is untuned.** Frame data, knockback, and AI aggression are first-draft
  numbers that have been verified to _work_, not to feel good. This is the big one.
- **The arena reads as empty.** The camera shows the whole 1280×720 world statically, so
  fighters are small and there's a lot of sky. A camera that frames the two active
  fighters (following the midpoint, zooming with their separation) would likely transform
  how the fight feels. Probably the highest visual-impact change available.
- **The HUD team trays overlap the arena floor**, partially covering the trainers at the
  bottom corners. Cosmetic, but noticeable.
- **Only one arena is wired up.** `WorldSystem` and `BootScene.ARENAS` support many;
  `GameScene` always uses the first. Needs a chosen-arena key in the store.
- **Items exist but can't be used in a fight.** `InventorySystem.consume()` is ready; the
  HUD needs a button.
- **`NPC` and most of `DialogueSystem` are unexercised.** They were built against the
  overworld that doesn't exist yet. Dialogue works (trainer barks use it); NPCs are
  untested.
- **No tests.** The `CombatActor` seam was built so the combat model could be tested with
  a plain-object stand-in, but no test framework is installed.
- **Phaser is a 1.48MB chunk** (340KB gzipped). Fine for a prototype; it's already split
  into its own long-lived cache entry.

---

## Highest-value next work

In order. The first two are worth more than everything after them combined.

1. **Tune the combat.** Play it for hours with `Options → Show hitboxes` on. Adjust
   `src/data/weapons.ts` and `src/systems/physics.ts`. See [COMBAT.md](COMBAT.md) for what
   each number does and rules of thumb. Nothing else matters if the fight isn't fun.
2. **Add a dynamic camera.** Follow the midpoint of the two active fighters, zoom with
   their separation, clamp to arena bounds. Purely in `GameScene`; no system changes.
3. **Add a third weapon** (bow or gauntlets) to prove the weapon system carries variety
   beyond a fast/heavy pair. One data file — see
   [ADDING_CONTENT.md](ADDING_CONTENT.md).
4. **Local 2-player.** Construct a second `Player` with a different key map and point the
   opponent team at it instead of `AISystem`. The intent abstraction was designed for
   exactly this; it should be a small change and it's where Brawlhalla actually shines.
5. **Give monsters more than one signature** — widen `MonsterDefinition.signature` to
   `signatures: MoveDefinition[]` and add move selection to team select. This is the
   Pokémon half of the design and it's currently only one-quarter present.
6. **Tests.** Vitest, starting with `CombatSystem` against a stub `CombatActor`.

---

## Orientation for a new contributor

1. Read [ARCHITECTURE.md](ARCHITECTURE.md) — especially "The one rule" and "The frame".
2. Read [DECISIONS.md](DECISIONS.md) so you don't undo something deliberate.
3. `npm install && npm run dev`, play a match, turn on hitboxes in Options.
4. In the console: `__game.store.getState()` for live state,
   `__game.bus.on('combat:hit', console.log)` to watch every hit resolve.

The three files that carry the most weight:

- `src/systems/CombatSystem.ts` — all the fighting rules
- `src/systems/BattleDirector.ts` — the fixed-step loop and system ordering
- `src/data/weapons.ts` — the frame data that defines how the game plays
