import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { URL } from 'node:url';
import { replayRoom } from '../../../tools/arena/replay-room.mjs';

test('the recorded 5v5 match plays through host migration to the same tick and ten K/D/A rows', async () => {
  const record = JSON.parse(
    readFileSync(new URL('../../fixtures/arena-5v5.json', import.meta.url)),
  );
  assert.equal(record.heroes.length, 10);
  for (let pass = 0; pass < 2; pass++) {
    const player = await replayRoom(record);
    for (let tick = 0; tick < record.durationTicks; tick++) player.step();
    player.verify();
    assert.deepEqual([...player.game.scores.values()], [0, 3]);
  }
});
