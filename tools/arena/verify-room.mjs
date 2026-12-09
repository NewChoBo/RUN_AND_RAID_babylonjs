import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { log } from 'node:console';
import { argv, env } from 'node:process';
import { setTimeout, clearTimeout } from 'node:timers';
import { setTimeout as wait } from 'node:timers/promises';
import { URL } from 'node:url';
import { Worker, workerData, parentPort } from 'node:worker_threads';
import {
  courtyardTeamCapacity,
  Deathmatch,
  deathmatchRoom,
  teamDeathmatchSeats,
} from '#game/arena/deathmatch.ts';
import { idleFieldInput } from '#game/arena/arena-session.ts';
import { writeArenaBatch } from '#game/arena/arena-commands.ts';
import { loadHeroes } from '#game/heroes/hero-catalog.ts';
import { joinArenaRoom } from '../../src/platform/photon/arena/arena-room.ts';

const size = Number(workerData?.size ?? argv[2] ?? 5);
assert.ok(
  Number.isInteger(size) && size >= 2 && size <= courtyardTeamCapacity,
  'Choose players per team (2–15)',
);
const appId = env.VITE_PHOTON_APP_ID;
assert.ok(appId, 'Set VITE_PHOTON_APP_ID to a Photon Realtime application');
const code = workerData?.code ?? randomBytes(3).toString('hex').toUpperCase();
const count = size * 2;
const recordAt = argv.indexOf('--record');
const recordPath = recordAt < 0 ? undefined : argv[recordAt + 1];
assert.ok(recordAt < 0 || (recordPath && !recordPath.startsWith('--')), 'Missing --record path');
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
  // Seat 1 receives authoritative input before promotion and applies it itself afterwards.
  const tape = recordPath && room.slot === 1 ? { inputs: [], changes: [] } : undefined;
  const inputIds = new Map();
  let previous;
  let firstScore;
  const simulation = {
    match: game.match,
    step(orders) {
      if (tape) {
        const tick = game.match.tick + 1;
        const frame = writeArenaBatch(tick, [orders]).frames[0].map((order) => {
          const key = JSON.stringify(order);
          if (!inputIds.has(key)) {
            inputIds.set(key, tape.inputs.length);
            tape.inputs.push(order);
          }
          return inputIds.get(key);
        });
        if (!previous || frame.some((id, i) => id !== previous[i]))
          tape.changes.push([tick, frame]);
        previous = frame;
      }
      game.step(orders);
      if (!firstScore && game.scores.get(1) === 1)
        firstScore = JSON.stringify([
          game.match.tick,
          game.players[0].readSnapshot().combatants,
          game.readStandings(),
          [...game.scores],
        ]);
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
  return {
    room,
    game,
    tape,
    get firstScore() {
      return firstScore;
    },
  };
}
// The host owns its WebSocket in a separate runtime. Terminating it bypasses application cleanup.
async function hostWorker() {
  const host = await connect(0, () => parentPort.postMessage({ opened: true }));
  assert.ok(host.room.host);
  assert.equal(host.room.slot, 0);
  await until(() => host.firstScore);
  parentPort.postMessage({ snapshot: host.firstScore });
  await new Promise((resolve) => parentPort.once('message', resolve));
}

async function verify(worker) {
  let opened = false,
    hostSnapshot;
  worker.on('message', (message) => {
    if (message.opened) opened = true;
    if (message.snapshot) hostSnapshot = message.snapshot;
  });
  worker.on('error', (error) => {
    failure = error;
  });
  await until(() => opened);
  const survivors = await Promise.all(lifetimes.slice(1).map((_, i) => connect(i + 1)));
  assert.deepEqual(
    survivors.map((p) => p.room.slot).sort((a, b) => a - b),
    Array.from({ length: count - 1 }, (_, i) => i + 1),
  );
  await until(() => hostSnapshot && survivors.every((p) => p.firstScore));
  assert.ok(survivors.every((p) => p.firstScore === hostSnapshot));
  const farSeat = survivors.find((p) => p.room.slot === count - 1);
  if (count > 4)
    assert.ok(
      farSeat.game.players[count - 1].position.x >
        teamDeathmatchSeats(farSeat.room.heroes)[count - 1].spawn.x,
      'last seat moved',
    );
  const drop = argv.includes('--drop-host');
  if (drop) await worker.terminate();
  else worker.postMessage('leave');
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
          p.game.players[0].readSnapshot().combatants,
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
  if (recordPath) {
    const record = {
      room: deathmatchRoom,
      heroes: successor.room.heroes,
      ...successor.tape,
      durationTicks: successor.game.match.tick,
      result: successor.game.match.result,
      standings: stats,
    };
    writeFileSync(recordPath, JSON.stringify(record, null, 2) + '\n');
  }
  log(
    size +
      'v' +
      size +
      ': ' +
      count +
      ' Photon clients; ' +
      (drop ? 'abrupt disconnect' : 'graceful leave') +
      '; one successor; all ' +
      survivors.length +
      ' remaining clients agree at tick ' +
      successor.game.match.tick +
      ' (0–3) with matching per-player K/D/A.',
  );
}

let worker;
try {
  await loadHeroes(['longshot']);
  if (parentPort) await hostWorker();
  else {
    worker = new Worker(new URL(import.meta.url), { workerData: { size, code } });
    await verify(worker);
  }
} finally {
  clearTimeout(timer);
  for (const controller of lifetimes) controller.abort();
  if (worker) await worker.terminate();
}
