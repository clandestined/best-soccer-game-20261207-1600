// Boot and the one loop: input is read every frame, the match advances in fixed
// 1/60 s steps (several in a slow frame, none in a fast one), and the renderer paints
// what is there. The match moves between four screens: title, play, goal and full time.
//
// ?seed=N fixes the match's random stream. ?demo=1 lets the AI play both teams.
// ?length=N plays a match of N real seconds (for a quick full-time check).
// ?shot=cover|pass|shot|goal|fulltime (with &seed=N) stages that scene instead of
// running the loop, paints it twice and sets window.__shotReady for a screenshot.

import { MATCH_LENGTH, STEP } from './config.js';
import { createAudio } from './audio.js';
import { ACTION_CLICK_PASS, ACTION_CONFIRM, ACTION_PAUSE, ACTION_SWITCH, createInput } from './input.js';
import { createMatch, PHASE_FULLTIME, PHASE_GOAL, PHASE_PLAY, PHASE_TITLE, stepMatch } from './match.js';
import { createRandom } from './random.js';
import { createRenderer } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const demo = params.get('demo') === '1';
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);
const lengthParam = Number.parseFloat(params.get('length') ?? '');
const length = Number.isFinite(lengthParam) && lengthParam > 0 ? lengthParam : MATCH_LENGTH;

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const audio = createAudio();
const state = createMatch(seed, createRandom(seed), length);
const renderer = createRenderer(canvas, createRandom(seed ^ 0x9e3779b9));
const input = createInput(canvas);

// Sound hooks: the match logic calls these; the audio module makes the noise.
state.audioPass = () => audio.pass();
state.audioShoot = () => audio.kick();
state.audioGoal = () => audio.cheer();
state.audioWhistle = (count) => audio.whistle(count);

/** The state a play-test reads: score, clock, phase, ball and controlled player. */
window.__game = state;

function announce(message) {
  status.textContent = message;
}

function runShot(name) {
  const scene = stageShot(name);
  // Expose the staged state so a screenshot check can read the HUD's numbers.
  window.__shotState = scene.state;
  let painted = 0;
  function paint() {
    renderer.draw(scene.state, scene.screen);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  let screen = PHASE_TITLE;
  let paused = false;
  let accumulator = 0;
  let last = performance.now();

  function startMatch() {
    state.phase = PHASE_PLAY;
    screen = PHASE_PLAY;
    paused = false;
    state.banner = '';
    state.bannerSub = '';
    audio.unlock();
    audio.whistle(1);
    announce('Playing. Harbour Lights kick off.');
  }

  function endMatch() {
    screen = PHASE_FULLTIME;
    announce(`Full time. Harbour Lights ${state.score[0]}, Dockside ${state.score[1]}.`);
  }

  function handleActions() {
    const actions = input.takeActions();
    // Only start and pause are handled here; pass, switch and shoot belong to the
    // match, so hand them back for its next step instead of swallowing them.
    // Space confirms on the title and full-time screens, but in play it switches
    // player, as every hint promises; a click starts the kickoff from the title
    // screen and passes toward the click in play.
    let rest = actions & ~(ACTION_CONFIRM | ACTION_PAUSE);
    const starting = (actions & (ACTION_CONFIRM | ACTION_CLICK_PASS))
      && (screen === PHASE_TITLE || screen === PHASE_FULLTIME);
    if (starting) {
      if (screen === PHASE_FULLTIME) {
        // A fresh derby: new teams, same seed's next match.
        const fresh = createMatch(seed + 1, createRandom(seed + 1), length);
        Object.assign(state, fresh);
        state.audioPass = () => audio.pass();
        state.audioShoot = () => audio.kick();
        state.audioGoal = () => audio.cheer();
        state.audioWhistle = (count) => audio.whistle(count);
      }
      startMatch();
      // The starting click must not also become a pass at kickoff.
      rest &= ~ACTION_CLICK_PASS;
    } else if (actions & ACTION_PAUSE && screen === PHASE_PLAY) {
      paused = !paused;
      state.banner = paused ? 'PAUSED' : '';
      state.bannerSub = paused ? 'Press P to resume' : '';
      announce(paused ? 'Paused.' : 'Playing.');
    }
    if (!starting && screen === PHASE_PLAY && (actions & ACTION_CONFIRM)) {
      input.press(ACTION_SWITCH);
    }
    if (rest) input.press(rest);
    if (actions & ACTION_CONFIRM) audio.unlock();
  }

  function step() {
    if (screen === PHASE_TITLE) {
      stepMatch(state, null);
      return;
    }
    const before = state.phase;
    stepMatch(state, demo ? null : input);
    if (state.phase === PHASE_FULLTIME && before !== PHASE_FULLTIME) endMatch();
    else if (state.phase === PHASE_GOAL && before !== PHASE_GOAL) {
      announce(`Goal! ${state.bannerSub}`);
    }
    screen = state.phase === PHASE_GOAL ? PHASE_GOAL : state.phase;
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (paused) {
      accumulator = 0;
    } else if (screen === PHASE_TITLE || screen === PHASE_PLAY || screen === PHASE_GOAL) {
      while (accumulator >= STEP && (screen === PHASE_TITLE || screen === PHASE_PLAY || screen === PHASE_GOAL)) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(state, screen);
  }

  // Leaving the tab pauses a running game rather than letting the clock run unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === PHASE_PLAY && !paused) {
      paused = true;
      state.banner = 'PAUSED';
      state.bannerSub = 'Press P to resume';
      announce('Paused.');
    }
  });

  canvas.addEventListener('pointerdown', () => audio.unlock());
  announce('Second Wind. Press Space or click to kick off.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
