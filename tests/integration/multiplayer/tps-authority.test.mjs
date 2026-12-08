import assert from 'node:assert/strict';
import test from 'node:test';
import { ArenaInputQueue, readArenaBatch, readArenaInput } from '#game/arena/arena-commands.ts';
import { teamDeathmatchSeats, Deathmatch } from '#game/arena/deathmatch.ts';
import { idleFieldInput } from '#game/arena/arena-session.ts';
const limits = { seats: 2, targetLimit: 64 };
test('a guest can hold movement but each trigger is consumed once, then a lost input stream goes idle', () => {
  const queue = new ArenaInputQueue(limits);
  const shot = {
    ...idleFieldInput(),
    move: { x: 1, z: 0 },
    directBasic: { facing: 0, slope: 0.2 },
  };
  assert.equal(queue.accept(1, shot, 3), true);
  assert.equal(queue.accept(1, shot, 4), false);
  assert.deepEqual(queue.take(4).directBasic, shot.directBasic);
  assert.equal(queue.take(5).directBasic, undefined);
  assert.equal(queue.take(6).move.x, 1);
  assert.equal(queue.take(20).move.x, 0);
  queue.accept(2, shot, 21);
  queue.release();
  assert.equal(queue.take(22).directBasic, undefined);
  assert.equal(readArenaInput({ ...shot, move: { x: Infinity, z: 0 } }, limits), undefined);
  assert.equal(readArenaInput({ ...shot, skill: 'q', skillTarget: 7 }, limits), undefined);
});
test('two independent simulations reproduce accepted shots, respawns, scores and the result', () => {
  const games = [
    new Deathmatch(teamDeathmatchSeats(['longshot', 'longshot'])),
    new Deathmatch(teamDeathmatchSeats(['longshot', 'longshot'])),
  ];
  let kills = 0;
  while (!games[0].match.result) {
    const order = [{ ...idleFieldInput(), directBasic: { facing: 0, slope: 0 } }, idleFieldInput()];
    const first = games[0].match.tick + 1;
    games[0].step(order);
    const msg = JSON.parse(JSON.stringify({ first, frames: [order] }));
    const frames = readArenaBatch(msg, games[1].match.tick, limits);
    assert.ok(frames);
    for (const inputs of frames) games[1].step(inputs);
    assert.equal(readArenaBatch(msg, games[1].match.tick, limits), undefined);
    assert.deepEqual(games[1].players[1].readSnapshot(), games[0].players[1].readSnapshot());
    assert.deepEqual(games[1].scores, games[0].scores);
    kills = games[0].scores.get(0);
  }
  assert.equal(kills, 3);
  assert.deepEqual(games[0].match.result, { reason: 'score', winner: 0 });
  assert.deepEqual(games[0].match.result, games[1].match.result);
});
