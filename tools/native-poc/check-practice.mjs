import assert from 'node:assert/strict';
import console from 'node:console';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath, URL } from 'node:url';
import { parseArgs } from 'node:util';
import { runInNewContext } from 'node:vm';
import { build } from 'vite';
import { runPracticeTrace, runPresentationProbe } from './practice-trace.ts';

const { values } = parseArgs({
  options: { quickjs: { type: 'string' }, compare: { type: 'string' } },
});
const { quickjs: quickJsPrefix, compare: engineTrace } = values;
const outDir = mkdtempSync(join(tmpdir(), 'raid-practice-'));
const file = join(outDir, 'practice.js');
const referenceFile = join(outDir, 'reference.json');
await build({
  configFile: false,
  publicDir: false,
  build: {
    target: 'es2022',
    outDir,
    minify: false,
    emptyOutDir: false,
    lib: {
      entry: fileURLToPath(new URL('./practice-trace.ts', import.meta.url)),
      name: 'RaidPracticeProbe',
      formats: ['iife'],
      fileName: () => 'practice.js',
    },
  },
});

const bundle = readFileSync(file, 'utf8');
const reference = JSON.parse(JSON.stringify(await runPracticeTrace()));
assert.ok(
  reference.hammer.some(({ hits }) => hits.some(({ target, from }) => target === 0 && from === 1)),
);
assert.ok(
  reference.hammer.some(({ hits }) =>
    hits.some(({ target, skill }) => target === 1 && skill === 0),
  ),
);
assert.ok(
  reference.longshot.some(({ hits }) =>
    hits.some(({ target, skill }) => target === 2 && skill === 3),
  ),
);
assert.ok(reference.longshot.some(({ height }) => height > 0));
assert.ok(reference.longshot.at(-1).height === 0);
writeFileSync(referenceFile, JSON.stringify(reference, null, 2));
const expectedPresentation = await runPresentationProbe();
assert.deepEqual(expectedPresentation.aim, { point: { x: 1, z: 4 }, limited: false });
assert.ok(expectedPresentation.vitals.hp > 0);

function comparePresentation(trace, runtime) {
  const { direction, ...presentation } = JSON.parse(trace);
  const { direction: expectedDirection, ...expected } = expectedPresentation;
  assert.deepEqual(presentation, expected, runtime);
  assert.ok(Math.abs(direction.x - expectedDirection.x) <= 1e-8, `${runtime} direction X`);
  assert.ok(Math.abs(direction.z - expectedDirection.z) <= 1e-8, `${runtime} direction Z`);
  console.log(`${runtime}: presentation input, aim and vitals matched`);
}

function compare(trace, runtime) {
  const actual = JSON.parse(trace.replace(/^\uFEFF/, ''));
  for (const key of ['rulesVersion', 'tickRate']) assert.equal(actual[key], reference[key], key);
  for (const key of ['hammer', 'longshot']) {
    assert.equal(actual[key].length, reference[key].length, key);
    for (const [index, { height, combatants, ...state }] of actual[key].entries()) {
      const {
        height: expectedHeight,
        combatants: expectedCombatants,
        ...expectedState
      } = reference[key][index];
      const label = `${runtime} ${key}, tick ${index + 1}`;
      assert.deepEqual(state, expectedState, label);
      assert.ok(Math.abs(height - expectedHeight) <= 0.0001, `${label} height`);
      assert.equal(combatants.length, expectedCombatants.length, label);
      for (const [slot, { x, z, ...runner }] of combatants.entries()) {
        const { x: expectedX, z: expectedZ, ...expectedRunner } = expectedCombatants[slot];
        assert.deepEqual(runner, expectedRunner, `${label} slot ${slot}`);
        assert.ok(Math.abs(x - expectedX) <= 0.0001, `${label} slot ${slot} x`);
        assert.ok(Math.abs(z - expectedZ) <= 0.0001, `${label} slot ${slot} z`);
      }
    }
  }
  console.log(
    `${runtime}: ${actual.hammer.length + actual.longshot.length} tick snapshots matched`,
  );
}

compare(
  await runInNewContext(`${bundle}\nRaidPracticeProbe.runPracticeTrace().then(JSON.stringify)`),
  'Node VM',
);
comparePresentation(
  await runInNewContext(`${bundle}\nRaidPracticeProbe.runPresentationProbe().then(JSON.stringify)`),
  'Node VM',
);

if (quickJsPrefix) {
  const require = createRequire(resolve(quickJsPrefix, 'package.json'));
  const { getQuickJS } = require('quickjs-emscripten');
  const quickJS = await getQuickJS();
  const context = quickJS.newContext();
  try {
    context.unwrapResult(context.evalCode(bundle)).dispose();
    context
      .unwrapResult(
        context.evalCode(`
      Promise.all([RaidPracticeProbe.runPracticeTrace(), RaidPracticeProbe.runPresentationProbe()]).then(
        ([trace, presentation]) => {
          globalThis.trace = JSON.stringify(trace);
          globalThis.presentation = JSON.stringify(presentation);
        },
        error => { globalThis.failure = String(error.stack || error); },
      );
      void 0;
    `),
      )
      .dispose();
    context.unwrapResult(context.runtime.executePendingJobs());
    const failure = context.getProp(context.global, 'failure').consume(context.dump.bind(context));
    assert.equal(failure, undefined);
    const trace = context.getProp(context.global, 'trace').consume(context.getString.bind(context));
    compare(trace, 'QuickJS');
    const presentation = context
      .getProp(context.global, 'presentation')
      .consume(context.getString.bind(context));
    comparePresentation(presentation, 'QuickJS');
  } finally {
    context.dispose();
  }
}

console.log(`Bundle: ${file}`);
console.log(`Reference: ${referenceFile}`);
if (engineTrace) compare(readFileSync(engineTrace, 'utf8'), engineTrace);
