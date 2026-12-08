// The renderer: everything the eye sees, painted on one canvas. The pitch with its
// marked areas, the two goals with nets, the crowd ringing the ground, the players in
// readable kits, the ball with its trail and shadow, and the scoreboard with the clock.
// Nothing here changes the match: it only paints the state it is given.

import { GOAL, PALETTE, PITCH, VIEW } from './config.js';
import { clockText, halfText, PHASE_FULLTIME, PHASE_GOAL, PHASE_PLAY, PHASE_TITLE } from './match.js';
import { attackedGoal } from './teams.js';

const CROWD_COLOURS = [PALETTE.crowdA, PALETTE.crowdB, PALETTE.crowdC, PALETTE.crowdD, PALETTE.crowdE];

/** Deterministic crowd dots: seeded once per renderer, so the stands never flicker. */
function buildCrowd(random) {
  const dots = [];
  const addRow = (x0, x1, y, n) => {
    for (let i = 0; i < n; i += 1) {
      dots.push({
        x: x0 + ((x1 - x0) * (i + 0.5)) / n + (random() - 0.5) * 8,
        y: y + (random() - 0.5) * 8,
        r: 3 + random() * 2.5,
        colour: CROWD_COLOURS[Math.floor(random() * CROWD_COLOURS.length)],
        phase: random() * Math.PI * 2,
      });
    }
  };
  for (let row = 0; row < 3; row += 1) {
    addRow(PITCH.x - 30, PITCH.x + PITCH.width + 30, PITCH.y - 34 - row * 14, 72);
    addRow(PITCH.x - 30, PITCH.x + PITCH.width + 30, PITCH.y + PITCH.height + 34 + row * 14, 72);
  }
  for (let col = 0; col < 2; col += 1) {
    for (let i = 0; i < 18; i += 1) {
      dots.push({
        x: PITCH.x - 40 - col * 16 + (random() - 0.5) * 6,
        y: PITCH.y + 20 + i * 28 + (random() - 0.5) * 8,
        r: 3 + random() * 2.5,
        colour: CROWD_COLOURS[Math.floor(random() * CROWD_COLOURS.length)],
        phase: random() * Math.PI * 2,
      });
      dots.push({
        x: PITCH.x + PITCH.width + 40 + col * 16 + (random() - 0.5) * 6,
        y: PITCH.y + 20 + i * 28 + (random() - 0.5) * 8,
        r: 3 + random() * 2.5,
        colour: CROWD_COLOURS[Math.floor(random() * CROWD_COLOURS.length)],
        phase: random() * Math.PI * 2,
      });
    }
  }
  return dots;
}

export function createRenderer(canvas, random) {
  const ctx = canvas.getContext('2d');
  const crowd = buildCrowd(random);
  let time = 0;

  function fitCanvas() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.floor(VIEW.width * dpr);
    const h = Math.floor(VIEW.height * dpr);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function drawPitch() {
    // Mowing stripes.
    const stripes = 8;
    for (let i = 0; i < stripes; i += 1) {
      ctx.fillStyle = i % 2 === 0 ? PALETTE.grassA : PALETTE.grassB;
      ctx.fillRect(PITCH.x + (i * PITCH.width) / stripes, PITCH.y, PITCH.width / stripes, PITCH.height);
    }
    ctx.strokeStyle = PALETTE.line;
    ctx.lineWidth = 3;
    ctx.strokeRect(PITCH.x, PITCH.y, PITCH.width, PITCH.height);
    // Halfway line and centre circle.
    ctx.beginPath();
    ctx.moveTo(PITCH.x + PITCH.width / 2, PITCH.y);
    ctx.lineTo(PITCH.x + PITCH.width / 2, PITCH.y + PITCH.height);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(PITCH.x + PITCH.width / 2, PITCH.y + PITCH.height / 2, 78, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = PALETTE.line;
    ctx.beginPath();
    ctx.arc(PITCH.x + PITCH.width / 2, PITCH.y + PITCH.height / 2, 4, 0, Math.PI * 2);
    ctx.fill();
    // Penalty boxes, six-yard boxes, spots and corner arcs, both ends.
    for (const side of [0, 1]) {
      const x0 = side === 0 ? PITCH.x : PITCH.x + PITCH.width;
      const dir = side === 0 ? 1 : -1;
      const cy = PITCH.y + PITCH.height / 2;
      ctx.strokeRect(Math.min(x0, x0 + dir * 150), cy - 150, 150, 300);
      ctx.strokeRect(Math.min(x0, x0 + dir * 62), cy - 92, 62, 184);
      ctx.beginPath();
      ctx.arc(x0 + dir * 108, cy, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(x0 + dir * 108, cy, 62, side === 0 ? -Math.PI / 3 : Math.PI - Math.PI / 3, side === 0 ? Math.PI / 3 : Math.PI + Math.PI / 3);
      ctx.stroke();
      for (const cornerY of [PITCH.y, PITCH.y + PITCH.height]) {
        ctx.beginPath();
        ctx.arc(x0, cornerY, 14, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  }

  function drawGoal(side) {
    const x0 = side === 0 ? PITCH.x : PITCH.x + PITCH.width;
    const dir = side === 0 ? -1 : 1;
    const cy = PITCH.y + PITCH.height / 2;
    // Net: hatched box behind the line.
    ctx.fillStyle = 'rgba(248, 249, 250, 0.16)';
    ctx.fillRect(Math.min(x0, x0 + dir * GOAL.depth), cy - GOAL.halfWidth, GOAL.depth, GOAL.halfWidth * 2);
    ctx.strokeStyle = 'rgba(248, 249, 250, 0.5)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i += 1) {
      ctx.beginPath();
      ctx.moveTo(x0 + dir * ((i * GOAL.depth) / 4), cy - GOAL.halfWidth);
      ctx.lineTo(x0 + dir * ((i * GOAL.depth) / 4), cy + GOAL.halfWidth);
      ctx.stroke();
    }
    for (let i = 0; i <= 6; i += 1) {
      ctx.beginPath();
      ctx.moveTo(x0, cy - GOAL.halfWidth + (i * GOAL.halfWidth * 2) / 6);
      ctx.lineTo(x0 + dir * GOAL.depth, cy - GOAL.halfWidth + (i * GOAL.halfWidth * 2) / 6);
      ctx.stroke();
    }
    // Posts and crossbar.
    ctx.fillStyle = PALETTE.line;
    ctx.fillRect(x0 - 3, cy - GOAL.halfWidth - 3, 6, 8);
    ctx.fillRect(x0 - 3, cy + GOAL.halfWidth - 5, 6, 8);
  }

  function drawShipHull() {
    // A second harbour marker: a ship's hull in the top band, above the crowd
    // rows, so a strip of dark sky separates it from the stands. One big
    // silhouette, bow + bridge, so it still reads at 320 px wide. It sits on
    // a bright sky that runs the whole top band, so the dark steel reads
    // against pale sky from the ship to the crane behind it, with no straight
    // panel edge in the middle.
    const body = '#33505f';
    ctx.fillStyle = '#b8d4e8';
    ctx.fillRect(0, 0, VIEW.width, 40);
    ctx.fillStyle = body;
    ctx.strokeStyle = body;
    // Hull: a long low shape with a raked bow, sitting in the top band.
    ctx.beginPath();
    ctx.moveTo(70, 16);
    ctx.lineTo(450, 16);
    ctx.lineTo(420, 36);
    ctx.lineTo(96, 36);
    ctx.closePath();
    ctx.fill();
    // Bridge (anjungan): the tall block amidships, and the funnel forward.
    ctx.fillRect(300, 2, 44, 14);
    ctx.fillRect(180, 4, 24, 12);
    // Mast aft.
    ctx.fillRect(396, 2, 6, 14);
    // A row of portholes, pale on the dark hull, so it reads as a ship.
    ctx.fillStyle = '#cfe0ea';
    for (let x = 110; x <= 400; x += 29) {
      ctx.beginPath();
      ctx.arc(x, 26, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawCrane() {
    // One dock marker outside the lines: a container crane silhouette in the
    // top-right corner, so the harbour reads even when the pitch is shrunk to
    // a thumbnail. Drawn before the crowd, so the stands sit in front of it.
    const body = '#cfe0ea';
    ctx.fillStyle = body;
    ctx.strokeStyle = body;
    // Tower and jib.
    ctx.fillRect(1226, 30, 14, 70);
    ctx.fillRect(1146, 28, 104, 10);
    ctx.fillRect(1238, 30, 22, 7);
    // Apex and tie bars to the jib ends.
    ctx.beginPath();
    ctx.moveTo(1228, 30);
    ctx.lineTo(1238, 30);
    ctx.lineTo(1233, 16);
    ctx.closePath();
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(1233, 18);
    ctx.lineTo(1148, 33);
    ctx.moveTo(1233, 18);
    ctx.lineTo(1258, 33);
    ctx.stroke();
    // Hoist cable and hook block hanging off the jib tip.
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(1152, 37);
    ctx.lineTo(1152, 62);
    ctx.stroke();
    ctx.fillRect(1148, 62, 8, 6);
    // Amber beacon on the apex.
    ctx.fillStyle = '#f5b301';
    ctx.beginPath();
    ctx.arc(1233, 14, 2.5, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawCrowd(state) {
    const excitement = state.crowd;
    for (const dot of crowd) {
      const bounce = excitement > 0.02 ? Math.abs(Math.sin(time * 9 + dot.phase)) * 10 * excitement : 0;
      ctx.fillStyle = dot.colour;
      ctx.beginPath();
      ctx.arc(dot.x, dot.y - bounce, dot.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /** A small mouse icon above the click candidate: what a click would select,
   * when it differs from the preview target. White on dark, so it reads as a
   * UI hint and not a game piece. */
  function drawMouseIcon(p) {
    const x = p.x - 7;
    const y = p.y - 48;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.65)';
    ctx.fillRect(x - 2, y - 2, 18, 24);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.roundRect(x, y, 14, 20, 7);
    ctx.fill();
    ctx.strokeStyle = '#1a1a1a';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(p.x, y + 2);
    ctx.lineTo(p.x, y + 9);
    ctx.stroke();
  }

  function drawPlayer(p, team, controlled, showStamina, chargeFrac, hideLabels) {
    // Shadow.
    ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + 10, 13, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    // Controlled player: a bright ring and a marker above.
    if (controlled) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 20, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - 30);
      ctx.lineTo(p.x - 6, p.y - 40);
      ctx.lineTo(p.x + 6, p.y - 40);
      ctx.closePath();
      ctx.fill();
    }
    // Body in the kit colour, with the shirt number. A diving keeper is an
    // elongated silhouette stretched along the dive, gloves extended toward
    // where it is going, so the dive reads as a dive and not a standing disc.
    if (p.isKeeper && p.diving) {
      let dx = (p.targetX ?? p.x) - p.x;
      let dy = (p.targetY ?? p.y) - p.y;
      if (Math.hypot(dx, dy) < 4) {
        // Already at the dive line: fall back to facing, which points at the ball.
        dx = Math.cos(p.facing);
        dy = Math.sin(p.facing);
      }
      const len = Math.hypot(dx, dy) || 1;
      const ux = dx / len;
      const uy = dy / len;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(Math.atan2(uy, ux));
      ctx.fillStyle = team.keeper;
      ctx.beginPath();
      ctx.ellipse(0, 0, 20, 11, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.45)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
      // Gloves: two white circles past the body, spread across the dive line.
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(p.x + ux * 25 - uy * 5, p.y + uy * 25 + ux * 5, 4, 0, Math.PI * 2);
      ctx.arc(p.x + ux * 25 + uy * 5, p.y + uy * 25 - ux * 5, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(p.number), p.x, p.y + 0.5);
    } else {
      ctx.fillStyle = p.isKeeper ? team.keeper : team.shirt;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.45)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(p.number), p.x, p.y + 0.5);
    }
    // Facing tick: from the edge of the body circle, not the centre, so it
    // never crosses the shirt number.
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(p.x + Math.cos(p.facing) * 14, p.y + Math.sin(p.facing) * 14);
    ctx.lineTo(p.x + Math.cos(p.facing) * 17, p.y + Math.sin(p.facing) * 17);
    ctx.stroke();
    // Stamina arc: under the controlled player, and under any player the
    // match marks (passer and receiver). A dark base track under the fill, so
    // how much is left reads on grass at thumbnail width. The number itself
    // sits above the player in a dark pill, 26 px so it still reads ~10 px
    // when the frame is shrunk to 500 px wide, and says why the pass pays:
    // 24% against 100%, from the live state, not a caption.
    if (showStamina) {
      const frac = p.stamina / 100;
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.5)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 23, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = frac < 0.3 ? PALETTE.staminaLow : PALETTE.stamina;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 23, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2);
      ctx.stroke();
      const label = `${Math.round(p.stamina)}%`;
      ctx.font = 'bold 26px system-ui, sans-serif';
      ctx.textAlign = 'center';
      const w = ctx.measureText(label).width;
      // The cover hides the numbers (arcs only): the duel, not the labels.
      if (!hideLabels) {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.65)';
        ctx.fillRect(p.x - w / 2 - 8, p.y - 56, w + 16, 32);
        ctx.fillStyle = frac < 0.3 ? PALETTE.staminaLow : PALETTE.stamina;
        ctx.fillText(label, p.x, p.y - 30);
      }
    }
    // Shot power above the charging player: the meter lives with the shooter,
    // not at the bottom where it crowds the control hints on a short viewport.
    // It sits above the stamina pill, so the two never overlap.
    if (chargeFrac != null) {
      const w = 48;
      const x = p.x - w / 2;
      const y = p.y - 74;
      ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
      ctx.fillRect(x - 2, y - 2, w + 4, 12);
      ctx.fillStyle = PALETTE.power;
      ctx.fillRect(x, y, w * chargeFrac, 8);
    }
  }

  function drawBall(ball) {
    // Trail: the pass that travels, the ball that reads at speed. The dots grow
    // and brighten toward the ball so the flight reads even when shrunk.
    for (let i = 0; i < ball.trail.length; i += 1) {
      const t = ball.trail[i];
      const frac = i / ball.trail.length;
      ctx.fillStyle = `rgba(248, 249, 250, ${0.15 + frac * 0.5})`;
      ctx.beginPath();
      ctx.arc(t.x, t.y - t.z, 2.5 + frac * 4, 0, Math.PI * 2);
      ctx.fill();
    }
    // Shadow on the ground, shrinking as the ball rises.
    const shadowScale = Math.max(0.35, 1 - ball.z / 320);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.beginPath();
    ctx.ellipse(ball.x, ball.y + 4, 8 * shadowScale, 3.5 * shadowScale, 0, 0, Math.PI * 2);
    ctx.fill();
    // The ball itself, lifted by its height, with a pentagon mark.
    const bx = ball.x;
    const by = ball.y - ball.z;
    ctx.fillStyle = PALETTE.ball;
    ctx.beginPath();
    ctx.arc(bx, by, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.4)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = PALETTE.ballMark;
    ctx.save();
    ctx.translate(bx, by);
    ctx.rotate(ball.spin);
    ctx.beginPath();
    for (let i = 0; i < 5; i += 1) {
      const a = (i * Math.PI * 2) / 5 - Math.PI / 2;
      const px = Math.cos(a) * 3.4;
      const py = Math.sin(a) * 3.4;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawScoreboard(state) {
    const w = 460;
    const h = 52;
    const x = (VIEW.width - w) / 2;
    const y = 10;
    ctx.fillStyle = PALETTE.board;
    ctx.strokeStyle = PALETTE.boardEdge;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 10);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = PALETTE.text;
    ctx.font = 'bold 22px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const home = state.teams[0];
    const away = state.teams[1];
    ctx.fillText(`${home.short}  ${state.score[0]} : ${state.score[1]}  ${away.short}`, x + w / 2, y + 19);
    ctx.font = '600 15px system-ui, sans-serif';
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText(`${clockText(state)}   ·   ${halfText(state)}`, x + w / 2, y + 41);
    // Team colour chips at the board's ends.
    ctx.fillStyle = home.shirt;
    ctx.fillRect(x + 12, y + 12, 16, 28);
    ctx.fillStyle = away.shirt;
    ctx.fillRect(x + w - 28, y + 12, 16, 28);
  }

  function drawHud(state, screen) {
    const p = state.controlled;
    ctx.font = '600 14px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = PALETTE.hint;
    if (screen === PHASE_PLAY) {
      // A dark band behind the bottom lines: they sit over the crowd otherwise.
      ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
      ctx.fillRect(0, VIEW.height - 52, VIEW.width, 52);
      ctx.fillStyle = PALETTE.hint;
      const stamina = Math.round(p.stamina);
      ctx.fillText(`You: #${p.number} ${state.teams[p.team].name}   ·   Stamina ${stamina}%`, 16, VIEW.height - 16);
      ctx.fillText('WASD move · Shift sprint · X pass · hold Z shoot, ↑↓ aim · Space / Q switch · P pause', 16, VIEW.height - 34);
      if (state.charging) {
        // Aim target at the goal mouth: where this shot is headed right now.
        // The power bar itself lives above the shooter (drawPlayer), not here.
        if (state.aimY != null) {
          const goal = attackedGoal(state.charging.team);
          ctx.strokeStyle = PALETTE.power;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(goal.x, state.aimY, 11, 0, Math.PI * 2);
          ctx.stroke();
          ctx.fillStyle = PALETTE.power;
          ctx.beginPath();
          ctx.arc(goal.x, state.aimY, 3, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }

  function drawBanner(state) {
    if (!state.banner) return;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.fillRect(0, VIEW.height / 2 - 78, VIEW.width, 120);
    ctx.fillStyle = PALETTE.banner;
    ctx.font = 'bold 64px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(state.banner, VIEW.width / 2, VIEW.height / 2 - 22);
    if (state.bannerSub) {
      ctx.fillStyle = PALETTE.text;
      ctx.font = '600 22px system-ui, sans-serif';
      ctx.fillText(state.bannerSub, VIEW.width / 2, VIEW.height / 2 + 28);
    }
  }

  function drawTitle(state) {
    ctx.fillStyle = 'rgba(8, 20, 12, 0.72)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = PALETTE.banner;
    ctx.font = 'bold 58px system-ui, sans-serif';
    ctx.fillText('SECOND WIND', VIEW.width / 2, 168);
    ctx.fillStyle = PALETTE.text;
    ctx.font = '600 26px system-ui, sans-serif';
    ctx.fillText('Harbour Lights FC  vs  Dockside Athletic', VIEW.width / 2, 222);
    ctx.font = '400 19px system-ui, sans-serif';
    ctx.fillStyle = PALETTE.hint;
    ctx.fillText('Five-a-side at the docks. Sprinting spends stamina — a gassed player', VIEW.width / 2, 292);
    ctx.fillText('shoots weak and passes loose. Shape the move, then strike.', VIEW.width / 2, 320);
    ctx.fillStyle = PALETTE.text;
    ctx.font = '600 20px system-ui, sans-serif';
    ctx.fillText('WASD / arrows — move      Shift — sprint      X or click — pass', VIEW.width / 2, 386);
    ctx.fillText('Hold Z — charge a shot, aim with ↑ / ↓, release to shoot      Space — switch player', VIEW.width / 2, 416);
    ctx.fillText('P — pause      First to the final whistle wins the derby.', VIEW.width / 2, 446);
    ctx.fillStyle = PALETTE.banner;
    ctx.font = 'bold 24px system-ui, sans-serif';
    ctx.fillText('Press SPACE or click to kick off', VIEW.width / 2, 516);
  }

  function drawFullTime(state) {
    ctx.fillStyle = 'rgba(8, 20, 12, 0.78)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = PALETTE.banner;
    ctx.font = 'bold 58px system-ui, sans-serif';
    ctx.fillText('FULL TIME', VIEW.width / 2, 168);
    ctx.fillStyle = PALETTE.text;
    ctx.font = 'bold 40px system-ui, sans-serif';
    ctx.fillText(`${state.teams[0].name} ${state.score[0]} : ${state.score[1]} ${state.teams[1].name}`, VIEW.width / 2, 238);
    ctx.font = '400 20px system-ui, sans-serif';
    ctx.fillStyle = PALETTE.hint;
    ctx.fillText(`Shots  ${state.shots[0]} : ${state.shots[1]}      Passes  ${state.passes[0]} : ${state.passes[1]}`, VIEW.width / 2, 300);
    ctx.fillText(state.bannerSub, VIEW.width / 2, 340);
    ctx.fillStyle = PALETTE.banner;
    ctx.font = 'bold 24px system-ui, sans-serif';
    ctx.fillText('Press SPACE or click to play the derby again', VIEW.width / 2, 420);
  }

  return {
    /** Paint one frame. `screen` is the match phase the caller is showing. */
    draw(state, screen) {
      fitCanvas();
      time += 1 / 60;
      ctx.fillStyle = PALETTE.surround;
      ctx.fillRect(0, 0, VIEW.width, VIEW.height);
      ctx.fillStyle = PALETTE.stand;
      ctx.fillRect(PITCH.x - 64, PITCH.y - 64, PITCH.width + 128, PITCH.height + 128);
      drawCrane();
      drawShipHull();
      drawCrowd(state);
      drawPitch();
      drawGoal(0);
      drawGoal(1);
      // Players, far side first so the ball and near players draw over them.
      const all = [...state.teams[0].players, ...state.teams[1].players];
      all.sort((a, b) => a.y - b.y);
      for (const p of all) {
        const isControlled = p === state.controlled && screen === PHASE_PLAY;
        const isMarked = state.staminaMarks ? state.staminaMarks.includes(p) : false;
        // Stamina (arc and % pill) only reads during play: on the goal and
        // full-time screens it is clutter over the payoff and the result, and
        // a pill can end up half-hidden behind the banner.
        const showStamina = screen === PHASE_PLAY && (isControlled || isMarked);
        const chargeFrac = p === state.charging ? state.charge : null;
        drawPlayer(p, state.teams[p.team], isControlled, showStamina, chargeFrac, state.hideStaminaLabels);
        if (p === state.clickCandidate && screen === PHASE_PLAY) drawMouseIcon(p);
      }
      drawBall(state.ball);
      for (const c of state.confetti) {
        ctx.globalAlpha = Math.max(0, c.life);
        ctx.fillStyle = c.colour;
        ctx.fillRect(c.x - 3, c.y - 3, 6, 6);
      }
      ctx.globalAlpha = 1;
      drawScoreboard(state);
      drawHud(state, screen);
      if (screen === PHASE_GOAL || (screen === PHASE_PLAY && state.banner)) drawBanner(state);
      else if (screen === PHASE_TITLE) drawTitle(state);
      else if (screen === PHASE_FULLTIME) drawFullTime(state);
    },
  };
}

export const SCREEN_TITLE = PHASE_TITLE;
export const SCREEN_PLAY = PHASE_PLAY;
export const SCREEN_GOAL = PHASE_GOAL;
export const SCREEN_FULLTIME = PHASE_FULLTIME;
