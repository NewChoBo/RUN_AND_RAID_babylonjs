import assert from 'node:assert/strict';
import test from 'node:test';
import { RaidMatch } from '../../src/game/raid/raid-match.ts';
import { RAID_FRONT_Z } from '../../src/game/raid/movement/runner-motion.ts';
import { RaidRound } from '../../src/game/raid/session/raid-round.ts';
import { RaidSimulation } from '../../src/game/raid/session/raid-simulation.ts';
import { RaidReplayTimelineRecorder } from '../../src/game/raid/replay/raid-replay-timeline.ts';
import { RAID_REPLAY_VERSION } from '../../src/game/raid/raid-version.ts';
import {
  decodeRaidReplayFile,
  encodeRaidReplayFile,
} from '../../src/features/raid/replay/replay-file.ts';
import { isRaidReplayTape } from '../../src/game/raid/replay/raid-replay.ts';
import { RaidReplayRecorder } from '../../src/game/raid/replay/raid-replay-recorder.ts';
import { createRaidReplayPlayer } from '../../src/game/raid/replay/raid-replay-player.ts';

const state = (m) =>
  JSON.parse(
    JSON.stringify({
      tick: m.tick,
      runners: m.runners,
      damage: m.damage,
      calls: m.calls,
      actions: m.actions,
      hazard: m.hazard,
      projectiles: m.projectiles,
      healthChanges: m.healthChanges,
      homingShots: m.homingShots,
      result: m.result,
    }),
  );

test('a replay carries the draft and visible chat before the battle, with team chat excluded on export', () => {
  const recorder = new RaidReplayTimelineRecorder(1_000);
  const seats = [
    { actor: 1, hero: null, preferred: 'hammer' },
    { actor: 2, hero: null },
  ];
  recorder.draft(seats, 1, 1_000);
  recorder.chat(1_500, 0, 2, 'all', 'Hello');
  const picked = [
    { actor: 1, hero: 'hammer' },
    { actor: 2, hero: 'longshot' },
  ];
  recorder.draft(picked, null, 2_000);
  recorder.draft(picked, null, 3_000);
  recorder.loading(4_000);
  recorder.battle(7_000);
  recorder.chat(10_000, 40, 1, 'team', 'Private');
  const timeline = recorder.finish();
  assert.equal(timeline.loadingAt, 90);
  assert.equal(timeline.battleAt, 180);
  assert.deepEqual(
    timeline.draft.map(({ tick, turn }) => [tick, turn]),
    [
      [0, 1],
      [30, 0],
    ],
  );
  assert.deepEqual(
    timeline.chat.map(({ tick }) => tick),
    [15, 220],
  );
  const tape = {
    version: RAID_REPLAY_VERSION,
    heroes: ['hammer', 'flare', 'longshot', 'alice'],
    humanSlots: [0, 2],
    loadouts: [{}, {}, {}, {}],
    events: [],
    durationTicks: 150,
    result: { winner: 0, reason: 'destruction' },
    damage: [6300, 1000],
    timeline,
  };
  assert.ok(isRaidReplayTape(tape));
  assert.equal(isRaidReplayTape({ ...tape, timeline: { ...timeline, loadingAt: 181 } }), false);
  assert.equal(
    isRaidReplayTape({ ...tape, timeline: { ...timeline, chat: timeline.chat.toReversed() } }),
    false,
  );
  const source = { tape, slot: 0, outfits: [null, null, null, null] };
  const imported = decodeRaidReplayFile(encodeRaidReplayFile(source));
  assert.deepEqual(imported.replay.tape.timeline.draft, timeline.draft);
  assert.deepEqual(imported.replay.tape.timeline.chat, [timeline.chat[0]]);
  assert.equal(tape.timeline.chat.length, 2);
});

test('Longshot R uses the replay version to validate and execute its cast', () => {
  function matchAt(version) {
    const match = new RaidMatch(
      ['longshot', 'hammer', 'alice', 'jade'],
      undefined,
      [],
      undefined,
      version,
    );
    Object.assign(match.runners[0], { x: 0, z: -5, rage: 100 });
    const target = match.runners[2];
    Object.assign(target, { x: 1, z: -3 });
    return { match, target: target.slot };
  }

  const legacy = matchAt(65);
  assert.equal(legacy.match.cast(0, 3, legacy.target), false);
  assert.equal(legacy.match.cast(0, 3, { dx: 0, dz: 1 }), true);

  const current = matchAt(RAID_REPLAY_VERSION);
  assert.equal(current.match.cast(0, 3, { dx: 0, dz: 1 }), false);
  assert.equal(current.match.cast(0, 3, current.target), true);

  for (const { match } of [legacy, current]) {
    assert.equal(match.runners[0].rage, 0);
    assert.ok(match.actions.some((action) => action.slot === 0 && action.skill === 3));
  }
});

test('Longshot R uses the release position in current rules and the recorded cast heading in version 68', () => {
  for (const version of [68, 69, RAID_REPLAY_VERSION]) {
    const match = new RaidMatch(
      ['longshot', 'hammer', 'alice', 'jade'],
      undefined,
      [],
      undefined,
      version,
    );
    for (const runner of match.runners)
      Object.assign(runner, { x: 0, z: 0, basic: 10000, brake: 0.4, appliedBrake: 0.4 });
    const [caster, , target, other] = match.runners;
    target.z = 4;
    other.x = -6;
    caster.rage = 100;
    assert.ok(match.cast(0, 3, target.slot));
    assert.ok(match.move(0, 0.8, 0.4));
    const cast = match.actions.find((action) => action.skill === 3);
    while (match.tick < cast.releaseTick) match.step();
    const [arrow] = match.projectiles;
    assert.ok(arrow.x > 2);
    assert.equal(arrow.metersPerTick * match.tickRate, version <= 69 ? 21 : 105);
    assert.equal(cast.recoveryUntil !== undefined, version > 69);
    if (version === 68) assert.ok(Math.abs(arrow.dx) < 1e-9);
    else assert.ok(arrow.dx < -0.2);
    for (let i = 0; i < 16; i++) match.step();
    assert.equal(
      match.healthChanges.some(
        (hit) => hit.from === 0 && hit.target === target.slot && hit.skill === 3,
      ),
      version !== 68,
    );
  }
});

test('a version 66 replay preserves Full Moon’s old dash and recast at the wagon boundary', async () => {
  const player = await createRaidReplayPlayer({
    version: 66,
    heroes: ['kaiken', 'hammer', 'alice', 'jade'],
    humanSlots: [0, 1, 2, 3],
    loadouts: [{}, {}, {}, {}],
    events: [0, 4].map((tick) => ({ tick, slot: 0, action: 'cast', payload: { skill: 2 } })),
    durationTicks: 150,
    result: { winner: 0, reason: 'destruction' },
    damage: [6300, 1000],
  });
  const runner = player.match.runners[0];
  const start = RAID_FRONT_Z - 0.8;
  Object.assign(runner, { x: 0, z: start });

  player.step(1);
  assert.ok(Math.abs(runner.z - (start + 7.5 / 18)) < 1e-8);
  player.step(3);
  assert.equal(runner.z, RAID_FRONT_Z);
  assert.ok(runner.dash);
  player.step(1);
  assert.equal(runner.dash, null);
  const sweep = player.match.actions.findLast((action) => action.slot === 0 && action.skill === 2);
  assert.equal(sweep.phase, 'spin');
  assert.equal(sweep.from.z, RAID_FRONT_Z);
});

test('a solo replay regenerates bots, viewport changes and ordered inputs, including after a rewind', async () => {
  let aspect = 1.3;
  const recorder = new RaidReplayRecorder();
  const match = new RaidMatch(['swift', 'drizz', 'hof', 'froze'], () => aspect, [
    { swiftRageBonus: true },
  ]);
  const solo = new RaidSimulation(match, new Set([0]), recorder);
  assert.equal(recorder.finish(match), null);
  const saved = new Map([[0, state(match)]]);
  const intent = { side: -0.4, brake: 0.25 };
  assert.ok(solo.dispatch(0, 'move', intent));
  assert.ok(solo.dispatch(0, 'move', intent));
  assert.equal(solo.dispatch(0, 'move', { ...intent, yaw: NaN }), false);
  assert.equal(solo.dispatch(0, 'cast', { skill: 4 }), false);
  intent.side = 1;
  assert.ok(solo.dispatch(0, 'jump'));
  while (!match.result) {
    if (match.tick === 35) {
      aspect = 0.91;
      assert.ok(solo.dispatch(0, 'call', 'advance'));
      aspect = 2.2;
      assert.ok(solo.dispatch(0, 'move', intent));
    }
    if (match.tick === 36) assert.ok(solo.dispatch(0, 'move', { ...intent, retreat: true }));
    if (match.tick === 60) assert.ok(solo.dispatch(0, 'move', { ...intent, yaw: Math.PI / 3 }));
    if (match.tick === 61) assert.ok(solo.dispatch(0, 'move', { ...intent, yaw: Math.PI / 6 }));
    if (match.tick === 60) aspect = 16 / 9;
    solo.step();
    if ([35, 36, 60, 500, 1300].includes(match.tick)) saved.set(match.tick, state(match));
  }
  const tape = JSON.parse(JSON.stringify(recorder.finish(match)));
  assert.ok(isRaidReplayTape(tape));
  assert.equal(tape.tickRate, 30);
  assert.deepEqual(
    tape.events.filter((e) => e.action === 'move').map((e) => e.payload),
    [
      { side: -0.4, brake: 0.25, yaw: -Math.PI / 2 },
      { ...intent, yaw: Math.PI / 2 },
      { ...intent, yaw: Math.atan2(1, -0.25) },
      { ...intent, yaw: Math.PI / 3 },
      { ...intent, yaw: Math.PI / 6 },
    ],
  );
  assert.ok(tape.events.every((e) => !('slot' in e) || e.slot === 0));
  assert.deepEqual(
    tape.events.filter((e) => e.tick === 35).map((e) => e.aspect ?? e.action),
    [0.91, 'call', 2.2, 'move'],
  );
  const source = {
    tape,
    slot: 0,
    outfits: ['swift/default', undefined, undefined, 'froze/roadcat'],
  };
  const shared = decodeRaidReplayFile(encodeRaidReplayFile(source));
  assert.deepEqual(shared, { replay: source });
  const player = await createRaidReplayPlayer(shared.replay.tape);
  assert.equal(player.tickRate, tape.tickRate);
  for (const tick of [1300, 35, 36, 500, 60, 0]) {
    player.seek(tick);
    assert.deepEqual(state(player.match), saved.get(tick));
  }
  player.step(tape.durationTicks + 500);
  assert.deepEqual(state(player.match), state(match));
  player.restart();
  assert.deepEqual(state(player.match), saved.get(0));

  assert.equal(isRaidReplayTape({ ...tape, version: 0 }), false);
  assert.equal(
    isRaidReplayTape({ ...tape, events: [{ tick: 2, slot: 1, action: 'jump', payload: null }] }),
    false,
  );
  assert.equal(
    isRaidReplayTape({ ...tape, events: [{ tick: tape.durationTicks, aspect: 2 }] }),
    false,
  );
  const mismatched = await createRaidReplayPlayer({ ...tape, damage: [1, 1] });
  assert.throws(() => mismatched.seek(tape.durationTicks), /result/);
});

test('shared replay files reject invalid metadata, unsupported versions and malformed input orders', () => {
  const tape = {
    version: RAID_REPLAY_VERSION,
    durationTicks: 9000,
    heroes: ['froze', 'jade', 'hammer', 'flare'],
    humanSlots: [0],
    loadouts: [{}, {}, {}, {}],
    events: [{ tick: 0, slot: 0, action: 'cast', payload: { skill: 2 } }],
    result: { reason: 'time', winner: 1 },
    damage: [4920, 5396],
  };
  const file = JSON.parse(
    encodeRaidReplayFile({ tape, slot: 0, outfits: ['hammer/default', null, null, null] }),
  );
  const decode = (changes) => decodeRaidReplayFile(JSON.stringify({ ...file, ...changes }));
  assert.deepEqual(decode({ fileVersion: 2 }), { error: 'version' });
  assert.deepEqual(decode({ tape: { ...tape, version: 60 } }), { error: 'version' });
  assert.deepEqual(decode({ tape: { ...tape, version: RAID_REPLAY_VERSION + 1 } }), {
    error: 'version',
  });
  assert.deepEqual(decode({ tape: { ...tape, tickRate: 60 } }), { error: 'format' });
  assert.deepEqual(decode({ slot: 4 }), { error: 'format' });
  assert.deepEqual(decode({ outfits: [null] }), { error: 'format' });
  assert.deepEqual(decode({ tape: { ...tape, events: [{ tick: 0, aspect: -1 }] } }), {
    error: 'format',
  });
  for (const payload of [
    { skill: 1, repeat: true, target: 'wagon' },
    { skill: 1, dx: 0, dz: 1, x: 2, z: 5 },
    { skill: 1, target: 4 },
  ]) {
    const events = [{ tick: 0, slot: 0, action: 'cast', payload }];
    assert.deepEqual(decode({ tape: { ...tape, events } }), { error: 'format' });
  }
  assert.deepEqual(decodeRaidReplayFile('{'), { error: 'format' });
  assert.deepEqual(decode({}).replay.outfits, [undefined, undefined, undefined, undefined]);
});

test('host and guest save identical replays from accepted orders across batched frames', async () => {
  const seats = [
    { actor: 2, hero: 'magnus' },
    { actor: 5, hero: 'rildin', rageLoadout: { counterRank: 4 } },
  ];
  const a = new RaidReplayRecorder(),
    b = new RaidReplayRecorder();
  const host = new RaidRound(seats, a),
    guest = new RaidRound(seats, b);
  assert.ok(host.enqueue(2, { seq: 1, action: 'move', payload: { side: -1, brake: 1 } }, true));
  assert.ok(host.enqueue(2, { seq: 2, action: 'move', payload: { side: 0.3, brake: 0 } }, true));
  assert.equal(host.enqueue(5, { seq: 1, action: 'cast', payload: { skill: 99 } }), false);
  assert.ok(host.enqueue(5, { seq: 1, action: 'jump' }));
  while (!host.match.result) {
    if (host.match.tick === 60)
      assert.ok(host.enqueue(2, { seq: 3, action: 'call', payload: 'enemy1' }));
    assert.ok(guest.replay(host.advance(6)));
  }
  const tape = b.finish(guest.match);
  assert.deepEqual(tape, a.finish(host.match));
  assert.deepEqual(tape.humanSlots, [0, 2]);
  assert.deepEqual(tape.loadouts[2], { counterRank: 4 });
  assert.deepEqual(
    tape.events.filter((e) => e.tick === 0).map((e) => e.action),
    ['move', 'jump'],
  );
  const player = await createRaidReplayPlayer(tape);
  player.seek(tape.durationTicks);
  assert.deepEqual(state(player.match), state(host.match));
});
