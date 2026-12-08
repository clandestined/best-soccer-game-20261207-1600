// Deterministic regression for the T3 round-3 fixes: defender pressure at the
// goal line and neutral shot direction. Node 22, stdlib only, exit 1 on failure.
// Run: node regression.mjs (needs the root package.json {"type": "module"}).

import { GOAL, MATCH_LENGTH, PITCH, STEP } from './game/src/config.js';
import { createMatch, PHASE_FULLTIME, PHASE_PLAY, stepMatch } from './game/src/match.js';
import { createRandom } from './game/src/random.js';

function makeInput() {
  let move = { x: 0, y: 0 };
  let actions = 0;
  let shoot = false;
  let sprint = false;
  return {
    moveVector() { return move; },
    sprinting() { return sprint; },
    shootHeld() { return shoot; },
    takeActions() { const t = actions; actions = 0; return t; },
    pointer() { return null; },
    clickPointer() { return null; },
    pointerScale() { return 1; },
    setMove(x, y) { move = { x, y }; },
    press(flag) { actions |= flag; },
    setShoot(v) { shoot = v; },
    setSprint(v) { sprint = v; },
  };
}

function steps(state, input, seconds) {
  const n = Math.round(seconds / STEP);
  for (let i = 0; i < n; i += 1) stepMatch(state, input, STEP);
}

let failures = 0;
function check(name, ok, detail) {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
  if (!ok) failures += 1;
}

// 1. Defender pressure at the goal line, seeds 1-6.
// Hold right + sprint from kickoff; the ball must not sit at Dockside's line.
const lineX = PITCH.x + PITCH.width - 60;
let docksideShots = 0;
for (let seed = 1; seed <= 6; seed += 1) {
  const state = createMatch(seed, createRandom(seed));
  const input = makeInput();
  state.phase = PHASE_PLAY;
  input.setMove(1, 0);
  input.setSprint(true);
  let dwell = 0;
  let maxDwell = 0;
  // Step until full time: the clock pauses during goal celebrations, so a fixed
  // step count undershoots the 150s of play time. Cap at 20000 steps (~333s).
  let stepped = 0;
  while (state.phase !== PHASE_FULLTIME && stepped < 20000) {
    stepMatch(state, input, STEP);
    stepped += 1;
    const owned = state.ball.owner && state.ball.owner.team === 0 && state.ball.x > lineX;
    if (owned) {
      dwell += STEP;
      if (dwell > maxDwell) maxDwell = dwell;
    } else {
      dwell = 0;
    }
  }
  docksideShots += state.shots[1];
  check(`pressure seed ${seed}: max dwell at line`, maxDwell <= 8, `${maxDwell.toFixed(2)}s`);
  check(`pressure seed ${seed}: reaches full time`, state.phase === PHASE_FULLTIME, state.phase);
}
check('pressure: Dockside still attacks', docksideShots >= 1, `${docksideShots} shots`);

// 2. Neutral shot direction, seeds 1-6.
// Forward at the box edge, no vertical move, charge 0.55s, release; the shot
// line must cross the goal line within 20px of centre.
const centreY = PITCH.y + PITCH.height / 2;
const goalX = PITCH.x + PITCH.width;
for (let seed = 1; seed <= 6; seed += 1) {
  const state = createMatch(seed, createRandom(seed));
  const input = makeInput();
  state.phase = PHASE_PLAY;
  const forward = state.teams[0].players[4];
  forward.x = PITCH.x + PITCH.width - 300;
  forward.y = PITCH.y + PITCH.height / 2 + 46;
  forward.facing = 0;
  state.ball.owner = forward;
  state.ball.x = forward.x + 17;
  state.ball.y = forward.y;
  state.controlled = forward;
  input.setMove(1, 0);
  steps(state, input, 0.25);
  input.setShoot(true);
  steps(state, input, 0.55);
  input.setShoot(false);
  steps(state, input, STEP);
  const ball = state.ball;
  if (ball.owner) {
    check(`neutral aim seed ${seed}`, false, 'shot never released');
    continue;
  }
  const t = (goalX - ball.x) / ball.vx;
  const yAtLine = ball.y + ball.vy * t;
  check(`neutral aim seed ${seed}: |y - centre| <= 20`, Math.abs(yAtLine - centreY) <= 20, `y=${yAtLine.toFixed(1)} centre=${centreY}`);
}

if (failures > 0) {
  console.log(`${failures} check(s) failed`);
  process.exit(1);
}
console.log('All regression checks passed.');
