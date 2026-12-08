// Every tuning number, colour and team fact in one place. The game draws on a fixed
// 1280x720 logical pitch; the renderer scales it to the window, so no rule below depends
// on the screen size. All distances are in logical pixels, all times in seconds.

export const VIEW = { width: 1280, height: 720 };

/** The pitch rectangle, in logical pixels. Goals sit on its left and right edges. */
export const PITCH = { x: 88, y: 104, width: 1104, height: 512 };

/** The goal mouth, centred on the pitch's middle line. */
export const GOAL = { halfWidth: 62, depth: 30, crossbar: 26 };

export const STEP = 1 / 60;

/** Real seconds of play in a full match; the clock shows 90 match-minutes over it. */
export const MATCH_LENGTH = 150;

export const PLAYER = {
  radius: 14,
  walkSpeed: 168,
  sprintSpeed: 252,
  dribbleSpeed: 152,
  accel: 1500,
  tackleRange: 22,
  tackleTime: 0.32,
};

export const STAMINA = {
  max: 100,
  sprintDrain: 26,
  regen: 11,
  regenIdle: 18,
  /** Below this a player is gassed: slower, weaker shots, sloppier passes. */
  tiredBelow: 30,
};

export const BALL = {
  radius: 7,
  friction: 0.55,
  airFriction: 0.12,
  gravity: 700,
  passSpeed: 540,
  shotMinSpeed: 640,
  shotMaxSpeed: 980,
};

export const PASS = {
  /** How far ahead of a receiver a through-ball is aimed, in seconds of their run. */
  leadTime: 0.45,
  /** A receiver further than this is never picked for a pass. */
  maxRange: 640,
};

export const SHOT = {
  chargeTime: 0.8,
  /** Spread of a tired shot, in degrees. */
  tiredSpread: 9,
  freshSpread: 2.5,
};

export const CELEBRATION = 2.4;

export const TEAMS = [
  {
    name: 'Harbour Lights',
    short: 'HAR',
    shirt: '#f5b301',
    shorts: '#1d3557',
    socks: '#f5b301',
    keeper: '#e63946',
    attacksRight: true,
  },
  {
    name: 'Dockside Athletic',
    short: 'DOC',
    shirt: '#0e9aa7',
    shorts: '#f1faee',
    socks: '#0e9aa7',
    keeper: '#7b2fbe',
    attacksRight: false,
  },
];

export const PALETTE = {
  surround: '#0d2818',
  stand: '#12291c',
  grassA: '#2f9e44',
  grassB: '#2b8f3e',
  line: '#f8f9fa',
  ball: '#f8f9fa',
  ballMark: '#212529',
  crowdA: '#e9ecef',
  crowdB: '#adb5bd',
  crowdC: '#ffd43b',
  crowdD: '#ff8787',
  crowdE: '#74c0fc',
  board: '#101820',
  boardEdge: '#2b3a46',
  text: '#f8f9fa',
  muted: '#adb5bd',
  banner: '#ffd43b',
  power: '#ff922b',
  stamina: '#69db7c',
  staminaLow: '#ff6b6b',
  hint: '#ced4da',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
