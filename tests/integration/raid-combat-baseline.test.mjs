import assert from 'node:assert/strict';
import test from 'node:test';
import { compareCheckpoint, matchFixture } from '../../tools/native-poc/compare-match.mjs';
import { raidRunnerHeight } from '../../src/game/raid/movement/runner-motion.ts';
import { RAID_HZ } from '../../src/game/raid/raid-rules.ts';
import { createRaidReplayPlayer } from '../../src/game/raid/replay/raid-replay-player.ts';

// An event stamped N is applied after checkpoint N and before stepping to N + 1.
function verifyCheckpoint(player, expected) {
  player.seek(expected.tick);
  const match = player.match;
  const actual = {
    tick: match.tick,
    wagonDamage: match.damage,
    contacts: match.healthChanges
      .filter((change) => change.tick === match.tick)
      .map(({ from, target, skill, amount, absorbed }) => ({
        from,
        target,
        skill: skill ?? null,
        amount,
        absorbed: absorbed ?? 0,
      })),
    runners: expected.runners.map(({ slot }) => {
      const runner = match.runners[slot];
      return {
        slot: runner.slot,
        hp: runner.hp,
        respawn: runner.respawn,
        cooldowns: runner.cooldowns,
        position: { x: runner.x, z: runner.z, height: raidRunnerHeight(runner) },
      };
    }),
  };
  compareCheckpoint(actual, expected);
}

test('Hammer bot match reproduces the versioned combat checkpoints and result', async () => {
  const { ticksPerSecond, tape, checkpoints } = matchFixture;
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
