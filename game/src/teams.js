// The two teams: who they are, where they line up, what they wear. A 5-a-side game:
// a keeper plus four outfielders each. Formations are fractions of the pitch so the same
// shape works at any size; the away team mirrors the home one.

import { PITCH, TEAMS } from './config.js';

const ROLES = ['GK', 'DF', 'DF', 'MF', 'FW'];

/** Formation spots as fractions of the pitch (x across, y down) for a team attacking right. */
const SPOTS = [
  { x: 0.05, y: 0.5 }, // GK
  { x: 0.26, y: 0.28 }, // DF
  { x: 0.26, y: 0.72 }, // DF
  { x: 0.44, y: 0.5 }, // MF
  { x: 0.6, y: 0.5 }, // FW
];

const NUMBERS = [1, 2, 3, 8, 9];

function spotFor(teamIndex, roleIndex) {
  const spot = SPOTS[roleIndex];
  const x = teamIndex === 0 ? spot.x : 1 - spot.x;
  return {
    x: PITCH.x + x * PITCH.width,
    y: PITCH.y + spot.y * PITCH.height,
  };
}

/** Build both teams fresh: players carry position, stamina, role and a home spot. */
export function createTeams() {
  return TEAMS.map((def, teamIndex) => ({
    ...def,
    index: teamIndex,
    players: ROLES.map((role, i) => {
      const home = spotFor(teamIndex, i);
      return {
        team: teamIndex,
        role,
        number: NUMBERS[i],
        x: home.x,
        y: home.y,
        homeX: home.x,
        homeY: home.y,
        vx: 0,
        vy: 0,
        stamina: 100,
        facing: teamIndex === 0 ? 0 : Math.PI,
        isKeeper: role === 'GK',
        /** Seconds an opponent has stayed in tackling range of this carrier. */
        pressTime: 0,
        /** Seconds until this player may be tackled again after losing the ball. */
        tackleCooldown: 0,
        /** Where the AI wants to be right now (set each step by players.js). */
        targetX: home.x,
        targetY: home.y,
        wantSprint: false,
      };
    }),
  }));
}

/** The goal a team defends: its x edge and the mouth's centre. */
export function defendedGoal(teamIndex) {
  if (teamIndex === 0) return { x: PITCH.x, centreY: PITCH.y + PITCH.height / 2, sign: 1 };
  return { x: PITCH.x + PITCH.width, centreY: PITCH.y + PITCH.height / 2, sign: -1 };
}

/** The goal a team attacks: its x edge and the mouth's centre. */
export function attackedGoal(teamIndex) {
  return defendedGoal(1 - teamIndex);
}
