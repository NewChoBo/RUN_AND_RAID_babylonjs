import assert from 'node:assert/strict';
import test from 'node:test';
import { mockPhoton } from './photon-peer.mjs';
import { Deathmatch, teamDeathmatchSeats, deathmatchRoom } from '#game/arena/deathmatch.ts';
import { idleFieldInput } from '#game/arena/arena-session.ts';
import { readArenaBatch, writeArenaBatch } from '#game/arena/arena-commands.ts';
import { joinArenaRoom } from '../../../src/platform/photon/arena/arena-room.ts';

const actor = (id) => ({ number: id, customProperties: { hero: 'longshot' } });

test('host and guest resolve the same code only within the same arena rules version', async (t) => {
  let client;
  mockPhoton(t, (peer) => {
    client = peer;
  });
  async function name(version, capacity) {
    const life = new AbortController();
    const closed = assert.rejects(
      joinArenaRoom(
        'test',
        { ...deathmatchRoom, version },
        'ABC234',
        capacity,
        'longshot',
        life.signal,
        () => {},
      ),
      { name: 'AbortError' },
    );
    client.createRoom = client.joinRoom = (roomName) => roomName;
    const result = client.enter();
    life.abort();
    await closed;
    return result;
  }
  const host = await name(1, 10);
  assert.equal(await name(1, undefined), host);
  assert.notEqual(await name(2, undefined), host);
});

test('a waiting guest inherits a half-full room; replacements keep the room size and only ready survivors start', async (t) => {
  let client;
  mockPhoton(t, (peer) => {
    client = peer;
  });
  const life = new AbortController();
  t.after(() => life.abort());
  const counts = [];
  const joined = joinArenaRoom(
    'test',
    deathmatchRoom,
    'TEST01',
    undefined,
    'longshot',
    life.signal,
    (n, total) => counts.push([n, total]),
  );
  let master = 2;
  client.localPlayer = actor(7);
  client.room.players = [actor(2), actor(7)];
  client.room.masterClientNumber = master;
  const open = t.mock.fn();
  Object.assign(client.room, { maxPlayers: 4, setOpen: open });
  client.isInRoom = true;
  client.sendEvent = t.mock.fn();

  client.emit('roomJoined');
  master = 7;
  client.room.masterClientNumber = master;
  client.emit('playerLeft', { playerNumber: 2, isInactive: false });
  for (const id of [11, 16]) client.emit('playerJoined', { player: actor(id) });
  client.emit('playerJoined', { player: { number: 21, customProperties: {} } });
  assert.equal(client.sendEvent.mock.callCount(), 0);
  client.room.getPlayer = actor;
  client.emit('playerPropertiesChanged', { playerNumber: 21, changed: { hero: 'longshot' } });
  const room = await joined;
  assert.deepEqual(counts, [
    [2, 4],
    [1, 4],
    [2, 4],
    [3, 4],
    [4, 4],
  ]);
  assert.deepEqual(
    open.mock.calls.map((c) => c.arguments[0]),
    [true, false],
  );
  const packet = client.sendEvent.mock.calls[0].arguments;
  assert.equal(packet[0], 2);
  assert.deepEqual(JSON.parse(packet[1]), [7, 11, 16, 21]);
  assert.equal(room.host, true);
  assert.equal(room.slot, 0);
  room.play(
    new Deathmatch(teamDeathmatchSeats(room.heroes)),
    idleFieldInput,
    () => {},
    assert.fail,
  );
  const ready = (id) => client.packet(3, 'null', id);
  ready(11);
  ready(11);
  ready(2);
  ready(21);
  assert.equal(room.started, false);
  client.emit('playerLeft', { playerNumber: 16, isInactive: false });
  assert.equal(room.started, true);
  assert.equal(room.online, 3);
  client.emit('playerLeft', { playerNumber: 16, isInactive: false });
  assert.equal(room.online, 3);
});

test('crowded authoritative batches preserve every command and compress stationary seats', () => {
  const count = 30,
    limits = { seats: count, targetLimit: 64 };
  const active = Array.from({ length: count }, (_, slot) => ({
    ...idleFieldInput(),
    move: { x: 0.3, z: 0 },
    directBasic: { facing: 3.14, slope: -0.23 },
    skill: 'q',
    skillTarget: (slot + 1) % count,
    target: { x: 1, z: 0 },
  }));
  const idle = active.map((_, i) =>
    i % 2 ? { ...idleFieldInput(), facing: 0 } : idleFieldInput(),
  );
  const frames = [active, idle, active, active, active, active];
  const packet = writeArenaBatch(45, frames);
  assert.equal(packet.frames[1][0], null);
  assert.equal(packet.frames[1][1], 0);
  assert.ok(JSON.stringify(packet).length > 8192);
  assert.deepEqual(readArenaBatch(JSON.parse(JSON.stringify(packet)), 44, limits), frames);
  assert.equal(readArenaBatch(packet, 43, limits), undefined);
});

test('a full Photon service reports the player limit from the Core disconnect cause', async (t) => {
  let client;
  mockPhoton(t, (peer) => {
    client = peer;
  });
  const abort = new AbortController();
  const joined = joinArenaRoom(
    'test',
    deathmatchRoom,
    'TEST01',
    4,
    'flare',
    abort.signal,
    () => {},
  );

  client.emit('disconnected', { cause: 'maxCcuReached' });
  await assert.rejects(joined, /serviceFull/);
  assert.equal(client.close.mock.callCount(), 1);
});
