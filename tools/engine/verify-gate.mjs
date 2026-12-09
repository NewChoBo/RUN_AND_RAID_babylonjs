import assert from 'node:assert/strict';
import console from 'node:console';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import process from 'node:process';
import { URL } from 'node:url';
import { launch } from './browser.mjs';

const library = JSON.parse(
  await readFile(new URL('../../examples/maps/gate-break.json', import.meta.url), 'utf8'),
);
const out = 'output/playwright/gate-break';
await mkdir(out, { recursive: true });
const browser = await launch();
const results = [];
try {
  for (const view of ['quarter', 'third']) {
    for (const renderer of ['babylon', 'three']) {
      const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
      try {
        const sample = globalThis.structuredClone(library);
        sample.maps[0].view = view;
        await page.addInitScript(
          ({ sample, renderer }) => {
            globalThis.localStorage.setItem(
              'run-and-raid.map-editor.library.v2',
              JSON.stringify(sample),
            );
            globalThis.localStorage.setItem('run-and-raid.graphics.survival-renderer', renderer);
          },
          { sample, renderer },
        );
        await page.goto(new URL('/#/map-editor', process.argv[2] ?? 'http://127.0.0.1:5198').href);
        await page.getByRole('button', { name: /플레이 테스트|playtest/i }).click();
        await page.evaluate(async (renderer) => {
          const { observeGate } = await import('/tools/engine/gate-observer.js');
          globalThis.gateProbe = await observeGate(renderer);
        }, renderer);
        await page.getByRole('button', { name: /롱샷|longshot/i }).click();
        const status = page.locator('.map-trial-status output');
        await status.waitFor({ timeout: 60000 });
        if (view === 'third') await page.locator('.tps-enter').click();
        await page.waitForFunction(() => globalThis.gateProbe.read().tick > 0);
        await page.screenshot({ path: join(out, renderer + '-' + view + '-start.png') });
        await page.keyboard.down('w');
        await page.waitForTimeout(220);
        await page.keyboard.up('w');
        for (let i = 0; i < 360 && !/승리|victory/i.test(await status.innerText()); i++) {
          if (view === 'third') await page.keyboard.press('f');
          else if (!(i % 8)) {
            await page.keyboard.press('q');
            if (await page.locator('.combat-aim[data-kind="direction"]').isVisible()) {
              const p = await page.evaluate(() => globalThis.gateProbe.read().position);
              const bearing = Math.atan2(-p.x, 1 - p.z) - Math.atan2(7, 11);
              await page.mouse.move(960, 400);
              await page.mouse.down();
              await page.mouse.move(960 + Math.sin(bearing) * 100, 400 - Math.cos(bearing) * 100);
              await page.mouse.up();
            }
          }
          await page.waitForTimeout(125);
        }
        const result = await page.evaluate(() => globalThis.gateProbe.read());
        result.status = await status.innerText();
        console.log(renderer, view, JSON.stringify(result));
        assert.match(result.status, /승리|victory/i);
        assert.ok(result.moved && result.first.blocked && !result.blocked);
        assert.deepEqual(result.destroyed, ['north-gate']);
        assert.ok(result.driverId.includes(renderer));
        assert.ok(result.attacks > 0);
        const other = results.find((r) => r.view === view);
        if (other) {
          for (const axis of ['x', 'y', 'depth'])
            assert.ok(Math.abs(other.projection[axis] - result.projection[axis]) < 0.001);
        }
        await page.screenshot({ path: join(out, renderer + '-' + view + '-won.png') });
        if (renderer === 'three' && view === 'quarter') {
          await writeFile(
            join(out, 'wire.json'),
            JSON.stringify(await page.evaluate(() => globalThis.gateProbe.wire())),
          );
        }
        results.push({ renderer, view, ...result });
      } finally {
        await page.close();
      }
    }
  }
  await writeFile(join(out, 'results.json'), JSON.stringify(results, null, 2));
} finally {
  await browser.close();
}
