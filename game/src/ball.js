// The ball: how it rolls, flies, bounces off the boards and is owned. The pitch has
// boards, street-football style, so a ball that misses the goal mouth bounces back in
// instead of going out; only a ball crossing the line inside the mouth, under the bar,
// is a goal. Height (z) is what makes a shot rise: the ball draws above its shadow
// and its shadow shrinks as it climbs.

import { BALL, GOAL, PITCH } from './config.js';

export function createBall() {
  return {
    x: PITCH.x + PITCH.width / 2,
    y: PITCH.y + PITCH.height / 2,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    /** The player dribbling it, or null when it is loose. */
    owner: null,
    /** Who kicked it last, so it is not blocked by their own feet on release. */
    lastTouch: null,
    /** The teammate a pass is travelling to, or null. */
    passTarget: null,
    /** Fading trail of recent positions, for the pass-that-travels and the ball at speed. */
    trail: [],
    spin: 0,
  };
}

/** Put the ball at the centre spot, still, owned by nobody. */
export function resetBall(ball) {
  ball.x = PITCH.x + PITCH.width / 2;
  ball.y = PITCH.y + PITCH.height / 2;
  ball.z = 0;
  ball.vx = 0;
  ball.vy = 0;
  ball.vz = 0;
  ball.owner = null;
  ball.lastTouch = null;
  ball.passTarget = null;
  ball.trail.length = 0;
}

/** How fast the ball is travelling across the ground, in px/s. */
export function ballSpeed(ball) {
  return Math.hypot(ball.vx, ball.vy);
}

/** Step the ball one fixed step: friction, gravity, boards, and the trail. */
export function stepBall(ball, dt) {
  if (ball.owner) {
    // A dribbled ball rides just ahead of its owner; its trail still records the run.
    ball.vx = 0;
    ball.vy = 0;
    ball.vz = 0;
    ball.z = 0;
  } else {
    const drag = ball.z > 0 ? BALL.airFriction : BALL.friction;
    const damp = Math.max(0, 1 - drag * dt);
    ball.vx *= damp;
    ball.vy *= damp;
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;
    if (ball.z > 0 || ball.vz !== 0) {
      ball.vz -= BALL.gravity * dt;
      ball.z += ball.vz * dt;
      if (ball.z <= 0) {
        ball.z = 0;
        // A bouncing ball loses some of its rise; a soft landing stays down.
        ball.vz = ball.vz < -140 ? -ball.vz * 0.35 : 0;
      }
    }
    // Boards: bounce off the touchlines and the goal line outside the mouth.
    const left = PITCH.x;
    const right = PITCH.x + PITCH.width;
    const top = PITCH.y;
    const bottom = PITCH.y + PITCH.height;
    const centreY = PITCH.y + PITCH.height / 2;
    const inMouth = Math.abs(ball.y - centreY) < GOAL.halfWidth;
    if (ball.x < left && !(inMouth && ball.z < GOAL.crossbar)) {
      ball.x = left;
      ball.vx = Math.abs(ball.vx) * 0.55;
    }
    if (ball.x > right && !(inMouth && ball.z < GOAL.crossbar)) {
      ball.x = right;
      ball.vx = -Math.abs(ball.vx) * 0.55;
    }
    if (ball.y < top) {
      ball.y = top;
      ball.vy = Math.abs(ball.vy) * 0.55;
    }
    if (ball.y > bottom) {
      ball.y = bottom;
      ball.vy = -Math.abs(ball.vy) * 0.55;
    }
    if (Math.abs(ball.vx) < 4 && Math.abs(ball.vy) < 4 && ball.z === 0) {
      ball.vx = 0;
      ball.vy = 0;
    }
  }
  ball.trail.push({ x: ball.x, y: ball.y, z: ball.z });
  if (ball.trail.length > 14) ball.trail.shift();
  ball.spin += ballSpeed(ball) * dt * 0.02;
}

/**
 * Has the ball crossed a goal line inside the mouth and under the crossbar?
 * Returns 0 for the left goal (team 1 scores), 1 for the right goal (team 0 scores),
 * or -1 for no goal.
 */
export function crossedGoalLine(ball) {
  const centreY = PITCH.y + PITCH.height / 2;
  if (Math.abs(ball.y - centreY) >= GOAL.halfWidth) return -1;
  if (ball.z >= GOAL.crossbar) return -1;
  if (ball.x <= PITCH.x - 2) return 0;
  if (ball.x >= PITCH.x + PITCH.width + 2) return 1;
  return -1;
}
