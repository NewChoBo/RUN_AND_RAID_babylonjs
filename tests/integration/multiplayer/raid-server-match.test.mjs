import assert from 'node:assert/strict';
import test from 'node:test';
import { startDelayMs } from '../../../src/content/raid/session/match-format.ts';
import { ROUND_TICKS } from '../../../src/game/raid/raid-rules.ts';
import { RaidRound } from '../../../src/game/raid/session/raid-round.ts';
import { createRaidServerMatch } from '../../../src/platform/server/raid/raid-server-match.ts';

test('a headless server binds input to the session actor and two peers follow its confirmed ticks', async () => {
  const roster = [
    { actor: 41, hero: 'hammer' },
    { actor: 52, hero: 'longshot' },
  ];
  let now = 100;
  const server = await createRaidServerMatch(roster, () => now, { tickRate: 30 });
  const peers = [new RaidRound(roster), new RaidRound(roster)];
  const move = { seq: 1, actor: 52, action: 'move', payload: { side: 1, brake: 0 } };
  assert.equal(server.startDelayMs, startDelayMs);
  assert.equal(server.tickRate, 30);
  assert.equal(server.submitInput(99, move), false);
  assert.equal(server.submitInput(41, move), true);
  assert.equal(server.submitInput(41, move), false);
  assert.deepEqual(server.advance(), []);

  const applyBatches = (batches) => {
    for (const batch of batches)
      for (const peer of peers) assert.ok(peer.replay(JSON.parse(JSON.stringify(batch))));
    assert.deepEqual(peers[0].match.combatants, peers[1].match.combatants);
  };
  now += startDelayMs + Math.ceil(1000 / server.tickRate);
  const first = server.advance();
  assert.equal(first[0].frames[0][0].slot, peers[0].slot(41));
  applyBatches(first);
  assert.equal(peers[0].match.tick, 1);
  assert.equal(peers[0].match.combatants[peers[0].slot(41)].side, 1);

  server.setDeparted([41]);
  assert.equal(server.submitInput(41, { ...move, seq: 2 }), false);
  assert.equal(server.submitInput(52, move), true);
  now += Math.ceil(1000 / server.tickRate);
  applyBatches(server.advance());
  assert.equal(peers[1].match.tick, 2);
  assert.equal(peers[1].match.combatants[peers[1].slot(41)].side, 0);

  for (let elapsed = 0; elapsed <= ROUND_TICKS && !server.result; elapsed += server.tickRate) {
    now += 1000;
    applyBatches(server.advance());
  }
  assert.ok(server.result);
  for (const peer of peers) assert.deepEqual(peer.match.result, server.result);
  assert.deepEqual(server.advance(), []);
});

test('the server rejects a simulation rate whose raid rules cannot run at that rate', async () => {
  const roster = [
    { actor: 41, hero: 'hammer' },
    { actor: 52, hero: 'longshot' },
  ];
  await assert.rejects(
    createRaidServerMatch(roster, () => 100, { tickRate: 60 }),
    /Unsupported raid tick rate/,
  );
});
