// The match: the state machine that turns players and a ball into a game. It owns
// the clock, the score, kickoffs, goals, the celebration and full time, and the two
// verbs that make it soccer: passing (a ball that travels to a teammate's run) and
// shooting (a charged shot that rises). The human always plays Harbour Lights: when
// Dockside win the ball, control stays with a Harbour defender and the Dockside
// carrier runs the same AI decisions the demo uses. Space cycles to the nearest
// teammate instead.

import {
  BALL, CELEBRATION, GOAL, MATCH_LENGTH, PASS, PITCH, PLAYER, SHOT, STAMINA, STEP,
} from './config.js';
import { ACTION_CLICK_PASS, ACTION_PASS, ACTION_SWITCH } from './input.js';
import { ballSpeed, createBall, crossedGoalLine, resetBall, stepBall } from './ball.js';
import { decideAi, movePlayer, nearestOpponent, nearestTeammate } from './players.js';
import { attackedGoal, createTeams, defendedGoal } from './teams.js';

export const PHASE_TITLE = 'title';
export const PHASE_PLAY = 'play';
export const PHASE_GOAL = 'goal';
export const PHASE_FULLTIME = 'fulltime';

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function angleTo(from, to) {
  return Math.atan2(to.y - from.y, to.x - from.x);
}

/** A fresh match: teams at kickoff, the home forward with the ball, clock at 0:00. */
export function createMatch(seed, random, length = MATCH_LENGTH) {
  const teams = createTeams();
  const ball = createBall();
  const state = {
    seed,
    random,
    length,
    time: 0,
    score: [0, 0],
    phase: PHASE_TITLE,
    phaseTime: 0,
    teams,
    ball,
    controlled: teams[0].players[4],
    /** 0..1 while a shot is being charged, and who is charging it. */
    charge: 0,
    charging: null,
    /** Where the current shot is aimed on the goal line, for the aim target. */
    aimY: null,
    /** Players whose stamina arc the render draws: the carrier and the
     * teammate its pass would reach, live in play, kept while the ball
     * travels. Never written by a staged frame. */
    staminaMarks: null,
    /** Last input device ('keyboard' | 'pointer' | null) and the pointer
     * position last seen, so the pass preview sticks to the device actually
     * used: a stale hover never pulls it back after the keyboard was used. */
    lastInputDevice: null,
    lastPointer: null,
    /** Hide the stamina % pills (arcs still draw): the cover shows the duel,
     * not the labels, so the big numbers never dominate the hero frame. */
    hideStaminaLabels: false,
    /** The click candidate: what a click would select, when it differs from
     * the preview target. The renderer marks it with a small mouse icon, so
     * the player sees both receivers instead of one. */
    clickCandidate: null,
    /** The crowd's excitement, 0 calm to 1 erupting; the render reads it. */
    crowd: 0,
    /** Confetti pieces thrown on a goal: {x, y, vx, vy, colour, life}. */
    confetti: [],
    /** Banner text the render shows, or '' when none. */
    banner: '',
    bannerSub: '',
    /** Last goal's scorer, for the banner. */
    lastScorer: null,
    /** Shots taken and goals, for the full-time screen. */
    shots: [0, 0],
    passes: [0, 0],
    /** Seconds the current carrier has been pressed, for the tackle. */
    pressClock: 0,
    /** Seconds of kickoff grace left: nobody can be tackled straight from kickoff. */
    kickoffGrace: 0,
    /** Sound hooks main.js attaches; no-ops until it does, so logic never needs audio. */
    audioPass: () => {},
    audioShoot: () => {},
    audioGoal: () => {},
    audioWhistle: () => {},
    /** Which team kicks off next. */
    kickoffTeam: 0,
    /** The human always plays Harbour Lights (team 0); Dockside is AI-only. */
    humanTeam: 0,
    /** The team that scored the last goal; the conceding team restarts. */
    lastScoringTeam: null,
  };
  placeKickoff(state, 0);
  return state;
}

/** Line both teams up and give the kicking-off forward the ball. */
export function placeKickoff(state, teamIndex) {
  for (const team of state.teams) {
    for (const p of team.players) {
      p.x = p.homeX;
      p.y = p.homeY;
      p.vx = 0;
      p.vy = 0;
      p.stamina = Math.min(STAMINA.max, p.stamina + 25);
      p.pressTime = 0;
      p.tackleCooldown = 0;
      p.targetX = p.homeX;
      p.targetY = p.homeY;
      p.wantSprint = false;
    }
  }
  resetBall(state.ball);
  const forward = state.teams[teamIndex].players[4];
  forward.x = PITCH.x + PITCH.width / 2 - (teamIndex === 0 ? 26 : -26);
  forward.y = PITCH.y + PITCH.height / 2;
  state.ball.owner = forward;
  state.ball.x = forward.x + (teamIndex === 0 ? 16 : -16);
  state.ball.y = forward.y;
  // The human stays Harbour Lights whatever the restart: when Dockside kick off,
  // the human takes the Harbour player nearest the ball instead of the opponent.
  state.controlled = teamIndex === state.humanTeam
    ? forward
    : nearestTeammate(state.teams[state.humanTeam], state.ball.x, state.ball.y, null);
  state.charge = 0;
  state.charging = null;
  state.aimY = null;
  state.staminaMarks = null;
  state.clickCandidate = null;
  state.kickoffTeam = teamIndex;
  // A second of grace: the other forward starts a sprint away, so without this
  // the kickoff carrier is tackled before the human can touch a key.
  state.kickoffGrace = 1.2;
  state.pressClock = 0;
}

/** Match minutes shown on the clock: 90 over the whole match length. */
export function clockMinutes(state) {
  return (state.time / state.length) * 90;
}

export function clockText(state) {
  const mins = clockMinutes(state);
  const m = Math.floor(mins);
  const s = Math.floor((mins - m) * 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function halfText(state) {
  if (state.phase === PHASE_FULLTIME) return 'FULL TIME';
  return clockMinutes(state) < 45 ? '1ST HALF' : '2ND HALF';
}

/**
 * Pick the teammate a pass should go to: the one best aligned with `aim` (a unit
 * vector) inside the pass range, favouring a forward run over a safe sideways ball.
 * When nobody lies forward of the passer, fall back to the nearest teammate, so a
 * pass always finds someone instead of dying at the passer's feet.
 * Returns null only when nobody is a sensible target at all.
 */
export function pickPassTarget(state, passer, aim) {
  const team = state.teams[passer.team];
  let best = null;
  let bestScore = -Infinity;
  let nearest = null;
  let nearestD = Infinity;
  for (const mate of team.players) {
    if (mate === passer || mate.isKeeper) continue;
    const dx = mate.x - passer.x;
    const dy = mate.y - passer.y;
    const dist = Math.hypot(dx, dy);
    if (dist > PASS.maxRange || dist < 20) continue;
    if (dist < nearestD) {
      nearestD = dist;
      nearest = mate;
    }
    const align = (dx * aim.x + dy * aim.y) / dist;
    if (align < -0.25) continue;
    const forward = mate.team === 0 ? dx : -dx;
    const score = align * 2 + (forward > 0 ? 0.5 : 0) - dist / 900;
    if (score > bestScore) {
      bestScore = score;
      best = mate;
    }
  }
  return best ?? nearest;
}

/** Strike a pass: the ball travels to a point ahead of the receiver's run. */
export function passBall(state, passer, aim) {
  const target = pickPassTarget(state, passer, aim);
  if (!target) return false;
  const ball = state.ball;
  const tired = passer.stamina < STAMINA.tiredBelow;
  const leadX = target.x + target.vx * PASS.leadTime;
  const leadY = target.y + target.vy * PASS.leadTime;
  const dx = leadX - ball.x;
  const dy = leadY - ball.y;
  const dist = Math.hypot(dx, dy) || 1;
  const error = (tired ? 0.09 : 0.025) * (state.random() - 0.5) * 2;
  const angle = Math.atan2(dy, dx) + error;
  const flight = clamp(dist / BALL.passSpeed, 0.18, 1.1);
  ball.vx = Math.cos(angle) * (dist / flight);
  ball.vy = Math.sin(angle) * (dist / flight);
  ball.vz = 0;
  ball.z = 0;
  ball.owner = null;
  ball.lastTouch = passer;
  ball.passTarget = target;
  ball.trail.length = 0;
  state.passes[passer.team] += 1;
  // Only a Harbour pass moves the human's control to the receiver; a Dockside
  // pass leaves the human on their nearest defender.
  if (passer.team === state.humanTeam) state.controlled = target;
  return true;
}

/** Loose a charged shot at the goal the shooter attacks, rising as it flies.
 * `aimY` (optional) is the vertical target on the goal line: the human picks a
 * corner by holding up or down when releasing the shot; the AI passes nothing
 * and keeps the old random aim. */
export function shootBall(state, shooter, charge, aimY) {
  const ball = state.ball;
  const goal = attackedGoal(shooter.team);
  const centreY = PITCH.y + PITCH.height / 2;
  const tired = shooter.stamina < STAMINA.tiredBelow;
  const spread = ((tired ? SHOT.tiredSpread : SHOT.freshSpread) * Math.PI) / 180;
  const targetY = aimY === undefined
    ? centreY + (state.random() - 0.5) * (GOAL.halfWidth * 2 - 24) + (state.random() - 0.5) * spread * 260
    : aimY;
  const clampedY = clamp(targetY, centreY - GOAL.halfWidth + 10, centreY + GOAL.halfWidth - 10);
  const dx = goal.x - ball.x;
  const dy = clampedY - ball.y;
  const dist = Math.hypot(dx, dy) || 1;
  const power = 0.55 + 0.45 * (shooter.stamina / STAMINA.max);
  const speed = BALL.shotMinSpeed + (BALL.shotMaxSpeed - BALL.shotMinSpeed) * charge * power;
  const angle = Math.atan2(dy, dx) + (state.random() - 0.5) * spread;
  ball.vx = Math.cos(angle) * speed;
  ball.vy = Math.sin(angle) * speed;
  // Rise, then fall back under the bar by the goal line: the lift is sized so the
  // ball peaks mid-flight (~24 px up at full charge) and is under the crossbar when
  // it arrives, whatever the distance. A bigger lift would sail every close shot over.
  ball.vz = 50 + 140 * charge;
  ball.z = 2;
  ball.owner = null;
  ball.lastTouch = shooter;
  ball.passTarget = null;
  ball.trail.length = 0;
  state.shots[shooter.team] += 1;
  shooter.stamina = Math.max(0, shooter.stamina - 14 * charge);
  return true;
}

/** A goal has been scored by `teamIndex`: count it, erupt the crowd, celebrate. */
function scoreGoal(state, teamIndex) {
  state.score[teamIndex] += 1;
  // The conceding team takes the next kickoff, never the scorer.
  state.lastScoringTeam = teamIndex;
  state.lastScorer = state.teams[teamIndex];
  state.phase = PHASE_GOAL;
  state.phaseTime = 0;
  state.crowd = 1;
  state.banner = 'GOAL!';
  state.bannerSub = `${state.teams[teamIndex].name} score — ${state.score[0]} : ${state.score[1]}`;
  const centreY = PITCH.y + PITCH.height / 2;
  const gx = teamIndex === 0 ? PITCH.x + PITCH.width - 60 : PITCH.x + 60;
  for (let i = 0; i < 90; i += 1) {
    state.confetti.push({
      x: gx + (state.random() - 0.5) * 220,
      y: centreY + (state.random() - 0.5) * 160,
      vx: (state.random() - 0.5) * 260,
      vy: -40 - state.random() * 220,
      colour: ['#ffd43b', '#ff8787', '#74c0fc', '#f8f9fa', '#69db7c'][i % 5],
      life: 1.6 + state.random() * 0.8,
    });
  }
  resetBall(state.ball);
}

/** The whistle for full time: freeze the match on the final score. */
function fullTime(state) {
  state.phase = PHASE_FULLTIME;
  state.phaseTime = 0;
  state.banner = 'FULL TIME';
  const home = state.teams[0].name;
  const away = state.teams[1].name;
  let result = 'Honours even at the docks.';
  if (state.score[0] > state.score[1]) result = `${home} take the derby!`;
  if (state.score[1] > state.score[0]) result = `${away} take the derby!`;
  state.bannerSub = `${home} ${state.score[0]} : ${state.score[1]} ${away} — ${result}`;
}

/** Give the ball to the nearest player when it is loose, slow and close. A pass's
 * intended receiver traps it at any speed: that is what makes a pass travel and arrive.
 * A keeper in the ball's path catches anything under the bar; anyone else in the way
 * of a fast ball blocks it, and the ball spills loose. The player who just kicked it
 * is ignored while it is still flying away from them. */
function claimBall(state) {
  const ball = state.ball;
  if (ball.owner || ball.z > 26) return;
  const speed = ballSpeed(ball);
  let best = null;
  let bestD = Infinity;
  for (const team of state.teams) {
    for (const p of team.players) {
      if (p.tackleCooldown > 0) continue;
      if (p === ball.lastTouch && speed > 300) continue;
      const d = Math.hypot(p.x - ball.x, p.y - ball.y);
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
  }
  if (!best) return;
  const isReceiver = ball.passTarget === best;
  // A keeper's reach is shorter than a trap: a well-placed shot beats a dive.
  const reach = best.isKeeper && speed > 300 ? 18 : PLAYER.radius + BALL.radius + 6;
  if (bestD < reach) {
    if (speed < 300 || (isReceiver && speed < 700)) {
      claim(state, best);
    } else if (best.isKeeper) {
      // A keeper who gets to a shot holds it: the save.
      claim(state, best);
    } else {
      // A block: the ball cannons off the defender and stays live.
      const away = Math.atan2(ball.y - best.y, ball.x - best.x);
      ball.vx = Math.cos(away) * speed * 0.35 + (state.random() - 0.5) * 160;
      ball.vy = Math.sin(away) * speed * 0.35 + (state.random() - 0.5) * 160;
      ball.vz = 40 + state.random() * 60;
      ball.passTarget = null;
    }
  }
}

/** Put the ball at a player's feet: they own it, it stops. Control follows only a
 * Harbour claim; when Dockside win it, the human takes the Harbour player nearest
 * the ball instead of ending up playing as the opponent. */
function claim(state, player) {
  const ball = state.ball;
  ball.owner = player;
  ball.passTarget = null;
  ball.vx = 0;
  ball.vy = 0;
  ball.vz = 0;
  ball.z = 0;
  if (player.team === state.humanTeam) {
    state.controlled = player;
  } else {
    const defender = nearestTeammate(state.teams[state.humanTeam], ball.x, ball.y, null);
    if (defender) state.controlled = defender;
  }
}

/** A defender glued to the carrier wins the ball back after a short press. */
function tackleCheck(state, dt) {
  const ball = state.ball;
  const carrier = ball.owner;
  if (!carrier) {
    state.pressClock = 0;
    return;
  }
  // Kickoff grace: the carrier cannot be tackled straight from the restart.
  if (state.kickoffGrace > 0) {
    state.kickoffGrace -= dt;
    state.pressClock = 0;
    return;
  }
  const presser = nearestOpponent(state.teams, carrier.team, carrier.x, carrier.y);
  if (!presser) return;
  const d = Math.hypot(presser.x - carrier.x, presser.y - carrier.y);
  if (d < PLAYER.tackleRange + 4 && presser.tackleCooldown <= 0) {
    state.pressClock += dt;
    if (state.pressClock >= PLAYER.tackleTime) {
      // The ball spills loose toward the presser.
      ball.owner = null;
      ball.x = carrier.x + (presser.x - carrier.x) * 0.4;
      ball.y = carrier.y + (presser.y - carrier.y) * 0.4;
      ball.vx = (presser.x - carrier.x) * 2.4;
      ball.vy = (presser.y - carrier.y) * 2.4;
      carrier.tackleCooldown = 1.2;
      state.pressClock = 0;
    }
  } else {
    state.pressClock = Math.max(0, state.pressClock - dt * 2);
  }
}

/** Where the current shot is aimed on the goal line: up, centre, or down. */
function aimYFor(input) {
  const centreY = PITCH.y + PITCH.height / 2;
  const mv = input.moveVector();
  return mv.y < 0
    ? centreY - GOAL.halfWidth + 14
    : mv.y > 0
      ? centreY + GOAL.halfWidth - 14
      : centreY;
}

/**
 * Drive the controlled player from the input: move, sprint, pass, charge and loose
 * a shot, switch player. Returns nothing; the match reads the input each step.
 */
/**
 * A pointer position (CSS pixels) as a pass direction from the carrier.
 * One place for both the click point and the hover, so the per-axis scale and
 * the 30 px dead zone stay consistent. Returns null when the pointer is too
 * close to the carrier to aim at.
 */
function pointerAim(input, p, ptr) {
  if (!ptr) return null;
  // Convert CSS pixels to logical ones, with a separate scale per axis (a
  // stretched viewport scales height differently from width).
  const scale = input.pointerScale ? input.pointerScale() : { x: 1, y: 1 };
  const lx = ptr.x * scale.x;
  const ly = ptr.y * scale.y;
  const dx = lx - p.x;
  const dy = ly - p.y;
  const len = Math.hypot(dx, dy);
  if (len <= 30) return null;
  return { x: dx / len, y: dy / len };
}

function driveControlled(state, input, dt) {
  const p = state.controlled;
  const move = input.moveVector();
  p.targetX = p.x + move.x * 60;
  p.targetY = p.y + move.y * 60;
  p.wantSprint = input.sprinting();
  if (move.x !== 0 || move.y !== 0) p.facing = Math.atan2(move.y, move.x);
  const actions = input.takeActions();
  if (actions & ACTION_SWITCH) {
    // Switch: control the nearest teammate to the ball instead.
    const next = nearestTeammate(state.teams[p.team], state.ball.x, state.ball.y, p);
    if (next) state.controlled = next;
  }
  const ball = state.ball;
  if (ball.owner === p) {
    // The pass the carrier would make right now. Two aims, kept apart: the
    // preview (what the stamina marks show) follows the device actually used
    // — keyboard once the player moves, pointer only on a new pointer
    // movement, so a stale hover never pulls the preview back after the
    // keyboard was used. The action (what the pass does) follows its own
    // input's rule: X uses move/facing only, never the pointer, so a keyboard
    // pass after a hover goes where the player faces, not where the mouse
    // happens to rest; a click uses the click point. Computed every frame, not
    // just on the pass, so the stamina of both ends shows while the carrier
    // picks a direction.
    const facingAim = { x: Math.cos(p.facing), y: Math.sin(p.facing) };
    const ptr = input.pointer ? input.pointer() : null;
    const ptrMoved = ptr && (!state.lastPointer || ptr.x !== state.lastPointer.x || ptr.y !== state.lastPointer.y);
    if (ptr) state.lastPointer = { x: ptr.x, y: ptr.y };
    else state.lastPointer = null;
    if (move.x !== 0 || move.y !== 0) state.lastInputDevice = 'keyboard';
    else if (ptrMoved) state.lastInputDevice = 'pointer';
    else if (!ptr) state.lastInputDevice = 'keyboard';
    let previewAim = facingAim;
    if (state.lastInputDevice === 'pointer' && ptr) {
      previewAim = pointerAim(input, p, ptr) || facingAim;
    } else if (move.x !== 0 || move.y !== 0) {
      previewAim = move;
    }
    let actionAim = previewAim;
    if (actions & ACTION_PASS) {
      // Keyboard pass: move/facing only, never the pointer.
      actionAim = (move.x !== 0 || move.y !== 0) ? move : facingAim;
    } else if (actions & ACTION_CLICK_PASS) {
      // Click pass: the click point.
      actionAim = pointerAim(input, p, input.clickPointer()) || facingAim;
    }
    // Show both ends of that pass: the carrier and the teammate it would reach.
    const target = pickPassTarget(state, p, previewAim);
    state.staminaMarks = target ? [p, target] : null;
    // The click candidate: what a click would select, from the pointer. When
    // it differs from the preview target, the renderer marks it with a small
    // mouse icon, so the player sees both receivers instead of one.
    let clickCandidate = null;
    if (ptr) {
      const clickAim = pointerAim(input, p, ptr);
      if (clickAim) {
        const candidate = pickPassTarget(state, p, clickAim);
        if (candidate && candidate !== target) clickCandidate = candidate;
      }
    }
    state.clickCandidate = clickCandidate;
    // One action per step: a pass that lands ends the step, so releasing the
    // shot on the same step as a pass cannot also loose a shot.
    let passed = false;
    if (actions & (ACTION_PASS | ACTION_CLICK_PASS)) {
      if (passBall(state, p, actionAim)) {
        state.audioPass();
        passed = true;
      }
    }
    if (passed) {
      // The pass took the step: clear any charge so a later release cannot
      // loose a shot from it.
      state.charge = 0;
      state.charging = null;
      state.aimY = null;
    } else if (input.shootHeld()) {
      state.charge = Math.min(1, state.charge + dt / SHOT.chargeTime);
      state.charging = p;
      state.aimY = aimYFor(input);
    } else if (state.charging === p && state.charge > 0.08) {
      // Aim the shot: hold up for the top corner, down for the bottom one,
      // neither for the middle. The direction is read at release, so the
      // player picks the corner while charging.
      shootBall(state, p, state.charge, aimYFor(input));
      state.audioShoot();
      state.charge = 0;
      state.charging = null;
      state.aimY = null;
    } else {
      state.charge = 0;
      state.charging = null;
      state.aimY = null;
    }
  } else {
    state.charge = 0;
    state.charging = null;
    state.aimY = null;
  }
}

/**
 * Drive one AI ball-carrier: dribble toward goal, pass when pressed, shoot when
 * close. Shared by the demo (both teams) and the human game (Dockside only, so
 * the opponent actually attacks instead of standing still once it wins the ball).
 */
function driveCarrier(state, p) {
  const goal = attackedGoal(p.team);
  const centreY = PITCH.y + PITCH.height / 2;
  const distGoal = Math.hypot(goal.x - p.x, centreY - p.y);
  const presser = nearestOpponent(state.teams, p.team, p.x, p.y);
  const pressed = presser && Math.hypot(presser.x - p.x, presser.y - p.y) < 46;
  if (distGoal < 260 && state.random() < 0.02) {
    shootBall(state, p, 0.55 + state.random() * 0.45);
  } else if (pressed && state.random() < 0.06) {
    const aim = { x: goal.x > p.x ? 1 : -1, y: (centreY - p.y) / 300 };
    const len = Math.hypot(aim.x, aim.y) || 1;
    passBall(state, p, { x: aim.x / len, y: aim.y / len });
  } else {
    p.targetX = p.x + (goal.x > p.x ? 60 : -60);
    p.targetY = p.y + (centreY - p.y) * 0.1;
    p.wantSprint = distGoal > 320 && p.stamina > 30;
  }
}

/** Let the AI drive both teams: the demo / attract mode the shots use too. */
function driveDemo(state) {
  const ball = state.ball;
  if (ball.owner) {
    // Capture the carrier first: a pass inside driveCarrier clears ball.owner.
    const carrier = ball.owner;
    driveCarrier(state, carrier);
    state.controlled = carrier;
  }
}

/**
 * In the human game, drive the Dockside carrier with the same decisions the demo
 * uses. Runs after decideAi so its dribble target is the one that sticks.
 */
function driveAiCarrier(state) {
  const ball = state.ball;
  if (ball.owner && ball.owner.team !== state.humanTeam) {
    driveCarrier(state, ball.owner);
  }
}

/** One fixed step of the match. `input` may be null in demo mode. */
export function stepMatch(state, input, dt = STEP) {
  // Sound hooks are attached by main.js; the logic never depends on them.
  if (state.phase === PHASE_TITLE || state.phase === PHASE_FULLTIME) {
    // The title screen idles the world behind it; full time is frozen.
    if (state.phase === PHASE_TITLE) {
      decideAi(state.teams, state.ball, state.controlled, state.random);
      for (const team of state.teams) {
        for (const p of team.players) movePlayer(p, dt);
      }
      stepBall(state.ball, dt);
    }
    return;
  }
  if (state.phase === PHASE_GOAL) {
    state.phaseTime += dt;
    state.crowd = Math.max(0, state.crowd - dt * 0.25);
    for (const c of state.confetti) {
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.vy += 300 * dt;
      c.life -= dt;
    }
    state.confetti = state.confetti.filter((c) => c.life > 0);
    if (state.phaseTime >= CELEBRATION) {
      state.banner = '';
      state.bannerSub = '';
      state.phase = PHASE_PLAY;
      placeKickoff(state, 1 - state.lastScoringTeam);
      state.audioWhistle(1);
    }
    return;
  }

  // PHASE_PLAY
  state.time += dt;
  state.crowd = Math.max(0, state.crowd - dt * 0.06);
  if (input) {
    driveControlled(state, input, dt);
    decideAi(state.teams, state.ball, state.controlled, state.random);
    driveAiCarrier(state);
  } else {
    driveDemo(state);
    decideAi(state.teams, state.ball, state.controlled, state.random);
  }
  for (const team of state.teams) {
    for (const p of team.players) {
      if (p.tackleCooldown > 0) p.tackleCooldown -= dt;
      movePlayer(p, dt);
    }
  }
  // The dribbled ball rides with its owner, but never past the line: a goal
  // needs the ball released, so carrying it across the line scores nothing.
  const ball = state.ball;
  if (ball.owner) {
    const o = ball.owner;
    ball.x = clamp(o.x + Math.cos(o.facing) * 17, PITCH.x, PITCH.x + PITCH.width);
    ball.y = clamp(o.y + Math.sin(o.facing) * 17, PITCH.y, PITCH.y + PITCH.height);
  }
  stepBall(ball, dt);
  claimBall(state);
  // Keep both ends of a pass visible while the ball travels to its receiver;
  // clear the marks once the opponent owns the ball, so they never point at
  // a dead pass. The click candidate clears the moment the ball is loose (a
  // pass in flight, a tackle): the choice is made, so no icon should linger
  // over a player who is no longer the target. The marks stay for the pass
  // in flight, so it still reads while it travels.
  if (!ball.owner && ball.passTarget && ball.lastTouch) {
    state.staminaMarks = [ball.lastTouch, ball.passTarget];
    state.clickCandidate = null;
  } else if (ball.owner && ball.owner.team !== state.humanTeam) {
    state.staminaMarks = null;
    state.clickCandidate = null;
  } else if (!ball.owner) {
    state.clickCandidate = null;
  }
  tackleCheck(state, dt);
  // A goal only counts on a released ball: the dribbled ball is clamped inside
  // the field above, so walking it to the line can never score.
  const goalSide = ball.owner ? -1 : crossedGoalLine(ball);
  if (goalSide >= 0) {
    // Left line crossed: team 1 scores; right line: team 0 scores.
    scoreGoal(state, goalSide === 0 ? 1 : 0);
    state.audioGoal();
    return;
  }
  if (state.time >= state.length) {
    fullTime(state);
    state.audioWhistle(3);
  }
}
