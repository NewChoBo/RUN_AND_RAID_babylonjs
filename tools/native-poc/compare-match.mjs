import assert from 'node:assert/strict';
import console from 'node:console';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import process from 'node:process';
import { pathToFileURL, URL } from 'node:url';

export const matchFixture = JSON.parse(
  readFileSync(new URL('../../tests/fixtures/raid/hammer-bot-match.json', import.meta.url), 'utf8'),
);

const { tape, ticksPerSecond, checkpoints } = matchFixture;
const archivedReference = {
  rulesVersion: tape.version,
  ticksPerSecond,
  durationTicks: tape.durationTicks,
  checkpoints,
  result: tape.result,
  damage: tape.damage,
};
const positionTolerance = 0.0001;

export function compareCheckpoint(actual, expected) {
  const { tick, runners, contacts, wagonDamage } = expected;
  assert.equal(actual.tick, tick, 'checkpoint tick');
  assert.deepEqual(actual.wagonDamage, wagonDamage, `wagon damage at tick ${tick}`);
  assert.deepEqual(actual.contacts, contacts, `contacts at tick ${tick}`);
  assert.equal(actual.runners.length, runners.length, `runner count at tick ${tick}`);
  for (const [index, { slot, position, hp, respawn, cooldowns }] of runners.entries()) {
    const runner = actual.runners[index];
    const label = `slot ${slot} at tick ${tick}`;
    assert.equal(runner.slot, slot, `runner order at tick ${tick}`);
    assert.equal(runner.hp, hp, `HP for ${label}`);
    assert.equal(runner.respawn, respawn, `respawn for ${label}`);
    assert.deepEqual(runner.cooldowns, cooldowns, `cooldowns for ${label}`);
    for (const axis of ['x', 'z', 'height']) {
      const value = runner.position[axis];
      assert.ok(
        Number.isFinite(value) && Math.abs(value - position[axis]) <= positionTolerance,
        `${axis} for ${label}: expected ${position[axis]}, got ${value}`,
      );
    }
  }
}

export function compareMatch(candidate, reference) {
  const { checkpoints } = reference;
  for (const field of ['rulesVersion', 'ticksPerSecond', 'durationTicks', 'result', 'damage'])
    assert.deepEqual(candidate[field], reference[field], field);
  assert.equal(candidate.checkpoints.length, checkpoints.length, 'checkpoint count');
  for (const [index, checkpoint] of checkpoints.entries())
    compareCheckpoint(candidate.checkpoints[index], checkpoint);
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const args = process.argv.slice(2);
  const current = args[0] === '--current';
  if (current) args.shift();
  const [flag, file] = args;
  try {
    const reference = current
      ? JSON.parse(
          readFileSync(
            new URL('../../tests/fixtures/raid/hammer-current.trace.json', import.meta.url),
            'utf8',
          ),
        )
      : archivedReference;
    if (flag === '--reference' && !file) {
      console.log(JSON.stringify(reference, null, 2));
    } else if (flag === '--compare' && file) {
      compareMatch(JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, '')), reference);
      console.log(
        `Matched ${reference.checkpoints.length} checkpoints and final result at ${reference.ticksPerSecond} Hz.`,
      );
    } else {
      throw new Error(
        'Usage: node tools/native-poc/compare-match.mjs [--current] --reference | --compare <trace.json>',
      );
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
