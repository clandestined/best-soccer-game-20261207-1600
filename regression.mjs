// Deterministic regression for the T3 round-3 + round-4 fixes: defender pressure
// at the goal line, neutral shot direction, click-pass coordinates, and the
// pass-frame receiver. Node 22, stdlib only, exit 1 on failure.
// Run: node regression.mjs (needs the root package.json {"type": "module"}).

import { GOAL, MATCH_LENGTH, PITCH, STEP } from './game/src/config.js';
import { ACTION_CLICK_PASS, ACTION_PASS } from './game/src/input.js';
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
    pointerScale() { return { x: 1, y: 1 }; },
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
// Tightened in round 4: at most 2s dwell per seed (was 8s), and Dockside must
// attack on every seed, not just across the six.
const lineX = PITCH.x + PITCH.width - 60;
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
  check(`pressure seed ${seed}: max dwell at line`, maxDwell <= 2, `${maxDwell.toFixed(2)}s`);
  check(`pressure seed ${seed}: reaches full time`, state.phase === PHASE_FULLTIME, state.phase);
  check(`pressure seed ${seed}: Dockside attacks`, state.shots[1] >= 1, `${state.shots[1]} shots`);
}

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

// 3. Click-pass coordinates on a stretched viewport (1280x633, not 16:9).
// A click on a teammate's CSS position must pass to that teammate: the x and y
// scales are separate, so the middle of a 633px-tall viewport reads as the
// pitch centre (y=360), not y=316.5.
{
  const state = createMatch(4, createRandom(4));
  const input = makeInput();
  state.phase = PHASE_PLAY;
  const holder = state.teams[0].players[4];
  holder.x = PITCH.x + PITCH.width / 2;
  holder.y = centreY;
  holder.facing = 0;
  state.ball.owner = holder;
  state.ball.x = holder.x + 17;
  state.ball.y = holder.y;
  state.controlled = holder;
  // Two teammates: A up-right, B down-right. Click on A.
  const mateA = state.teams[0].players[3];
  mateA.x = holder.x + 200;
  mateA.y = centreY - 160;
  const mateB = state.teams[0].players[2];
  mateB.x = holder.x + 200;
  mateB.y = centreY + 160;
  // Viewport 1280x633: CSS = logical * (1280/1280, 633/720).
  input.clickPointer = () => ({ x: mateA.x, y: mateA.y * (633 / 720) });
  input.pointerScale = () => ({ x: 1280 / 1280, y: 720 / 633 });
  input.press(ACTION_CLICK_PASS);
  stepMatch(state, input, STEP);
  check('click-pass: targets the clicked teammate', state.ball.passTarget === mateA, `target=${state.ball.passTarget ? `#${state.ball.passTarget.number}` : 'none'} want=#${mateA.number}`);
}

// 4. Pass-frame receiver: the staged through-ball's actual target is a Harbour
// teammate, the player the frame marks fresh (not the forward it assumed).
{
  const state = createMatch(11, createRandom(11));
  const input = makeInput();
  state.phase = PHASE_PLAY;
  const back = state.teams[0].players[1];
  back.x = PITCH.x + 190;
  back.y = PITCH.y + PITCH.height / 2 - 90;
  back.facing = 0;
  back.stamina = 18;
  state.ball.owner = back;
  state.ball.x = back.x + 17;
  state.ball.y = back.y;
  state.controlled = back;
  input.setMove(1, 0);
  steps(state, input, 0.4);
  input.press(ACTION_PASS);
  steps(state, input, 0.18);
  const receiver = state.ball.passTarget;
  check('pass frame: pass has a target', receiver !== null && receiver !== undefined, receiver ? `#${receiver.number}` : 'none');
  check('pass frame: target is a Harbour teammate', receiver !== null && receiver !== undefined && receiver.team === 0, receiver ? `team ${receiver.team}` : 'none');
}

if (failures > 0) {
  console.log(`${failures} check(s) failed`);
  process.exit(1);
}
console.log('All regression checks passed.');
