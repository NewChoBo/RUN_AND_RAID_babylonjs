import assert from 'node:assert/strict';
import test from 'node:test';
import { HERO_IDS, heroKit } from '#game/heroes/hero-id.ts';
import { CombatMatch } from '#game/combat/combat-match.ts';
import { skillAimKind } from '#game/combat/skill-input.ts';
import { HeroPractice, survivalSkills } from '#game/survivors/hero-practice.ts';

const idle = { move: { x: 0, z: 0 }, jump: false, auto: false, shoot: false };
function advance(practice, ticks, input = idle) {
  for (let i = 0; i < ticks; i++) practice.step(input);
}

test('survival practice runs shared combat without raid objectives or match results', () => {
  const { match } = new HeroPractice('longshot');
  assert.ok(match instanceof CombatMatch);
  assert.equal('damage' in match || 'hazard' in match, false);
  assert.equal(match.canTarget(0, 'wagon'), false);
  assert.equal(match.cast(0, 3, 'wagon'), false);
  assert.equal(match.result, null);
});

test('every selectable hero executes its four slots against the practice terrain', () => {
  for (const hero of HERO_IDS) {
    for (const [slot, skill] of survivalSkills.entries()) {
      const practice = new HeroPractice(hero);
      assert.equal(practice.runner.hero, hero);
      assert.equal(practice.match.result, null);
      const rule = practice.definition.skills[slot];
      if (rule.requiresJump) practice.step({ ...idle, jump: true });
      const kind = skillAimKind(rule);
      const target = { x: 0, z: 2.25 };
      if (heroKit(hero) === 'hof' && skill === 'r') practice.step({ ...idle, skill: 'q', target });
      const skillTarget = practice.match.runners.find(
        ({ slot: id }) => practice.match.previewSkill(0, slot, null, id).status === 'ready',
      )?.slot;
      if (kind === 'target' || kind === 'ward')
        assert.notEqual(skillTarget, undefined, hero + ' ' + skill);
      practice.step({ ...idle, skill, target, skillTarget });
      assert.ok(practice.runner.cooldownDurations[slot] > 0, hero + ' ' + skill);
      advance(practice, 120);
    }
  }
});

test('automatic attacks continue while moving and manual aim restricts the target direction', () => {
  const practice = new HeroPractice('hammer');
  advance(practice, 20, { ...idle, auto: true, move: { x: 0, z: 1 } });
  assert.ok(practice.position.z > 0);
  assert.ok(practice.damage > 0);
  const manual = new HeroPractice('longshot');
  manual.step({ ...idle, shoot: true, aim: { x: 0, z: -1 } });
  assert.equal(manual.damage, 0);
  manual.step({ ...idle, shoot: true, aim: { x: 0, z: 1 } });
  assert.equal(manual.damage, 0);
  const { releaseTick } = manual.action;
  assert.equal(manual.match.homingShots.length, 0);
  advance(manual, releaseTick - manual.tick);
  const shot = manual.match.homingShots[0];
  assert.equal(shot.skill, 'basic');
  assert.equal(shot.impactTick, null);
  advance(manual, 2);
  assert.ok(manual.damage > 0);
  assert.equal(shot.impactTick, manual.tick);
});

test('manual aim hits the same front target while stepping sideways or backwards', () => {
  for (const move of [{ x: 1, z: 0 }, { x: 0, z: -1 }]) {
    const practice = new HeroPractice('longshot');
    const input = { ...idle, move, shoot: true, aim: { x: 0, z: 1 } };
    practice.step(input);
    assert.equal(practice.action.skill, 'basic');
    assert.ok(Math.abs(practice.facing) < Math.PI / 4);
    assert.equal(practice.runner.yaw, Math.atan2(move.x, move.z));
    advance(practice, 12, input);
    assert.ok(practice.position.x * move.x + practice.position.z * move.z > 0);
    assert.ok(practice.match.healthChanges.some(({ target }) => target === 1));
  }
});

test('automatic and manual basic attacks wait for landing', () => {
  for (const attack of [{ auto: true }, { shoot: true, aim: { x: 0, z: 1 } }]) {
    const practice = new HeroPractice('longshot');
    const input = { ...idle, ...attack };
    practice.step({ ...input, jump: true });
    assert.ok(practice.runner.jumping > 0);
    for (let tick = 0; practice.runner.jumping > 0 && tick < 100; tick++) {
      assert.equal(practice.action, undefined);
      practice.step(input);
    }
    assert.equal(practice.runner.jumping, 0);
    assert.equal(practice.action.skill, 'basic');
  }
});

test('takeoff cancels a charging basic attack and leaves a released shot in flight', () => {
  const charging = new HeroPractice('longshot');
  charging.step({ ...idle, auto: true });
  const cancelled = charging.action;
  assert.equal(cancelled.skill, 'basic');
  charging.step({ ...idle, jump: true });
  assert.notEqual(cancelled.cancelledAt, undefined);
  advance(charging, cancelled.releaseTick - charging.tick + 2);
  assert.equal(charging.match.homingShots.length, 0);
  assert.equal(charging.damage, 0);

  const released = new HeroPractice('longshot');
  released.step({ ...idle, auto: true });
  const fired = released.action;
  advance(released, fired.releaseTick - released.tick);
  const shot = released.match.homingShots[0];
  assert.equal(shot.impactTick, null);
  released.step({ ...idle, jump: true });
  advance(released, 2);
  assert.ok(released.runner.jumping > 0);
  assert.equal(fired.cancelledAt, undefined);
  assert.ok(shot.impactTick !== null && released.damage > 0);
});

test('projectile target selection, charge, single-target contact and airborne steering use the real kit', () => {
  const practice = new HeroPractice('longshot');
  practice.step({ ...idle, skill: 'r', target: { x: 0, z: 6 } });
  assert.equal(practice.runner.cooldowns[3], 0);
  practice.step({ ...idle, skill: 'r', skillTarget: 2 });
  assert.ok(practice.runner.cooldowns[3] > 0);
  assert.equal(practice.match.projectiles.length, 0);
  advance(practice, 45);
  assert.ok(!practice.match.healthChanges.some(({ target, skill }) => target === 1 && skill === 3));
  assert.ok(practice.match.healthChanges.some(({ target, skill }) => target === 2 && skill === 3));

  practice.step({ ...idle, skill: 'e', move: { x: 1, z: 0 } });
  advance(practice, 10);
  const turn = practice.position;
  assert.ok(turn.x > 0 && practice.height > 0);
  practice.step({ ...idle, move: { x: 0, z: 1 } });
  assert.ok(practice.position.z > turn.z);
  const stopped = practice.position;
  advance(practice, 4);
  assert.deepEqual(practice.position, stopped);
  assert.ok(practice.height > 0);
  advance(practice, 50);
  assert.equal(practice.runner.dash, null);
  assert.equal(practice.height, 0);
});

test('a ground field stays on its selected tile as the caster moves back', () => {
  const practice = new HeroPractice('longshot');
  practice.step({ ...idle, skill: 'w', target: { x: 0, z: 6 } });
  advance(practice, 61, { ...idle, move: { x: 0, z: -1 } });
  assert.ok(practice.position.z < -10);
  assert.ok(practice.damage > 0);
});

test('an aerial volley moves on its first tick and returns control at touchdown', () => {
  const practice = new HeroPractice('longshot');
  const right = { ...idle, move: { x: 1, z: 0 } };
  const forward = { ...idle, move: { x: 0, z: 1 } };
  practice.step({ ...right, skill: 'e' });
  assert.ok(practice.position.x > 0 && practice.height > 0);
  const duration = practice.runner.dash.ticks;
  advance(practice, duration - 2, right);
  assert.ok(practice.height > 0);
  const beforeLanding = practice.position;
  practice.step(forward);
  assert.ok(practice.position.z > beforeLanding.z);
  const landed = practice.position;
  assert.equal(practice.runner.dash, null);
  assert.equal(practice.height, 0);
  practice.step(right);
  assert.ok(practice.position.x > landed.x);
  assert.ok(Math.abs(practice.position.z - landed.z) < 1e-9);
});

test('Longshot keeps his selected target during a moving charge, then releases a straight arrow', () => {
  const practice = new HeroPractice('longshot');
  const target = practice.match.runners[2];
  practice.step({ ...idle, skill: 'r', skillTarget: target.slot });
  const cue = practice.action;
  assert.equal(cue.trackedTarget, target.slot);
  advance(practice, 20, { ...idle, move: { x: 1, z: 0 } });
  target.x = -1;
  advance(practice, cue.releaseTick - practice.tick);
  const [arrow] = practice.match.projectiles;
  const gap = Math.hypot(target.x - arrow.x, target.z - arrow.z);
  assert.ok(arrow.x > 4);
  assert.ok(Math.abs(arrow.dx - (target.x - arrow.x) / gap) < 1e-9);
  assert.ok(Math.abs(arrow.dz - (target.z - arrow.z) / gap) < 1e-9);
  assert.equal(practice.action, cue);
  assert.ok(Math.abs(practice.facing - Math.atan2(arrow.dx, arrow.dz)) < 1e-9);
  advance(practice, 20, { ...idle, move: { x: 1, z: 0 } });
  assert.ok(
    practice.match.healthChanges.some(
      ({ target: slot, skill }) => slot === target.slot && skill === 3,
    ),
  );
});

test('a held jump uses the selected hero’s flight and release resumes the fall', () => {
  const practice = new HeroPractice('hof');
  const fuel = practice.runner.jetFuel;
  practice.step({ ...idle, jump: 'hold' });
  advance(practice, 30);
  assert.ok(practice.runner.jetFuel < fuel);
  assert.ok(practice.height > 0);
  practice.step({ ...idle, jump: 'release' });
  advance(practice, 60);
  assert.equal(practice.height, 0);
});
