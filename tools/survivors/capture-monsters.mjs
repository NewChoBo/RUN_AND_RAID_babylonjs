// Screenshots of each monster kind and its warning in the Babylon renderer.
//
//   npx -y -p playwright node tools/survivors/capture-monsters.mjs <output directory> [scene,...]
//
// Each scene opens a run whose only round brings the named monsters once, puts them where the
// shot wants them and steps the real session, drawing every tick through the real scene.
import { log } from 'node:console';
import { existsSync, mkdirSync } from 'node:fs';
import { basename, delimiter, join } from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL, URL } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
process.chdir(root);
const out = process.argv[2];
if (!out) throw new Error('Give the directory to write the screenshots to');
const only = process.argv[3]?.split(',');
mkdirSync(out, { recursive: true });

/**
 * `monsters`: the kinds to bring, each with where it stands from the player. `hurt`: damage dealt
 * to every monster but the first before the shots. `fell`: the tick the first monster is felled.
 * `shots`: ticks after the monsters are placed at which to take a picture.
 */
const scenes = {
  roster: {
    monsters: [
      ['slime', -7, 5],
      ['bee', -5.2, 5],
      ['mushroom', -3.2, 5.4],
      ['spitter', -1.4, 5],
      ['charger', 0.4, 5],
      ['exploder', 2.2, 5],
      ['splitter', 4, 5.4],
      ['splitling', 5.6, 4.6],
      ['mortar', 7, 5],
      ['healer', 8.6, 5],
      ['brute', 0, 9],
    ],
    frozen: true,
    shots: { roster: 4 },
  },
  charger: {
    monsters: [['charger', 3.5, 5.5]],
    shots: { 'warn-early': 6, 'warn-late': 24, dash: 34, rest: 52 },
  },
  exploder: {
    monsters: [['exploder', -1.3, -1.1]],
    shots: { 'fuse-early': 8, 'fuse-late': 24, blow: 30, trace: 44 },
  },
  splitter: {
    monsters: [['splitter', 3, 7]],
    fell: 10,
    shots: { whole: 8, split: 16, closing: 34 },
  },
  brute: {
    monsters: [
      ['brute', 0.5, 3.2],
      ['slime', -3, 3],
      ['slime', 3.4, 2.4],
    ],
    shots: { champion: 14, bite: 30 },
  },
  mortar: {
    monsters: [['mortar', 5, 9]],
    shots: { gather: 8, flight: 30, falling: 50, blow: 58 },
  },
  healer: {
    monsters: [
      ['healer', 4.5, 6],
      ['mushroom', 2.5, 5],
      ['mushroom', 6, 4],
    ],
    hurt: 40,
    shots: { chant: 16, mend: 29 },
  },
};

const { createServer } = await import('vite');
const server = await createServer({
  logLevel: 'warn',
  server: { port: 5331, strictPort: false, hmr: false },
});
await server.listen();
let playwright;
for (const entry of (process.env.PATH ?? '').split(delimiter)) {
  const module = join(entry, '..', 'playwright', 'index.mjs');
  if (basename(entry) === '.bin' && existsSync(module)) {
    playwright = await import(pathToFileURL(module).href);
    break;
  }
}
if (!playwright) throw new Error('Run through `npx -y -p playwright node …`');
const browser = await playwright.chromium.launch({
  channel: 'chrome',
  args: ['--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'],
});
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', (error) => log('page error:', error.message));
  page.on('console', (message) => message.type() === 'error' && log('console:', message.text()));
  await page.route('**/engine-baseline.html*', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><style>html,body{margin:0;background:#000}canvas{display:block;width:100vw;height:100vh}</style><canvas></canvas>',
    }),
  );
  for (const [name, scene] of Object.entries(scenes)) {
    if (only && !only.includes(name)) continue;
    await page.goto(server.resolvedUrls.local[0] + 'engine-baseline.html?capture=1');
    await page.evaluate(async (scene) => {
      const [
        { HeroPractice },
        { loadHeroes },
        { survivalStageOne },
        { openSurvivalRenderer },
        { stageViewOptions },
      ] = await Promise.all([
        import('/src/game/survivors/hero-practice.ts'),
        import('/src/game/heroes/hero-catalog.ts'),
        import('/src/content/survivors/survival-stage.ts'),
        import('/src/platform/browser/rendering/survivors/survival-renderer.ts'),
        import('/src/platform/browser/rendering/stage-options.ts'),
      ]);
      await loadHeroes(['hammer', 'rend']);
      const stage = {
        ...survivalStageOne,
        introSeconds: 0.1,
        rounds: [{ kind: 'horde', seconds: 900, elites: scene.monsters.map(([kind]) => kind) }],
      };
      const practice = new HeroPractice('hammer', 'run', 3, undefined, 'assisted', stage);
      const idle = { move: { x: 0, z: 0 }, jump: false, auto: false, shoot: false };
      const canvas = globalThis.document.querySelector('canvas');
      const opened = await openSurvivalRenderer(
        'babylon',
        canvas,
        new globalThis.AbortController().signal,
        practice,
        stageViewOptions(),
        () => false,
      );
      const { match, run } = practice;
      let seconds = 0;
      const present = () =>
        opened.stage.present({
          position: practice.position,
          delta: { x: 0, z: 0 },
          height: practice.height,
          seconds,
          dt: 1 / practice.tickRate,
          subtick: 0,
        });
      for (let i = 0; i < 6; i++) practice.step(idle);
      // Put each monster where the shot wants it, in the order the round brought them.
      const taken = new Set();
      const bodies = scene.monsters.map(([kind, x, z]) => {
        const body = match.combatants.find(
          (other) => !other.respawn && !taken.has(other.slot) && run.enemyKind(other.slot) === kind,
        );
        taken.add(body.slot);
        match.relocate(body.slot, { x, z });
        return body;
      });
      if (scene.hurt)
        for (const body of bodies.slice(1)) match.strikeFromArena(body.slot, scene.hurt);
      let tick = 0;
      opened.runtime.startRendering(present);
      globalThis.capture = {
        step(until) {
          for (; tick < until; tick++) {
            if (scene.fell === tick) match.strikeFromArena(bodies[0].slot, 9999);
            // A frozen scene only poses: the monsters stand where they were put.
            if (scene.frozen)
              for (const [index, [, x, z]] of scene.monsters.entries())
                match.relocate(bodies[index].slot, { x, z });
            practice.step(idle);
            // The player stands through every shot.
            match.restore(0, 1e6);
            seconds += 1 / practice.tickRate;
          }
          present();
          return {
            tick,
            warnings: run.telegraphs.map(({ act, strikeTick }) => [act, strikeTick - match.tick]),
            alive: match.combatants.filter((body) => !body.respawn && run.enemyKind(body.slot))
              .length,
          };
        },
      };
    }, scene);
    for (const [shot, tick] of Object.entries(scene.shots)) {
      const state = await page.evaluate((until) => globalThis.capture.step(until), tick);
      // Let the renderer draw the presented frame.
      await page.waitForTimeout(350);
      const path = join(out, `${name}-${shot}.png`);
      await page.screenshot({ path });
      log(path, JSON.stringify(state));
    }
  }
} finally {
  await browser.close();
  await server.close();
}
