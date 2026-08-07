# Combat

The frame-data model, every feel constant, and how to tune them.

If you are here to make the game feel better, this is the only file you need.

---

## The model

Combat is **frame-based, not time-based**. Every move is authored as a
startup / active / recovery triple in frames at 60fps, exactly the way a fighting-game
character is designed on paper. `BattleDirector` advances a fixed 60Hz step, so a
5-frame startup is 83ms on every machine regardless of display refresh.

```ts
interface MoveDefinition {
  startup: number; // frames before a hitbox can be live
  active: number; // frames hitboxes may be live
  recovery: number; // endlag — the punish window

  hitboxes: HitboxFrame[]; // each with startFrame/endFrame and an offset+size

  damage: number;
  knockback: Vec2; // x is mirrored by attacker facing
  hitstun: number; // frames the victim is locked
  hitstop: number; // frames BOTH actors freeze — the "crunch"

  cancelInto?: MoveId[]; // combo routing
  cancelFromFrame?: number; // when the cancel window opens
  selfVelocity?: Vec2; // lunges and leaps
  gravityScale?: number; // 0 floats the attacker
  cooldown?: number; // signatures only
  shake?: number; // camera shake on connect
}
```

**Balance lever:** more damage and knockback must be paid for with more total frames.
A move's total commitment is `startup + active + recovery`.

Hitbox offsets are relative to the fighter's **centre**, with `offsetX` mirrored by
facing at runtime. The hurtbox is roughly 44×62, so `offsetX: 34` puts a box just past
the front of the body.

---

## How a hit resolves

`CombatSystem.resolveHits` runs once per fixed step:

1. Build each attacker's live hitboxes for the current `moveFrame`.
2. Test AABB overlap against the opposing deployed fighter's hurtbox.
3. Skip if the victim is invulnerable (dodge i-frames, deploy invulnerability) or if this
   move activation already hit them (`moveHitTargets` — one swing, one hit).
4. Apply damage, knockback, hitstun and hitstop; emit events.

**Damage:**

```
damage = move.damage
       × attacker.stats.power
       × elementMultiplier         (1.3 / 1.0 / 0.75)
       × comboScale                (0.92 ^ hitsSoFar, floored at 0.45)
       × juggleScale               (0.9 if the victim is airborne in hitstun)
```

**Knockback:**

```
knockback = move.knockback
          × attacker.stats.power
          × rage                   (1.0 at full health → 1.45 at zero)
          ÷ victim.stats.weight
```

`rage` is why a finishing blow _looks_ like a finishing blow. It is most of the reason a
fight reads as having a climax rather than a bar draining.

---

## Feel constants

All in `src/systems/physics.ts`. These are the highest-leverage numbers in the project.

### Gravity and falling

| Constant                      | Value | What it does                                                               |
| ----------------------------- | ----- | -------------------------------------------------------------------------- |
| `GRAVITY`                     | 2450  | Base downward acceleration (px/s²)                                         |
| `MAX_FALL_SPEED`              | 880   | Terminal velocity                                                          |
| `FAST_FALL_SPEED`             | 1500  | Terminal velocity while holding down                                       |
| `FAST_FALL_IMPULSE`           | 620   | Instant downward kick when fast-fall triggers                              |
| `LOW_JUMP_GRAVITY_MULTIPLIER` | 2.4   | Gravity while rising with jump released — **this is variable jump height** |
| `APEX_GRAVITY_MULTIPLIER`     | 1.25  | Extra gravity near the apex; removes floatiness                            |
| `APEX_THRESHOLD`              | 130   | Vertical speed below which "apex" applies                                  |

### Horizontal

| Constant              | Value | What it does                                         |
| --------------------- | ----- | ---------------------------------------------------- |
| `RUN_SPEED`           | 290   | Base run speed, multiplied by the monster's `speed`  |
| `GROUND_ACCELERATION` | 3400  | How fast you reach top speed                         |
| `GROUND_FRICTION`     | 3200  | How fast you stop                                    |
| `AIR_ACCELERATION`    | 2100  | Air control                                          |
| `AIR_DRAG`            | 700   | Air deceleration with no input                       |
| `HITSTUN_AIR_CONTROL` | 0.12  | Drift allowed while launched (directional influence) |

### The forgiveness buffers

These are the difference between a fighter that feels responsive and one that feels like
it drops inputs. **Do not remove them.**

| Constant               | Value | What it does                                                     |
| ---------------------- | ----- | ---------------------------------------------------------------- |
| `COYOTE_FRAMES`        | 5     | Frames after walking off a ledge where jump still works          |
| `JUMP_BUFFER_FRAMES`   | 6     | Frames a jump press is remembered before landing                 |
| `ATTACK_BUFFER_FRAMES` | 8     | Frames an attack press is remembered — enables tight combo links |

### Dodge

| Constant                     | Value       |
| ---------------------------- | ----------- |
| `DODGE_SPEED`                | 560         |
| `DODGE_IFRAME_START` / `END` | frames 2–14 |
| `DODGE_TOTAL_FRAMES`         | 28          |
| `DODGE_COOLDOWN_FRAMES`      | 42          |

Invulnerability is a _window_, not the whole move — the last 14 frames are vulnerable
endlag, which is what stops dodge from being a free escape button.

### Impact

| Constant                        | Value | What it does                                     |
| ------------------------------- | ----- | ------------------------------------------------ |
| `KO_HITSTOP_FRAMES`             | +22   | Extra freeze on a killing blow — the punctuation |
| `KNOCKBACK_SCALE`               | 1.0   | Global "how far do people fly" dial              |
| `KNOCKBACK_RAGE_AT_ZERO_HEALTH` | 1.45  | Knockback multiplier at 0 HP                     |
| `COMBO_DAMAGE_DECAY`            | 0.92  | Per-hit damage taper in a combo                  |
| `MIN_COMBO_DAMAGE_SCALE`        | 0.45  | Floor for that taper                             |

### Teams

| Constant               | Value           |
| ---------------------- | --------------- |
| `SWAP_COOLDOWN_MS`     | 4500            |
| `SWAP_ANIMATION_MS`    | 420             |
| `SWAP_INVULN_FRAMES`   | 26              |
| `DEPLOY_INVULN_FRAMES` | 48 (after a KO) |

---

## The combo system

Light attack picks a move from stance:

| Stance                        | Move                   |
| ----------------------------- | ---------------------- |
| Grounded, no direction        | `neutralLight`         |
| Grounded, holding a direction | `sideLight`            |
| Grounded, holding down        | `downLight` (launcher) |
| Airborne                      | `airLight`             |
| Airborne, holding down        | `airDownLight` (spike) |

`neutralLight` is the only chain starter. Pressing attack again during the cancel window
continues into `cancelInto[0]`:

```
sword.neutral1  →  sword.neutral2  →  sword.neutral3
   6 dmg             7 dmg              12 dmg, big knockback
```

**The chain only advances if the previous hit connected** (`moveHasConnected`). That's
what stops a player mashing the whole string into thin air, and it's the rule that makes
the combo feel earned.

The intended core loop is: `downLight` to launch → jump → `airLight` to juggle.

---

## Tuning workflow

1. Turn on **Options → Show hitboxes**. Cyan is hurtboxes, red is live hitboxes. This is
   the single most useful thing in the build for combat work.
2. Edit numbers in `src/data/weapons.ts` (per move) or `src/systems/physics.ts` (global).
   Vite hot-reloads.
3. In the browser console, `__game.store.getState().battle` shows live state, and
   `__game.bus.on('combat:hit', console.log)` prints every hit with its damage, combo
   count and the move that caused it.

### Rules of thumb

- **Faster startup must cost knockback or damage**, or it invalidates everything slower.
- **If a move feels weak, add hitstop before adding damage.** Impact is mostly frames of
  freeze and screen shake, not numbers.
- **If a combo feels like it's dropping**, the fix is usually `cancelFromFrame` or
  `ATTACK_BUFFER_FRAMES`, not more hitstun.
- **If the game feels floaty**, raise `APEX_GRAVITY_MULTIPLIER` before raising `GRAVITY` —
  the apex is almost always where the mushiness is.

---

## Known first-draft status

These numbers have been verified to _work_ — the chain connects, the launcher launches,
knockback scales — but they have **not been tuned by a human playing for hours**. Treat
every value here as a starting point, not a balanced set. Tuning them is the highest
value work available on this project.
