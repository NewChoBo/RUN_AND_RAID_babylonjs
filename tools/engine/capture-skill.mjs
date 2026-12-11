// Capture one skill of one hero as a run of frames, to set beside the original footage.
//
//   npx -y -p playwright node tools/engine/capture-skill.mjs flare-w hammer-q --frames=24 --every=2
//
// The hero leads a two-against-two raid line-up, casts at the nearest rival after a second, and a
// frame is saved every `every` ticks. `before.png` is the frame before the cast. `<hero>-x` casts
// nothing: the same ticks without the skill, to subtract what the scene does by itself. Frames go to
// output/playwright/skill-fx/<hero>-<key>-<renderer>/. `--webgpu=1` asks the renderer for WebGPU and
// adds `-webgpu` to the folder.
import console from 'node:console';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { basename, delimiter, join, resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL, URL } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const options = { renderer: 'babylon', frames: '24', every: '2', scale: '1', rival: 'near' };
const slots = [];
for (const value of process.argv.slice(2)) {
  const [, name, setting] = /^--(\w+)=(.+)$/.exec(value) ?? [];
  if (name) options[name] = setting;
  else slots.push(value);
}
const { renderer } = options;
const webgpu = options.webgpu === '1';
const frames = Number(options.frames);
const every = Number(options.every);
const keys = ['q', 'w', 'e', 'r'];
if (!slots.length || slots.some((slot) => !/^[a-z]+-[qwerx]$/.test(slot))) {
  console.error(
    'usage: capture-skill.mjs <hero>-<q|w|e|r|x>... [--renderer=] [--frames=] [--every=] [--webgpu=1]',
  );
  process.exit(1);
}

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

process.chdir(root);
const { createServer } = await import('vite');
const server = await createServer({
  logLevel: 'warn',
  server: { port: 5321, strictPort: false, hmr: false },
});
await server.listen();
const { chromium } = await loadPlaywright();
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL ?? 'chrome',
  args: ['--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'],
});
const rivals = ['abyss', 'longshot', 'jade', 'hammer'];
try {
  for (const slot of slots) {
    const [hero, key] = slot.split('-');
    const folder = resolve(
      root,
      'output/playwright/skill-fx',
      `${slot}-${renderer}${webgpu ? '-webgpu' : ''}`,
    );
    mkdirSync(folder, { recursive: true });
    const page = await browser.newPage({
      viewport: { width: 640, height: 360 },
      // `--scale=2` doubles the pixels, to see lines too thin for the default picture.
      deviceScaleFactor: Number(options.scale),
    });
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
    await page.goto(
      server.resolvedUrls.local[0] +
        'engine-baseline.html?capture=1' +
        (webgpu ? '&renderer=webgpu' : ''),
    );
    await page.evaluate(async () => void (await import('/@vite/env')));
    const opened = await page.evaluate(
      async ([renderer, heroes, nearRival]) => {
        const { openScripted } = await import('/tools/engine/scripted-stages.js');
        globalThis.scripted = await openScripted(
          'raid',
          renderer,
          globalThis.document.querySelector('canvas'),
          heroes,
          nearRival,
        );
        return !!globalThis.scripted;
      },
      // A capture shows the skill landing: a rival stands within reach of a self-centred cast.
      // `--rival=far` leaves the rival out of reach, to see a guard that nothing breaks.
      [
        renderer,
        [hero, ...rivals.filter((rival) => rival !== hero).slice(0, 3)],
        key !== 'x' && options.rival !== 'far',
      ],
    );
    if (!opened) throw new Error(`${renderer} cannot show the raid here`);
    await page.clock.pauseAt(3_600_000);
    let tick = 0;
    const step = async (input) => {
      const result = await page.evaluate((value) => globalThis.scripted.step(value), input);
      tick++;
      await page.clock.runFor(
        Math.round((tick * 1000) / 30) - Math.round(((tick - 1) * 1000) / 30),
      );
      return result;
    };
    for (let i = 0; i < 30; i++) await step({});
    await page.screenshot({ path: join(folder, 'before.png') });
    const cast = await step(key === 'x' ? {} : { cast: keys.indexOf(key) });
    for (let frame = 0; frame < frames; frame++) {
      await page.screenshot({ path: join(folder, String(frame).padStart(2, '0') + '.png') });
      for (let i = 0; i < every; i++) await step({});
    }
    writeFileSync(join(folder, 'every.txt'), String(every));
    console.log(
      `${slot}: ${cast.status ?? 'no cast'}, ${frames} frames every ${every} ticks in ${folder}`,
    );
    await page.close();
  }
} finally {
  await browser.close();
  await server.close();
}
