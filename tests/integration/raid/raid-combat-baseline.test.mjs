import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { URL } from 'node:url';
import { compareMatch, matchFixture } from '../../../tools/native-poc/compare-match.mjs';
import { traceRaidMatch } from '../../../tools/native-poc/raid-match-trace.mjs';
import { decodeRaidReplayFile } from '../../../src/features/raid/replay/replay-file.ts';
import { createRaidReplayPlayer } from '../../../src/game/raid/replay/raid-replay-player.ts';
import { isRaidReplayTape } from '../../../src/game/raid/replay/raid-replay.ts';

test('the archived Hammer match is rejected by the current replay player', async () => {
  const { tape, ticksPerSecond } = matchFixture;
  assert.equal(isRaidReplayTape({ ...tape, tickRate: ticksPerSecond }), false);
  await assert.rejects(createRaidReplayPlayer(tape), /incompatible raid replay/);
});

test('the exported current bot match replays twice against the live match checkpoints', async () => {
  const fixture = (name) =>
    readFileSync(new URL('../../fixtures/raid/' + name, import.meta.url), 'utf8');
  const { replay } = decodeRaidReplayFile(fixture('hammer-current.replay.json'));
  assert.ok(replay, 'the replay file must open through the in-game importer');
  const expected = JSON.parse(fixture('hammer-current.trace.json'));
  const ticks = expected.checkpoints.map(({ tick }) => tick);
  for (let run = 0; run < 2; run++) {
    const player = await createRaidReplayPlayer(replay.tape);
    const actual = traceRaidMatch(player.match, () => player.step(), ticks);
    compareMatch(actual, expected);
  }
});
