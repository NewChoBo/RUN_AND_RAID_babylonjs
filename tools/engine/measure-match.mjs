// npx -y -p playwright node tools/engine/measure-match.mjs [output.json]
import { execFileSync } from 'node:child_process';
import { log } from 'node:console';
import { writeFileSync, mkdirSync } from 'node:fs';
import { cpus } from 'node:os';
import { dirname } from 'node:path';
import process from 'node:process';
import { createServer } from 'vite';
import { launch } from './browser.mjs';

// Scope GC durations to the renderer main thread and to the marked simulation interval.
async function profileHeap(page) {
  const cdp = await page.context().newCDPSession(page);
  const events = [];
  cdp.on('Tracing.dataCollected', ({ value }) => {
    for (const e of value)
      if (['match-core-start', 'match-core-end', 'MinorGC', 'MajorGC'].includes(e.name))
        events.push(e);
  });
  await cdp.send('HeapProfiler.enable');
  await cdp.send('HeapProfiler.collectGarbage');
  const interval = 16384;
  await cdp.send('HeapProfiler.startSampling', {
    samplingInterval: interval,
    includeObjectsCollectedByMajorGC: true,
    includeObjectsCollectedByMinorGC: true,
  });
  await cdp.send('Tracing.start', {
    categories: 'devtools.timeline,v8,blink.user_timing',
    transferMode: 'ReportEvents',
  });
  try {
    await page.evaluate(() => globalThis.work.runCore(globalThis.player, false));
    const done = new Promise((resolve) => cdp.once('Tracing.tracingComplete', resolve));
    await cdp.send('Tracing.end');
    await done;
    const { profile } = await cdp.send('HeapProfiler.stopSampling');
    const first = events.find((e) => e.name === 'match-core-start');
    const last = events.find((e) => e.name === 'match-core-end');
    if (!first || !last || first.tid !== last.tid || first.pid !== last.pid)
      throw new Error('Missing simulation trace boundaries');
    const pauses = events
      .filter(
        (e) =>
          (e.name === 'MinorGC' || e.name === 'MajorGC') &&
          e.ph === 'X' &&
          e.tid === first.tid &&
          e.pid === first.pid &&
          e.ts >= first.ts &&
          e.ts + e.dur <= last.ts,
      )
      .map((e) => e.dur / 1000)
      .sort((a, b) => a - b);
    const percentile = (p) => (pauses.length ? pauses[Math.ceil(pauses.length * p) - 1] : null);
    const size = (node) =>
      node.selfSize + node.children.reduce((sum, child) => sum + size(child), 0);
    return {
      allocationEstimateBytes: size(profile.head),
      samplingInterval: interval,
      gcCount: pauses.length,
      gcP95Ms: percentile(0.95),
      gcP99Ms: percentile(0.99),
    };
  } finally {
    await cdp.detach();
  }
}

const output = process.argv[2] ?? 'output/playwright/match-cost.json';
const revision =
  execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim() +
  (execFileSync('git', ['status', '--porcelain'], { encoding: 'utf8' }).trim() ? '+changes' : '');
const server = await createServer({
  cacheDir: 'node_modules/.vite-match-cost',
  logLevel: 'error',
  server: {
    port: 5329,
    strictPort: false,
    hmr: false,
    headers: {
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'require-corp',
    },
  },
});
await server.listen();
let browser;
try {
  browser = await launch();
  const result = {
    revision,
    cpu: cpus()[0].model,
    browser: browser.version(),
    core: [],
    draw: [],
    wire: [],
  };
  async function openPage() {
    const page = await browser.newPage({
      viewport: { width: 1280, height: 720 },
      deviceScaleFactor: 1,
    });
    await page.route('**/match-cost.html', (route) =>
      route.fulfill({
        contentType: 'text/html',
        headers: {
          'Cross-Origin-Opener-Policy': 'same-origin',
          'Cross-Origin-Embedder-Policy': 'require-corp',
        },
        body: '<!doctype html><style>*{margin:0}canvas{display:block;width:100vw;height:100vh}</style><canvas></canvas>',
      }),
    );
    await page.goto(server.resolvedUrls.local[0] + 'match-cost.html');
    await page.evaluate(async () => {
      await import('/@vite/env');
      globalThis.work = await import('/tools/engine/match-workload.js');
      if (!globalThis.crossOriginIsolated) throw new Error('High-resolution clock unavailable');
    });
    return page;
  }
  for (const mode of ['raid', 'arena']) {
    const page = await openPage();
    const prepare = () =>
      page.evaluate(async (m) => {
        globalThis.player = await globalThis.work.openMatch(m);
      }, mode);
    await prepare();
    await page.evaluate(() => globalThis.work.runCore(globalThis.player, false));
    await prepare();
    const timing = await page.evaluate(() => globalThis.work.runCore(globalThis.player, true));
    await prepare();
    result.core.push({ mode, ...timing, ...(await profileHeap(page)) });
    await page.close();
    log(mode, 'full replay and heap measurements complete');
    for (const [renderer, wire] of [
      ['babylon', false],
      ['three', false],
      ['three', true],
    ]) {
      const view = await openPage();
      const sample = await view.evaluate(
        ([m, r, w]) => globalThis.work.runView(m, r, w),
        [mode, renderer, wire],
      );
      (wire ? result.wire : result.draw).push(sample);
      await view.close();
      log(mode, renderer, wire ? 'portable frame encoded' : 'draw measured');
    }
  }
  mkdirSync(dirname(output), { recursive: true });
  writeFileSync(output, JSON.stringify(result, null, 2) + '\n');
  log(output);
} finally {
  await browser?.close();
  await server.close();
}
