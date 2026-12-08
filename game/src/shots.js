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
 * The cover is the duel, not the wind-up: the ball has just left the forward's
 * foot toward the bottom corner and the keeper is already diving across to
 * meet it. The goal frame gives the payoff; this one sells the duel. The big
 * stamina labels stay off this frame, so the numbers never outshine the shot.
 */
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
  steps(state, input, 0.4);
  // Release toward the bottom corner (hold down while letting go), then catch
  // the ball mid-flight with the keeper already diving across. Never released
  // at the old charging pose: the duel reads better than the wind-up.
  input.setMove(0, 1);
  input.setShoot(false);
  steps(state, input, 0.15);
  state.hideStaminaLabels = true;
  return { state, screen: SCREEN_PLAY };
}

/** A ball up the line in flight: the tired left-back slips it to the fresh
 * midfielder ahead of him, past a defender who is already beaten. */
function stagePass() {
  const state = createMatch(11, createRandom(11));
  const input = scriptedInput();
  state.phase = PHASE_PLAY;
  // The left-back has the ball high up the left touchline; the midfielder is
  // ahead of him on the same side, so the pass is a short, fast ball the
  // pressing forward cannot cut out: the old long diagonal was picked off by
  // him 0.27 s after the frame, so the frame showed a pass that never arrived.
  // Verified by search: with this geometry the ball is trapped by #8 and the
  // nearest Dockside player never comes within 48 px of it.
  const back = state.teams[0].players[1];
  back.x = PITCH.x + 190;
  back.y = PITCH.y + PITCH.height / 2 - 140;
  back.facing = 0;
  back.stamina = 22; // Tired passer: ~24% when the frame is caught.
  const runner = state.teams[0].players[3];
  runner.x = PITCH.x + 420;
  runner.y = PITCH.y + PITCH.height / 2 - 120;
  state.ball.owner = back;
  state.ball.x = back.x + 17;
  state.ball.y = back.y;
  state.controlled = back;
  input.setMove(1, 0);
  // No dribble-in: the pass goes on the first step, before the pressing
  // forward has closed onto the lane. A 0.4 s dribble lets him cut it out.
  input.press(ACTION_PASS);
  // Catch the pass mid-flight: ~0.43 s to the runner, frame at 0.18 s.
  steps(state, input, 0.18);
  // The actual receiver the rules picked, and control stays with him, as in
  // real play: the frame is about him taking it, not the forward it assumed.
  // Both ends of the pass show their real stamina: the passer gassed, the
  // receiver fresh (he has only run onto the ball). The marks themselves come
  // from the live game loop (driveControlled + stepMatch), never written here:
  // writing them in the staging would let the ring assertions stay green even
  // if the live marking broke.
  const receiver = state.ball.passTarget;
  // A defender beaten: the Dockside left-back, a step off the lane behind
  // the ball — the pass has just gone past him and he cannot get back to it.
  // This is a frame position, not a rule step: the pass itself is played by
  // the rules and still arrives (the regression steps the staged state
  // forward and the receiver traps it), and a defender standing here, beaten
  // behind a ball travelling away from him, is a position real play produces.
  if (receiver) {
    const dx = receiver.x - back.x;
    const dy = receiver.y - back.y;
    const len = Math.hypot(dx, dy) || 1;
    // Perpendicular to the lane, pointing down toward the pitch centre: the
    // lane runs along the top of the pitch, so the beaten man stands below it.
    let px = -dy / len;
    let py = dx / len;
    if (py < 0) {
      px = -px;
      py = -py;
    }
    const defender = state.teams[1].players[1];
    defender.x = back.x + dx * 0.3 + px * 50;
    defender.y = back.y + dy * 0.3 + py * 50;
    defender.facing = Math.atan2(state.ball.y - defender.y, state.ball.x - defender.x);
    defender.vx = 0;
    defender.vy = 0;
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
