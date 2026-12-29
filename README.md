[![make.fun · best-curling-game-20261228-2125](https://make.fun/badge/best-curling-game-20261228-2125.svg)](https://make.fun/bounty/best-curling-game-20261228-2125?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)
[![rank](https://make.fun/badge/best-curling-game-20261228-2125/Lethang03/curling-game-makefun/rank.svg)](https://make.fun/bounty/best-curling-game-20261228-2125/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)
[![reward](https://make.fun/badge/best-curling-game-20261228-2125/Lethang03/curling-game-makefun/reward.svg)](https://make.fun/bounty/best-curling-game-20261228-2125?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)

# Pebble & Polish — a curling duel

A complete top-down curling game in the browser: eight ends, six stones a
side, against a rival skip who reads the ice and calls real shots. Aim
against an honest physics ghost, pick your weight and curl, deliver —
then scrub the brush to polish the ice ahead of your stone. Sweeping
measurably cuts friction and straightens the curl, and the glossy trail
it leaves in the pebble shows exactly where the work went in.

Static files, no build step, no network requests, no external assets:
procedural canvas art and synthesised WebAudio sound only. Serve the
`game/` folder with any static HTTP server and open `game/index.html`
in desktop Chrome.

## How to play

You throw the coral stones; the rival skip throws blue. The team without
the hammer throws first each end, alternating until both sides have
delivered six stones. Only stones in the house count: the team holding
the closest stone scores one point for each of its stones sitting closer
than the opponent's best. A blank end (nobody in the house) keeps the
hammer where it is; scoring hands the hammer to the other team. After
eight ends the higher score wins — a tie goes to an extra end.

Rules that bite, all enforced:

- **Free guard zone** — during the first four deliveries of an end, a
  guard sitting in the gold zone between the far hog line and the tee
  cannot be removed. Break it and the sheet is restored and your stone
  is taken away.
- **Hog line** — a delivered stone that stops short of fully crossing
  the far hog line without touching another stone is hogged and removed.
- Stones that sail through the house past the back line, or off the
  sides of the sheet, leave play.

## Controls

| Input | Action |
| --- | --- |
| Mouse move | Aim — the dotted ghost shows the no-sweep line and resting spot |
| Mouse wheel / ↑ / ↓ | Weight (guard ≈ 41, draw to the button ≈ 46, takeout 65+) |
| Q / E | Curl up-sheet / down-sheet (curl bites harder as the stone slows) |
| ← / → | Fine aim nudge |
| Click / SPACE | Deliver |
| Scrub mouse beside the stone, or hold SPACE | Sweep: up to 12% less drag, 55% straighter line |
| P / H / M / R | Pause / help / mute / back to title |
| 1 / 2 / 3, Enter | Choose rival skip, start / continue |

## Features

- **A skip who thinks**: the AI invents candidate draws, guards,
  takeouts, peels, freezes and raises, throws each through the real
  physics on a cloned sheet, and keeps the position it likes best —
  weighted by personality and hammer context, then perturbed by an
  execution-noise dial.
- **A ladder of three skips**: Mabel Frost (club, guard-heavy), Juno
  Park (provincial, balanced), and The Cartographer (world class,
  ruthless takeouts, barely wobbles).
- **One physics engine** for the live stone, the aim ghost and the AI's
  search, so the ghost never lies: friction, late-biting curl,
  equal-mass collisions, and sweeping that carries a stone farther and
  straighter.
- **Always-readable HUD**: end, score, hammer possession and stones
  remaining for both teams, plus a named weight meter (guard / draw /
  takeout zones) and a live sweeping meter.
- Title, help and pause overlays; end-of-end banners with a running
  score table; win/lose screen with rematch; synthesised slide rumble,
  granite clacks, brush swish and chimes, with mute.

## Entry program

`main.ts` (Node 22, standard library only) is the make.fun entry
program: it copies `game/` and `screenshots/` from beside itself —
resolved from its own URL, never the working directory — into
`MAKEFUN_OUTPUT_DIR` (or `/output` in the grader) and writes
`dossier.json` with `buildDossier` from the vendored
`vendor/makefun-game.ts`. Running it twice produces byte-identical
output.

## License

MIT — see [LICENSE](LICENSE).
