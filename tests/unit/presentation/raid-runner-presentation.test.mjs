import assert from 'node:assert/strict';
import test from 'node:test';
import { RaidMatch } from '#game/raid/raid-match.ts';
import { HERO_IDS, ORIGINAL_HERO_IDS } from '#game/heroes/hero-id.ts';
import {
  CombatMotion,
  GaitPlayback,
  selectMotionPlayback,
} from '#presentation/actors/combat-motion.ts';
import { selectFreeMovementPlayback } from '#presentation/actors/free-movement-playback.ts';
import {
  createRaidRunnerMotion,
  raidRunnerBody,
} from '#presentation/raid/raid-runner-presentation.ts';

test('the shared raid motion issues playback requests for waiting, movement, stagger and death', () => {
  const runner = new RaidMatch('hammer').combatants[0];
  const requests = [];
  let yaw = 0;
  const animation = createRaidRunnerMotion(runner.hero, {
    yaw: () => yaw,
    face: (next) => {
      yaw = next;
    },
    idle: (seconds) => requests.push(['idle', seconds]),
    death: (seconds, dt, settled) => requests.push(['death', seconds, settled]),
    combat: ({ pose, gait }) => requests.push(['combat', pose?.clip, gait?.clip]),
  });
  const clips = { has: () => true, duration: () => 1 };
  const input = {
    runner,
    point: runner,
    actions: [],
    tick: 0,
    subtick: 0,
    dt: 1 / 30,
    targetPoint: () => undefined,
    clips,
  };
  animation.draw({ ...input, waitingSeconds: 0.5 });
  assert.deepEqual(animation.draw({ ...input, aimFacing: 1 }), { swing: undefined });
  assert.equal(yaw, 1);
  runner.staggered = 3;
  assert.equal(animation.draw({ ...input, aimFacing: 2 }), undefined);
  assert.equal(yaw, 1);
  animation.draw({ ...input, corpseSeconds: 0.5 });
  animation.draw({ ...input, corpseSeconds: 2 });
  animation.draw({ ...input, corpseSeconds: 3 });
  assert.deepEqual(requests, [
    ['idle', 0.5],
    ['combat', undefined, 'run'],
    ['combat', 'idle', 'run'],
    ['death', 0.5, false],
    ['death', 2, true],
  ]);
});

test('the shared raid body gives both renderers the same visible position and team status', () => {
  const runner = new RaidMatch('hammer').combatants[0];
  const point = { x: 2, z: 5 };
  const visible = raidRunnerBody(runner, point, 0, 0, runner.team);
  assert.deepEqual(visible.position, { x: 2, y: 0, z: 5 });
  assert.equal(visible.ally, true);
  assert.equal(visible.vitals.hp, runner.hp);
});

test('every original chaser keeps playing a gait at neutral input and full brake', () => {
  const clips = { has: () => true, duration: () => 1 };
  for (const hero of ORIGINAL_HERO_IDS) {
    const [runner] = new RaidMatch(hero).combatants;
    const requests = [];
    const motion = createRaidRunnerMotion(hero, {
      yaw: () => 0,
      face() {},
      idle: () => assert.fail(hero + ' stopped during the chase'),
      death: () => assert.fail(hero + ' died during the chase'),
      combat: (playback) => requests.push(playback),
    });
    const input = { runner, point: runner, actions: [], subtick: 0, dt: 1 / 30, clips };
    motion.draw({ ...input, tick: 0 });
    runner.brake = runner.appliedBrake = 1;
    motion.draw({ ...input, tick: 1 });
    runner.stunned = 3;
    motion.draw({ ...input, tick: 2 });
    assert.deepEqual(
      requests.map(({ pose, gait, plantFeet }) => [pose?.clip, gait?.clip, plantFeet]),
      [
        [undefined, 'run', undefined],
        [undefined, 'walk', undefined],
        ['idle', 'walk', undefined],
      ],
      hero,
    );
  }
});

test('every Raid skill keeps its whole-body pose over auto attacks while running, steering or braking', () => {
  const clips = { has: () => true, duration: () => 1 };
  for (const hero of HERO_IDS) {
    const forms = hero === 'magnus' ? [false, true] : [false];
    for (const shieldMode of forms) {
      for (const [skill, clip] of [
        ['basic', shieldMode ? 'shieldBasic' : 'basic'],
        [0, 'pulse'],
        [1, 'bolt'],
        [2, 'field'],
        [3, 'fury'],
      ]) {
        const match = new RaidMatch(hero);
        const [runner] = match.combatants;
        if (shieldMode) assert.ok(match.cast(0, 3));
        const from = { x: runner.x, z: runner.z };
        const to = { x: runner.x, z: runner.z + 1 };
        const cue = { id: 1, slot: 0, tick: 1, skill, from, to };
        if (hero === 'longshot' && skill === 2) runner.dash = { skill, elapsed: 4, from, to };
        const expectedClip = hero === 'hof' && skill !== 'basic' ? 'pulse' : clip;
        for (const [strength, brake] of [
          [0, 0],
          [1, 0],
          [0, 1],
        ]) {
          runner.steeringStrength = strength;
          runner.appliedBrake = runner.brake = brake;
          let playback;
          const motion = createRaidRunnerMotion(hero, {
            yaw: () => 0,
            face() {},
            idle() {},
            death() {},
            combat: (request) => (playback = request),
          });
          const input = {
            runner,
            point: runner,
            actions: [cue],
            tick: 2,
            subtick: 0,
            dt: 1 / 30,
            clips,
            targetPoint: () => undefined,
          };
          motion.draw(input);
          const label = `${hero} ${skill} shield=${shieldMode} steering=${strength} brake=${brake}`;
          assert.equal(playback?.pose?.clip, expectedClip, label);
          assert.equal(playback?.gait, undefined, label);
          assert.equal(playback?.plantFeet, undefined, label);
          assert.ok(playback.pose.seconds > 0, label);
          if (skill !== 'basic') {
            const basic = { ...cue, id: 2, tick: 3, skill: 'basic', trackedTarget: 2 };
            const before = playback.pose.seconds;
            motion.draw({ ...input, tick: 3, actions: [cue, basic] });
            assert.equal(playback.pose.clip, expectedClip, label);
            if (!runner.dash) assert.ok(playback.pose.seconds > before, label);
          }
        }
      }
    }
  }
});

test('Magnus plays the shield charge entry and then loops shield running until the rush ends', () => {
  const match = new RaidMatch('magnus');
  const [runner] = match.combatants;
  const motion = new CombatMotion('magnus');
  const clips = { has: () => true, duration: (clip) => (clip === 'shieldCharge' ? 0.6 : 0.933) };
  assert.ok(match.cast(0, 3));
  assert.ok(match.cast(0, 0));
  const pose = () =>
    motion.resolve(clips, runner, match.actions, { tick: match.tick, subtick: 0 }).pose;
  assert.deepEqual(pose(), { clip: 'shieldCharge', seconds: 0 });
  while (match.tick < 30) match.step();
  assert.deepEqual(pose(), { clip: 'shieldRun', seconds: 0.4, loop: true });
  while (match.tick < 60) match.step();
  assert.notEqual(pose()?.clip, 'shieldCharge');
  assert.notEqual(pose()?.clip, 'shieldRun');
});

test('free movement must explicitly opt in to standing legs', () => {
  const pose = { clip: 'basic', seconds: 0.1 };
  const gait = { clip: 'run', seconds: 2 };
  const frame = { pose, groundedStun: false };
  assert.deepEqual(selectMotionPlayback(frame, gait), { pose, gait: undefined });
  const layered = { ...frame, stride: true };
  assert.deepEqual(selectMotionPlayback(layered, gait), { pose, gait });
  assert.deepEqual(selectMotionPlayback(layered), { pose, gait: undefined });
  assert.deepEqual(selectFreeMovementPlayback(layered, gait), { pose, gait });
  assert.deepEqual(selectFreeMovementPlayback(layered), { pose, plantFeet: true });
  assert.deepEqual(selectFreeMovementPlayback(frame), { pose, gait: undefined });
});

test('the shared gait clock preserves the foot phase through braking and layered attacks', () => {
  const clock = new GaitPlayback();
  assert.equal(clock.advance('run', 0.25, 1, undefined, false), 0.25);
  assert.equal(clock.advance('walk', 0.5, 2, 'run', false), 0.375);
  assert.equal(clock.advance('walk', 0.75, 2, 'attack', true), 0.5);
  assert.equal(clock.advance('run', 1, 1, 'attack', false), 0.75);
  clock.reset();
  assert.equal(clock.advance('run', 1.125, 1, 'run', false), 0.125);
});
