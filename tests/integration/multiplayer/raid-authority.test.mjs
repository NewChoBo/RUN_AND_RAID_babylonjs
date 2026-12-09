import assert from 'node:assert/strict';
import test from 'node:test';
import { RaidAuthority } from '../../../src/game/raid/session/raid-authority.ts';
import { RAID_FRAME_BATCH_LIMIT, RaidRound } from '../../../src/game/raid/session/raid-round.ts';
import { RAID_HZ } from '../../../src/game/raid/raid-rules.ts';

test('a headless authority drives countdown, pauses and departed inputs while a peer follows its ticks', () => {
  const seats = [
    { actor: 1, hero: 'hammer' },
    { actor: 2, hero: 'longshot' },
  ];
  const round = new RaidRound(seats);
  const peer = new RaidRound(seats);
  const authority = new RaidAuthority(round, 4_000);
  const move = (seq, side) => ({ seq, action: 'move', payload: { side, brake: 0 } });
  const advance = (now) => {
    const batches = authority.advance(now);
    for (const batch of batches) {
      assert.ok(batch.frames.length > 0 && batch.frames.length <= RAID_FRAME_BATCH_LIMIT);
      assert.ok(peer.replay(JSON.parse(JSON.stringify(batch))));
    }
    assert.equal(peer.match.tick, round.match.tick);
    assert.deepEqual(peer.match.combatants, round.match.combatants);
    return batches;
  };

  assert.equal(authority.enqueue(1, { seq: 1, action: 'jump' }, 3_900), false);
  assert.ok(authority.enqueue(1, move(1, -1), 3_900));
  assert.ok(authority.enqueue(1, move(2, 1), 3_950));
  assert.deepEqual(advance(4_000), []);
  const [first] = advance(4_034);
  assert.deepEqual(first.frames, [
    [{ slot: 0, action: 'move', payload: { side: 1, brake: 0, yaw: Math.PI / 2 } }],
  ]);

  assert.ok(authority.setPaused(true, 4_050));
  assert.equal(authority.enqueue(1, move(3, -1), 4_060), false);
  assert.deepEqual(advance(60_000), []);
  assert.ok(authority.setPaused(false, 60_000));
  advance(60_034);
  assert.equal(round.match.tick, 2);
  assert.equal(round.match.combatants[round.slot(1)].side, 0);

  authority.setDeparted([1]);
  assert.equal(authority.enqueue(1, move(3, 1), 60_050), false);
  assert.ok(authority.enqueue(2, move(1, -1), 60_050));
  advance(90_000);
  assert.equal(round.match.tick, 2 + RAID_HZ * 2);
  assert.equal(round.match.combatants[round.slot(2)].side, -1);
});
