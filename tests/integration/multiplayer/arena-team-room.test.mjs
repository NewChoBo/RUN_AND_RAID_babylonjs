import assert from 'node:assert/strict';
import test from 'node:test';
import Photon from 'photon-realtime';
import { Deathmatch, teamDeathmatchSeats, deathmatchRoom } from '#game/arena/deathmatch.ts';
import { idleFieldInput } from '#game/arena/arena-session.ts';
import { readArenaBatch, writeArenaBatch } from '#game/arena/arena-commands.ts';
import { joinArenaRoom } from '../../../src/platform/photon/arena/arena-room.ts';

const Client = Photon.LoadBalancing.LoadBalancingClient;
const actor = (id) => ({ actorNr: id, getCustomProperty: () => 'longshot' });

test('a waiting guest inherits a half-full room; replacements keep the room size and only ready survivors start', async (t) => {
  let client;
  t.mock.method(Client.prototype, 'connectToRegionMaster', function () {
    client = this;
    return true;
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
  client.myActor = () => actor(7);
  client.myRoomActorsArray = () => [actor(2), actor(7)];
  client.myRoomMasterActorNr = () => master;
  const open = t.mock.fn();
  client.myRoom = () => ({ maxPlayers: 4, setIsOpen: open });
  client.isJoinedToRoom = () => true;
  client.raiseEvent = t.mock.fn();
  client.disconnect = t.mock.fn();
  client.onJoinRoom();
  master = 7;
  client.onActorLeave(actor(2));
  for (const id of [11, 16, 21]) client.onActorJoin(actor(id));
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
  const packet = client.raiseEvent.mock.calls[0].arguments;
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
  const ready = (id) => client.onEvent(3, 'null', id);
  ready(11);
  ready(11);
  ready(2);
  ready(21);
  assert.equal(room.started, false);
  client.onActorLeave(actor(16));
  assert.equal(room.started, true);
  assert.equal(room.online, 3);
  client.onActorLeave(actor(16));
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

test('a full Photon service reports the player limit when the SDK signals Error before its authentication detail', async (t) => {
  let client;
  t.mock.method(Client.prototype, 'connectToRegionMaster', function () {
    client = this;
    return true;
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
  client.disconnect = t.mock.fn();
  client.onStateChange(Client.State.Error);
  client.onError(1101, 'Master authentication failed: 32757 Max Ccu Reached');
  await assert.rejects(joined, /serviceFull/);
  assert.equal(client.disconnect.mock.callCount(), 1);
});
