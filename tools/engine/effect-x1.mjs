// Experiment X1 (docs/architecture/EFFEKSEER.md): authored effects in the FX lab on Babylon.
// Needs the dev server and the sample effects in public/player-assets/effekseer/.
//
//   npx -y -p playwright node tools/engine/effect-x1.mjs [--url http://127.0.0.1:5173/] [--api webgl|webgpu]
//
// Writes screenshots and x1-<api>.json to .playwright-mcp/effekseer/.
import console from 'node:console';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';
import { fileURLToPath, URL } from 'node:url';
import { launch } from './browser.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const out = join(root, '.playwright-mcp', 'effekseer');
mkdirSync(out, { recursive: true });
const option = (name, fallback) => {
  const index = process.argv.indexOf(`--${name}`);
  return index < 0 ? fallback : process.argv[index + 1];
};
const base = option('url', 'http://127.0.0.1:5173/');
const api = option('api', 'webgl');
// `--plain`: post-processing and antialiasing off, so the scene draws straight to the canvas.
const plain = process.argv.includes('--plain');
const label = plain ? `${api}-plain` : api;
const barrier = 'aura/barrier-sample';
const laser = 'projectile/laser-sample';
/** The FX lab's blank preset starts its effect at this tick. */
const effectTick = 10;

const browser = await launch();
const results = { api, plain, base };

async function openLab(context) {
  const page = await context.newPage();
  page.on('console', (message) => {
    if (['warning', 'error'].includes(message.type()) && !/\[vite\]/.test(message.text()))
      (results.console ??= []).push(message.text().slice(0, 600));
  });
  // The game loads more than the default 250 resources before the lab opens.
  await page.addInitScript((plain) => {
    globalThis.performance.setResourceTimingBufferSize(10000);
    if (plain)
      globalThis.localStorage.setItem(
        'run-and-raid.graphics.detail',
        JSON.stringify({ postProcessing: false, antialiasing: false }),
      );
  }, plain);
  await page.setViewportSize({ width: 1280, height: 800 });
  const started = Date.now();
  await page.goto(`${base}?renderer=${api}&capture=1&lookTrial=effect-stats`);
  await page.getByRole('button', { name: '터치하여 게임을 진행하세요' }).click();
  await page.getByRole('button', { name: '상점', exact: true }).click();
  const tab = page.locator('[data-shop-tab="fx-review"]');
  const labButton = page.getByRole('button', { name: 'FX 실험장', exact: true });
  // The shop may still be settling when its tabs appear: ask again until the panel shows.
  for (let attempt = 0; !(await labButton.isVisible()); attempt++) {
    if (attempt > 30) throw new Error('The FX review panel did not open');
    await tab.click();
    await page.waitForTimeout(1000);
  }
  await labButton.click();
  const lab = page.locator('dialog.fx-lab[open]');
  await lab.locator('.fx-lab-view canvas').waitFor({ timeout: 60000 });
  await page.waitForFunction(
    () =>
      globalThis.document.querySelector('dialog.fx-lab[open] .fx-lab-preview [role=status]')
        ?.textContent === '',
    undefined,
    { timeout: 90000 },
  );
  // The dummy's own hit draws would cover the effect.
  await lab.getByRole('button', { name: '허수아비 피격' }).click();
  const gpu = await page.evaluate(() => {
    const gl = globalThis.document.createElement('canvas').getContext('webgl2');
    const info = gl?.getExtension('WEBGL_debug_renderer_info');
    return info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : 'unknown';
  });
  return { page, lab, gpu, openMs: Date.now() - started };
}

async function pick(page, lab, effect) {
  await lab.getByRole('button', { name: /^제작 효과/ }).click();
  const picker = page.locator('dialog.touch-picker[open]');
  await picker.getByRole('button', { name: effect, exact: true }).click();
  await picker.waitFor({ state: 'detached' }).catch(() => {});
}

/** Show a tick of the timeline and return how long the synchronous present took. */
const seek = (page, tick) =>
  page.evaluate((tick) => {
    const input = [...globalThis.document.querySelectorAll('dialog.fx-lab[open] label')]
      .find((label) => label.textContent.startsWith('재생 위치'))
      .querySelector('input');
    input.value = String(tick);
    const started = globalThis.performance.now();
    input.dispatchEvent(new globalThis.Event('input'));
    return globalThis.performance.now() - started;
  }, tick);

const stats = (page) => page.evaluate(() => ({ ...globalThis.effectStats }));

/**
 * The canvas pixels as the page shows them. A WebGPU canvas reads back empty once presented, so
 * the picture is a screenshot, decoded in the page.
 */
async function pixels(page) {
  const png = await page
    .locator('dialog.fx-lab[open] .fx-lab-view canvas')
    .screenshot({ type: 'png' });
  return page.evaluate(async (data) => {
    const bytes = Uint8Array.from(globalThis.atob(data), (char) => char.charCodeAt(0));
    const image = await globalThis.createImageBitmap(
      new globalThis.Blob([bytes], { type: 'image/png' }),
    );
    const copy = new globalThis.OffscreenCanvas(image.width, image.height);
    const context = copy.getContext('2d');
    context.drawImage(image, 0, 0);
    return Array.from(context.getImageData(0, 0, image.width, image.height).data);
  }, png.toString('base64'));
}

function compare(a, b) {
  let differing = 0;
  let max = 0;
  for (let index = 0; index < a.length; index += 4) {
    const off = Math.max(
      Math.abs(a[index] - b[index]),
      Math.abs(a[index + 1] - b[index + 1]),
      Math.abs(a[index + 2] - b[index + 2]),
    );
    if (off > 2) differing++;
    max = Math.max(max, off);
  }
  return { differing, max, of: a.length / 4 };
}

const shot = (lab, name) =>
  lab.locator('.fx-lab-view canvas').screenshot({ path: join(out, `${name}.png`) });

// 1. First load: the runtime and one effect, on a cold cache.
{
  const context = await browser.newContext();
  const { page, lab, gpu, openMs } = await openLab(context);
  results.gpu = gpu;
  results.labOpenMs = openMs;
  const before = await page.evaluate(() => globalThis.performance.now());
  await pick(page, lab, barrier);
  await page
    .waitForFunction(
      () => (globalThis.effectStats?.playing ?? 0) > 0 || globalThis.effectStats?.error,
      undefined,
      {
        timeout: 60000,
      },
    )
    .catch(() => (results.firstEffectTimedOut = true));
  const after = await page.evaluate(() => globalThis.performance.now());
  results.firstEffectMs = Math.round(after - before);
  results.resources = await page.evaluate(() =>
    globalThis.performance
      .getEntriesByType('resource')
      .filter(({ name }) => /effekseer|\.efk|player-assets\/effekseer/.test(name))
      .map(({ name, duration, transferSize, encodedBodySize }) => ({
        name: name.replace(globalThis.location.origin, ''),
        ms: Math.round(duration),
        transferSize,
        encodedBodySize,
      })),
  );
  // 2. Depth and see-through order: the dome around the dummy, the hero behind it.
  for (const tick of [effectTick + 4, effectTick + 15, effectTick + 30]) {
    await seek(page, tick);
    await page.waitForTimeout(200);
    await seek(page, tick);
    await shot(lab, `${label}-barrier-${tick}`);
  }
  results.barrierStats = await stats(page);
  if (results.firstEffectTimedOut || results.barrierStats.error) {
    // Nothing plays: the code-drawn stand-ins are what shows. Record them and stop here.
    await shot(lab, `${label}-fallback`);
    await browser.close();
    writeFileSync(join(out, `x1-${label}.json`), JSON.stringify(results, null, 2));
    console.log(JSON.stringify(results, null, 2));
    process.exit(0);
  }
  // See-through order: the dummy's code-drawn hit sparks (additive and alpha) inside the dome.
  await lab.getByRole('button', { name: '허수아비 피격' }).click();
  for (const tick of [effectTick + 2, effectTick + 6]) {
    await seek(page, tick);
    await page.waitForTimeout(200);
    await seek(page, tick);
    await shot(lab, `${label}-order-${tick}`);
  }
  await context.close();
}

// 3. Seeking: the same tick reached by playing from the start one frame at a time and by a jump.
{
  const context = await browser.newContext();
  const { page, lab } = await openLab(context);
  results.seek = {};
  // The first pass has no authored effect: what the rest of the scene does on its own.
  for (const effect of ['none', barrier, laser]) {
    if (effect !== 'none') {
      await pick(page, lab, effect);
      await page.waitForFunction(
        () => (globalThis.effectStats?.playing ?? 0) > 0 || globalThis.effectStats?.error,
      );
    }
    const target = effectTick + 20;
    // Played: every half tick is one frame of the effect.
    await seek(page, 0);
    for (let tick = effectTick; tick <= target; tick += 0.5) await seek(page, tick);
    const played = await pixels(page);
    const playedStats = await stats(page);
    await shot(lab, `${label}-seek-${effect.replace('/', '-')}-played`);
    // Jumped: from before the start straight to the tick.
    await seek(page, 0);
    await seek(page, target);
    const jumped = await pixels(page);
    await shot(lab, `${label}-seek-${effect.replace('/', '-')}-jumped`);
    // Jumped back: from past the tick to it.
    await seek(page, target + 10);
    await seek(page, target);
    const back = await pixels(page);
    // Played in steps of 2 frames, as a 30 Hz frame rate would.
    await seek(page, 0);
    for (let tick = effectTick; tick <= target; tick += 1) await seek(page, tick);
    const coarse = await pixels(page);
    // The same playing twice by jumping, to see the noise floor.
    await seek(page, 0);
    await seek(page, target);
    const again = await pixels(page);
    results.seek[effect] = {
      target,
      seeks: playedStats.seeks ?? 0,
      playedVsJumped: compare(played, jumped),
      jumpedVsBack: compare(jumped, back),
      jumpedVsAgain: compare(jumped, again),
      playedVsCoarse: compare(played, coarse),
    };
  }
  await context.close();
}

// 4. Cost: present time over a run of frames with no effect, one and ten.
{
  const context = await browser.newContext();
  const { page, lab } = await openLab(context);
  const run = async () => {
    const times = [];
    const runtime = [];
    for (let tick = effectTick; tick < effectTick + 30; tick += 0.5) {
      times.push(await seek(page, tick));
      const { updateMs = 0, drawMs = 0 } = await stats(page);
      runtime.push(updateMs + drawMs);
    }
    const summary = (values) => {
      const sorted = [...values].sort((a, b) => a - b);
      const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
      return {
        mean: +mean.toFixed(2),
        p95: +sorted[Math.floor(sorted.length * 0.95)].toFixed(2),
      };
    };
    return { present: summary(times), runtime: summary(runtime) };
  };
  // Warm the scene so shader compiles do not count.
  await run();
  results.cost = { none: await run() };
  await pick(page, lab, barrier);
  await page.waitForFunction(
    () => (globalThis.effectStats?.playing ?? 0) > 0 || globalThis.effectStats?.error,
  );
  await run();
  results.cost.one = await run();
  await lab.getByRole('button', { name: '10개 동시 재생' }).click();
  await run();
  results.cost.ten = await run();
  await seek(page, effectTick + 15);
  await shot(lab, `${label}-ten-barriers`);
  results.cost.tenStats = await stats(page);
  await context.close();
}

await browser.close();
writeFileSync(join(out, `x1-${label}.json`), JSON.stringify(results, null, 2));
console.log(JSON.stringify(results, null, 2));
