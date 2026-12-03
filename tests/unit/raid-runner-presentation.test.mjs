import assert from 'node:assert/strict';
import test from 'node:test';
import { RaidMatch } from '#game/raid/raid-match.ts';
import {
  CombatMotion,
  GaitPlayback,
  selectMotionPlayback,
} from '#presentation/actors/combat-motion.ts';
import {
  createRaidRunnerMotion,
  raidRunnerBody,
} from '#presentation/raid/raid-runner-presentation.ts';

test('the shared raid motion issues playback requests for waiting, movement, stagger and death', () => {
  const runner = new RaidMatch('hammer').runners[0];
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
  const runner = new RaidMatch('hammer').runners[0];
  const point = { x: 2, z: 5 };
  const visible = raidRunnerBody(runner, point, 0, 0, runner.team);
  assert.deepEqual(visible.position, { x: 2, y: 0, z: 5 });
  assert.equal(visible.ally, true);
  assert.equal(visible.vitals.hp, runner.hp);
});

test('Magnus plays the shield charge entry and then loops shield running until the rush ends', () => {
  const match = new RaidMatch('magnus');
  const [runner] = match.runners;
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

test('the shared motion request selects walking legs, standing legs or a full-body clip', () => {
  const pose = { clip: 'basic', seconds: 0.1 };
  const gait = { clip: 'run', seconds: 2 };
  const frame = { pose, groundedStun: false };
  assert.deepEqual(selectMotionPlayback(frame, gait), { pose, gait: undefined, plantFeet: false });
  assert.deepEqual(selectMotionPlayback({ ...frame, stride: true }, gait), {
    pose,
    gait,
    plantFeet: false,
  });
  assert.deepEqual(selectMotionPlayback({ ...frame, stride: true }), {
    pose,
    gait: undefined,
    plantFeet: true,
  });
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
