# Second Wind — Harbour Lights FC vs Dockside Athletic

[![make.fun](https://make.fun/badge/best-soccer-game-20261207-1600.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600)
[![rank](https://make.fun/badge/best-soccer-game-20261207-1600/clandestined/best-soccer-game-20261207-1600/rank.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600)
[![reward](https://make.fun/badge/best-soccer-game-20261207-1600/clandestined/best-soccer-game-20261207-1600/reward.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600)

A five-a-side soccer derby that plays offline in a desktop browser. Harbour Lights
FC (amber) host Dockside Athletic (teal) at the docks, one 90-minute clock over a
150-second match, first to the final whistle takes the derby.

## The hook: stamina is the game

Sprinting spends stamina, and a gassed player is slower, shoots weaker and passes
looser — so chasing the ball loses to shaping the move. Pass to a runner, let the
through-ball do the running, and strike while your forward still has legs. The
keeper reads shots and dives at them, but no keeper reads one perfectly: a
well-placed finish beats the dive.

## How to play

| Input | Action |
| --- | --- |
| WASD / arrows | Move |
| Shift | Sprint (drains stamina) |
| X or click | Pass — toward where you move, or toward the click |
| Hold Z, release | Charge and loose a shot — hold ↑ / ↓ while releasing to pick a corner; it rises as it flies |
| Space | Switch to the teammate nearest the ball |
| P / Esc | Pause |

The crowd rings the ground and erupts on a goal, with confetti and a cheer. The
scoreboard shows both teams, the score and the match clock; the bar under your
player shows stamina, and a power meter shows while you charge a shot.

## Play it

Serve the folder and open it in a desktop browser — opening the file directly
does not work, because browsers block ES modules over `file://` (Edge included).
From the repo root:

```
python3 -m http.server 8000
```

Then open http://localhost:8000/game/ in desktop Chrome. No build step, no
network requests, no libraries — plain canvas JavaScript with WebAudio sounds
synthesised at runtime.

- `?demo=1` — watch the AI play both teams.
- `?seed=N` — fix the match's random stream.
- `?length=N` — a match of N real seconds.
- `?shot=cover|pass|shot|goal|fulltime` — stage a screenshot scene.

## Layout

- `game/src/config.js` — tuning numbers, colours and teams
- `game/src/random.js` — the seeded random stream
- `game/src/audio.js` — WebAudio sounds, synthesised, no files
- `game/src/input.js` — keyboard and pointer input
- `game/src/teams.js` — the two teams, formations and kits
- `game/src/players.js` — movement, stamina and the AI
- `game/src/ball.js` — ball physics: roll, rise, boards and goals
- `game/src/match.js` — clock, score, passing, shooting, goals, full time
- `game/src/render.js` — everything the eye sees
- `game/src/shots.js` — the staged screenshot scenes
- `game/src/main.js` — boot and the fixed-step loop
- `main.ts` — hands the game in: copies `game/` and `screenshots/` to `/output`
  and writes `dossier.json` with the vendored make.fun library

Built for the [make.fun best soccer game bounty](https://make.fun/bounty/best-soccer-game-20261207-1600).
