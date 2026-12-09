import assert from 'node:assert/strict';
import test from 'node:test';
import { mockPhoton } from './photon-peer.mjs';
import { RaidRound } from '../../../src/game/raid/session/raid-round.ts';
import { RaidAuthority } from '../../../src/game/raid/session/raid-authority.ts';
import { raidMovementInput } from '../../../src/game/raid/movement/raid-movement-input.ts';
import { RaidRoom } from '../../../src/platform/photon/raid/raid-room.ts';
import { createRaidOnlineClock } from '../../../src/features/raid/battle/raid-online-clock.ts';

const seats = ['hammer', 'longshot', 'flare', 'alice'].map((hero, i) => ({ actor: i + 1, hero }));

test('live host follows original picks even after two departures, and departed frames are ignored', (t) => {
  let client;
  mockPhoton(t, (peer) => {
    client = peer;
  });
  const start = t.mock.fn(),
    membership = t.mock.fn(),
    received = t.mock.fn(),
    intent = t.mock.fn();
  const room = new RaidRoom('test', 'TEST01', 'join', {
    start,
    membership,
    frames: received,
    intent,
    pause() {},
    closed: () => assert.fail('The match should remain open'),
  });
  const live = seats.map((seat) => ({ number: seat.actor }));
  client.room.players = live;
  client.localPlayer = { number: 4 };
  Object.defineProperty(client.room, 'masterClientNumber', { get: () => live[0].number });
  client.isInRoom = true;
  client.sendEvent = t.mock.fn();

  t.after(() => room.close());
  client.emit('roomJoined');
  client.packet(10, JSON.stringify(seats), 1);
  assert.equal(start.mock.callCount(), 1);

  const leave = () =>
    client.emit('playerLeft', { playerNumber: live.shift().number, isInactive: false });
  leave();
  assert.equal(room.host, false);
  client.packet(12, '"old host"', 1);
  client.packet(12, '"second pick"', 2);
  assert.deepEqual(
    received.mock.calls.map((call) => call.arguments),
    [['second pick']],
  );
  leave();
  assert.equal(client.room.masterClientNumber, 3);
  assert.equal(room.host, true, 'Actor 4 was pick 3 and actor 3 was pick 4');
  assert.equal(room.setPaused(false), true);
  client.packet(11, '"departed command"', 2);
  client.packet(11, '"live command"', 3);
  assert.deepEqual(
    intent.mock.calls.map((call) => call.arguments),
    [[3, 'live command']],
  );
  client.emit('playerLeft', { playerNumber: 2, isInactive: false });
  assert.deepEqual(
    membership.mock.calls.map((call) => call.arguments),
    [
      [[1], true],
      [[1, 2], true],
    ],
  );
});

test('a loading guest receives frames and host changes in arrival order after its roster loads', async (t) => {
  let client;
  mockPhoton(t, (peer) => {
    client = peer;
  });
  const rosterLoaded = Promise.withResolvers();
  const delivered = [];
  const room = new RaidRoom('test', 'TEST02', 'join', {
    prepareRound(roster) {
      assert.deepEqual(roster, seats);
      return rosterLoaded.promise;
    },
    start: (_roster, _self, host) => delivered.push(['start', host]),
    frames: (frame) => delivered.push(['frame', frame]),
    membership: (departed, promoted) => delivered.push(['membership', departed, promoted]),
    closed: () => assert.fail('The guest should stay in the round'),
  });
  const live = seats.map(({ actor }) => ({ number: actor }));
  client.room.players = live;
  client.localPlayer = { number: 4 };
  Object.defineProperty(client.room, 'masterClientNumber', { get: () => live[0].number });
  client.isInRoom = true;
  client.sendEvent = t.mock.fn();

  t.after(() => room.close());
  client.emit('roomJoined');
  client.packet(10, JSON.stringify(seats), 1);
  client.packet(12, '"old host frame"', 1);
  client.emit('playerLeft', { playerNumber: live.shift().number, isInactive: false });
  client.packet(12, '"delayed departed frame"', 1);
  client.packet(12, '"new host frame"', 2);
  assert.deepEqual(delivered, []);

  rosterLoaded.resolve();
  await rosterLoaded.promise;
  assert.deepEqual(delivered, [
    ['start', false],
    ['frame', 'old host frame'],
    ['membership', [1], true],
    ['frame', 'new host frame'],
  ]);
});

test('the next host continues the shared tick and releases only the departing player controls', () => {
  const oldHost = new RaidRound(seats),
    successor = new RaidRound(seats),
    peer = new RaidRound(seats);
  const press = (round, actor, seq, side) =>
    round.enqueue(actor, { seq, action: 'move', payload: raidMovementInput(side, 0, true) });
  assert.ok(press(oldHost, 1, 1, -1));
  assert.ok(press(oldHost, 2, 1, 1));
  const finalOldFrame = oldHost.advance(5);
  assert.ok(successor.replay(finalOldFrame));
  assert.ok(peer.replay(finalOldFrame));
  successor.releaseControls([1]);
  assert.equal(successor.match.tick, 5);
  assert.ok(press(successor, 2, 2, -1));
  const firstNewFrame = successor.advance(1);
  assert.equal(firstNewFrame.tick, 5);
  assert.ok(peer.replay(firstNewFrame));
  assert.equal(peer.match.tick, 6);
  assert.equal(peer.match.combatants[peer.slot(1)].side, 0);
  assert.equal(peer.match.combatants[peer.slot(2)].side, -1);
  assert.deepEqual(
    peer.match.combatants.map(({ x, z }) => [x, z]),
    successor.match.combatants.map(({ x, z }) => [x, z]),
  );
  assert.deepEqual(peer.match.damage, successor.match.damage);
});

test('host handoff preserves input and aim cursors even when an order did not apply', () => {
  const oldHost = new RaidRound(seats);
  const successor = new RaidRound(seats);
  const actor = 3;
  const slot = oldHost.slot(actor);
  const cast = (seq, aimId) => ({
    seq,
    aimId,
    action: 'cast',
    payload: { skill: 0, dx: 0, dz: 1 },
  });
  assert.ok(oldHost.enqueue(actor, cast(7, 4)));
  assert.ok(oldHost.enqueue(actor, cast(8, 5)));
  const frame = JSON.parse(JSON.stringify(oldHost.advance(1)));
  assert.equal(frame.frames[0].length, 1);
  assert.deepEqual(frame.inputCursors, [{ slot, seq: 8, aimId: 4 }]);
  assert.ok(successor.replay(frame));
  assert.equal(successor.enqueue(actor, cast(7, 4)), false);
  assert.equal(successor.enqueue(actor, cast(8, 5)), false);
  successor.match.combatants[slot].cooldowns[0] = 0;
  assert.ok(successor.enqueue(actor, cast(9, 4)));
  assert.deepEqual(successor.advance(1).frames, [[]]);
  // The same skill is not cast again while the first fireball is still in the hand.
  while (successor.match.actions.at(-1)?.releaseTick > successor.match.tick) successor.advance(1);
  successor.match.combatants[slot].cooldowns[0] = 0;
  assert.ok(successor.enqueue(actor, cast(10, 5)));
  assert.equal(successor.advance(1).frames[0].length, 1);
});

test('rejoin history restores the original slot and accepted aim cursor after a host transfer', () => {
  const original = new RaidRound(seats);
  const successor = new RaidRound(seats);
  const returning = new RaidRound(seats);
  const actor = 3;
  const slot = original.slot(actor);
  assert.ok(
    original.enqueue(actor, {
      seq: 7,
      aimId: 4,
      action: 'cast',
      payload: { skill: 0, dx: 0, dz: 1 },
    }),
  );
  assert.ok(successor.replay(original.advance(5)));
  const authority = new RaidAuthority(successor, 0);
  const move = { seq: 8, action: 'move', payload: raidMovementInput(1, 0, true) };
  authority.setDeparted([actor]);
  assert.equal(authority.enqueue(actor, move, 200), false);
  authority.advance(300);

  const history = JSON.parse(JSON.stringify(successor.history));
  for (const batch of history) assert.ok(returning.replay(batch));
  assert.equal(returning.slot(actor), slot);
  assert.equal(returning.match.tick, successor.match.tick);
  assert.deepEqual(returning.inputCursor(actor), { seq: 7, aimId: 4 });
  assert.deepEqual(returning.match.combatants, successor.match.combatants);
  assert.deepEqual(returning.match.damage, successor.match.damage);

  authority.setDeparted([]);
  assert.ok(authority.enqueue(actor, move, 330));
  for (const batch of authority.advance(400)) assert.ok(returning.replay(batch));
  assert.equal(returning.match.combatants[slot].side, 1);
  assert.deepEqual(returning.inputCursor(actor), { seq: 8, aimId: 4 });
  assert.deepEqual(returning.match.combatants, successor.match.combatants);
});

test('a round with a partially applied invalid batch cannot publish or receive another frame', () => {
  const successor = new RaidRound(seats);
  const move = { slot: 0, action: 'move', payload: { side: 1, brake: 0 } };
  const wrongCast = { slot: 0, action: 'cast', payload: { skill: 1, ally: 0 } };
  assert.equal(successor.replay({ tick: 0, frames: [[move, wrongCast]] }), false);
  assert.equal(successor.replay({ tick: 0, frames: [[]] }), false);
  assert.equal(successor.enqueue(1, { seq: 1, action: 'jump' }), false);
  assert.deepEqual(successor.advance(1), { tick: 0, frames: [] });
});

test('a paused successor publishes from its last received tick without catching up paused time', (t) => {
  let now = 1000;
  let step;
  t.mock.method(performance, 'now', () => now);
  t.mock.method(globalThis, 'setInterval', (callback) => {
    step = callback;
    return 1;
  });
  const clear = t.mock.method(globalThis, 'clearInterval', () => {});
  const room = { host: false, frames: t.mock.fn(), fail: t.mock.fn() };
  const round = new RaidRound(seats);
  const events = { advanced: t.mock.fn(), finished: t.mock.fn() };
  const clock = createRaidOnlineClock(room, round, events);
  assert.equal(clock.startsAt, 4000);
  now = 4400;
  clock.receive(new RaidRound(seats).advance(5));
  assert.equal(round.match.tick, 5);
  assert.equal(room.frames.mock.callCount(), 0);

  assert.equal(clock.enqueue(2, { seq: 1, action: 'move', payload: { side: 1, brake: 0 } }), false);
  assert.ok(clock.setPaused(true, now));
  room.host = true;
  clock.membership([1], true, now);
  now += 30_000;
  step();
  assert.equal(round.match.tick, 5);
  assert.equal(room.fail.mock.callCount(), 0);
  assert.ok(clock.setPaused(false, now));
  assert.equal(clock.enqueue(1, { seq: 1, action: 'jump' }), false);
  now += 35;
  step();
  assert.equal(round.match.tick, 6);
  assert.equal(room.frames.mock.calls[0].arguments[0].tick, 5);
  assert.deepEqual(
    events.advanced.mock.calls.map((call) => call.arguments[0]),
    [4400, now],
  );
  clock.stop();
  assert.equal(clear.mock.callCount(), 1);
});
