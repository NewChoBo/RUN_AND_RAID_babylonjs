import assert from 'node:assert/strict';
import test from 'node:test';
import { Deathmatch, teamDeathmatchSeats, courtyardTeamCapacity } from '#game/arena/deathmatch.ts';
import { freeForAll } from '#game/arena/arena-match.ts';
import { idleFieldInput } from '#game/arena/arena-session.ts';
import { readArenaBatch } from '#game/arena/arena-commands.ts';

const entrants = ['longshot', 'flare', 'hammer', 'longshot'].map((hero, i) => ({
  hero,
  spawn: { x: i - 2, z: 0 },
  facing: 0,
}));
const teams = (...ids) => ids.map((team, i) => ({ ...entrants[i], team }));
const ko = (game, attacker, victim) =>
  game.match.enqueueHit({ from: attacker, target: victim, amount: 9999 });

test('the fourth player can win a free-for-all, and every side tied at the top draws', () => {
  const seats = freeForAll(entrants);
  const win = new Deathmatch(seats, { scoreLimit: 1, timeLimitTicks: 10 });
  ko(win, 3, 1);
  win.step([]);
  assert.deepEqual([...win.scores.values()], [0, 0, 0, 1]);
  assert.equal(win.match.result.winner, 3);
  const tie = new Deathmatch(seats, { scoreLimit: 10, timeLimitTicks: 1 });
  ko(tie, 1, 0);
  ko(tie, 3, 2);
  tie.step([]);
  assert.equal(tie.match.result.winner, 'draw');
});

test('allies share a score in a three-sided match with non-contiguous side IDs', () => {
  const game = new Deathmatch(teams(9, 15, 9, 3), { scoreLimit: 2, timeLimitTicks: 300 });
  assert.equal(game.players[0].combatant.team, game.players[2].combatant.team);
  ko(game, 2, 1);
  game.step([]);
  ko(game, 0, 3);
  game.step([]);
  assert.deepEqual(
    [...game.scores],
    [
      [9, 2],
      [15, 0],
      [3, 0],
    ],
  );
  assert.equal(game.match.result.winner, 9);
  assert.throws(() => new Deathmatch(teams(9, 9)), RangeError);
});

test('wire frames must match the roster size and can address every seat in a four-player room', () => {
  const limits = { seats: 4, targetLimit: 200 };
  const order = { ...idleFieldInput(), skill: 'q', skillTarget: 3, target: { x: 80, z: 0 } };
  const frame = [order, ...entrants.slice(1).map(idleFieldInput)];
  const read = (orders) => readArenaBatch({ first: 1, frames: [orders] }, 0, limits);
  assert.deepEqual(read(frame)[0][0], order);
  assert.equal(read(frame.slice(1)), undefined);
  assert.equal(read([{ ...order, skillTarget: 4 }, ...frame.slice(1)]), undefined);
  const games = [new Deathmatch(freeForAll(entrants)), new Deathmatch(freeForAll(entrants))];
  for (let i = 0; i < 30; i++) {
    const input = entrants.map((_, slot) => ({
      ...idleFieldInput(),
      move: { x: 0, z: slot === 3 ? 1 : 0 },
    }));
    games[0].step(input);
    games[1].step(
      readArenaBatch(JSON.parse(JSON.stringify({ first: i + 1, frames: [input] })), i, limits)[0],
    );
  }
  assert.deepEqual(games[0].players[3].readSnapshot(), games[1].players[3].readSnapshot());
  assert.ok(games[1].players[3].position.z > 0);
});

test('2v2, 5v5 and every larger courtyard format have balanced sides and clear, unique spawns', () => {
  for (let size = 1; size <= courtyardTeamCapacity; size++) {
    const heroes = Array.from(
      { length: size * 2 },
      (_, slot) => entrants[slot % entrants.length].hero,
    );
    const seats = teamDeathmatchSeats(heroes);
    const game = new Deathmatch(seats);
    assert.deepEqual(
      seats.map((p) => p.hero),
      heroes,
    );
    assert.equal(seats.filter((p) => p.team === 0).length, size);
    assert.equal(seats.filter((p) => p.team === 1).length, size);
    assert.equal(new Set(seats.map((p) => JSON.stringify(p.spawn))).size, heroes.length);
    for (const [i, seat] of seats.entries()) {
      const { x, z } = seat.spawn;
      assert.equal(game.terrain.groundAt(x, z), 0);
      assert.ok(!game.terrain.rayBlocked({ x: x - 0.45, y: 1, z }, { x: x + 0.45, y: 1, z }));
      assert.equal(seat.team, i % 2);
      assert.ok(z * Math.cos(seat.facing) < 0);
    }
  }
  assert.throws(() => teamDeathmatchSeats(['flare', 'longshot', 'hammer']), RangeError);
  assert.throws(
    () => teamDeathmatchSeats(Array(2 * courtyardTeamCapacity + 2).fill('flare')),
    RangeError,
  );
});
