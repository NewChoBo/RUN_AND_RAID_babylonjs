import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { raidRunnerHeight } from '../../src/game/raid/movement/runner-motion.ts';
import { RAID_HZ } from '../../src/game/raid/raid-rules.ts';
import { createRaidReplayPlayer } from '../../src/game/raid/replay/raid-replay-player.ts';

const fixture = JSON.parse(
  readFileSync(new URL('../fixtures/raid/hammer-bot-match.json', import.meta.url), 'utf8'),
);

// An event stamped N is applied after checkpoint N and before stepping to N + 1.
// Positions are in metres in the chase frame. All non-position values are exact.
const positionTolerance = 0.0001;

function verifyCheckpoint(player, { tick, runners, contacts, wagonDamage }) {
  player.seek(tick);
  const match = player.match;
  assert.equal(match.tick, tick);
  assert.deepEqual(match.damage, wagonDamage, `wagon damage at tick ${tick}`);
  assert.deepEqual(
    match.healthChanges
      .filter((change) => change.tick === tick)
      .map(({ from, target, skill, amount, absorbed }) => ({
        from,
        target,
        skill: skill ?? null,
        amount,
        absorbed: absorbed ?? 0,
      })),
    contacts,
    `contacts at tick ${tick}`,
  );

  for (const { slot, position, hp, respawn, cooldowns } of runners) {
    const runner = match.runners[slot];
    const label = `slot ${slot} at tick ${tick}`;
    assert.equal(runner.hp, hp, `HP for ${label}`);
    assert.equal(runner.respawn, respawn, `respawn for ${label}`);
    assert.deepEqual(runner.cooldowns, cooldowns, `cooldowns for ${label}`);

    const actual = { x: runner.x, z: runner.z, height: raidRunnerHeight(runner) };
    for (const axis of ['x', 'z', 'height']) {
      assert.ok(
        Math.abs(actual[axis] - position[axis]) <= positionTolerance,
        `${axis} for ${label}: expected ${position[axis]}, got ${actual[axis]}`,
      );
    }
  }
}

test('Hammer bot match reproduces the versioned combat checkpoints and result', async () => {
  const { ticksPerSecond, tape, checkpoints } = fixture;
  assert.equal(RAID_HZ, ticksPerSecond);
  const player = await createRaidReplayPlayer(tape);
  assert.equal(player.tickRate, ticksPerSecond);
  for (const checkpoint of checkpoints) verifyCheckpoint(player, checkpoint);

  player.seek(tape.durationTicks);
  assert.equal(player.match.tick, tape.durationTicks);
  assert.deepEqual(player.match.result, tape.result);
  assert.deepEqual(player.match.damage, tape.damage);

  verifyCheckpoint(player, checkpoints[0]);
});
