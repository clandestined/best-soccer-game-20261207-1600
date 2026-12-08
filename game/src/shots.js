// The screenshot scenes behind ?shot=cover|pass|shot|goal. Each one plays the real
// rules forward from a fresh match for a fixed number of steps, steered by a scripted
// input (move, pass, hold and release a shot), so the frame is what real play looks
// like and the same seed always gives the same frame. No scene is composited: every
// pixel comes from the game code.

import { PITCH, STEP } from './config.js';
import { ACTION_PASS } from './input.js';
import { createMatch, PHASE_GOAL, PHASE_PLAY, stepMatch } from './match.js';
import { createRandom } from './random.js';
import { SCREEN_GOAL, SCREEN_PLAY } from './render.js';

/** A scripted input the scenes drive the match with, one step at a time. */
function scriptedInput() {
  let move = { x: 0, y: 0 };
  let actions = 0;
  let shoot = false;
  return {
    moveVector() {
      return move;
    },
    sprinting() {
      return false;
    },
    shootHeld() {
      return shoot;
    },
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
    pointer() {
      return null;
    },
    pointerScale() {
      return 1;
    },
    setMove(x, y) {
      move = { x, y };
    },
    press(flag) {
      actions |= flag;
    },
    setShoot(value) {
      shoot = value;
    },
  };
}

function steps(state, input, seconds) {
  const n = Math.round(seconds / STEP);
  for (let i = 0; i < n; i += 1) stepMatch(state, input, STEP);
}

/**
 * Kick off and play five seconds as the human (Harbour Lights) with a scripted
 * input: dribble upfield, slip a pass, keep the move going. The cover must show
 * the human as Harbour Lights — the demo drives both teams, so it cannot
 * promise which shirt the HUD names.
 */
function stageCover() {
  const state = createMatch(9, createRandom(9));
  const input = scriptedInput();
  state.phase = PHASE_PLAY;
  input.setMove(1, 0);
  steps(state, input, 0.8);
  input.press(ACTION_PASS);
  steps(state, input, 4.2);
  return { state, screen: SCREEN_PLAY };
}

/** A through-ball in flight: the defender at the back slips it long to the runner. */
function stagePass() {
  const state = createMatch(11, createRandom(11));
  const input = scriptedInput();
  state.phase = PHASE_PLAY;
  // The left-back has the ball deep; the forward is far ahead making a run, so the
  // pass travels most of the pitch before it arrives.
  const back = state.teams[0].players[1];
  back.x = PITCH.x + 190;
  back.y = PITCH.y + PITCH.height / 2 - 90;
  back.facing = 0;
  state.ball.owner = back;
  state.ball.x = back.x + 17;
  state.ball.y = back.y;
  state.controlled = back;
  input.setMove(1, 0);
  steps(state, input, 0.4);
  input.press(ACTION_PASS);
  // Catch the pass mid-flight: it travels ~0.8 s to the runner.
  steps(state, input, 0.18);
  return { state, screen: SCREEN_PLAY };
}

/** A shot rising: the forward, placed at the edge of the box, charges and looses it. */
function stageShotScene() {
  const state = createMatch(5, createRandom(5));
  const input = scriptedInput();
  state.phase = PHASE_PLAY;
  const forward = state.teams[0].players[4];
  forward.x = PITCH.x + PITCH.width - 300;
  forward.y = PITCH.y + PITCH.height / 2 + 46;
  forward.facing = 0;
  state.ball.owner = forward;
  state.ball.x = forward.x + 17;
  state.ball.y = forward.y;
  state.controlled = forward;
  // Dribble in while charging: standing still to charge gets the forward tackled.
  input.setMove(1, 0);
  steps(state, input, 0.25);
  input.setShoot(true);
  steps(state, input, 0.55);
  input.setShoot(false);
  // Catch the shot just after it leaves the boot, still rising.
  steps(state, input, 0.12);
  return { state, screen: SCREEN_PLAY };
}

/** A goal: a close-range finish, caught just as the crowd erupts. */
function stageGoal() {
  const state = createMatch(3, createRandom(3));
  const input = scriptedInput();
  state.phase = PHASE_PLAY;
  const forward = state.teams[0].players[4];
  forward.x = PITCH.x + PITCH.width - 210;
  forward.y = PITCH.y + PITCH.height / 2 + 8;
  forward.facing = 0;
  state.ball.owner = forward;
  state.ball.x = forward.x + 17;
  state.ball.y = forward.y;
  state.controlled = forward;
  // Dribble in while charging: standing still to charge gets the forward tackled.
  input.setMove(1, 0);
  steps(state, input, 0.2);
  input.setShoot(true);
  steps(state, input, 0.5);
  input.setShoot(false);
  // Step until the ball crosses the line and the celebration starts.
  let waited = 0;
  while (state.phase !== PHASE_GOAL && waited < 2) {
    stepMatch(state, input, STEP);
    waited += STEP;
  }
  if (state.phase === PHASE_GOAL) steps(state, input, 0.55);
  return { state, screen: state.phase === PHASE_GOAL ? SCREEN_GOAL : SCREEN_PLAY };
}

/**
 * Set up the named scene (cover, pass, shot or goal; any other name is cover) and
 * return the state and the screen to draw over it.
 */
export function stageShot(name) {
  if (name === 'pass') return stagePass();
  if (name === 'shot') return stageShotScene();
  if (name === 'goal') return stageGoal();
  return stageCover();
}
