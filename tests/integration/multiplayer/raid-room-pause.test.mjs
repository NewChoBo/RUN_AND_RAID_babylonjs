import assert from 'node:assert/strict';
import test from 'node:test';
import Photon from 'photon-realtime';
import { RaidRound } from '../../../src/game/raid/session/raid-round.ts';
import { raidMovementInput } from '../../../src/game/raid/movement/raid-movement-input.ts';
import { RaidRoom } from '../../../src/platform/photon/raid/raid-room.ts';

const seats = ['hof', 'hammer', 'flare', 'alice'].map((hero, index) => ({
  actor: index + 1,
  hero,
}));

test('only the custom host broadcasts pause, and only custom peers accept it from the host', (t) => {
  let client;
  const Client = Photon.LoadBalancing.LoadBalancingClient;
  t.mock.method(Client.prototype, 'connectToRegionMaster', function () {
    client = this;
    return true;
  });
  for (const [entry, actor] of [
    ['host', 1],
    ['join', 2],
    ['quick', 1],
    ['quick', 2],
  ]) {
    const pause = t.mock.fn();
    const room = new RaidRoom('test', 'ABC234', entry, {
      lobby() {},
      start() {},
      pause,
    });
    const transport = client;
    t.after(() => room.close());
    transport.myActor = () => ({ actorNr: actor });
    transport.myRoomActorsArray = () => seats.map((seat) => ({ actorNr: seat.actor }));
    transport.myRoomMasterActorNr = () => 1;
    transport.isJoinedToRoom = () => true;
    transport.disconnect = () => {};
    transport.raiseEvent = t.mock.fn();
    transport.onJoinRoom();
    assert.equal(room.setPaused(true), false, 'No running round');
    transport.onEvent(10, JSON.stringify(seats), 1);
    transport.raiseEvent.mock.resetCalls();
    const host = entry === 'host';
    assert.equal(room.canPause, host);
    assert.equal(room.setPaused(true), host);
    assert.equal(room.setPaused(false), host);
    assert.deepEqual(
      transport.raiseEvent.mock.calls.map((call) => call.arguments),
      host
        ? [
            [19, 'true'],
            [19, 'false'],
          ]
        : [],
    );

    transport.onEvent(19, 'true', 4);
    transport.onEvent(19, '"true"', 1);
    transport.onEvent(19, 'true', 1);
    transport.onEvent(19, 'false', 1);
    assert.deepEqual(
      pause.mock.calls.map((call) => call.arguments),
      entry === 'join' ? [[true], [false]] : [],
    );
  }
});

test('pausing clears pending actions and releases held steering and flight on the first shared tick', () => {
  const host = new RaidRound(seats);
  const peer = new RaidRound(seats);
  const hub = host.match.runners[host.slot(1)];
  host.enqueue(1, { seq: 1, action: 'move', payload: raidMovementInput(1, 0, true) });
  host.enqueue(1, { seq: 2, action: 'jump', payload: true });
  assert.ok(peer.replay(host.advance(1)));
  assert.equal(hub.side, 1);
  assert.equal(hub.air.thrust, true);
  host.enqueue(2, { seq: 1, action: 'jump' });
  host.releaseControls();
  assert.equal(host.match.tick, 1);
  assert.ok(peer.replay(host.advance(1)));
  assert.equal(hub.side, 0);
  assert.equal(hub.air.thrust, false);
  assert.equal(host.match.runners[host.slot(2)].jumping, 0);
  assert.equal(peer.match.tick, host.match.tick);
  assert.equal(peer.match.runners[host.slot(1)].side, 0);
  assert.equal(peer.match.runners[host.slot(1)].air.thrust, false);
});
