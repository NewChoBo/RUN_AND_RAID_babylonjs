import assert from 'node:assert/strict';
import test from 'node:test';
import { matchFixture } from '../../../tools/native-poc/compare-match.mjs';
import { createRaidReplayPlayer } from '../../../src/game/raid/replay/raid-replay-player.ts';
import { isRaidReplayTape } from '../../../src/game/raid/replay/raid-replay.ts';

test('the archived Hammer match is rejected by the current replay player', async () => {
  const { tape, ticksPerSecond } = matchFixture;
  assert.equal(isRaidReplayTape({ ...tape, tickRate: ticksPerSecond }), false);
  await assert.rejects(createRaidReplayPlayer(tape), /incompatible raid replay/);
});
