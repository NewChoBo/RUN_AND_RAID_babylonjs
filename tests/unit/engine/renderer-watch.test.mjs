import assert from 'node:assert/strict';
import test from 'node:test';
import { whenAvailable } from '../../../src/platform/browser/rendering/renderer-watch.ts';

/** A clock that moves only when the watch sleeps. */
function steppedClock() {
  let time = 0;
  return {
    get time() {
      return time;
    },
    now: () => time,
    async sleep(ms, signal) {
      if (!signal.aborted) time += ms;
    },
  };
}

test('a renderer that comes up while the field waits is found at the next look', async () => {
  const clock = steppedClock();
  const answers = [false, false, true];
  let asked = 0;
  const found = await whenAvailable(
    async () => answers[asked++],
    new AbortController().signal,
    { every: 3000, within: 60000 },
    clock,
  );
  assert.equal(found, true);
  assert.equal(asked, 3);
  assert.equal(clock.time, 9000);
});

test('the look for a renderer gives up after its time, and a question that throws is a no', async () => {
  const clock = steppedClock();
  let asked = 0;
  const found = await whenAvailable(
    async () => {
      asked++;
      throw new Error('no host');
    },
    new AbortController().signal,
    { every: 3000, within: 10000 },
    clock,
  );
  assert.equal(found, false);
  assert.equal(asked, 3);
  assert.ok(clock.time <= 10000);
});

test('a closed field stops looking for a renderer, even with an answer on its way', async () => {
  const clock = steppedClock();
  const controller = new AbortController();
  let asked = 0;
  const found = await whenAvailable(
    async () => {
      asked++;
      controller.abort();
      return true;
    },
    controller.signal,
    { every: 3000, within: 60000 },
    clock,
  );
  assert.equal(found, false);
  assert.equal(asked, 1);
  assert.equal(
    await whenAvailable(async () => true, controller.signal, { every: 1, within: 10 }, clock),
    false,
  );
});

test('the page clock sleeps between looks and wakes when the field closes', async () => {
  const controller = new AbortController();
  const started = performance.now();
  const looking = whenAvailable(async () => false, controller.signal, {
    every: 60000,
    within: 600000,
  });
  setTimeout(() => controller.abort(), 10);
  assert.equal(await looking, false);
  assert.ok(performance.now() - started < 5000);
});
