// Deterministic regression for the T3 round-3 + round-4 fixes: defender pressure
// at the goal line, neutral shot direction, click-pass coordinates, the
// pass-frame receiver, and the cover caught mid-charge. Node 22, stdlib only,
// exit 1 on failure.
// Run: node regression.mjs (needs the root package.json {"type": "module"}).

import { GOAL, MATCH_LENGTH, PITCH, STEP } from './game/src/config.js';
import { ACTION_CLICK_PASS, ACTION_PASS } from './game/src/input.js';
import { createMatch, PHASE_FULLTIME, PHASE_PLAY, stepMatch } from './game/src/match.js';
import { createRandom } from './game/src/random.js';
import { stageShot } from './game/src/shots.js';

function makeInput() {
  let move = { x: 0, y: 0 };
  let actions = 0;
  let shoot = false;
  let sprint = false;
  let pointer = null;
  let click = null;
  return {
    moveVector() { return move; },
    sprinting() { return sprint; },
    shootHeld() { return shoot; },
    takeActions() { const t = actions; actions = 0; return t; },
    pointer() { return pointer; },
    clickPointer() { return click; },
    pointerScale() { return { x: 1, y: 1 }; },
    setMove(x, y) { move = { x, y }; },
    press(flag) { actions |= flag; },
    setShoot(v) { shoot = v; },
    setSprint(v) { sprint = v; },
    setPointer(x, y) { pointer = { x, y }; },
    setClick(x, y) { click = { x, y }; },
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
// pitch centre (y=360), not y=316.5. Both teammates are clicked, on fresh
// states: the geometry is deliberately asymmetric (A almost level with the
// holder, B well below him), so one shared scale would send the B click to A
// instead — verified: with a single scale the B click targets #8, not #3.
function clickPassTarget(mate) {
  const state = createMatch(4, createRandom(4));
  const input = makeInput();
  state.phase = PHASE_PLAY;
  const holder = state.teams[0].players[4];
  holder.x = 400;
  holder.y = centreY;
  holder.facing = 0;
  state.ball.owner = holder;
  state.ball.x = holder.x + 17;
  state.ball.y = holder.y;
  state.controlled = holder;
  const mateA = state.teams[0].players[3];
  mateA.x = 760;
  mateA.y = centreY + 20;
  const mateB = state.teams[0].players[2];
  mateB.x = 760;
  mateB.y = centreY + 140;
  // Viewport 1280x633: CSS = logical * (1280/1280, 633/720).
  const target = mate === 'A' ? mateA : mateB;
  input.clickPointer = () => ({ x: target.x, y: target.y * (633 / 720) });
  input.pointerScale = () => ({ x: 1280 / 1280, y: 720 / 633 });
  input.press(ACTION_CLICK_PASS);
  stepMatch(state, input, STEP);
  return { got: state.ball.passTarget, want: target };
}
{
  const a = clickPassTarget('A');
  check('click-pass: click on A passes to A', a.got === a.want, `target=${a.got ? `#${a.got.number}` : 'none'} want=#${a.want.number}`);
  const b = clickPassTarget('B');
  check('click-pass: click on B passes to B', b.got === b.want, `target=${b.got ? `#${b.got.number}` : 'none'} want=#${b.want.number}`);
}

/** Distance from a point to a segment, and where along it the closest point is. */
function distToSeg(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len2 = dx * dx + dy * dy;
  let t = len2 ? ((px - x1) * dx + (py - y1) * dy) / len2 : 0;
  t = Math.max(0, Math.min(1, t));
  return { d: Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy)), t };
}

// 4. Pass-frame receiver: the staged pass is a real played pass whose actual
// target is #8, the player the frame marks fresh — not the forward the staging
// assumed. Control stays with the receiver, both ends show their real stamina
// (passer gassed, receiver fresh), a defender stands beaten off the lane
// behind the ball, and stepping the frame forward the receiver traps it: the
// pass arrives, it is not picked off after the shutter.
{
  const { state } = stageShot('pass');
  const passer = state.teams[0].players[1];
  const receiver = state.ball.passTarget;
  check('pass frame: pass has a target', receiver !== null && receiver !== undefined, receiver ? `#${receiver.number}` : 'none');
  check('pass frame: target is #8, a Harbour teammate', receiver !== null && receiver !== undefined && receiver.number === 8 && receiver.team === 0, receiver ? `#${receiver.number} team ${receiver.team}` : 'none');
  check('pass frame: control stays with the receiver', state.controlled === receiver, state.controlled ? `#${state.controlled.number}` : 'none');
  check('pass frame: passer is gassed', passer.stamina < 30, `${passer.stamina.toFixed(1)}%`);
  check('pass frame: receiver is fresh', receiver !== null && receiver !== undefined && receiver.stamina >= 90, receiver ? `${receiver.stamina.toFixed(1)}%` : 'none');
  check('pass frame: ball is loose mid-flight', state.ball.owner === null, state.ball.owner ? `#${state.ball.owner.number} owns it` : 'loose');
  check('pass frame: both ends are marked for stamina arcs', Array.isArray(state.staminaMarks) && state.staminaMarks.includes(passer) && state.staminaMarks.includes(receiver), (state.staminaMarks || []).map((p) => `#${p.number}`).join(','));
  const defender = state.teams[1].players[1];
  const lane = distToSeg(defender.x, defender.y, passer.x, passer.y, receiver.x, receiver.y);
  const ballT = distToSeg(state.ball.x, state.ball.y, passer.x, passer.y, receiver.x, receiver.y);
  check('pass frame: a defender stands beaten off the lane', lane.d >= 30 && lane.d <= 70 && lane.t < ballT.t, `#${defender.number} ${lane.d.toFixed(0)}px off lane at t=${lane.t.toFixed(2)}, ball t=${ballT.t.toFixed(2)}`);
  const fwd = makeInput();
  let guard = 0;
  while (state.ball.owner === null && guard < 150) {
    stepMatch(state, fwd, STEP);
    guard += 1;
  }
  check('pass frame: the pass arrives at the receiver', state.ball.owner === receiver, state.ball.owner ? `claimed by #${state.ball.owner.number} (${state.ball.owner.team === 0 ? 'HAR' : 'DOC'})` : 'never claimed');
}

// 5. Cover frame: the duel, not the wind-up. The ball has just left the foot
// toward the bottom corner, the keeper is already diving across to meet it,
// and the big stamina labels are off this frame.
{
  const { state } = stageShot('cover');
  check('cover frame: ball is loose in flight', state.ball.owner === null, state.ball.owner ? `#${state.ball.owner.number} owns it` : 'loose');
  check('cover frame: ball travels toward the goal', state.ball.vx > 200, `vx=${state.ball.vx.toFixed(0)}`);
  check('cover frame: ball heads for the bottom corner', state.ball.vy > 0, `vy=${state.ball.vy.toFixed(0)}`);
  const keeper = state.teams[1].players[0];
  check('cover frame: keeper is diving across', keeper.diving === true, keeper.diving ? 'diving' : 'set');
  check('cover frame: keeper dive has a direction', keeper.targetX !== undefined && keeper.targetY !== undefined && Math.hypot(keeper.targetX - keeper.x, keeper.targetY - keeper.y) > 4, `target=(${keeper.targetX},${keeper.targetY}) keeper@(${keeper.x.toFixed(0)},${keeper.y.toFixed(0)})`);
  check('cover frame: keeper is in the goal', Math.abs(keeper.x - (PITCH.x + PITCH.width)) < 120, `keeper@(${keeper.x.toFixed(0)},${keeper.y.toFixed(0)})`);
  check('cover frame: stamina labels are hidden', state.hideStaminaLabels === true, state.hideStaminaLabels ? 'hidden' : 'shown');
}

// 5. Stamina marks lifecycle, through stepMatch only: the marks come from the
// live game loop, never from a staged frame writing them. Before the pass they
// name the carrier and the teammate its aim would reach; while the ball
// travels they name passer and receiver; once the opponent owns the ball they
// clear.
{
  const state = createMatch(7, createRandom(7));
  const input = makeInput();
  state.phase = PHASE_PLAY;
  const holder = state.teams[0].players[4];
  holder.x = 400;
  holder.y = centreY;
  holder.facing = 0;
  state.ball.owner = holder;
  state.ball.x = holder.x + 17;
  state.ball.y = holder.y;
  state.controlled = holder;
  // A teammate well to the right, so the pass is fast enough that the passer
  // cannot trap it back at once (a short slow ball is reclaimed immediately).
  const mate = state.teams[0].players[3];
  mate.x = 700;
  mate.y = centreY + 20;
  // Aim right at the teammate, step once, before any pass.
  input.setMove(1, 0);
  stepMatch(state, input, STEP);
  const beforeTarget = state.staminaMarks && state.staminaMarks[1];
  check('marks: carrier + target before the pass', Array.isArray(state.staminaMarks) && state.staminaMarks[0] === holder && beforeTarget !== undefined && beforeTarget.team === 0, (state.staminaMarks || []).map((p) => `#${p.number}`).join(','));
  // Pass, step once so the pass is made, then into the flight.
  input.press(ACTION_PASS);
  stepMatch(state, input, STEP);
  const passer = state.ball.lastTouch;
  const receiver = state.ball.passTarget;
  check('marks: pass is away, ball loose', state.ball.owner === null && receiver !== null && receiver !== undefined, `owner=${state.ball.owner ? `#${state.ball.owner.number}` : 'none'} target=${receiver ? `#${receiver.number}` : 'none'}`);
  steps(state, input, 0.1);
  check('marks: passer + receiver while the ball travels', Array.isArray(state.staminaMarks) && state.staminaMarks.includes(passer) && state.staminaMarks.includes(receiver), (state.staminaMarks || []).map((p) => `#${p.number}`).join(','));
  // The opponent wins it: hand the ball to a Dockside player and step once.
  const dock = state.teams[1].players[2];
  state.ball.owner = dock;
  state.ball.x = dock.x;
  state.ball.y = dock.y;
  state.ball.passTarget = null;
  stepMatch(state, input, STEP);
  check('marks: cleared once the opponent owns the ball', state.staminaMarks === null, state.staminaMarks ? (state.staminaMarks || []).map((p) => `#${p.number}`).join(',') : 'null');
}

// 6. Mouse-to-keyboard transition, in the SAME state: hover B, move toward A,
// release the move, X passes per facing (not to the hovered B); on a reset,
// a click to B passes to B. X never follows the pointer.
{
  const state = createMatch(9, createRandom(9));
  const input = makeInput();
  state.phase = PHASE_PLAY;
  const holder = state.teams[0].players[4];
  holder.x = 400;
  holder.y = centreY;
  holder.facing = 0;
  state.ball.owner = holder;
  state.ball.x = holder.x + 17;
  state.ball.y = holder.y;
  state.controlled = holder;
  const mateA = state.teams[0].players[3];
  mateA.x = 700;
  mateA.y = centreY + 20;
  const mateB = state.teams[0].players[2];
  mateB.x = 700;
  mateB.y = centreY + 140;
  // Hover B: the preview follows the pointer.
  input.setPointer(mateB.x, mateB.y);
  stepMatch(state, input, STEP);
  check('input switch: hover B previews B', Array.isArray(state.staminaMarks) && state.staminaMarks[1] === mateB, (state.staminaMarks || []).map((p) => `#${p.number}`).join(','));
  check('input switch: hover B has no click icon (preview agrees)', state.clickCandidate === null, state.clickCandidate ? `#${state.clickCandidate.number}` : 'null');
  // Move toward A: the preview follows the move, not the pointer.
  input.setMove(1, 0);
  stepMatch(state, input, STEP);
  check('input switch: moving previews A', Array.isArray(state.staminaMarks) && state.staminaMarks[1] === mateA, (state.staminaMarks || []).map((p) => `#${p.number}`).join(','));
  check('input switch: moving shows the click candidate B', state.clickCandidate === mateB, state.clickCandidate ? `#${state.clickCandidate.number}` : 'null');
  // Release the move: the preview STAYS on A. The pointer has not moved since
  // the keyboard was used, so a stale hover never pulls it back to B.
  input.setMove(0, 0);
  stepMatch(state, input, STEP);
  check('input switch: released move still previews A, not stale B', Array.isArray(state.staminaMarks) && state.staminaMarks[1] === mateA, (state.staminaMarks || []).map((p) => `#${p.number}`).join(','));
  check('input switch: released move still shows the click candidate B', state.clickCandidate === mateB, state.clickCandidate ? `#${state.clickCandidate.number}` : 'null');
  // A new pointer movement hands the preview back to the pointer.
  input.setPointer(mateB.x + 10, mateB.y + 10);
  stepMatch(state, input, STEP);
  check('input switch: new pointer movement previews B again', Array.isArray(state.staminaMarks) && state.staminaMarks[1] === mateB, (state.staminaMarks || []).map((p) => `#${p.number}`).join(','));
  check('input switch: new pointer movement clears the click icon', state.clickCandidate === null, state.clickCandidate ? `#${state.clickCandidate.number}` : 'null');
  // Press X: the pass goes per facing (to A), not to the hovered B.
  input.press(ACTION_PASS);
  stepMatch(state, input, STEP);
  check('input switch: X passes per facing to A, not hovered B', state.ball.passTarget === mateA, `target=${state.ball.passTarget ? `#${state.ball.passTarget.number}` : 'none'} want=#${mateA.number}`);
  // Once the ball is away, the click icon clears (the choice is made) while
  // the stamina marks stay for the pass in flight.
  check('input switch: click icon clears once the ball is away', state.clickCandidate === null, state.clickCandidate ? `#${state.clickCandidate.number}` : 'null');
  check('input switch: stamina marks stay for the pass in flight', Array.isArray(state.staminaMarks) && state.staminaMarks[1] === mateA, (state.staminaMarks || []).map((p) => `#${p.number}`).join(','));
}
{
  // On a reset, a click to B passes to B.
  const state = createMatch(10, createRandom(10));
  const input = makeInput();
  state.phase = PHASE_PLAY;
  const holder = state.teams[0].players[4];
  holder.x = 400;
  holder.y = centreY;
  holder.facing = 0;
  state.ball.owner = holder;
  state.ball.x = holder.x + 17;
  state.ball.y = holder.y;
  state.controlled = holder;
  const mateA = state.teams[0].players[3];
  mateA.x = 700;
  mateA.y = centreY + 20;
  const mateB = state.teams[0].players[2];
  mateB.x = 700;
  mateB.y = centreY + 140;
  input.setClick(mateB.x, mateB.y);
  input.press(ACTION_CLICK_PASS);
  stepMatch(state, input, STEP);
  check('input switch: click to B passes to B', state.ball.passTarget === mateB, `target=${state.ball.passTarget ? `#${state.ball.passTarget.number}` : 'none'} want=#${mateB.number}`);
}

if (failures > 0) {
  console.log(`${failures} check(s) failed`);
  process.exit(1);
}
console.log('All regression checks passed.');
