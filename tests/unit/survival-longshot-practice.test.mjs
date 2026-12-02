import assert from 'node:assert/strict';
import test from 'node:test';
import { LongshotPractice } from '#game/survivors/longshot-practice.ts';
import { skillAimKind } from '#game/combat/skill-input.ts';
import { longshotSkills } from '#game/raid/characters/longshot/skills.ts';

const idle = { move: { x: 0, z: 0 }, jump: false, auto: false, shoot: false };
const advance = (practice, count, input = idle) => {
  for (let i = 0; i < count; i++) practice.step(input);
};

test('automatic fire runs while moving and manual aim overrides automatic targeting', () => {
  const automatic = new LongshotPractice();
  advance(automatic, 30, { ...idle, auto: true, move: { x: 1, z: 0 } });
  assert.ok(automatic.position.x > 6);
  assert.ok(automatic.targets.some((target) => target.damage > 0));

  const manual = new LongshotPractice();
  manual.step({ ...idle, shoot: true, target: manual.targets[4].point });
  advance(manual, 25);
  assert.equal(manual.targets[0].damage, 0);
  assert.equal(manual.targets[4].damage, 8);
});

test('skills cast manually with individual cooldowns and piercing hits both targets in line', () => {
  const practice = new LongshotPractice();
  const forward = { x: 0, z: 1 };
  practice.step({ ...idle, skill: 'q', aim: forward });
  assert.equal(practice.shots.length, 7);
  practice.step({ ...idle, skill: 'q', aim: forward });
  assert.equal(practice.shots.length, 7);
  practice.step({ ...idle, skill: 'r', aim: forward });
  assert.equal(practice.cooldown.r, 0);
  practice.step({ ...idle, skill: 'r', skillTarget: 1 });
  advance(practice, 28);
  assert.ok(practice.targets[0].damage >= 56);
  assert.equal(practice.targets[1].damage, 56);
  const before = practice.targets[0].damage;
  practice.step({ ...idle, skill: 'w', target: practice.targets[0].point });
  advance(practice, 30);
  assert.equal(practice.targets[0].damage - before, 48);
  practice.step({ ...idle, skill: 'e', aim: forward });
  advance(practice, 8);
  assert.ok(practice.position.z > 0 && practice.height > 0);
  assert.equal(practice.descending.length, 1);
  const beforeRollHit = practice.targets[0].damage;
  advance(practice, 38);
  assert.ok(Math.abs(practice.position.z - 5) < 1e-9);
  assert.ok(practice.targets[0].damage > beforeRollHit);
  assert.equal(practice.height, 0);
});

test('jump keeps horizontal movement and resets on landing', () => {
  const practice = new LongshotPractice();
  practice.step({ ...idle, jump: true });
  advance(practice, 8, { ...idle, move: { x: 1, z: 0 } });
  assert.ok(practice.position.x > 0 && practice.height > 0.8);
  advance(practice, 30);
  assert.equal(practice.height, 0);
  practice.step({ ...idle, jump: true });
  assert.ok(practice.height > 0);
});

test('Rolling Shot casts immediately toward movement and turns during airborne travel', () => {
  assert.deepEqual(Object.values(longshotSkills).map(skillAimKind), [
    'direction',
    'field',
    'pulse',
    'target',
  ]);
  const practice = new LongshotPractice();
  const right = { x: 1, z: 0 };
  const forward = { x: 0, z: 1 };
  practice.step({ ...idle, skill: 'e', aim: { x: -1, z: 0 }, move: right });
  assert.equal(practice.action.kind, 'e');
  assert.deepEqual(practice.roll.direction, right);
  advance(practice, 10);
  const turn = practice.position;
  assert.ok(turn.x > 0 && practice.height > 0);
  advance(practice, 1, { ...idle, move: forward });
  assert.equal(practice.position.x, turn.x);
  assert.ok(practice.position.z > turn.z);
  assert.deepEqual(practice.roll.direction, forward);
  advance(practice, 24);
  assert.ok(Math.abs(practice.position.x + practice.position.z - 5) < 1e-9);
  const landing = practice.position;
  advance(practice, 9, { ...idle, move: right });
  assert.deepEqual(practice.position, landing);
  assert.equal(practice.roll, undefined);
});
