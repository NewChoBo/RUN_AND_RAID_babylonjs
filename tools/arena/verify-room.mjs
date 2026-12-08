import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { log } from 'node:console';
import { argv, env } from 'node:process';
import { setTimeout, clearTimeout } from 'node:timers';
import { setTimeout as wait } from 'node:timers/promises';
import {
  courtyardTeamCapacity,
  Deathmatch,
  deathmatchRoom,
  teamDeathmatchSeats,
} from '#game/arena/deathmatch.ts';
import { idleFieldInput } from '#game/arena/arena-session.ts';
import { loadHeroes } from '#game/heroes/hero-catalog.ts';
import { joinArenaRoom } from '../../src/platform/photon/arena/arena-room.ts';

const size = Number(argv[2] ?? 5);
assert.ok(
  Number.isInteger(size) && size >= 2 && size <= courtyardTeamCapacity,
  'Choose players per team (2–15)',
);
const appId = env.VITE_PHOTON_APP_ID;
assert.ok(appId, 'Set VITE_PHOTON_APP_ID to a Photon Realtime application');
const code = randomBytes(3).toString('hex').toUpperCase();
const count = size * 2;
const lifetimes = Array.from({ length: count }, () => new globalThis.AbortController());
let resumeFire = false;
let failure;
const timer = setTimeout(() => {
  failure = new Error('Arena verification timed out');
  for (const c of lifetimes) c.abort();
}, 120000);
async function until(predicate) {
  while (!predicate()) {
    if (failure) throw failure;
    await wait(30);
  }
}
async function connect(index, waiting = () => {}) {
  const room = await joinArenaRoom(
    appId,
    deathmatchRoom,
    code,
    index === 0 ? count : undefined,
    'longshot',
    lifetimes[index].signal,
    waiting,
  );
  const seats = teamDeathmatchSeats(room.heroes);
  const game = new Deathmatch(seats);
  const snapshots = new Map();
  const simulation = {
    match: game.match,
    step(orders) {
      game.step(orders);
      if (game.match.tick % 15 === 0) {
        snapshots.set(
          game.match.tick,
          JSON.stringify([
            game.players[0].readSnapshot().runners,
            game.readStandings(),
            [...game.scores],
          ]),
        );
      }
    },
  };
  room.play(
    simulation,
    () => {
      const order = idleFieldInput();
      if ((room.slot === 1 || room.slot === 3) && (resumeFire || game.scores.get(1) === 0)) {
        const victim = seats[2].spawn,
          shooter = seats[room.slot].spawn;
        order.facing = Math.atan2(victim.x - shooter.x, victim.z - shooter.z);
        order.directBasic = { facing: order.facing, slope: 0 };
      } else if (![1, 2, 3].includes(room.slot) && game.match.tick < 15) {
        order.move = { x: 0.3, z: 0 };
      }
      return order;
    },
    () => {},
    (reason) => {
      failure = new Error('Room failed: ' + reason);
    },
  );
  return { room, game, snapshots, index };
}
try {
  await loadHeroes(['longshot']);
  const opened = Promise.withResolvers();
  const host = connect(0, () => opened.resolve());
  await Promise.race([opened.promise, host]);
  const peers = await Promise.all([host, ...lifetimes.slice(1).map((_, i) => connect(i + 1))]);
  assert.equal(new Set(peers.map((p) => p.room.slot)).size, count);
  await until(() => peers.every((p) => p.game.scores.get(1) === 1 && p.snapshots.has(30)));
  assert.equal(new Set(peers.map((p) => p.snapshots.get(30))).size, 1);
  const farSeat = peers.find((p) => p.room.slot === count - 1);
  if (count > 4)
    assert.ok(
      farSeat.game.players[count - 1].position.x >
        teamDeathmatchSeats(farSeat.room.heroes)[count - 1].spawn.x,
      'last seat moved',
    );
  const owner = peers.find((p) => p.room.host);
  const survivors = peers.filter((p) => p !== owner);
  lifetimes[owner.index].abort();
  await until(
    () =>
      survivors.every((p) => p.room.online === count - 1) &&
      survivors.filter((p) => p.room.host).length === 1,
  );
  const successor = survivors.find((p) => p.room.host);
  assert.ok(successor.room.promoted);
  assert.equal(successor.room.slot, 1);
  resumeFire = true;
  await until(() => survivors.every((p) => p.game.match.result));
  assert.equal(
    new Set(
      survivors.map((p) =>
        JSON.stringify([
          p.game.match.tick,
          p.game.match.result,
          [...p.game.scores],
          p.game.readStandings(),
          p.game.players[0].readSnapshot().runners,
        ]),
      ),
    ).size,
    1,
  );
  assert.equal(successor.game.match.result.winner, 1);
  assert.equal(successor.game.scores.get(1), 3);
  const stats = successor.game.readStandings();
  assert.equal(stats[2].deaths, 3);
  assert.equal(stats[1].kills + stats[3].kills, 3);
  assert.ok(
    stats[1].assists + stats[3].assists > 0,
    'both attackers contributed to the same knockout',
  );
  log(
    size +
      'v' +
      size +
      ': ' +
      count +
      ' Photon clients; one successor; all ' +
      survivors.length +
      ' remaining clients agree at tick ' +
      successor.game.match.tick +
      ' (0–3) with matching per-player K/D/A.',
  );
} finally {
  clearTimeout(timer);
  for (const controller of lifetimes) controller.abort();
}
