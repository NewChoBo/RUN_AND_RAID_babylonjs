import assert from 'node:assert/strict';
import test from 'node:test';
import Photon from 'photon-realtime';
import { RaidRoom } from '../../../src/platform/photon/raid/raid-room.ts';

function roomPeer(t, entry = 'host') {
  const Client = Photon.LoadBalancing.LoadBalancingClient;
  const actor = entry === 'host' ? 1 : 2;
  let now = 0;
  let client;
  t.mock.method(performance, 'now', () => now);
  t.mock.method(Client.prototype, 'connectToRegionMaster', function () {
    client = this;
    return true;
  });
  const document = Object.assign(new EventTarget(), { hidden: false });
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'document');
  Object.defineProperty(globalThis, 'document', { configurable: true, value: document });
  const calls = [];
  const room = new RaidRoom('test', 'TEST01', entry, { lobby() {}, closed() {} });
  t.after(() => {
    room.close();
    if (previous) Object.defineProperty(globalThis, 'document', previous);
    else delete globalThis.document;
  });
  client.disconnect = () => {};
  client.myActor = () => ({ actorNr: actor });
  client.myRoomMasterActorNr = () => 1;
  client.myRoomActorsArray = () => [{ actorNr: 1 }, { actorNr: 2 }];
  client.raiseEvent = (...args) => calls.push(args);
  client.isJoinedToRoom = () => true;
  assert.equal(room.pingMs(), null);
  assert.equal(calls.length, 0);
  client.onJoinRoom();
  calls.length = 0; // Omit the normal draft or draft-sync event.
  return {
    room,
    client,
    actor,
    calls,
    advance: (ms) => (now += ms),
    receive: ([code, raw], sender = actor) => client.onEvent(code, raw, sender),
    hide(hidden) {
      document.hidden = hidden;
      document.dispatchEvent(new Event('visibilitychange'));
    },
  };
}

for (const entry of ['host', 'join']) {
  test(`${entry} measures its own game-server echo without peer traffic or per-frame probes`, (t) => {
    const { room, actor, calls, advance, receive } = roomPeer(t, entry);
    assert.equal(room.pingMs(), null);
    const first = calls[0];
    assert.deepEqual(first[2], { targetActors: [actor] });
    advance(24);
    receive(first, actor === 1 ? 2 : 1);
    receive([first[0], 'unknown probe']);
    assert.equal(room.pingMs(), null);
    receive(first);
    for (let i = 0; i < 60; i++) assert.equal(room.pingMs(), 24);
    assert.equal(calls.length, 1);
    advance(4000);
    assert.equal(room.pingMs(), 24);
    advance(24);
    receive(calls[1]);
    assert.equal(room.pingMs(), 24);
    advance(40_000); // No polling while the HUD is disabled or paused.
    assert.equal(calls.length, 2);
    assert.equal(room.pingMs(), null);
    assert.equal(calls.length, 3);
    advance(8100);
    receive(calls[2]); // Even a valid reply no longer represents this connection.
    assert.equal(room.pingMs(), null);
    const fourth = calls[3];
    advance(48);
    receive(calls[2]); // A late echo cannot satisfy the newer request.
    assert.equal(room.pingMs(), null);
    receive(fourth);
    assert.equal(room.pingMs(), 48);
  });
}

test('hidden tabs, a rejoin and leaving the room discard the previous sample and pending echo', (t) => {
  const { room, client, calls, advance, receive, hide } = roomPeer(t);
  room.pingMs();
  advance(12);
  receive(calls[0]);
  assert.equal(room.pingMs(), 12);
  advance(4000);
  room.pingMs();
  const beforeHide = calls.at(-1);
  hide(true);
  receive(beforeHide);
  assert.equal(room.pingMs(), null);
  assert.equal(calls.length, 2);
  hide(false);
  assert.equal(room.pingMs(), null);
  receive(beforeHide);
  assert.equal(room.pingMs(), null);
  advance(36);
  receive(calls[2]);
  assert.equal(room.pingMs(), 36);
  client.isJoinedToRoom = () => false;
  client.onStateChange(Photon.LoadBalancing.LoadBalancingClient.State.ConnectingToGameserver);
  assert.equal(room.pingMs(), null);
  client.isJoinedToRoom = () => true;
  client.onJoinRoom();
  assert.equal(room.pingMs(), null);
  receive(calls[2]);
  assert.equal(room.pingMs(), null);
  const pending = calls.at(-1);
  room.close();
  receive(pending);
  assert.equal(room.pingMs(), null);
  assert.equal(calls.at(-1), pending);
});
