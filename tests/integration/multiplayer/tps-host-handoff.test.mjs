import assert from 'node:assert/strict';
import test from 'node:test';
import Photon from 'photon-realtime';
import { teamDeathmatchSeats, Deathmatch, deathmatchRoom } from '#game/arena/deathmatch.ts';
import { idleFieldInput } from '#game/arena/arena-session.ts';
import { joinArenaRoom } from '../../../src/platform/photon/arena/arena-room.ts';

const heroes = ['flare', 'longshot'];
const fire = () => ({
  ...idleFieldInput(),
  directBasic: { facing: Math.PI, slope: 0 },
  facing: Math.PI,
});

async function join(t, creating) {
  let transport;
  let now = 1000;
  const tickMs = 1000 / deathmatchRoom.tickRate;
  const Client = Photon.LoadBalancing.LoadBalancingClient;
  t.mock.method(Client.prototype, 'connectToRegionMaster', function () {
    transport = this;
    return true;
  });
  t.mock.method(performance, 'now', () => now);
  t.mock.timers.enable({ apis: ['setInterval'] });
  const abort = new AbortController();
  const seat = joinArenaRoom(
    'test',
    deathmatchRoom,
    'ABC123',
    creating ? 2 : undefined,
    heroes[creating ? 0 : 1],
    abort.signal,
    () => {},
  );
  transport.isJoinedToRoom = () => true;
  transport.myRoomMasterActorNr = () => 1;
  transport.myActor = () => ({ actorNr: creating ? 1 : 2 });
  transport.myRoomActorsArray = () =>
    heroes.map((hero, i) => ({ actorNr: i + 1, getCustomProperty: () => hero }));
  transport.myRoom = () => ({ maxPlayers: 2, setIsOpen() {} });
  transport.raiseEvent = t.mock.fn();
  transport.disconnect = t.mock.fn();
  t.after(() => abort.abort());
  transport.onJoinRoom();
  const event = (kind, data, sender) => transport.onEvent(kind, JSON.stringify(data), sender);
  if (!creating) event(2, [1, 2], 1);
  const room = await seat;
  const game = new Deathmatch(teamDeathmatchSeats(heroes));
  const start = () =>
    room.play(
      game,
      creating ? idleFieldInput : fire,
      () => {},
      (why) => assert.fail(why),
    );
  const advance = (ticks) => {
    now += ticks * tickMs + 0.001;
    t.mock.timers.tick(Math.ceil(ticks * tickMs));
  };
  return { room, game, start, advance, event, transport };
}
test('the red guest becomes host at its confirmed tick and keeps its hero, score and active shots', async (t) => {
  const { room, game, start, advance, event, transport } = await join(t, false);
  start();
  event(4, null, 1);
  const peer = new Deathmatch(teamDeathmatchSeats(heroes));
  const pair = [idleFieldInput(), fire()];
  do {
    const first = peer.match.tick + 1;
    const frames = [pair, pair, pair];
    for (const frame of frames) peer.step(frame);
    event(6, { first, frames }, 1);
    assert.ok(
      peer.match.tick < deathmatchRoom.tickRate * 90 && !peer.match.result,
      'reach a live projectile after the first knockout',
    );
  } while (
    peer.scores.get(1) !== 1 ||
    peer.match.runners[0].respawn ||
    !peer.match.basicProjectiles.length
  );
  const before = game.players[1].readSnapshot();
  const projectiles = structuredClone(game.match.basicProjectiles);
  transport.onActorLeave({ actorNr: 1 }, true);
  assert.equal(room.host, false);
  transport.onActorSuspend({ actorNr: 1 });
  transport.onActorLeave({ actorNr: 1 }, false);
  assert.equal(room.host, true);
  assert.equal(room.slot, 1);
  assert.equal(room.online, 1);
  assert.deepEqual(game.players[1].readSnapshot(), before);
  assert.deepEqual(game.match.basicProjectiles, projectiles);
  assert.deepEqual([...game.scores.values()], [0, 1]);
  event(6, { first: before.tick + 1, frames: [pair] }, 1);
  assert.equal(game.match.tick, before.tick);
  advance(6);
  assert.equal(game.match.tick, before.tick + 6);
  for (let i = 0; i < 200 && !game.match.result; i++) advance(30);
  assert.deepEqual([...game.scores.values()], [0, 3]);
  assert.equal(game.match.result.winner, 1);
  assert.equal(transport.disconnect.mock.callCount(), 0);
});
test('a successor can finish loading after the host leaves before the first tick', async (t) => {
  const { game, room, start, advance, transport } = await join(t, false);
  transport.onActorLeave({ actorNr: 1 });
  assert.equal(room.host, true);
  start();
  advance(2);
  assert.equal(game.match.tick, 2);
  assert.equal(game.players[room.slot].hero, 'longshot');
});
test('the original host releases departed movement and keeps its clock and blue seat', async (t) => {
  const { game, room, start, advance, event, transport } = await join(t, true);
  start();
  event(3, null, 2);
  event(5, { seq: 1, input: { ...idleFieldInput(), move: { x: 1, z: 0 } } }, 2);
  advance(3);
  assert.ok(game.players[1].position.x > 0);
  transport.onActorLeave({ actorNr: 2 });
  const oldX = game.players[1].position.x;
  advance(9);
  assert.equal(game.players[1].position.x, oldX);
  assert.equal(room.host, true);
  assert.equal(room.slot, 0);
  assert.equal(game.match.tick, 12);
});
