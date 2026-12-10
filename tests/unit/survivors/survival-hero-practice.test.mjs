import assert from 'node:assert/strict';
import test from 'node:test';
import { HERO_IDS, heroKit } from '#game/heroes/hero-id.ts';
import { CombatMatch } from '#game/combat/combat-match.ts';
import { skillAimKind } from '#game/combat/skills/skill-input.ts';
import { HeroPractice } from '#game/session/hero-practice.ts';
import { fieldSkills } from '#game/session/field-session.ts';
import { slime } from '#game/monsters/slime.ts';
import { monsterAttack } from '#game/monsters/monster-steering.ts';
import { secondsToTicks } from '#game/session/tick-time.ts';

const idle = { move: { x: 0, z: 0 }, jump: false, auto: false, shoot: false };
function advance(practice, ticks, input = idle) {
  for (let i = 0; i < ticks; i++) practice.step(input);
}

test('a slime approaches and only deals damage at the end of its melee windup', () => {
  const practice = new HeroPractice('hammer', 'slime');
  const { match, combatant: runner } = practice;
  const enemy = match.combatants[1];
  const start = enemy.z;
  advance(practice, 30);
  assert.ok(enemy.z < start);
  assert.equal(monsterAttack(match, 1), undefined);
  assert.equal(runner.hp, runner.stats.hp);
  for (let i = 0; i < 75 && !monsterAttack(match, 1); i++) practice.step(idle);
  const attack = monsterAttack(match, 1);
  assert.ok(attack);
  assert.equal(
    attack.releaseTick - attack.tick,
    secondsToTicks(slime.windupSeconds, match.tickRate),
  );
  advance(practice, attack.releaseTick - match.tick - 1);
  assert.equal(runner.hp, runner.stats.hp);
  practice.step(idle);
  assert.ok(
    match.healthChanges.some(
      ({ target, from, amount }) => target === 0 && from === 1 && amount < 0,
    ),
  );
});

test('a slime misses a retreat and its defeat counts once before a new slime spawns', () => {
  const practice = new HeroPractice('hammer', 'slime');
  const { match, combatant: runner } = practice;
  const enemy = match.combatants[1];
  enemy.z = 1.5;
  practice.step(idle);
  const attack = monsterAttack(match, 1);
  assert.ok(attack);
  const origin = enemy.z;
  advance(practice, attack.releaseTick - match.tick, { ...idle, move: { x: 0, z: -1 } });
  assert.equal(runner.hp, runner.stats.hp);
  assert.equal(enemy.z, origin);

  Object.assign(enemy, { x: runner.x, z: runner.z + 2, hp: 1 });
  practice.step({ ...idle, skill: 'q' });
  advance(practice, 12);
  assert.equal(runner.kills, 1);
  assert.equal(enemy.hp, 0);
  assert.ok(enemy.respawn > 0);
  assert.equal(match.canTarget(0, 1), false);
  advance(practice, enemy.respawn);
  assert.equal(enemy.hp, slime.hp);
  assert.equal(runner.kills, 1);
  assert.ok(Math.hypot(enemy.x - runner.x, enemy.z - runner.z) > slime.reach);

  Object.assign(enemy, { x: runner.x, z: runner.z + 2 });
  runner.cooldowns[0] = 0;
  practice.step({ ...idle, skill: 'q' });
  advance(practice, 12);
  assert.ok(enemy.hp < slime.hp, 'a freshly spawned slime takes skill damage immediately');
});

test('survival practice runs shared combat without raid objectives or match results', () => {
  const { match } = new HeroPractice('longshot');
  assert.ok(match instanceof CombatMatch);
  assert.equal('damage' in match || 'hazard' in match, false);
  assert.equal(match.canTarget(0, 'wagon'), false);
  assert.equal(match.cast(0, 3, 'wagon'), false);
  assert.equal(match.result, null);
});

test('quick cast reuses the last accepted aim on the simulation tick', () => {
  const practice = new HeroPractice('longshot');
  const { match, combatant: runner } = practice;
  practice.step({ ...idle, skill: 'q', repeat: true });
  assert.equal(match.actions.length, 0);
  practice.step({ ...idle, skill: 'q', target: { x: 0, z: 4 } });
  const first = match.actions.at(-1);
  assert.equal(first?.skill, 0);
  runner.cooldowns[0] = 0;
  practice.step({ ...idle, move: { x: 1, z: 0 }, skill: 'q', repeat: true });
  const repeated = match.actions.at(-1);
  assert.notEqual(repeated?.id, first.id);
  assert.equal(repeated?.facing, first.facing);
  assert.ok(runner.cooldowns[0] > 0);
});

test('every selectable hero executes its four slots against the practice terrain', () => {
  for (const hero of HERO_IDS) {
    for (const [slot, skill] of fieldSkills.entries()) {
      const practice = new HeroPractice(hero);
      assert.equal(practice.combatant.hero, hero);
      assert.equal(practice.match.result, null);
      const rule = practice.definition.skills[slot];
      if (rule.requiresJump) practice.step({ ...idle, jump: true });
      const kind = skillAimKind(rule);
      const target = { x: 0, z: 2.25 };
      if (heroKit(hero) === 'hof' && skill === 'r') practice.step({ ...idle, skill: 'q', target });
      const skillTarget = practice.match.combatants.find(
        ({ slot: id }) => practice.match.previewSkill(0, slot, null, id).status === 'ready',
      )?.slot;
      if (kind === 'target' || kind === 'ward')
        assert.notEqual(skillTarget, undefined, hero + ' ' + skill);
      practice.step({ ...idle, skill, target, skillTarget });
      const readyToRecast =
        slot === 3 && practice.combatant.heroView.ultimateRecasts && practice.canUseSkill(slot);
      const acted = practice.match.actions.some(
        (action) => action.slot === 0 && action.skill === slot,
      );
      // A skill with no cooldown, as Froze's Ice Lance, shows its cast in the actions.
      const noCooldown = practice.definition.skills[slot].cooldownTicks === 0;
      assert.ok(
        practice.combatant.cooldownDurations[slot] > 0 || ((readyToRecast || noCooldown) && acted),
        hero + ' ' + skill,
      );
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
  for (const move of [
    { x: 1, z: 0 },
    { x: 0, z: -1 },
  ]) {
    const practice = new HeroPractice('longshot');
    const input = { ...idle, move, shoot: true, aim: { x: 0, z: 1 } };
    practice.step(input);
    assert.equal(practice.action.skill, 'basic');
    assert.ok(Math.abs(practice.facing) < Math.PI / 4);
    assert.equal(practice.combatant.yaw, Math.atan2(move.x, move.z));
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
    assert.ok(practice.combatant.jumping > 0);
    for (let tick = 0; practice.combatant.jumping > 0 && tick < 100; tick++) {
      assert.equal(practice.action, undefined);
      practice.step(input);
    }
    assert.equal(practice.combatant.jumping, 0);
    assert.equal(practice.action.skill, 'basic');
  }
});

test('a jump locks normal skills and keeps explicit airborne skills available', () => {
  for (const [hero, airSkill] of [
    ['hammer', undefined],
    ['longshot', undefined],
    ['drizz', 2],
    ['vallet', undefined],
  ]) {
    const { match } = new HeroPractice(hero);
    if (hero === 'drizz') assert.equal(match.cast(0, 2), false);
    assert.ok(match.jump(0));
    for (const slot of [0, 1, 2, 3])
      assert.equal(
        match.previewSkill(0, slot, null, 1).status === 'unavailable',
        slot !== airSkill,
      );
    if (airSkill !== undefined) assert.ok(match.cast(0, airSkill));
    else {
      assert.equal(match.cast(0, 0), false);
      assert.equal(match.combatants[0].cooldowns[0], 0);
    }
  }

  const { match } = new HeroPractice('vallet');
  assert.ok(match.cast(0, 2));
  assert.ok(match.combatants[0].jumping);
  assert.equal(match.previewSkill(0, 0, null, 1).status, 'unavailable');
  assert.ok(match.cast(0, 2));
  const { heroView } = match.combatants[0];
  assert.equal(match.combatants[0].jumping, heroView.escapeFallTicks);
  assert.equal(match.cast(0, 2), false, 'the fall has already begun');
  while (heroView.escapeTicks) match.step();
  assert.equal(match.combatants[0].jumping, 0);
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
  assert.ok(released.combatant.jumping > 0);
  assert.equal(fired.cancelledAt, undefined);
  assert.ok(shot.impactTick !== null && released.damage > 0);
});

test('projectile target selection, charge, piercing contact and airborne steering use the real kit', () => {
  const practice = new HeroPractice('longshot');
  practice.step({ ...idle, skill: 'r', target: { x: 0, z: 6 } });
  assert.equal(practice.combatant.cooldowns[3], 0);
  practice.step({ ...idle, skill: 'r', skillTarget: 2 });
  assert.ok(practice.combatant.cooldowns[3] > 0);
  assert.equal(practice.match.projectiles.length, 0);
  advance(practice, 45);
  // The arrow pierces: the dummy in front of the aimed one takes it whole, the aimed one half.
  const pierced = (slot) =>
    practice.match.healthChanges.find(({ target, skill }) => target === slot && skill === 3);
  assert.ok(pierced(1).amount < 0);
  assert.equal(pierced(2).amount, pierced(1).amount / 2);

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
  assert.equal(practice.combatant.dash, null);
  assert.equal(practice.height, 0);
});

test('a ground field stays on its selected tile as the caster moves back', () => {
  const practice = new HeroPractice('longshot');
  practice.step({ ...idle, skill: 'w', target: { x: 0, z: 6 } });
  advance(practice, 61, { ...idle, move: { x: 0, z: -1 } });
  assert.ok(practice.position.z < -10);
  assert.ok(practice.damage > 0);
});

test('an aerial volley uses the same ground speed through touchdown', () => {
  const practice = new HeroPractice('longshot');
  const ground = new HeroPractice('longshot');
  const right = { ...idle, move: { x: 1, z: 0 } };
  const forward = { ...idle, move: { x: 0, z: 1 } };
  practice.step({ ...right, skill: 'e' });
  ground.step(right);
  assert.deepEqual(practice.position, ground.position);
  assert.ok(practice.position.x > 0 && practice.height > 0);
  const duration = practice.combatant.dash.ticks;
  advance(practice, duration - 2, right);
  advance(ground, duration - 2, right);
  assert.deepEqual(practice.position, ground.position);
  assert.ok(practice.height > 0);
  const beforeLanding = practice.position;
  practice.step(forward);
  ground.step(forward);
  assert.deepEqual(practice.position, ground.position);
  assert.ok(practice.position.z > beforeLanding.z);
  const landed = practice.position;
  assert.equal(practice.combatant.dash, null);
  assert.equal(practice.height, 0);
  practice.step(right);
  assert.ok(practice.position.x > landed.x);
  assert.ok(Math.abs(practice.position.z - landed.z) < 1e-9);
});

test('Longshot keeps his selected target during a moving charge, then releases a straight arrow', () => {
  const practice = new HeroPractice('longshot');
  const target = practice.match.combatants[2];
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
  const fuel = practice.combatant.jetFuel;
  practice.step({ ...idle, jump: 'hold' });
  advance(practice, 30);
  assert.ok(practice.combatant.jetFuel < fuel);
  assert.ok(practice.height > 0);
  practice.step({ ...idle, jump: 'release' });
  advance(practice, 60);
  assert.equal(practice.height, 0);
});

test('host aim queries keep world points and target zero distinct and revalidate on step', () => {
  const ward = new HeroPractice('jade');
  const self = ward.previewSkill(0, null, 0);
  assert.equal(self.status, 'ready');
  assert.equal(self.target, 0);
  ward.step({ ...idle, skill: 'q', skillTarget: 0 });
  assert.equal(ward.combatant.lastWard, 0);

  const longshot = new HeroPractice('longshot');
  const point = { x: 0, z: 6 };
  const field = longshot.previewSkill(1, point);
  assert.equal(field.status, 'ready');
  assert.deepEqual(field.point, point);
  assert.equal(longshot.previewSkill(3, null, 2).status, 'ready');
  longshot.match.combatants[2].x = 58;
  longshot.step({ ...idle, skill: 'r', skillTarget: 2 });
  assert.equal(longshot.readHud().skills[3].cooldown, 0);

  const direction = longshot.previewSkill(0, point);
  assert.equal(direction.status, 'ready');
  longshot.step({ ...idle, skill: 'q', target: direction.point });
  assert.equal(longshot.previewRepeat(0).status, 'unavailable');
  assert.ok(longshot.readHud().skills[0].cooldown > 0);
});

test('host snapshots do not share simulation state and survive later ticks', () => {
  const practice = new HeroPractice('longshot');
  const first = practice.readSnapshot();
  first.combatants[0].hp = -1;
  first.combatants[0].cooldowns[0] = 99;
  assert.ok(practice.readHud().hp > 0);
  assert.equal(practice.readHud().skills[0].cooldown, 0);
  practice.step({ ...idle, skill: 'q', target: { x: 0, z: 6 } });
  assert.equal(first.tick, 0);
  assert.equal(first.action, undefined);
  assert.equal(practice.readSnapshot().tick, 1);
  assert.equal(practice.readSnapshot().action.skill, 0);
});

test('host control cancellation releases Hof thrust immediately without another tick', () => {
  const practice = new HeroPractice('hof');
  practice.step({ ...idle, jump: 'hold' });
  advance(practice, 10);
  const { tick } = practice;
  assert.equal(practice.usesJet, true);
  practice.releaseControls();
  practice.releaseControls();
  assert.equal(practice.tick, tick);
  const fuel = practice.combatant.jetFuel;
  advance(practice, 5);
  assert.ok(practice.combatant.jetFuel >= fuel);
  advance(practice, 60);
  assert.equal(practice.height, 0);
});
