# Game Design

The full vision for the game, and an honest account of how much of it exists.

Read this first if you're picking the project up. The code implements a deliberately
small slice; this document is what that slice is a slice _of_.

---

## 1. The pitch

> A martial artist is thrown into a world of monsters. He can't speak to them and they
> won't take orders — so he uses a neural visor to pilot them directly, fighting through
> them with his own technique. He's trying to get home. He's starting to not want to.

Mechanically: **Pokémon's collection and team-building wrapped around Brawlhalla's
combat.** You don't watch your monster fight. You _are_ your monster, and you fight like
a platform fighter — movement, spacing, reads, combos, dodges.

The visual anchor is the Pokémon Trainer from Smash: your character stands at the back of
the arena, visibly concentrating, while the monster you're controlling fights. It is the
single strongest identity hook in the concept and it is already in the build.

---

## 2. The one lore rule

Several explanations were considered for why a human controls a monster: technology,
merging (Ash-Greninja), a bond meter, martial-arts training. **Exactly one was chosen and
the rest were dropped:**

> The visor is a neural link. Monsters are animals — intelligent, but no more able to
> follow a spoken combat order than a dog is. The trainer doesn't command; the trainer
> _drives_. The martial arts are the trainer's own, which is why a monster in your hands
> fights like nothing it could do alone.

This matters mechanically as well as narratively. It means:

- Controls are always fully responsive. **The "weak bond makes the monster disobey" idea
  was cut deliberately** — in a fighting game, a dropped or randomised input is not
  tension, it's a bug the player can't distinguish from a real one.
- Weapons make sense. The monster isn't swinging a scythe from instinct; you are.
- Tag-switching makes sense. You're changing which body you're driving.

Bonding can still exist as _progression_ (better link = access to more moves, faster
signature charge). It must never take control away.

---

## 3. What exists today

Everything in this section is implemented and playable.

### Combat

A real platform fighter core, running on a fixed 60Hz step so frame data means the same
thing on every machine. See [COMBAT.md](COMBAT.md) for the numbers.

- Run, jump, double/triple/quadruple jump (per monster), fast-fall, drop-through
- Variable jump height, coyote time, jump buffering, attack buffering
- Dodge with invulnerable frames and a cooldown
- Five light-attack stances (neutral / side / down / air / air-down)
- A 3-hit neutral chain that only continues **if the previous hit connected**
- Per-monster signature move on a cooldown
- Hitstop, knockback that scales with the victim's remaining health, combo damage decay

### Teams

- Three monsters per side
- Manual tag-in on a cooldown, with brief invulnerability on entry
- Forced auto-deploy when a monster is knocked out
- Match ends on a team wipe

### Content

- **6 monsters** — Cindercub, Tidewyrm, Thornkin, Voltmoth, Gloomfang, Crag
- **2 weapons** — Sword (fast, chains, low knockback) and Scythe (slow, wide, heavy)
- **2 trainers** — Kai and Nova (identical mechanically, different voice)
- **1 arena** — Sunfall Grove, a Tiled map with three one-way platforms and walls
- **5 elements** in a shallow triangle (1.3× / 0.75×)

### Everything else

- A bot that fills the _same intent struct_ the keyboard does, so it is bound by every
  rule the player is — same startup frames, same cooldowns, same swap timer
- Save/load (IndexedDB, falling back to localStorage, falling back to memory)
- Procedurally generated pixel art and Web Audio sound — zero binary assets
- Three objectives that complete during a match
- A collection list that records every species you've beaten

---

## 4. Designed, deferred

These are decided in principle and have a place to plug into. They are not built.

| Feature                                                                | Where it hooks in                                                                                          |
| ---------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| **More weapons** (bow, gauntlets, spear)                               | One object in `src/data/weapons.ts`, no logic changes                                                      |
| **4 teachable moves per monster**                                      | `MonsterDefinition.signature` widens to `signatures: MoveDefinition[]`; the move model already supports it |
| **XP and levelling**                                                   | `SavePayload` and `GameStore` already persist per-run stats                                                |
| **Catching**                                                           | `store.addToCollection` already fires on every defeated species                                            |
| **Items used mid-fight**                                               | `InventorySystem.consume()` returns an effect for the caller to apply; the HUD needs a button              |
| **More arenas**                                                        | Drop a Tiled JSON in `src/assets/maps/` and register it in `BootScene.ARENAS`                              |
| **Local co-op / 2P**                                                   | Construct a second `Player` with a different key map; the intent abstraction is the whole seam             |
| **Elemental + weapon synergy** (fire monster + scythe = fire AoE arcs) | `MoveDefinition.element` already overrides per move                                                        |

---

## 5. The long-term vision (not started)

Kept here so the ambition isn't lost, explicitly flagged as **not committed to**.

- **Overworld exploration**, Pokémon Ranger style — platforming, obstacles to dodge,
  wild monsters you can avoid or be forced to engage. `NPC` and `DialogueSystem` exist
  in anticipation; nothing else does.
- **Encounter transition** — screen flash, music cut, an animation of the visor seizing
  control of a monster. The dramatic beat that sells the premise.
- **Boss fights** with pattern-based mechanics, Hollow Knight style.
- **Skill-based taming** — weaken a monster, then use platforming and environment tools
  to catch it, rather than rolling dice.
- **Monster personality and growth** — traits (aggressive, loyal, agile) that shape
  stats and behaviour over time.
- **Arena mode** with ranked play, and **couch co-op** minigames in the spirit of
  Pokémon Stadium.
- **Mid-combo character switching** (Naruto Storm style) — flagged as interesting but
  explicitly parked until the base combat is proven.

---

## 6. Scope discipline

The original concept was, honestly, three or four games at once: a platform fighter, a
creature collector, an exploration RPG, and a competitive arena title. Any one of those
is a full project.

The decision was to **build the fight first**, because:

1. It's the part that has to be _fun_, and it's the part that can't be faked. Collection
   and exploration hang off combat being good; the reverse isn't true.
2. It's the smallest thing that is recognisably this game and not something else.
3. If the fight isn't fun, everything else is wasted effort — better to find that out in
   a week than a year.

The loop to protect is: **fight → collect → customise → fight better opponents.** New
features should be evaluated on whether they strengthen that loop or merely add to it.

**Current honest gap:** the fight is _functional_ and the systems are right, but it has
not been tuned by a human playing it for hours. Frame data, knockback and AI aggression
are first-draft numbers. That tuning is the highest-value next work, not new features.
