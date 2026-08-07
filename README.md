# Monster Brawler

A prototype for a game that sits between **Pokémon** and **Brawlhalla**: you play a
trainer who _pilots_ monsters in a weapon-driven platform fighter. Pick a trainer, build a
team of three, and fight a 3v3 arena match against a bot — with your trainer standing at
the back of the stage, visibly doing the work.

![A battle in progress](docs/images/battle.png)

This is a **vertical slice**, not a game. It exists to prove that the core fight feels
good and that the architecture can carry the rest of the design without being rewritten.

## Run it

```bash
npm install
```

```bash
npm run dev
```

Then open <http://localhost:5173>. There is no backend, no API key, and no asset download —
every sprite, tileset and sound is generated at boot.

## Controls

| Key           | Action                                                                 |
| ------------- | ---------------------------------------------------------------------- |
| `A` / `D`     | Move                                                                   |
| `Space`       | Jump — press again in the air to air-jump (some monsters have up to 4) |
| `S`           | Fast-fall / aim down                                                   |
| `S` + `Space` | Drop through a platform                                                |
| `J`           | Light attack — hold no direction to start the **3-hit chain**          |
| `K`           | Signature (per-monster, on a cooldown)                                 |
| `L`           | Dodge (invulnerable frames 2–14)                                       |
| `1` `2` `3`   | Tag in that team slot                                                  |
| `Q`           | Tag to the next living monster                                         |
| `Esc`         | Pause                                                                  |

The light attack is five different moves depending on stance: neutral, side, down
(a launcher), air, and air-down (a spike). That is the Brawlhalla model — one button,
many options.

## What's in the slice

- **Weapon-driven movesets.** A monster brings stats and one signature; the _weapon_
  brings the entire light-attack table. The same monster plays completely differently
  with a Sword than a Scythe.
- **Six monsters** with a deliberately wide stat spread — Voltmoth has 82 HP and four
  jumps, Crag has 145 HP and cannot air-jump at all.
- **3v3 with tag-in.** Swap on a cooldown to escape a bad matchup, or get force-swapped
  when a monster is knocked out.
- **A five-element type triangle** that matters for team building without invalidating
  a favourite monster.
- **Save, audio, inventory, dialogue and quest systems** — all real, all working, sized
  for what comes next rather than for what's on screen today.

## Scripts

| Command             | Does                             |
| ------------------- | -------------------------------- |
| `npm run dev`       | Dev server with HMR              |
| `npm run build`     | Typecheck, then build to `dist/` |
| `npm run preview`   | Serve the production build       |
| `npm run typecheck` | `tsc --noEmit`                   |
| `npm run lint`      | ESLint (type-aware)              |
| `npm run format`    | Prettier                         |

## Deploying

`dist/` is a fully static bundle with relative asset paths, so it works unchanged on
GitHub Pages, Vercel, Netlify, or any static host.

```bash
npm run build
```

- **Vercel** — framework preset "Vite", output directory `dist`. No other config.
- **GitHub Pages** — publish `dist/`. Relative paths mean the repo subpath works as-is.

## Documentation

Written so someone (or some agent) can pick this up cold:

| Document                                         | What it covers                                                  |
| ------------------------------------------------ | --------------------------------------------------------------- |
| [docs/GAME_DESIGN.md](docs/GAME_DESIGN.md)       | The full vision, and what is built vs. deferred vs. speculative |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)     | How the code is organised and _why_                             |
| [docs/PROGRESS.md](docs/PROGRESS.md)             | Current state, known issues, ordered next steps                 |
| [docs/COMBAT.md](docs/COMBAT.md)                 | The frame-data model and every feel constant                    |
| [docs/ADDING_CONTENT.md](docs/ADDING_CONTENT.md) | Recipes: add a monster, weapon, map, item                       |
| [docs/DECISIONS.md](docs/DECISIONS.md)           | Why the non-obvious choices were made                           |
| [CONTRIBUTING.md](CONTRIBUTING.md)               | Conventions and workflow                                        |

## Tech

TypeScript (strict, including `noUncheckedIndexedAccess` and
`exactOptionalPropertyTypes`) · Vite · Phaser 3 for gameplay · React 19 + Tailwind for
all UI · ESLint (type-aware) + Prettier.
