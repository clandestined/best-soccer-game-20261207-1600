// Screenshot helper for the soccer game: serves game/, opens
// ?shot=cover|pass|goal|fulltime in headless Chrome, waits for
// window.__shotReady, reads window.__shotState, and captures 1280x720 JPEGs
// into screenshots/. No dependencies: Node's built-in http + WebSocket + CDP.
// Run from the repo root: node tools/soccer-shots.mjs
// (Kept in the repo, not /tmp, so a VM replacement does not lose it.)

import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createReadStream, existsSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { spawn } from 'node:child_process';
import { writeFile } from 'node:fs/promises';

const ROOT = resolve(process.cwd(), 'game');
const OUT = resolve(process.cwd(), 'screenshots');
// Numbered so the dossier (alphabetical) tells the story in order: the duel,
// then the stamina decision, then the payoff, then the result.
const SHOTS = [
  ['01-cover', 'cover'],
  ['02-pass', 'pass'],
  ['03-goal', 'goal'],
  ['04-fulltime', 'fulltime'],
];
const CHROME = process.env.CHROME || '/home/hatch/workspace/tools/chrome/chrome-no-sandbox.sh';
const PORT = 8931;
const DEBUG_PORT = 9333;

const MIME = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.json': 'application/json',
};

const server = createServer((req, res) => {
  const url = decodeURIComponent(req.url.split('?')[0]);
  const file = join(ROOT, url === '/' ? 'index.html' : url);
  if (!file.startsWith(ROOT) || !existsSync(file)) {
    res.writeHead(404);
    res.end('not found');
    return;
  }
  res.writeHead(200, { 'content-type': MIME[extname(file)] || 'application/octet-stream' });
  createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(PORT, '127.0.0.1', r));

const chrome = spawn(CHROME, [
  '--headless=new',
  '--no-sandbox',
  `--remote-debugging-port=${DEBUG_PORT}`,
  '--window-size=1280,720',
  '--hide-scrollbars',
  'about:blank',
], { stdio: 'ignore' });

async function getWsUrl() {
  for (let i = 0; i < 50; i += 1) {
    try {
      const res = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json`);
      const targets = await res.json();
      const page = targets.find((t) => t.type === 'page');
      if (page) return page.webSocketDebuggerUrl;
    } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('chrome did not open a debug port');
}

const ws = new WebSocket(await getWsUrl());
await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
let id = 0;
const pending = new Map();
ws.onmessage = (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) {
    const { resolve: res, reject: rej } = pending.get(msg.id);
    pending.delete(msg.id);
    if (msg.error) rej(new Error(msg.error.message));
    else res(msg.result);
  }
};
function send(method, params = {}) {
  return new Promise((resolve, reject) => {
    const mid = ++id;
    pending.set(mid, { resolve, reject });
    ws.send(JSON.stringify({ id: mid, method, params }));
  });
}
async function evalJs(expression) {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.text || 'eval failed');
  return r.result.value;
}

await send('Page.enable');
await send('Runtime.enable');

for (const [file, shot] of SHOTS) {
  await send('Page.navigate', { url: `http://127.0.0.1:${PORT}/index.html?shot=${shot}` });
  // Wait for the staged scene to paint twice.
  let ready = false;
  for (let i = 0; i < 100; i += 1) {
    ready = await evalJs('window.__shotReady === true').catch(() => false);
    if (ready) break;
    await new Promise((r) => setTimeout(r, 100));
  }
  if (!ready) throw new Error(`${shot}: __shotReady never became true`);
  const state = await evalJs(`(() => { const s = window.__shotState; return { phase: s.phase, score: [s.score[0], s.score[1]] }; })()`);
  const shot2 = await send('Page.captureScreenshot', { format: 'jpeg', quality: 90 });
  await writeFile(join(OUT, `${file}.jpg`), Buffer.from(shot2.data, 'base64'));
  const size = (await readFile(join(OUT, `${file}.jpg`))).length;
  console.log(`${file}: phase=${state.phase} score=${state.score.join(',')}`);
  console.log(`${file}: ${size} bytes`);
}

ws.close();
chrome.kill();
server.close();
