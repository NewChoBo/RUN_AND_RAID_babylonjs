import assert from 'node:assert/strict';
import test from 'node:test';
import { createLoadingProgress } from '../../../src/features/raid/loading/loading-progress.ts';

function record(runners) {
  const seen = [];
  const steps = createLoadingProgress(runners, (progress) => seen.push(progress));
  return { steps, seen, last: () => seen.at(-1) };
}

test('the loading fraction rises only as steps finish and names the first step still loading', async () => {
  const { steps, seen, last } = record(4);
  steps.start();
  assert.deepEqual(last(), { fraction: 0, step: 'arena', runners: { count: 0, total: 4 } });
  await steps.track('sounds', Promise.resolve());
  await steps.track('rules', 'rules');
  assert.equal(last().step, 'arena');
  const early = last().fraction;
  assert.ok(early > 0 && early < 0.2);
  assert.equal(await steps.track('arena', Promise.resolve('stage')), 'stage');
  assert.equal(last().step, 'runners');
  steps.runnerReady();
  steps.runnerReady();
  assert.deepEqual(last().runners, { count: 2, total: 4 });
  steps.runnerReady();
  steps.runnerReady();
  steps.runnerReady();
  assert.equal(last().runners.count, 4);
  assert.equal(last().step, 'effects');
  steps.finish('effects');
  assert.deepEqual(last(), { fraction: 1, step: 'done', runners: { count: 4, total: 4 } });
  const fractions = seen.map(({ fraction }) => fraction);
  assert.deepEqual(
    fractions,
    [...fractions].sort((a, b) => a - b),
  );
});

test('an entry with no runner models skips that step, and completing ends at 100%', () => {
  const { steps, last } = record(0);
  steps.finish('arena');
  steps.finish('rules');
  assert.equal(last().step, 'effects');
  steps.complete();
  assert.equal(last().fraction, 1);
  assert.equal(last().step, 'done');
});

test('a failed step is not counted as loaded', async () => {
  const { steps, last } = record(1);
  steps.start();
  await assert.rejects(steps.track('arena', Promise.reject(new Error('no stage'))));
  assert.equal(last().fraction, 0);
  assert.equal(last().step, 'arena');
});
