import assert from 'node:assert/strict';
import test from 'node:test';
import { mockPhoton } from './photon-peer.mjs';
import {
  RAID_ROOM_CAPACITY,
  pickOrder,
  seatOrder,
} from '../../../src/content/raid/session/match-format.ts';
import { isDraft } from '../../../src/game/raid/session/raid-draft.ts';
import { RaidRoom } from '../../../src/platform/photon/raid/raid-room.ts';
import { RAID_RULES_VERSION } from '#game/raid/raid-version.ts';
import { RAID_RESUME_PROTOCOL } from '#game/raid/session/raid-resume.ts';

// Drive the SDK membership callbacks in the order seen by one browser, without a server.
function peer(t, self = 1) {
  let client;
  let members = [1, 2, 3];
  mockPhoton(t, (peer) => {
    client = peer;
  });
  const waiting = t.mock.fn();
  const lobby = t.mock.fn();
  const start = t.mock.fn();
  const chat = t.mock.fn();
  const room = new RaidRoom('test', '', 'quick', { waiting, lobby, start, chat, membership() {} });
  t.after(() => room.close());
  client.localPlayer = { number: self };
  Object.defineProperty(client.room, 'players', {
    get: () => members.map((number) => ({ number })),
  });
  Object.defineProperty(client.room, 'masterClientNumber', { get: () => members[0] });
  client.sendEvent = t.mock.fn();

  client.emit('roomJoined');
  return {
    room,
    client,
    waiting,
    lobby,
    start,
    chat,
    join(number) {
      members.push(number);
      client.emit('playerJoined', { player: { number } });
    },
    leave(number) {
      members = members.filter((id) => id !== number);
      client.emit('playerLeft', { playerNumber: number, isInactive: false });
    },
  };
}

test('all and team chat target the same audience in the draft and live match', (t) => {
  const { client, room, chat, join, leave } = peer(t, 2);
  assert.equal(room.chat('waiting', 'all'), false);
  join(4);
  const seats = ['hammer', 'longshot', 'flare', 'alice'].map((hero, i) => ({ actor: i + 1, hero }));
  const lineup = '1,2,3,4';
  const receive = (actor, channel, value, match = lineup) =>
    client.packet(16, JSON.stringify({ lineup: match, channel, value }), actor);
  client.packet(14, JSON.stringify({ seats, turn: null, remaining: 1000 }), 1);
  for (const phase of ['draft', 'battle']) {
    if (phase === 'battle') client.packet(10, JSON.stringify(seats), 1);
    assert.equal(room.chat('  team\n message  ', 'team'), true);
    assert.deepEqual(client.sendEvent.mock.calls.at(-1).arguments, [
      16,
      JSON.stringify({ lineup, channel: 'team', value: 'team message' }),
      { targetPlayers: [4] },
    ]);
    assert.equal(room.chat('hello', 'all'), true);
    assert.deepEqual(client.sendEvent.mock.calls.at(-1).arguments[2], { targetPlayers: [1, 3, 4] });
    const count = chat.mock.callCount();
    receive(1, 'team', 'enemy private');
    receive(4, 'all', 'old group', '1,2,3,5');
    receive(4, 'invalid', 'invalid channel');
    receive(4, 'team', 'x'.repeat(141));
    assert.equal(chat.mock.callCount(), count);
    receive(4, 'team', 'our private');
    receive(3, 'all', 'shared');
    assert.deepEqual(
      chat.mock.calls.slice(-2).map((call) => call.arguments),
      [
        [4, 'our private', 'team', 3],
        [3, 'shared', 'all', 4],
      ],
    );
  }
  leave(4);
  const count = chat.mock.callCount();
  receive(4, 'team', 'departed');
  assert.equal(chat.mock.callCount(), count);
  room.chat('still live', 'all');
  assert.deepEqual(client.sendEvent.mock.calls.at(-1).arguments[2], { targetPlayers: [1, 3] });
});

test('public matchmaking, private rooms and draft packets use the same 2v2 capacity', (t) => {
  assert.equal(RAID_ROOM_CAPACITY, 4);
  const slots = Array.from({ length: RAID_ROOM_CAPACITY }, (_, i) => i);
  assert.deepEqual([...pickOrder].sort(), slots);
  assert.deepEqual([...seatOrder].sort(), slots);
  const seats = Array.from({ length: RAID_ROOM_CAPACITY }, (_, i) => ({
    actor: i + 1,
    hero: null,
  }));
  assert.ok(isDraft(seats));
  assert.equal(isDraft([...seats, { actor: seats.length + 1, hero: null }]), false);

  let client;
  mockPhoton(t, (peer) => {
    client = peer;
  });
  for (const entry of ['quick', 'host']) {
    const lobbyName = 'raid-' + RAID_RULES_VERSION + '-' + RAID_RESUME_PROTOCOL;
    const room = new RaidRoom('test', 'ABC234', entry, {});
    t.after(() => room.close());
    client.joinRandomOrCreateRoom = t.mock.fn(() => true);
    client.createRoom = t.mock.fn(() => true);

    client.enter();
    if (entry === 'quick') {
      assert.deepEqual(client.joinRandomOrCreateRoom.mock.calls[0].arguments, [
        { maxPlayers: RAID_ROOM_CAPACITY, isVisible: true, playerTtlMs: 0, lobbyName },
        { maxPlayers: RAID_ROOM_CAPACITY, lobbyName },
      ]);
    } else {
      assert.deepEqual(client.createRoom.mock.calls[0].arguments, [
        lobbyName + '-ABC234',
        { maxPlayers: RAID_ROOM_CAPACITY, isVisible: false, playerTtlMs: 0, lobbyName },
      ]);
    }
  }
});

test('three queued players cannot pick or start, and a replacement gets a fresh draft', (t) => {
  const { room, client, waiting, lobby, start, join, leave } = peer(t);
  assert.deepEqual(waiting.mock.calls[0].arguments, [3]);
  room.prefer('hammer');
  room.pick('hammer');
  room.start();
  assert.equal(lobby.mock.callCount(), 0);
  assert.equal(start.mock.callCount(), 0);
  assert.equal(client.sendEvent.mock.callCount(), 0);

  join(4);
  const firstTurn = lobby.mock.calls.at(-1).arguments;
  assert.deepEqual(
    firstTurn[0].map((s) => s.actor),
    [1, 2, 3, 4],
  );
  assert.equal(firstTurn[3].actor, 1);
  room.pick('hammer');
  assert.equal(lobby.mock.calls.at(-1).arguments[0][0].hero, 'hammer');
  leave(3);
  assert.deepEqual(waiting.mock.calls.at(-1).arguments, [3]);
  join(5);
  assert.ok(lobby.mock.calls.at(-1).arguments[0].every((s) => s.hero === null));
  assert.equal(lobby.mock.calls.at(-1).arguments[3].actor, 1);
  const calls = lobby.mock.callCount();
  client.packet(17, JSON.stringify({ lineup: '1,2,3,4', value: { hero: 'jade' } }), 2);
  assert.equal(lobby.mock.callCount(), calls);
});

test('a peer ignores delayed draft snapshots from the group that lost its fourth player', (t) => {
  const { client, lobby, join, leave } = peer(t, 2);
  const packet = (actors) =>
    JSON.stringify({
      seats: actors.map((actor) => ({ actor, hero: null })),
      turn: 1,
      remaining: 18000,
    });
  const first = packet([1, 2, 3, 4]);
  join(4);
  client.packet(14, first, 1);
  assert.equal(lobby.mock.callCount(), 1);
  leave(4);
  client.packet(14, first, 1);
  join(5);
  client.packet(14, first, 1);
  assert.equal(lobby.mock.callCount(), 1);
  client.packet(14, packet([1, 2, 3, 5]), 1);
  assert.equal(lobby.mock.callCount(), 2);
});
