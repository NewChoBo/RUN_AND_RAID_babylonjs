// Capture every renderer at the same ticks of the same scripted session, or compare two captures.
//
//   npx -y -p playwright node tools/engine/capture-baseline.mjs [label] [--only survival/three,...]
//   npx -y -p playwright node tools/engine/capture-baseline.mjs aces --only raid/babylon --look-trial aces --profile
//   npx -y -p playwright node tools/engine/capture-baseline.mjs --compare <label> <label>
//   node tools/engine/capture-baseline.mjs --live [label]
//
// --live serves a page that shows a saved capture beside the current code, rendered live at the
// same tick. It needs no Playwright and runs until it is interrupted.
//
// Captures go to output/playwright/engine-baseline/<label>/ with an index.html contact sheet.
// docs/architecture/ENGINE-ROADMAP.md
import { execFileSync } from 'node:child_process';
import console from 'node:console';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { basename, delimiter, join, resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL, URL } from 'node:url';
import { conformanceShots, stages, timeline } from './scripted-stages.js';
import { profileStage } from './profile-stage.js';

const root = fileURLToPath(new URL('../../', import.meta.url));
const outputRoot = resolve(root, 'output/playwright/engine-baseline');
const viewport = { width: 1280, height: 720 };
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

/** Runs in the page. Opens the scripted session and keeps it for the calls that follow. */
async function openScripted([mode, renderer]) {
  const { openScripted: open } = await import('/tools/engine/scripted-stages.js');
  const { stageRenderOptions, stageViewOptions } =
    await import('/src/platform/browser/rendering/stage-options.ts');
  const canvas = globalThis.document.querySelector('canvas');
  // Observe the context the stage opens. Probing with getContext ourselves could create one.
  const getContext = canvas.getContext.bind(canvas);
  let context;
  let backend = null;
  const observeContext = (name, ...args) => {
    const opened = getContext(name, ...args);
    if (opened) {
      context = opened;
      backend = name;
    }
    return opened;
  };
  canvas.getContext = observeContext;
  try {
    globalThis.scripted = await open(mode, renderer, canvas);
  } finally {
    if (canvas.getContext === observeContext) delete canvas.getContext;
  }
  if (!globalThis.scripted) return false;
  globalThis.captureContext = context;
  // Some drivers size their drawing buffer only when they present the first frame.
  globalThis.captureEnvironment = () => {
    let gpu = null;
    if (context?.getParameter) {
      const info = context.getExtension('WEBGL_debug_renderer_info');
      gpu = {
        vendor: context.getParameter(info?.UNMASKED_VENDOR_WEBGL ?? context.VENDOR),
        renderer: context.getParameter(info?.UNMASKED_RENDERER_WEBGL ?? context.RENDERER),
        unmasked: !!info,
      };
    } else if (backend === 'webgpu') {
      const info = context.getConfiguration()?.device.adapterInfo;
      if (info) gpu = { vendor: info.vendor, renderer: info.description || info.device };
    }
    return {
      mode,
      renderer,
      backend,
      gpu,
      drawingBuffer: {
        width: context?.drawingBufferWidth ?? canvas.width,
        height: context?.drawingBufferHeight ?? canvas.height,
      },
      devicePixelRatio: globalThis.devicePixelRatio,
      hostSettings: stageRenderOptions(
        canvas,
        stageViewOptions(),
        mode === 'raid' && globalThis.matchMedia('(prefers-reduced-motion: reduce)').matches,
      ),
    };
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
  for (const [shot, ...pose] of conformanceShots) {
    // Engines compile materials in the background: draw the frame until they have had time.
    let markers;
    for (let attempt = 0; attempt < 4; attempt++) {
      markers = await page.evaluate((at) => globalThis.scripted.pose(...at), pose);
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

async function capture(label, only, { lookTrial, lookOff, profile }) {
  process.chdir(root);
  const { createServer } = await import('vite');
  const server = await createServer({
    cacheDir: 'node_modules/.vite-capture',
    logLevel: 'warn',
    server: { port: 5320, strictPort: false, hmr: false },
  });
  await server.listen();
  const base = server.resolvedUrls.local[0];
  const folder = join(outputRoot, label);
  mkdirSync(folder, { recursive: true });
  const browser = await launch();
  const browserVersion = browser.version();
  const environments = [];
  const timings = [];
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
        await page.route('**/engine-baseline.html*', (route) =>
          route.fulfill({
            contentType: 'text/html',
            body:
              '<!doctype html><style>html,body{margin:0;background:#000}' +
              'canvas{display:block;width:100vw;height:100vh}</style><canvas></canvas>',
          }),
        );
        const open = async (captureFrames) => {
          const url = new URL('engine-baseline.html', base);
          if (captureFrames) url.searchParams.set('capture', '1');
          if (lookTrial) url.searchParams.set('lookTrial', lookTrial);
          if (lookOff) url.searchParams.set('raidLookOff', lookOff);
          await page.goto(url.href);
          await page.evaluate(async () => void (await import('/@vite/env')));
          return page.evaluate(openScripted, [mode, renderer]);
        };
        if (profile && mode !== 'conformance' && (await open(false))) {
          timings.push({
            ...(await page.evaluate(() => globalThis.captureEnvironment())),
            ...(await page.evaluate(profileStage, timeline)),
          });
        }
        // Start the screenshot pass with a fresh scene and a clock that stands still between ticks.
        await page.clock.install({ time: 0 });
        const opened = await open(true);
        if (!opened) {
          skipped.push(name);
          console.log(`${name}: not available, skipped`);
          await page.close();
          continue;
        }
        await page.clock.pauseAt(3_600_000);
        if (mode === 'conformance') {
          if (!(await captureConformance(page, renderer, folder, shots))) failed.push(name);
        } else {
          let tick = 0;
          for (const { ticks, shot, ...action } of timeline) {
            let result;
            for (let step = 0; step < ticks; step++) {
              // A cast is one press; movement and aim hold for the whole segment.
              const cast = step === 0 ? action.cast : undefined;
              result = (await page.evaluate((input) => globalThis.scripted.step(input), {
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
        }
        environments.push(await page.evaluate(() => globalThis.captureEnvironment()));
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
    JSON.stringify(
      {
        label,
        revision: revision(),
        browserVersion,
        viewport,
        environments,
        skipped,
        shots,
        ...(profile && { timings }),
      },
      null,
      2,
    ) + '\n',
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
    `<h1>Engine baseline: ${label}</h1><p><a href="manifest.json">Capture settings and frame data</a></p><table>${rows.join('')}</table>\n`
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

/** Serve the live comparison page: a saved capture beside the current code as it renders. */
async function serveLive(label) {
  process.chdir(root);
  const { createServer } = await import('vite');
  const server = await createServer({
    logLevel: 'warn',
    server: { port: 5320, strictPort: false },
  });
  await server.listen();
  const page = `${server.resolvedUrls.local[0]}tools/engine/compare.html?baseline=${label}`;
  if (!existsSync(join(outputRoot, label)))
    console.log(`No capture named "${label}" yet: the page shows the live side only.`);
  console.log(`Live comparison: ${page}\nPress Ctrl+C to stop.`);
}

const args = process.argv.slice(2);
if (args[0] === '--live') {
  await serveLive(args[1] ?? 'phase1');
} else if (args[0] === '--compare') {
  if (args.length !== 3) throw new Error('Usage: --compare <label> <label>');
  await compare(args[1], args[2]);
} else {
  const value = (flag) => {
    const at = args.indexOf(flag);
    if (at < 0) return undefined;
    const entry = args.splice(at, 2)[1];
    if (!entry || entry.startsWith('--')) throw new Error('Missing value for ' + flag);
    return entry;
  };
  const only = value('--only')?.split(',');
  const lookTrial = value('--look-trial');
  const lookOff = value('--look-off');
  const at = args.indexOf('--profile');
  const profile = at >= 0;
  if (profile) args.splice(at, 1);
  if (args.length > 1 || args[0]?.startsWith('--'))
    throw new Error('Unexpected capture arguments: ' + args.join(' '));
  await capture(args[0] ?? 'baseline', only, { lookTrial, lookOff, profile });
}
