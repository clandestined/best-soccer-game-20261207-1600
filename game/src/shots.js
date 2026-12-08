// The screenshot scenes behind ?shot=cover|pass|shot|goal|fulltime. Each one plays
// the real rules forward from a fresh match for a fixed number of steps, steered by
// a scripted input (move, pass, hold and release a shot), so the frame is what real
// play looks like and the same seed always gives the same frame. No scene is
// composited: every pixel comes from the game code.

import { PITCH, STEP } from './config.js';
import { ACTION_PASS } from './input.js';
import { createMatch, PHASE_FULLTIME, PHASE_GOAL, PHASE_PLAY, stepMatch } from './match.js';
import { createRandom } from './random.js';
import { SCREEN_FULLTIME, SCREEN_GOAL, SCREEN_PLAY } from './render.js';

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
    clickPointer() {
      return null;
    },
    pointerScale() {
      return { x: 1, y: 1 };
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
/** The cover is the shot being lined up, not the release: the forward holds the
 * charge at the edge of the box, power meter and aim reticle visible, keeper
 * already set. The goal frame gives the payoff; this one sells the tension. */
function stageCover() {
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
  // Hold the charge and stop: the frame catches the aim being picked, power
  // meter and reticle on screen, keeper visible. Never released here.
  steps(state, input, 0.4);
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
  back.stamina = 18; // Tired passer: the frame shows a gassed player slipping it long.
  state.ball.owner = back;
  state.ball.x = back.x + 17;
  state.ball.y = back.y;
  state.controlled = back;
  input.setMove(1, 0);
  steps(state, input, 0.4);
  input.press(ACTION_PASS);
  // Catch the pass mid-flight: it travels ~0.8 s to the runner.
  steps(state, input, 0.18);
  // Mark the actual receiver fresh, and show stamina on both ends of the pass:
  // the target the rules picked, not the forward the staging assumed. Control
  // stays wherever the match put it, so the frame is reproducible in play.
  const receiver = state.ball.passTarget;
  if (receiver) {
    receiver.stamina = 100;
    state.staminaMarks = [back, receiver];
  }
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
  // Aim the bottom corner: a neutral centre shot is saved by the keeper, and
  // on this seed the keeper reads the top corner. (Verified: seed 3 scores low.)
  input.setMove(1, 1);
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

/** Full time: a real demo match played to the whistle, so the final screen
 * shows a score, stats and the play-again prompt from a match that finished.
 * Seed 7 over 30 seconds ends 2:0 to Harbour Lights. */
function stageFullTime() {
  const state = createMatch(7, createRandom(7), 30);
  state.phase = PHASE_PLAY;
  let waited = 0;
  while (state.phase !== PHASE_FULLTIME && waited < 240) {
    stepMatch(state, null, STEP);
    waited += STEP;
  }
  return { state, screen: SCREEN_FULLTIME };
}

/**
 * Set up the named scene (cover, pass, shot, goal or fulltime; any other name is
 * cover) and return the state and the screen to draw over it.
 */
export function stageShot(name) {
  if (name === 'pass') return stagePass();
  if (name === 'shot') return stageShotScene();
  if (name === 'goal') return stageGoal();
  if (name === 'fulltime') return stageFullTime();
  return stageCover();
}
