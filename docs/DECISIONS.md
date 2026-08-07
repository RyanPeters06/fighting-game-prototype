# Decisions

Short records of the non-obvious choices, so a future contributor doesn't "fix" something
that was deliberate.

Each entry says what was decided, why, and what would make it worth revisiting.

---

## D1 — Build the fight first; defer everything else

**Decision.** Scope the first build to one loop: title → trainer select → pick 3 → 3v3
arena battle vs a bot → result. No overworld, catching, XP, story, co-op, or online.

**Why.** The original concept is three or four full games at once. The fight is the part
that has to be _fun_, is the part that can't be faked, and is the smallest thing that is
recognisably this game. If the combat isn't good, everything built on top of it is wasted.

**Revisit when.** The combat has been tuned and is genuinely fun to replay. Then add
collection and progression, in that order.

---

## D2 — One lore explanation, not four

**Decision.** The visor is a neural link; the trainer pilots the monster directly.
Merging, bonding-as-obedience, and the martial-arts-origin explanation are dropped as
_mechanics_ (the martial arts survive as backstory).

**Why.** Layering four explanations for the same thing makes none of them land. The
technology angle is the one that also justifies the weapons and the tag-switching.

**Specifically rejected:** the "weak bond makes the monster act on its own" idea. In a
fighting game, an input that randomly doesn't execute is indistinguishable from a bug and
is pure frustration. Bond can gate _progression_; it must never take control away.

---

## D3 — Manual AABB for attacks, not Arcade overlap

**Decision.** `CombatSystem` does its own axis-aligned box tests each fixed step. Arcade
Physics is used only for bodies against terrain.

**Why.** Attack collision needs things Arcade doesn't give cheaply: hitboxes that exist
only on specific _frames_, one-hit-per-swing tracking, and resolution at a fixed rate
regardless of render rate. Doing it by hand is about forty lines, is fully deterministic,
and means a hit connects or doesn't for reasons readable in one file.

**Revisit when.** There are many simultaneous combatants (a boss with dozens of
projectiles), at which point broad-phase culling would be worth adding — inside the same
function.

---

## D4 — Gravity applied by `MovementSystem`, not by Arcade

**Decision.** Arcade's gravity is off. `MovementSystem` adds gravity on the fixed step.

**Why.** Per-move `gravityScale`, variable jump height and apex gravity all need to change
gravity per _logical_ frame. Arcade integrates at the render rate, so leaving gravity to
it would make jump height depend on the player's monitor refresh.

**Don't** re-enable Arcade gravity to "simplify" — it silently breaks frame-rate
independence in a way that only shows up on unusual hardware.

---

## D5 — Procedurally generated art, no binary assets

**Decision.** Every sprite, tileset, backdrop and sound is generated at boot from code.

**Why.** Zero licensing questions, zero download, a repo that's pure text, and — for
sound especially — the tuning parameters end up as numbers next to the frame data instead
of a request to an audio editor. The pipeline shape is identical to a real one: recipes
produce canvases, canvases become textures with named frames, gameplay refers only to
keys.

**Revisit when.** There's real pixel art. Replace the loader in `BootScene` and delete
`spriteFactory.ts`; nothing else changes.

---

## D6 — The store is framework-free and notifies once per frame

**Decision.** `GameStore` has no React or Phaser dependency. State is replaced, never
mutated. Notifications are coalesced to one per animation frame.

**Why.** Immutable slice replacement makes `Object.is` a correct and near-free change
check, which is what lets React subscribe to individual values without re-rendering the
world. Coalescing means listeners see the settled result of a tick, not every intermediate
write.

**Corollary that bit us once:** anything written every frame (like the match clock)
allocates a new slice every frame and wakes every listener. Publish high-frequency,
low-importance values at a reduced rate — see `CLOCK_SYNC_INTERVAL_FRAMES`.

---

## D7 — Systems talk over a typed event bus, never by importing each other

**Decision.** `GameEventMap` is the contract. If a system needs another system to do
something, it emits.

**Why.** Keeps the dependency graph acyclic and each system independently reasonable.
It's also why a quest can be added without any other system knowing it exists.

**Escape hatch.** `GameContext.require(SERVICE_KEY)` exists for genuine
request/response needs (the HUD asking `TeamSystem` for a swap). Use events for
notifications, services for commands that need a return value.

---

## D8 — Collision comes from the map's object layer, not tile properties

**Decision.** Tiles are purely visual. Colliders are rectangles on a `collision` object
layer, with a `oneWay` boolean.

**Why.** The floor's appearance and its position become independent, and one rectangle
replaces two hundred tile bodies — which matters, because Arcade tests every body against
every static body every frame.

---

## D9 — The bot fills the same intent struct as the keyboard

**Decision.** `AISystem` writes `FighterIntent`, exactly like `Player.sampleIntent`.

**Why.** The bot is bound by every rule the player is — same startup frames, same dodge
cooldown, same swap timer. It cannot read hidden state or act on frames a player
couldn't. It also means local co-op, replays and netcode are additive: anything that can
fill an intent can drive a fighter.

**Also deliberate:** the bot re-plans only every ~9 frames. A bot that re-evaluated every
frame would be both harder and far less satisfying to beat; committing to a plan is what
makes it walk into things, over-extend, and be baitable — which reads as a player making
choices.

---

## D10 — `exactOptionalPropertyTypes` and `noUncheckedIndexedAccess` are on

**Decision.** Maximum TypeScript strictness, including the two flags most projects skip.

**Why.** `noUncheckedIndexedAccess` in particular catches a whole class of bug in
array-indexed game code (team slots, frame tables, tile data). It costs a few `?? default`
expressions and is worth it.

**Consequence.** Conditional optional props need spreading, e.g.
`{...(x ? { prop: x } : {})}` rather than `prop={x ?? undefined}`.

---

## D11 — Mid-fight state is not saved

**Decision.** `SavePayload` holds settings, collection, inventory and record. Not the
battle.

**Why.** Restoring a fight would mean serialising velocities, frame counters and hitbox
state. Mid-fight resume isn't a feature this game wants, and the complexity would be
permanent.

---

## D12 — `Fighter.state` shadows Phaser's `GameObject.state`

**Decision.** Override Phaser's generic `state: string | number` with the finite
`FighterState` union.

**Why.** Phaser never reads it, and `actor.state === 'hitstun'` reads naturally at every
call site with full exhaustiveness checking. The `override` modifier documents that this
is intentional.
