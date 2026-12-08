// The players: how they move, how stamina shapes them, and how the ones nobody
// controls think. The controlled player answers the input; everyone else runs a small
// set of jobs: press the carrier, mark goal-side, support the attack, or guard the goal.
// Stamina is the game's spine: sprinting drains it, and a gassed player is slower,
// shoots weaker and passes sloppier, so shaping a move beats chasing the ball.

import { GOAL, PITCH, PLAYER, STAMINA } from './config.js';
import { defendedGoal } from './teams.js';

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function distance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/** Nearest opponent to a point, or null when nobody is on the pitch (never happens). */
export function nearestOpponent(teams, teamIndex, x, y) {
  let best = null;
  let bestD = Infinity;
  for (const p of teams[1 - teamIndex].players) {
    const d = Math.hypot(p.x - x, p.y - y);
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  return best;
}

/** Nearest outfield opponent to a point: the keeper guards the goal and never presses. */
export function nearestOutfieldOpponent(teams, teamIndex, x, y) {
  let best = null;
  let bestD = Infinity;
  for (const p of teams[1 - teamIndex].players) {
    if (p.isKeeper) continue;
    const d = Math.hypot(p.x - x, p.y - y);
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  return best;
}

/** Nearest teammate to a point, excluding `except`. */
export function nearestTeammate(team, x, y, except) {
  let best = null;
  let bestD = Infinity;
  for (const p of team.players) {
    if (p === except) continue;
    const d = Math.hypot(p.x - x, p.y - y);
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  return best;
}

/**
 * Move one player toward its target for one step, spending or recovering stamina.
 * `wantSprint` only sprints while the player still has something in the tank.
 */
export function movePlayer(player, dt) {
  const dx = player.targetX - player.x;
  const dy = player.targetY - player.y;
  const dist = Math.hypot(dx, dy);
  const tired = player.stamina < STAMINA.tiredBelow;
  const sprinting = player.wantSprint && player.stamina > 1 && dist > 8;
  let speed = sprinting ? PLAYER.sprintSpeed : PLAYER.walkSpeed;
  if (tired) speed *= 0.78;
  if (sprinting) {
    player.stamina = Math.max(0, player.stamina - STAMINA.sprintDrain * dt);
  } else {
    const regen = dist < 4 ? STAMINA.regenIdle : STAMINA.regen;
    player.stamina = Math.min(STAMINA.max, player.stamina + regen * dt);
  }
  if (dist > 2) {
    const step = Math.min(dist, speed * dt);
    player.vx = (dx / dist) * speed;
    player.vy = (dy / dist) * speed;
    player.x += (dx / dist) * step;
    player.y += (dy / dist) * step;
    player.facing = Math.atan2(dy, dx);
  } else {
    player.vx = 0;
    player.vy = 0;
  }
  player.x = clamp(player.x, PITCH.x + 6, PITCH.x + PITCH.width - 6);
  player.y = clamp(player.y, PITCH.y + 6, PITCH.y + PITCH.height - 6);
}

/**
 * Decide where every uncontrolled player wants to be. `ball` is the match ball,
 * `controlled` is the player the human drives (left alone by this function), and
 * `random` (optional) is the match's seeded stream, used for the keeper's dive error.
 */
export function decideAi(teams, ball, controlled, random) {
  const centreX = PITCH.x + PITCH.width / 2;
  const centreY = PITCH.y + PITCH.height / 2;
  const carrier = ball.owner;
  for (let t = 0; t < 2; t += 1) {
    const team = teams[t];
    const hasBall = carrier !== null && carrier.team === t;
    const goal = defendedGoal(t);
    for (const p of team.players) {
      if (p === controlled) continue;
      p.wantSprint = false;
      if (p.isKeeper) {
        // Guard the goal: stand on the arc between the ball and the mouth, and
        // dive at a shot that is coming in, aiming where it will cross the line.
        const incoming = !ball.owner && ball.vx * -goal.sign > 260
          && Math.abs(ball.y - centreY) < 220
          && Math.abs(ball.x - goal.x) < 340;
        const guardX = goal.x + goal.sign * 34;
        const guardY = clamp(centreY + (ball.y - centreY) * 0.42, centreY - 70, centreY + 70);
        if (incoming) {
          const t = (goal.x - ball.x) / ball.vx;
          const atLine = ball.y + ball.vy * t;
          // No keeper reads a shot perfectly: the dive is off by up to 45 px, so
          // a well-placed finish beats it. The error is drawn once per dive, so
          // the keeper commits to a line instead of jittering every step.
          if (!p.diving) {
            p.diveError = random ? (random() - 0.5) * 90 : 0;
            p.diving = true;
          }
          p.targetX = goal.x + goal.sign * 12;
          p.targetY = clamp(atLine + (p.diveError || 0), centreY - GOAL.halfWidth, centreY + GOAL.halfWidth);
          p.wantSprint = true;
        } else {
          p.diving = false;
          p.targetX = guardX;
          p.targetY = guardY;
        }
        continue;
      }
      if (ball.passTarget === p) {
        // The pass is coming to me: run onto it.
        p.targetX = ball.x + ball.vx * 0.25;
        p.targetY = ball.y + ball.vy * 0.25;
        p.wantSprint = distance(p, ball) > 140;
        continue;
      }
      if (hasBall) {
        // Support the attack: hold a shifted formation spot, and the furthest
        // forward runner breaks ahead when the carrier is past halfway.
        const shift = (ball.x - centreX) * 0.3;
        let tx = p.homeX + shift;
        let ty = p.homeY + (ball.y - centreY) * 0.3;
        if (p.role === 'FW' && ((t === 0 && ball.x > centreX) || (t === 1 && ball.x < centreX))) {
          tx = p.homeX + (t === 0 ? 150 : -150);
          ty = ball.y + (p.homeY > centreY ? 70 : -70);
        }
        p.targetX = clamp(tx, PITCH.x + 20, PITCH.x + PITCH.width - 20);
        p.targetY = clamp(ty, PITCH.y + 20, PITCH.y + PITCH.height - 20);
      } else if (carrier) {
        // Defend: the nearest outfielder presses the carrier, the rest stay
        // goal-side of the nearest attacker.
        const presser = nearestOutfieldOpponent(teams, 1 - t, carrier.x, carrier.y);
        const isPresser = presser === p;
        if (isPresser) {
          p.targetX = carrier.x;
          p.targetY = carrier.y;
          p.wantSprint = distance(p, carrier) > 90 && p.stamina > 25;
        } else {
          const mark = carrier.team === 1 - t
            ? nearestOpponent(teams, t, p.homeX, p.homeY)
            : null;
          if (mark) {
            p.targetX = mark.x + (goal.x - mark.x) * 0.25;
            p.targetY = mark.y + (centreY - mark.y) * 0.25;
          } else {
            p.targetX = p.homeX + (ball.x - centreX) * 0.2;
            p.targetY = p.homeY + (ball.y - centreY) * 0.2;
          }
        }
      } else {
        // Loose ball: the nearest outfielder chases it, the rest hold shape.
        // The keeper never chases: it stays home to guard the goal.
        let chaser = null;
        let bestD = Infinity;
        for (const mate of team.players) {
          if (mate.isKeeper) continue;
          const d = Math.hypot(mate.x - ball.x, mate.y - ball.y);
          if (d < bestD) {
            bestD = d;
            chaser = mate;
          }
        }
        if (chaser === p) {
          p.targetX = ball.x + ball.vx * 0.2;
          p.targetY = ball.y + ball.vy * 0.2;
          p.wantSprint = distance(p, ball) > 120;
        } else {
          p.targetX = p.homeX + (ball.x - centreX) * 0.2;
          p.targetY = p.homeY + (ball.y - centreY) * 0.2;
        }
      }
    }
  }
}
