// Capture every renderer at the same ticks of the same scripted session, or compare two captures.
//
//   npx -y -p playwright node tools/engine/capture-baseline.mjs [label] [--only survival/three,...]
//   npx -y -p playwright node tools/engine/capture-baseline.mjs --compare <label> <label>
//
// Captures go to output/playwright/engine-baseline/<label>/ with an index.html contact sheet.
// docs/architecture/ENGINE-ROADMAP.md
import { execFileSync } from 'node:child_process';
import console from 'node:console';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { basename, delimiter, join, resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL, URL } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const outputRoot = resolve(root, 'output/playwright/engine-baseline');
const viewport = { width: 1280, height: 720 };
const stages = {
  survival: ['babylon', 'three', 'unity'],
  raid: ['babylon', 'three'],
  // The contract's own scene, on engines with a stage driver.
  conformance: ['babylon', 'three', 'unity'],
};
const openers = { survival: openSurvival, raid: openRaid, conformance: openConformance };
const skillKeys = ['q', 'w', 'e', 'r'];
// One scripted session for every mode: stand, run, then aim and cast each skill.
const timeline = [
  { ticks: 60, shot: 'idle' },
  { ticks: 30, move: true, shot: 'run' },
  ...skillKeys.flatMap((key, skill) => [
    { ticks: 6, aim: skill, shot: `${key}-aim` },
    { ticks: 5, cast: skill, shot: `${key}-early` },
    { ticks: 8, shot: `${key}-late` },
    { ticks: 17 },
  ]),
];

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
  throw new Error(
    'Playwright was not found. Run this through npx:\n' +
      '  npx -y -p playwright node tools/engine/capture-baseline.mjs',
  );
}

async function launch() {
  const { chromium } = await loadPlaywright();
  return chromium.launch({
    channel: process.env.BROWSER_CHANNEL ?? 'chrome',
    args: [
      '--ignore-gpu-blocklist',
      '--enable-unsafe-swiftshader',
      '--disable-background-timer-throttling',
    ],
  });
}

/** Runs in the page. Opens a survival view on a hammer-and-slime session. */
async function openSurvival(renderer) {
  const [
    { createHeroPractice },
    { survivalRenderers },
    { survivalSkills },
    { openSurvivalRenderer, survivalViewOptions },
  ] = await Promise.all([
    import('/src/game/survivors/hero-practice.ts'),
    import('/src/platform/browser/rendering/battle-renderer.ts'),
    import('/src/game/survivors/practice-session.ts'),
    import('/src/platform/browser/rendering/survival-renderer.ts'),
  ]);
  if (!(await survivalRenderers('hammer', 'slime')).includes(renderer)) return false;
  const practice = await createHeroPractice('hammer', 'slime');
  // The page's own stage, without its render loop: frames are presented tick by tick below.
  const { stage } = await openSurvivalRenderer(
    renderer,
    globalThis.document.querySelector('canvas'),
    new globalThis.AbortController().signal,
    practice,
    survivalViewOptions(),
    () => false,
  );
  const preview = (skill) => {
    const runners = practice.combatView.runners;
    const team = runners[practice.playerSlot].team;
    const enemy = runners.find((runner) => runner.team !== team && !runner.respawn);
    return practice.previewSkill(skill, enemy ? { x: enemy.x, z: enemy.z } : null, enemy?.slot);
  };
  let seconds = 0;
  function draw(previous, height) {
    const { x, z } = practice.position;
    const delta = { x: x - previous.x, z: z - previous.z };
    stage.present({
      position: previous,
      delta,
      height,
      seconds,
      dt: 1 / practice.tickRate,
      subtick: 0,
    });
  }
  draw(practice.position, practice.height);
  globalThis.baseline = ({ move, aim, cast }) => {
    const previous = practice.position;
    const height = practice.height;
    let status;
    let queued;
    if (cast !== undefined) {
      const { point, target, status: ready } = preview(cast);
      status = ready;
      stage.showAim(null);
      queued = {
        skill: survivalSkills[cast],
        target: point ?? undefined,
        skillTarget: typeof target === 'number' ? target : undefined,
      };
    }
    practice.step({
      move: move ? { x: 0.8, z: 0.6 } : { x: 0, z: 0 },
      auto: true,
      shoot: false,
      jump: false,
      ...queued,
    });
    if (aim !== undefined) {
      const next = preview(aim);
      status = next.status;
      stage.showAim(next);
    }
    seconds += 1 / practice.tickRate;
    draw(previous, height);
    return { tick: practice.tick, status };
  };
  return true;
}

/** Runs in the page. Opens a raid course on the default two-against-two match. */
async function openRaid(renderer) {
  const [{ raidEngine }, { RaidMatch }, { loadRaidHeroes, raidSkill }] = await Promise.all([
    import('/src/platform/browser/rendering/battle-renderer.ts'),
    import('/src/game/raid/raid-match.ts'),
    import('/src/game/raid/heroes/hero-catalog.ts'),
  ]);
  const engine = raidEngine(renderer);
  if (engine.renderer !== renderer) return false;
  const course = await engine.openRaidCourse(
    globalThis.document.querySelector('canvas'),
    null,
    () => {},
    new globalThis.AbortController().signal,
  );
  const lineup = ['hammer', 'abyss', 'longshot', 'jade'];
  await loadRaidHeroes(lineup);
  await Promise.all(lineup.map((hero, slot) => course.prepareRunner(hero, undefined, slot)));
  const match = new RaidMatch(lineup, course.viewAspect);
  const player = match.runners[0];
  const enemy = () => match.runners.find((runner) => runner.team !== player.team && runner.hp > 0);
  const preview = (skill) => {
    const target = enemy();
    return match.previewSkill(0, skill, target ? { x: target.x, z: target.z } : null, target?.slot);
  };
  const render = () => course.render(match, 1 / match.tickRate, 0, 0, []);
  render();
  globalThis.baseline = ({ move, aim, cast }) => {
    let status;
    // Keep the ultimate castable; the session is too short to charge it.
    player.rage = 100;
    match.move(0, move ? 0.5 : 0, 0);
    if (cast !== undefined) {
      const { kind } = raidSkill(player.hero, cast);
      const target = enemy();
      const input =
        kind === 'target'
          ? target?.slot
          : kind === 'ward'
            ? 0
            : kind === 'direction'
              ? { dx: 0, dz: 1 }
              : kind === 'pulse'
                ? undefined
                : target && { x: target.x, z: target.z };
      status = match.cast(0, cast, input) ? 'cast' : 'refused';
      course.showAim(null);
    }
    match.step();
    if (aim !== undefined) {
      const next = preview(aim);
      status = next.status;
      course.showAim(next);
    }
    render();
    return { tick: match.tick, status };
  };
  return true;
}

/**
 * Runs in the page. Opens the conformance stage on a renderer's stage driver, with the hammer as
 * its model, and returns where the shared viewport expects each ground marker.
 */
async function openConformance(renderer) {
  const [
    { survivalEngine },
    { stageRenderOptions, survivalViewOptions },
    { openStage },
    { conformanceColors, conformanceFrame, conformanceMarkers, conformanceStage },
    { survivalStageSpec },
    { heroModelSource },
  ] = await Promise.all([
    import('/src/platform/browser/rendering/battle-renderer.ts'),
    import('/src/platform/browser/rendering/survival-renderer.ts'),
    import('/src/engine-interface/runtime/stage-session.ts'),
    import('/src/engine-interface/testing/conformance.ts'),
    import('/src/presentation/survivors/survival-scene.ts'),
    import('/src/platform/browser/assets/hero-model-source.ts'),
  ]);
  const load = survivalEngine(renderer).driver;
  if (!load) return false;
  const canvas = globalThis.document.querySelector('canvas');
  const [model] = survivalStageSpec('hammer', 'practice', heroModelSource('hammer')).models;
  const session = await openStage(
    await load(),
    canvas,
    conformanceStage(model),
    stageRenderOptions(canvas, survivalViewOptions(), false),
    new globalThis.AbortController().signal,
    () => canvas.getBoundingClientRect(),
  );
  const markers = conformanceMarkers();
  globalThis.conformance = (seconds) => {
    session.present(conformanceFrame(model, seconds));
    return markers.map((marker, index) => ({
      index,
      color: conformanceColors[index % conformanceColors.length],
      ...session.viewport.project(marker),
    }));
  };
  return true;
}

/** Runs in the page. The colour of a screenshot at each expected marker position. */
async function markerColors([source, markers]) {
  const image = await globalThis.createImageBitmap(await (await globalThis.fetch(source)).blob());
  const canvas = new globalThis.OffscreenCanvas(image.width, image.height);
  const context = canvas.getContext('2d');
  context.drawImage(image, 0, 0);
  return markers.map(({ x, y }) => [
    ...context.getImageData(Math.round(x * image.width), Math.round(y * image.height), 1, 1).data,
  ]);
}

// Markers nothing else in the conformance frame covers: the first row and most of the last.
const openMarkers = [0, 1, 2, 3, 4, 10, 11, 12, 13];

async function captureConformance(page, renderer, folder, shots) {
  let passed = true;
  for (const [shot, seconds] of [
    ['stride-a', 0.1],
    ['stride-b', 0.5],
  ]) {
    // Engines compile materials in the background: draw the frame until they have had time.
    let markers;
    for (let attempt = 0; attempt < 4; attempt++) {
      markers = await page.evaluate((at) => globalThis.conformance(at), seconds);
      await page.clock.runFor(33);
      await page.waitForTimeout(250);
    }
    const file = `conformance-${renderer}-${shot}.png`;
    const png = await page.screenshot({ path: join(folder, file) });
    shots.push({ mode: 'conformance', renderer, shot, tick: 0, file });
    const colors = await page.evaluate(markerColors, [
      'data:image/png;base64,' + png.toString('base64'),
      markers,
    ]);
    for (const index of openMarkers) {
      const expected = [1, 3, 5].map((at) =>
        Number.parseInt(markers[index].color.slice(at, at + 2), 16),
      );
      const seen = colors[index];
      const off = Math.max(...expected.map((value, channel) => Math.abs(value - seen[channel])));
      if (off <= 48) continue;
      passed = false;
      console.log(
        `  ${shot}: marker ${index} expected ${markers[index].color} at ` +
          `${markers[index].x.toFixed(3)},${markers[index].y.toFixed(3)} but saw rgb(${seen.slice(0, 3)})`,
      );
    }
  }
  console.log(
    `conformance/${renderer}: markers ${passed ? 'match the shared viewport' : 'DO NOT match'}`,
  );
  return passed;
}

function revision() {
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
  return git('rev-parse', '--short', 'HEAD') + (git('status', '--porcelain') ? '+changes' : '');
}

async function capture(label, only) {
  process.chdir(root);
  const { createServer } = await import('vite');
  const server = await createServer({
    logLevel: 'warn',
    server: { port: 5320, strictPort: false, hmr: false },
  });
  await server.listen();
  const base = server.resolvedUrls.local[0];
  const folder = join(outputRoot, label);
  mkdirSync(folder, { recursive: true });
  const browser = await launch();
  const shots = [];
  const skipped = [];
  const failed = [];
  try {
    for (const [mode, renderers] of Object.entries(stages)) {
      for (const renderer of renderers) {
        const name = `${mode}/${renderer}`;
        if (only && !only.includes(name)) continue;
        const page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
        const problems = [];
        page.on('pageerror', (error) => problems.push(error.message));
        page.on('console', (message) => {
          // Vite's dev client keeps asking for a hot-reload socket this page does not need.
          // The app asks whether a Unity build exists; a machine without one answers 404.
          const text = message.text();
          if (
            message.type() === 'error' &&
            !/vite|WebSocket connection/i.test(text) &&
            !message.location().url.includes('/unity/survival/')
          )
            problems.push(text.slice(0, 300));
        });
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
        await page.goto(base + 'engine-baseline.html?capture=1');
        // Vite's dev client defines the build constants the modules read.
        await page.evaluate(async () => void (await import('/@vite/env')));
        const opened = await page.evaluate(openers[mode], renderer);
        if (!opened) {
          skipped.push(name);
          console.log(`${name}: not available, skipped`);
          await page.close();
          continue;
        }
        await page.clock.pauseAt(3_600_000);
        if (mode === 'conformance') {
          if (!(await captureConformance(page, renderer, folder, shots))) failed.push(name);
          for (const problem of new Set(problems)) console.log(`  page error: ${problem}`);
          await page.close();
          continue;
        }
        let tick = 0;
        for (const { ticks, shot, ...action } of timeline) {
          let result;
          for (let step = 0; step < ticks; step++) {
            // A cast is one press; movement and aim hold for the whole segment.
            const cast = step === 0 ? action.cast : undefined;
            result = (await page.evaluate((input) => globalThis.baseline(input), {
              ...action,
              cast,
            })) ?? { tick };
            if (step === 0 && result.status) action.status = result.status;
            tick++;
            // One 30 Hz frame: lets requestAnimationFrame-driven players draw what they were sent.
            await page.clock.runFor(
              Math.round((tick * 1000) / 30) - Math.round(((tick - 1) * 1000) / 30),
            );
          }
          if (!shot) continue;
          const file = `${mode}-${renderer}-${shot}.png`;
          await page.screenshot({ path: join(folder, file) });
          shots.push({ mode, renderer, shot, tick: result.tick, status: action.status, file });
        }
        console.log(
          `${name}: ${shots.filter((entry) => entry.file.startsWith(`${mode}-${renderer}-`)).length} frames`,
        );
        for (const problem of new Set(problems)) console.log(`  page error: ${problem}`);
        await page.close();
      }
    }
  } finally {
    await browser.close();
    await server.close();
  }
  writeFileSync(
    join(folder, 'manifest.json'),
    JSON.stringify({ label, revision: revision(), viewport, skipped, shots }, null, 2) + '\n',
  );
  writeFileSync(join(folder, 'index.html'), contactSheet(label, shots));
  console.log(`Saved ${shots.length} frames to ${folder}`);
  if (failed.length) {
    console.log(`Conformance failed: ${failed.join(', ')}`);
    process.exitCode = 1;
  }
}

function contactSheet(label, shots) {
  const rows = [];
  for (const [mode, renderers] of Object.entries(stages)) {
    const names = [...new Set(shots.filter((shot) => shot.mode === mode).map(({ shot }) => shot))];
    if (!names.length) continue;
    rows.push(
      `<tr><th>${mode}</th>${renderers.map((renderer) => `<th>${renderer}</th>`).join('')}</tr>`,
    );
    for (const name of names) {
      const cells = renderers.map((renderer) => {
        const shot = shots.find(
          (entry) => entry.mode === mode && entry.renderer === renderer && entry.shot === name,
        );
        return shot
          ? `<td><a href="${shot.file}"><img src="${shot.file}" loading="lazy"></a>` +
              `<small>tick ${shot.tick}${shot.status ? ' · ' + shot.status : ''}</small></td>`
          : '<td></td>';
      });
      rows.push(`<tr><th>${name}</th>${cells.join('')}</tr>`);
    }
  }
  return (
    `<!doctype html><meta charset="utf-8"><title>Engine baseline: ${label}</title>` +
    '<style>body{margin:16px;background:#111;color:#ddd;font:14px system-ui}' +
    'table{border-collapse:collapse}th,td{padding:4px;vertical-align:top;text-align:left}' +
    'img{display:block;width:420px}small{color:#999}</style>' +
    `<h1>Engine baseline: ${label}</h1><table>${rows.join('')}</table>\n`
  );
}

/** Runs in the page. Mean channel difference and the share of visibly changed pixels. */
async function difference([left, right]) {
  const pixels = async (source) => {
    const image = await globalThis.createImageBitmap(await (await globalThis.fetch(source)).blob());
    const canvas = new globalThis.OffscreenCanvas(image.width, image.height);
    const context = canvas.getContext('2d');
    context.drawImage(image, 0, 0);
    return context.getImageData(0, 0, image.width, image.height);
  };
  const [a, b] = await Promise.all([pixels(left), pixels(right)]);
  if (a.width !== b.width || a.height !== b.height) return null;
  let total = 0;
  let changed = 0;
  for (let index = 0; index < a.data.length; index += 4) {
    const red = Math.abs(a.data[index] - b.data[index]);
    const green = Math.abs(a.data[index + 1] - b.data[index + 1]);
    const blue = Math.abs(a.data[index + 2] - b.data[index + 2]);
    total += red + green + blue;
    if (Math.max(red, green, blue) > 24) changed++;
  }
  const count = a.width * a.height;
  return { mean: total / (count * 3), changed: changed / count };
}

async function compare(left, right) {
  const files = (label) => {
    const folder = join(outputRoot, label);
    if (!existsSync(folder)) throw new Error(`No capture named ${label} in ${outputRoot}`);
    return new Set(readdirSync(folder).filter((file) => file.endsWith('.png')));
  };
  const before = files(left);
  const after = files(right);
  const dataUrl = (label, file) =>
    'data:image/png;base64,' + readFileSync(join(outputRoot, label, file)).toString('base64');
  const browser = await launch();
  try {
    const page = await browser.newPage();
    console.log(`frame`.padEnd(34) + 'mean/255'.padStart(10) + 'changed'.padStart(10));
    for (const file of [...before].sort()) {
      if (!after.has(file)) {
        console.log(file.padEnd(34) + `only in ${left}`.padStart(20));
        continue;
      }
      const result = await page.evaluate(difference, [dataUrl(left, file), dataUrl(right, file)]);
      console.log(
        file.padEnd(34) +
          (result
            ? result.mean.toFixed(2).padStart(10) +
              ((result.changed * 100).toFixed(2) + '%').padStart(10)
            : 'size differs'.padStart(20)),
      );
    }
    for (const file of [...after].sort())
      if (!before.has(file)) console.log(file.padEnd(34) + `only in ${right}`.padStart(20));
  } finally {
    await browser.close();
  }
}

const args = process.argv.slice(2);
if (args[0] === '--compare') {
  if (args.length !== 3) throw new Error('Usage: --compare <label> <label>');
  await compare(args[1], args[2]);
} else {
  const onlyAt = args.indexOf('--only');
  const only = onlyAt < 0 ? undefined : args.splice(onlyAt, 2)[1]?.split(',');
  await capture(args[0] ?? 'baseline', only);
}
