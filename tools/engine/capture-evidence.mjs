// Shoot the remake's clips of the shop's fidelity review again: every active skill of the
// original heroes, Magnus's shield stance and the basic attacks that have an original clip.
//
// Requires Playwright Chromium (npx playwright install chromium) and Python with Pillow.
//   npx -y -p playwright node tools/engine/capture-evidence.mjs            every clip
//   npx -y -p playwright node tools/engine/capture-evidence.mjs flare-w vallet-basic
//
// Each clip is the Babylon raid camera on a two-against-two match, one frame every two ticks at
// 70 ms a frame, with a short lead-in. Clips keep their original dimensions and duration,
// extended when necessary to show a follow-up cast. Frames go to output/playwright/evidence/<clip>/.
// frames-to-gif.py (Python with Pillow) writes them to public/assets/raid/skill-fx/revival{,-basic}/.
// `manifest.json` in the output folder says the capture cadence and every requested cast.
import { spawnSync } from 'node:child_process';
import console from 'node:console';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, delimiter, join, resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL, URL } from 'node:url';
import { ORIGINAL_HERO_IDS } from '../../src/game/heroes/hero-id.ts';

const root = fileURLToPath(new URL('../../', import.meta.url));
const keys = ['q', 'w', 'e', 'r'];
/** Basic attacks with an original clip. The archers of the wagon shoot the wagon. */
const basics = {
  abyss: 'rival',
  flare: 'rival',
  vallet: 'rival',
  longshot: 'wagon',
  jade: 'wagon',
};
/** Ticks after the first cast at which a skill that is pressed again is pressed again. */
const again = {
  'rildin-q': [9, 18, 27],
  'rildin-e': [10],
  'kali-r': [91, 182],
  'vallet-r': [36],
  'freesia-r': [30],
};
const everyTicks = 2;
const frameMs = 70;
const leadFrames = 3;
const defaults = { width: 384, height: 216, frames: 41 };
const rivals = ['abyss', 'longshot', 'jade', 'hammer'];

const all = [
  ...ORIGINAL_HERO_IDS.flatMap((hero) => keys.map((key) => `${hero}-${key}`)),
  ...keys.map((key) => `magnus-shield-${key}`),
  ...Object.keys(basics).map((hero) => `${hero}-basic`),
];
const asked = process.argv.slice(2);
const unknown = asked.filter((clip) => !all.includes(clip));
if (unknown.length) {
  console.error('unknown clips: ' + unknown.join(', '));
  process.exit(1);
}
const clips = asked.length ? asked : all;

async function loadPlaywright() {
  for (const name of ['playwright', 'playwright-core']) {
    try {
      return await import(name);
    } catch {
      // Not a dependency of this project; look at what npx put on PATH instead.
    }
  }
  for (const entry of (process.env.PATH ?? '').split(delimiter)) {
    const module = join(entry, '..', 'playwright', 'index.mjs');
    if (basename(entry) === '.bin' && existsSync(module)) return import(pathToFileURL(module).href);
  }
  throw new Error('Playwright was not found. Run this through npx -y -p playwright.');
}

/** Width, height and frame count of the GIF a clip replaces, read by the GIF decoder. */
function replaced(path) {
  if (!existsSync(path)) return defaults;
  const result = spawnSync(
    'python',
    [
      '-c',
      'import json,sys; from PIL import Image; im=Image.open(sys.argv[1]); print(json.dumps([*im.size,im.n_frames]))',
      path,
    ],
    { encoding: 'utf8' },
  );
  if (result.status !== 0) throw new Error(result.stderr || 'Cannot inspect ' + path);
  const [width, height, frames] = JSON.parse(result.stdout);
  return { width, height, frames };
}

process.chdir(root);
const { createServer } = await import('vite');
const server = await createServer({
  logLevel: 'warn',
  server: { port: 5341, strictPort: false, hmr: false },
});
await server.listen();
const { chromium } = await loadPlaywright();
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL ?? 'chromium',
  args: ['--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'],
});
const outRoot = resolve(root, 'output/playwright/evidence');
mkdirSync(outRoot, { recursive: true });
const manifestPath = join(outRoot, 'manifest.json');
const manifest = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, 'utf8')) : {};
try {
  for (const clip of clips) {
    const basic = clip.endsWith('-basic');
    const shield = clip.startsWith('magnus-shield-');
    const hero = clip.split('-')[0];
    const guard = clip === 'froze-e' || clip === 'rildin-w';
    const nearContact = guard || clip === 'theresa-e' || clip === 'magnus-q';
    const lineup = guard
      ? [hero, 'jade', 'flare', 'hammer']
      : [hero, ...rivals.filter((rival) => rival !== hero).slice(0, 3)];
    const skill = basic ? undefined : keys.indexOf(clip.at(-1));
    const target = resolve(
      root,
      'public/assets/raid/skill-fx',
      basic ? 'revival-basic' : 'revival',
      clip + '.gif',
    );
    const { width, height, frames: originalFrames } = replaced(target);
    const frames = Math.max(
      originalFrames,
      Math.ceil(((again[clip]?.at(-1) ?? 0) + 35) / everyTicks) + leadFrames,
    );
    const folder = join(outRoot, clip);
    rmSync(folder, { recursive: true, force: true });
    mkdirSync(folder, { recursive: true });
    // Twice the pixels of the clip, scaled down when it is joined: thin lines survive.
    const page = await browser.newPage({ viewport: { width: 2 * width, height: 2 * height } });
    page.on('pageerror', (error) => console.log('page error:', error.message));
    // The page clock stands still between ticks, so effects that read it draw the same frame.
    await page.clock.install({ time: 0 });
    await page.route('**/engine-baseline.html*', (route) =>
      route.fulfill({
        contentType: 'text/html',
        body:
          '<!doctype html><style>html,body{margin:0;background:#000}' +
          'canvas{display:block;width:100vw;height:100vh}</style><canvas></canvas>',
      }),
    );
    await page.goto(server.resolvedUrls.local[0] + 'engine-baseline.html?capture=1');
    await page.evaluate(async () => void (await import('/@vite/env')));
    const opened = await page.evaluate(
      async ([lineup, nearRival]) => {
        const { openScripted } = await import('/tools/engine/scripted-stages.js');
        globalThis.scripted = await openScripted(
          'raid',
          'babylon',
          globalThis.document.querySelector('canvas'),
          lineup,
          nearRival,
        );
        return !!globalThis.scripted;
      },
      [lineup, !basic],
    );
    if (!opened) throw new Error('Babylon cannot show the raid here');
    await page.clock.pauseAt(3_600_000);
    let ticks = 0;
    // A basic attack needs someone in reach from the start, beside the wagon and not inside it;
    // the archers get the road to themselves.
    const hold = basic ? (basics[hero] === 'wagon' ? 'away' : { x: 2.4, z: 2.4 }) : undefined;
    const step = async (input = {}) => {
      const result = await page.evaluate(
        (value) => globalThis.scripted.step(value),
        hold ? { ...input, rival: hold } : input,
      );
      ticks++;
      await page.clock.runFor(
        Math.round((ticks * 1000) / 30) - Math.round(((ticks - 1) * 1000) / 30),
      );
      return result;
    };
    for (let i = 0; i < 30; i++) await step();
    const log = [];
    if (clip === 'hof-r') {
      log.push(['deploy turret', (await step({ cast: 0 })).status]);
      for (let i = 0; i < 10; i++) await step();
    }
    if (shield) {
      // The fourth button raises the shield; the clip starts once the stance has settled.
      log.push(['stance', (await step({ cast: 3 })).status]);
      for (let i = 0; i < (skill === 3 ? 166 : 45); i++) await step();
    }
    const presses = new Map(
      skill === undefined
        ? []
        : [0, ...(again[clip] ?? [])].map((tick) => [leadFrames * everyTicks + tick, skill]),
    );
    for (let frame = 0, tick = 0; frame < frames; frame++) {
      await page.screenshot({ path: join(folder, String(frame).padStart(3, '0') + '.png') });
      for (let i = 0; i < everyTicks; i++, tick++) {
        const cast = presses.get(tick);
        const result = await step({
          cast,
          jump: clip === 'drizz-e' && tick === 2,
          rival: nearContact && cast !== undefined ? { x: 0.9, z: 0.9 } : undefined,
          rivalPulse: guard && tick === 14 ? 1 : undefined,
          aimAtRival: true,
          selfTarget: clip === 'alice-e' || clip === 'alice-w',
        });
        if (cast !== undefined) log.push([tick, result.status]);
      }
    }
    await page.close();
    if (log.some(([, status]) => status !== 'cast')) {
      throw new Error(clip + ' rejected a planned cast: ' + JSON.stringify(log));
    }
    const joined = spawnSync(
      'python',
      [join(root, 'tools/engine/frames-to-gif.py'), folder, target, width, height, frameMs].map(
        String,
      ),
      { encoding: 'utf8' },
    );
    if (joined.status !== 0) throw new Error(joined.stderr || 'frames-to-gif.py failed');
    manifest[clip] = { width, height, frames, everyTicks, frameMs, leadFrames, presses: log };
    writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
    console.log(
      `${clip}: ${JSON.stringify(log)} ${joined.stdout.trim().split(' ').slice(1).join(' ')}`,
    );
  }
} finally {
  await browser.close();
  await server.close();
}
