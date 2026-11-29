import assert from 'node:assert/strict';
import test from 'node:test';
import { legacy } from '../raid-rules-fixtures.mjs';
import { hofTurretView } from '../../src/game/raid/characters/hof/hof-turret-view.ts';
import { RaidMatch } from '../../src/game/raid/raid-match.ts';
import { RaidRound } from '../../src/game/raid/session/raid-round.ts';
import { RaidSimulation } from '../../src/game/raid/session/raid-simulation.ts';
import { RaidReplayTimelineRecorder } from '../../src/game/raid/replay/raid-replay-timeline.ts';
import { RAID_REPLAY_VERSION } from '../../src/game/raid/raid-version.ts';
import {
  raidMovementFacing,
  raidRunnerPositionAfter,
} from '../../src/game/raid/movement/raid-view-motion.ts';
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

test('a version 39 replay keeps the recorded landing after a midair stun', async () => {
  // Captured with the first replay release. Theresa stuns Vallet on tick 10.
  const tape = {
    version: 39,
    durationTicks: 9000,
    heroes: ['vallet', 'swift', 'theresa', 'hammer'],
    humanSlots: [0, 1, 2, 3],
    loadouts: [{}, {}, {}, {}],
    events: [
      { tick: 0, slot: 0, action: 'cast', payload: { skill: 2 } },
      { tick: 1, slot: 2, action: 'cast', payload: { skill: 1, target: 0 } },
    ],
    result: { reason: 'time', winner: 1 },
    damage: [5161, 5839],
  };
  const player = await createRaidReplayPlayer(tape);
  player.seek(10);
  assert.equal(player.match.runners[0].stunned, 23);
  assert.equal(player.match.runners[0].heroView.escapeTicks, 50);
  player.seek(tape.durationTicks);
  assert.deepEqual(player.match.damage, tape.damage);
});

test('version 40 replays preserve the old Ice Shield and defense rules to the final score', async () => {
  // Recorded on a53082e before type-specific guards, armor and orb affinity.
  const tape = {
    version: 40,
    durationTicks: 9000,
    heroes: ['froze', 'jade', 'hammer', 'flare'],
    humanSlots: [0, 1, 2, 3],
    loadouts: [{}, {}, {}, {}],
    events: [
      [0, 2],
      [2, 0],
      [3, 1],
      [1, 1],
    ].map(([slot, skill]) => ({
      tick: 0,
      slot,
      action: 'cast',
      payload: { skill },
    })),
    result: { reason: 'time', winner: 1 },
    damage: [4920, 5396],
  };
  const player = await createRaidReplayPlayer(tape);
  player.seek(1);
  assert.deepEqual(
    player.match.runners.map((r) => r.hp),
    [98, 81, 114, 105],
  );
  player.seek(tape.durationTicks);
  assert.deepEqual(player.match.damage, tape.damage);
});

test('an absorbed spell replays the v41 guard or the six v42 counter pulses through rewind and the final score', async () => {
  for (const [version, damage, enemyHp] of [
    [41, [5158, 4914], 105],
    [42, [5318, 5004], 64],
  ]) {
    const tape = {
      version,
      durationTicks: 9000,
      heroes: ['froze', 'longshot', 'flare', 'hammer'],
      loadouts: [{}, {}, {}, {}],
      humanSlots: [0, 1, 2, 3],
      events: [
        { tick: 0, slot: 0, action: 'cast', payload: { skill: 2 } },
        { tick: 0, slot: 2, action: 'cast', payload: { skill: 1 } },
      ],
      result: { reason: 'time', winner: 0 },
      damage,
    };
    const player = await createRaidReplayPlayer(tape);
    player.seek(91);
    assert.equal(player.match.runners[2].hp, enemyHp);
    player.seek(1);
    assert.equal(player.match.runners[0].heroView.iceBladesUntil, version === 42 ? 91 : 0);
    player.seek(tape.durationTicks);
    assert.deepEqual(player.match.damage, damage);
  }
});

test('v43 replay keeps its travelling boss waves and original four-runner final score', async () => {
  // Captured on 3fd3942, before road formations and gap-aware bot steering.
  const tape = {
    version: 43,
    durationTicks: 4845,
    heroes: ['bastion', 'rime', 'jade', 'hammer'],
    humanSlots: [0],
    loadouts: [{}, {}, {}, {}],
    events: [],
    result: { reason: 'destruction', winner: 1 },
    damage: [2143, 6300],
  };
  const player = await createRaidReplayPlayer(tape);
  player.seek(204);
  assert.equal(player.match.hazard.pattern, undefined);
  assert.deepEqual(
    player.match.hazard.cells.map((c) => c.column),
    [0, 1, 2, 3, 4],
  );
  player.seek(tape.durationTicks);
  assert.deepEqual(player.match.damage, tape.damage);
  assert.deepEqual(player.match.result, tape.result);
  assert.deepEqual(
    player.match.runners.map((r) => r.deaths),
    [5, 5, 2, 1],
  );
});

test('a v50 replay restores old walk input, backward motion sampling and the final score', async () => {
  const tape = {
    version: 50,
    durationTicks: 9000,
    heroes: ['longshot', 'jade', 'hammer', 'hof'],
    humanSlots: [0, 1, 2, 3],
    loadouts: [{}, {}, {}, {}],
    events: [
      { tick: 0, slot: 0, action: 'move', payload: { side: 0, brake: 1, retreat: true } },
      { tick: 30, slot: 0, action: 'move', payload: { side: 0.4, walk: false } },
    ],
    result: { reason: 'time', winner: 1 },
    damage: [3894, 5680],
  };
  const player = await createRaidReplayPlayer(tape);
  assert.ok(!(player.match instanceof RaidMatch));
  player.seek(35);
  assert.equal(player.match.runners[0].x, -1.2799999999999998);
  player.seek(15);
  const [runner] = player.match.runners;
  assert.equal(raidMovementFacing(runner), Math.PI);
  assert.equal(runner.z, -2.310000000000001);
  const next = raidRunnerPositionAfter(runner, 1);
  player.step();
  assert.equal(runner.z, next.z);
  player.seek(tape.durationTicks);
  assert.deepEqual(player.match.damage, tape.damage);
});

test('the live and archived v60 simulators agree through full bot matches without installations', () => {
  for (const heroes of [
    ['theresa', 'longshot', 'hammer', 'freesia'],
    ['froze', 'kaiken', 'rildin', 'magnus'],
  ]) {
    const live = new RaidSimulation(new RaidMatch(heroes), new Set());
    const archive = new legacy.RaidSimulation(
      new legacy.RaidMatch(heroes, undefined, [], 60),
      new Set(),
    );
    const compare = () => {
      const expected = state(archive.match);
      for (const runner of expected.runners) delete runner.walkBackward;
      assert.deepEqual(state(live.match), expected);
    };
    while (!live.match.result && !archive.match.result) {
      live.step();
      archive.step();
      if (live.match.tick % 30 === 0) compare();
    }
    compare();
  }
});

test('archived Hof installations use the current presentation, including after a rewind', async () => {
  const heroes = ['hof', 'longshot', 'hammer', 'jade'];
  const humanSlots = [0, 1, 2, 3];
  const loadouts = [{}, {}, {}, {}];
  for (const version of [59, 60]) {
    const match = new legacy.RaidMatch(heroes, undefined, loadouts, version);
    const simulation = new legacy.RaidSimulation(match, new Set(humanSlots));
    const { x, z } = match.runners[0];
    const payload = { skill: 0, x, z };
    assert.ok(simulation.dispatch(0, 'cast', payload));
    while (!match.result) simulation.step();
    const player = await createRaidReplayPlayer({
      version,
      heroes,
      humanSlots,
      loadouts,
      events: [{ tick: 0, slot: 0, action: 'cast', payload }],
      durationTicks: match.tick,
      damage: match.damage,
      result: match.result,
    });
    for (const tick of [1, 0, 1]) {
      player.seek(tick);
      const workshop = hofTurretView(player.match.runners[0].heroView);
      assert.equal(workshop.turrets.length, tick);
      if (tick) assert.equal(!!workshop.turrets[0].vitals, version === 60);
    }
    player.seek(match.tick);
    assert.deepEqual(player.match.damage, match.damage);
  }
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
    if (match.tick === 60) assert.ok(solo.dispatch(0, 'move', intent));
    if (match.tick === 60) aspect = 16 / 9;
    solo.step();
    if ([35, 36, 60, 500, 1300].includes(match.tick)) saved.set(match.tick, state(match));
  }
  const tape = JSON.parse(JSON.stringify(recorder.finish(match)));
  assert.ok(isRaidReplayTape(tape));
  assert.deepEqual(
    tape.events.filter((e) => e.action === 'move').map((e) => e.payload),
    [{ side: -0.4, brake: 0.25 }, intent, { ...intent, retreat: true }, intent],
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
    version: 40,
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
  assert.deepEqual(decode({ tape: { ...tape, version: 38 } }), { error: 'version' });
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
